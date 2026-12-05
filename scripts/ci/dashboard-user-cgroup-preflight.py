"""Synthetic-only Ubuntu user-manager capability check."""
import hashlib
import json
import os
import re
import secrets
import select
import selectors
import signal
import socket
import stat
import struct
import subprocess
import sys
import time

REF = "refs/heads/codex/diagnostic-e15-dashboard-user-cgroup-preflight-20261205"
JOB = "dashboard-user-cgroup-preflight"
WORKFLOW = ".github/workflows/epic-15-dashboard-user-cgroup-preflight.yml"
TITLE = "Dashboard user cgroup preflight V02"
REPOSITORY = "rthunborg/Kopplas"
PYTHON = "/usr/bin/python3"
ENV = "/usr/bin/env"
RUN = "/usr/bin/systemd-run"
CTL = "/usr/bin/systemctl"
BUSCTL = "/usr/bin/busctl"
MANAGER = "/usr/lib/systemd/systemd"
DPKG = "/usr/bin/dpkg-query"
CGROOT = "/sys/fs/cgroup"
MANAGER_NAME = "org.freedesktop.systemd1"
LOCAL_ENV = {"PATH": "/usr/bin:/bin", "LC_ALL": "C"}
PACKAGE_VERSION = "255.4-1ubuntu8.19"
SYSTEMD_CORE = "/usr/lib/x86_64-linux-gnu/systemd/libsystemd-core-255.so"
SYSTEMD_SHARED = "/usr/lib/x86_64-linux-gnu/systemd/libsystemd-shared-255.so"
LIBSYSTEMD = "/usr/lib/x86_64-linux-gnu/libsystemd.so.0.38.0"
PACKAGE_FILES = {
    RUN: ("systemd", "5aa54bd1d1840bf5be8212208315e34e0bf39be410da01a7f9b82b913e10ceb5"),
    CTL: ("systemd", "f79de86cdda039e58e70c00dcaac1004826ac4d56a9d65af6a987b5dbb785eb2"),
    BUSCTL: ("systemd", "a2097279e86e5d56942faf65dc296c151efe1bb35a8966b5a014e227f1291b99"),
    MANAGER: ("systemd", "777eff33e143ef7d5a5ada59f5075fba24ae4be8e9f332221ec0704dbd6677a9"),
    SYSTEMD_CORE: ("libsystemd-shared:amd64", "00b37aa7a5abbe4ac4ba3f2f0d71037f19a4f2cdc932027053c5b7e72d86c1e4"),
    SYSTEMD_SHARED: ("libsystemd-shared:amd64", "ca3e4300337aae298c8f131abd04b8de4bd79b7efef0c13580ae8ac252220eb2"),
    LIBSYSTEMD: ("libsystemd0:amd64", "b5a4dfe246bfe8a13a465791369e754cd90e6e2bfcc86f69f874e884e2b1e64a"),
}
DEADLINE = 30_000_000_000
RUNTIME = 15_000_000_000
CAP = 8192
HOLD = (
    "BUILD_REFUSED", "LOCAL_MANAGER_REFUSED", "CGROUP_V2_REFUSED",
    "UNIT_OWNERSHIP_REFUSED", "MARKER_MEMBERSHIP_REFUSED", "GRACEFUL_REFUSED",
    "FORCED_REFUSED", "TERMINAL_UNAVAILABLE", "RUNTIME_BACKSTOP_UNEXCLUDED",
    "ATTEMPT_TIMEOUT", "NATIVE_UNAVAILABLE",
)

PROPERTIES = {
    "LoadState": "loaded", "Transient": "yes", "Slice": "app.slice", "Type": "exec",
    "ExitType": "cgroup", "KillMode": "control-group", "Delegate": "no",
    "Restart": "no", "NoNewPrivileges": "yes", "KillSignal": "15",
    "SendSIGKILL": "yes", "FinalKillSignal": "9", "TimeoutStartUSec": "5s",
    "TimeoutStopUSec": "3s", "RuntimeMaxUSec": "15s",
}
OBSERVABLE = (
    *PROPERTIES, "Id", "InvocationID", "ControlGroup", "MainPID", "ActiveState",
    "SubState", "Result", "ExecMainCode", "ExecMainStatus",
)


class Refusal(Exception):
    pass


def require(condition, reason):
    if not condition:
        raise Refusal(reason)


def now():
    return time.monotonic_ns()


def remaining(limit):
    seconds = (limit - now()) / 1e9
    require(seconds > 0, "ATTEMPT_TIMEOUT")
    return seconds


def bound(deadline, seconds):
    return min(deadline, now() + int(seconds * 1e9))


def wipe(buffer):
    buffer[:] = b"\0" * len(buffer)
    buffer.clear()


class Capture:
    """Bounded private native pipes. Closing kills only this Popen child if live."""

    def __init__(self, argv, env, input_bytes=None):
        self.selector = selectors.DefaultSelector()
        self.stdout = bytearray()
        self.stderr = bytearray()
        self.child = None
        try:
            self.child = subprocess.Popen(
                argv, env=env, cwd="/", stdin=subprocess.PIPE if input_bytes else subprocess.DEVNULL,
                stdout=subprocess.PIPE, stderr=subprocess.PIPE, close_fds=True,
            )
            for pipe, target in ((self.child.stdout, self.stdout), (self.child.stderr, self.stderr)):
                os.set_blocking(pipe.fileno(), False)
                self.selector.register(pipe, selectors.EVENT_READ, target)
            if input_bytes:
                with self.child.stdin:
                    require(self.child.stdin.write(input_bytes) == len(input_bytes), "NATIVE_UNAVAILABLE")
        except BaseException:
            self.close()
            raise

    def pump(self, limit, interval=0.005):
        wait = min(interval, remaining(limit))
        if not self.selector.get_map():
            time.sleep(wait)
            return
        for key, _ in self.selector.select(wait):
            chunk = bytearray(4096)
            try:
                size = key.fileobj.readinto(chunk)
                if size is None:
                    continue
                if size == 0:
                    self.selector.unregister(key.fileobj)
                    continue
                require(len(key.data) + size <= CAP, "NATIVE_UNAVAILABLE")
                key.data.extend(memoryview(chunk)[:size])
            finally:
                wipe(chunk)

    def complete(self):
        return not self.selector.get_map() and self.child.poll() is not None

    def close(self):
        if self.child is not None:
            if self.child.poll() is None:
                self.child.kill()
            # poll/wait never uses a name, group, service or another owner's process.
            # Do not let a local helper block the supervisor past its whole deadline.
            self.child.poll()
            for pipe in (self.child.stdin, self.child.stdout, self.child.stderr):
                if pipe is not None:
                    pipe.close()
        self.selector.close()
        wipe(self.stdout)
        wipe(self.stderr)

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.close()


def command(argv, env, limit, codes=(0,), tick=None):
    remaining(limit)
    with Capture(argv, env) as cap:
        while not cap.complete():
            if tick is not None:
                tick()
            cap.pump(limit)
        if tick is not None:
            tick()
        require(now() < limit and cap.child.returncode in codes and not cap.stderr, "NATIVE_UNAVAILABLE")
        return cap.stdout.decode("ascii", errors="strict")


def read_file(path, cap):
    with open(path, "rb", buffering=0) as source:
        value = source.read(cap + 1)
    require(len(value) <= cap, "NATIVE_UNAVAILABLE")
    return value


def file_key(info):
    return info.st_dev, info.st_ino


def root_file(path, expected_sha=None):
    actual = os.path.realpath(path)
    require(
        actual.startswith("/usr/") and (expected_sha is None or actual == path),
        "BUILD_REFUSED",
    )
    descriptor = os.open(actual, os.O_RDONLY | os.O_CLOEXEC | os.O_NOFOLLOW)
    with os.fdopen(descriptor, "rb") as source:
        before = os.fstat(source.fileno())
        require(
            stat.S_ISREG(before.st_mode) and before.st_uid == 0 and not before.st_mode & 0o022
            and 0 < before.st_size <= 48 * 1024 * 1024,
            "BUILD_REFUSED",
        )
        digest = hashlib.file_digest(source, "sha256").hexdigest() if expected_sha else None
        after = os.fstat(source.fileno())
    require(
        before.st_ino == after.st_ino and before.st_dev == after.st_dev
        and before.st_size == after.st_size and before.st_mtime_ns == after.st_mtime_ns
        and before.st_ctime_ns == after.st_ctime_ns and digest == expected_sha
        and actual == os.path.realpath(path) and file_key(os.stat(actual)) == file_key(before),
        "BUILD_REFUSED",
    )
    return file_key(before)


def validate_build(limit):
    require(
        os.environ.get("ImageOS") == "ubuntu24"
        and re.fullmatch(r"[0-9]{8}\.[0-9]{1,5}\.[0-9]{1,5}", os.environ.get("ImageVersion", "")) is not None,
        "BUILD_REFUSED",
    )
    ids = {path: root_file(path) for path in (PYTHON, ENV, DPKG)}
    for package in sorted({owner for owner, _ in PACKAGE_FILES.values()}):
        require(
            command([DPKG, "-W", "-f=${db:Status-Status}|${binary:Package}|${Version}|${Architecture}\n", package],
                    LOCAL_ENV, limit) == f"installed|{package}|{PACKAGE_VERSION}|amd64\n",
            "BUILD_REFUSED",
        )
    for path, (package, sha) in PACKAGE_FILES.items():
        ids[path] = root_file(path, sha)
        require(
            command([DPKG, "-S", path], LOCAL_ENV, limit) == f"{package}: {path}\n",
            "BUILD_REFUSED",
        )
    require(os.path.realpath("/usr/lib/x86_64-linux-gnu/libsystemd.so.0") == LIBSYSTEMD, "BUILD_REFUSED")
    for path in (RUN, CTL, BUSCTL):
        first = command([path, "--version"], LOCAL_ENV, limit).splitlines()[0]
        require(first == f"systemd 255 ({PACKAGE_VERSION})", "BUILD_REFUSED")
    return ids


def keys_exact(obj, keys):
    return isinstance(obj, dict) and set(obj) == set(keys)


def fields(text, keys):
    result = {}
    for line in text.splitlines():
        key, sep, value = line.partition("=")
        require(sep and key in keys and key not in result, "NATIVE_UNAVAILABLE")
        result[key] = value
    require(keys_exact(result, keys), "NATIVE_UNAVAILABLE")
    return result


def process_stat(pid):
    raw = read_file(f"/proc/{pid}/stat", 8192)
    left, sep, right = raw.rpartition(b") ")
    require(sep and left.split(b" ", 1)[0] == str(pid).encode(), "NATIVE_UNAVAILABLE")
    fields_after_comm = right.split()
    require(len(fields_after_comm) >= 20, "NATIVE_UNAVAILABLE")
    return tuple(int(fields_after_comm[i]) for i in (1, 2, 3, 19))


def socket_peer(path, uid, limit):
    before = os.lstat(path)
    require(stat.S_ISSOCK(before.st_mode) and before.st_uid == uid, "LOCAL_MANAGER_REFUSED")
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as peer:
        peer.settimeout(min(0.5, remaining(limit)))
        peer.connect(path)
        pid, connected_uid, _ = struct.unpack("3i", peer.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, 12))
    require(
        connected_uid == uid and pid > 1 and file_key(before) == file_key(os.lstat(path)),
        "LOCAL_MANAGER_REFUSED",
    )
    return pid, file_key(before)


def dbus_owner(env, limit):
    def call(method, value):
        return command([
            BUSCTL, "--user", "--no-pager", "call", "org.freedesktop.DBus", "/org/freedesktop/DBus",
            "org.freedesktop.DBus", method, "s", value,
        ], env, limit)
    owner = re.fullmatch(r's "(:[0-9]+\.[0-9]+)"\n', call("GetNameOwner", MANAGER_NAME))
    require(owner is not None, "LOCAL_MANAGER_REFUSED")
    unique = owner[1]
    pid = re.fullmatch(r"u ([1-9][0-9]{0,9})\n", call("GetConnectionUnixProcessID", unique))
    uid = re.fullmatch(r"u ([1-9][0-9]{0,9})\n", call("GetConnectionUnixUser", unique))
    require(pid is not None and uid is not None, "LOCAL_MANAGER_REFUSED")
    return unique, int(pid[1]), int(uid[1])


def manager_maps(pid, library_ids):
    found = set()
    for line in read_file(f"/proc/{pid}/maps", 131072).splitlines():
        row = line.split(maxsplit=5)
        if len(row) != 6:
            continue
        path = row[5].decode("utf-8", errors="surrogateescape")
        if "/libsystemd" not in path:
            continue
        require(path in library_ids, "LOCAL_MANAGER_REFUSED")
        major, minor = (int(value, 16) for value in row[3].split(b":"))
        dev, inode = library_ids[path]
        require((major, minor, int(row[4])) == (os.major(dev), os.minor(dev), inode), "LOCAL_MANAGER_REFUSED")
        found.add(path)
    require({SYSTEMD_CORE, SYSTEMD_SHARED} <= found, "LOCAL_MANAGER_REFUSED")


class Manager:
    def __init__(self, uid, ids, limit):
        self.uid = uid
        self.runtime = f"/run/user/{uid}"
        info = os.lstat(self.runtime)
        require(
            stat.S_ISDIR(info.st_mode) and info.st_uid == uid and not info.st_mode & 0o077,
            "LOCAL_MANAGER_REFUSED",
        )
        self.direct = self.runtime + "/systemd/private"
        require(
            stat.S_ISDIR(os.lstat(self.runtime + "/systemd").st_mode)
            and os.lstat(self.runtime + "/systemd").st_uid == uid,
            "LOCAL_MANAGER_REFUSED",
        )
        self.public = self.runtime + "/bus"
        self.env = {
            **LOCAL_ENV, "XDG_RUNTIME_DIR": self.runtime, "DBUS_SESSION_BUS_ADDRESS": f"unix:path={self.public}",
            "SYSTEMD_COLORS": "0", "SYSTEMD_PAGER": "cat",
        }
        self.pub_peer = socket_peer(self.public, uid, limit)
        self.direct_peer = socket_peer(self.direct, uid, limit)
        self.owner = dbus_owner(self.env, limit)
        self.pid = self.direct_peer[0]
        self.start = process_stat(self.pid)[3]
        self.exe_key = ids[MANAGER]
        self.library_ids = {path: ids[path] for path in (SYSTEMD_CORE, SYSTEMD_SHARED, LIBSYSTEMD)}
        self.check(limit)

    def check(self, limit):
        require(
            socket_peer(self.direct, self.uid, limit) == self.direct_peer
            and socket_peer(self.public, self.uid, limit) == self.pub_peer
            and dbus_owner(self.env, limit) == self.owner
            and self.owner[1:] == (self.pid, self.uid)
            and process_stat(self.pid)[3] == self.start
            and file_key(os.stat(f"/proc/{self.pid}/exe")) == self.exe_key,
            "LOCAL_MANAGER_REFUSED",
        )
        manager_maps(self.pid, self.library_ids)
        require(process_stat(self.pid)[3] == self.start, "LOCAL_MANAGER_REFUSED")

    def control(self, args, limit, codes=(0,), tick=None):
        return command([CTL, "--user", "--no-pager", "--no-ask-password", *args], self.env, limit, codes, tick)

    def show(self, unit, properties, limit):
        return fields(self.control(
            ["show", "--all", f"--property={','.join(properties)}", unit], limit, (0, 1)
            if properties == ("Id", "LoadState") else (0,),
        ), properties)


def mount_ok():
    lines = read_file("/proc/self/mountinfo", 65536).splitlines()
    hits = []
    for line in lines:
        left, sep, right = line.partition(b" - ")
        fields_left = left.split()
        if sep and len(fields_left) >= 5 and fields_left[4] == CGROOT.encode():
            hits.append((fields_left[3], right.split()[0]))
    require(hits == [(b"/", b"cgroup2")], "CGROUP_V2_REFUSED")


def open_group(path):
    descriptor = os.open(CGROOT, os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC)
    try:
        for component in path.strip("/").split("/"):
            nxt = os.open(component, os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC, dir_fd=descriptor)
            os.close(descriptor)
            descriptor = nxt
        return descriptor
    except BaseException:
        os.close(descriptor)
        raise


def populated(fd, identity):
    require(file_key(os.fstat(fd)) == identity, "CGROUP_V2_REFUSED")
    raw = os.pread(fd, 257, 0)
    require(len(raw) <= 256, "CGROUP_V2_REFUSED")
    matches = re.findall(rb"^populated ([01])$", raw, re.M)
    require(len(matches) == 1, "CGROUP_V2_REFUSED")
    return matches[0] == b"1"


class Member:
    def __init__(self, pid, uid, group):
        require(type(pid) is int and pid > 1, "MARKER_MEMBERSHIP_REFUSED")
        self.pid, self.uid, self.group = pid, uid, group
        self.before = process_stat(pid)
        self.fd = os.pidfd_open(pid)
        try:
            self.live()
        except BaseException:
            os.close(self.fd)
            raise

    def exited(self):
        poller = select.poll()
        poller.register(self.fd, select.POLLIN)
        return bool(poller.poll(0))

    def live(self):
        require(
            not self.exited() and os.stat(f"/proc/{self.pid}").st_uid == self.uid
            and process_stat(self.pid) == self.before
            and read_file(f"/proc/{self.pid}/cgroup", 1024) == f"0::{self.group}\n".encode()
            and not self.exited(),
            "MARKER_MEMBERSHIP_REFUSED",
        )


def marker_frame(cap, limit):
    while b"\n" not in cap.stdout:
        require(not cap.complete() and not cap.stderr, "MARKER_MEMBERSHIP_REFUSED")
        cap.pump(limit)
    end = cap.stdout.index(10)
    require(end <= 256 and not cap.stderr, "MARKER_MEMBERSHIP_REFUSED")
    frame = cap.stdout[:end]
    del cap.stdout[:end + 1]
    try:
        return json.loads(frame)
    finally:
        wipe(frame)


def marker_script(*operands):
    return [PYTHON, "-I", "-S", os.path.abspath(__file__), *operands]


def child_marker(mode):
    signal.signal(signal.SIGTERM, (lambda *_: sys.exit(0)) if mode == "cooperative" else signal.SIG_IGN)
    os.write(1, b"READY\n")
    while True:
        signal.pause()


def marker_leader():
    token = sys.stdin.buffer.readline(34)
    if re.fullmatch(rb"[a-f0-9]{32}\n", token) is None:
        return 2
    token = token[:-1].decode("ascii")
    term_seen = False

    def graceful(*_):
        nonlocal term_seen
        term_seen = True

    signal.signal(signal.SIGTERM, graceful)
    markers = [
        subprocess.Popen(
            marker_script("--child", mode), env=LOCAL_ENV, cwd="/", stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, start_new_session=True, close_fds=True,
        )
        for mode in ("cooperative", "stubborn")
    ]
    for marker in markers:
        with marker.stdout:
            if marker.stdout.readline(7) != b"READY\n":
                return 2
    print(json.dumps({"token": token, "pids": [os.getpid(), *(m.pid for m in markers)]}), flush=True)
    cooperative_result = markers[0].wait(timeout=12)
    if not term_seen or cooperative_result != 0:
        return 2
    print(json.dumps({"token": token, "cooperativeExit": cooperative_result}), flush=True)
    while True:
        signal.pause()


def require_service(record, unit, cgroup, invocation=None):
    require(
        all(record[key] == value for key, value in PROPERTIES.items())
        and record["Id"] == unit and record["ControlGroup"] == cgroup
        and record["ActiveState"] == "active" and record["SubState"] == "running"
        and re.fullmatch(r"[a-f0-9]{32}", record["InvocationID"]) is not None
        and record["InvocationID"] != "0" * 32
        and (invocation is None or record["InvocationID"] == invocation),
        "UNIT_OWNERSHIP_REFUSED",
    )
    return record["InvocationID"]


def terminal_state(record, unit, invocation):
    return (
        record["Id"] == unit and record["InvocationID"] == invocation
        and record["ActiveState"] == "failed" and record["SubState"] == "failed" and record["MainPID"] == "0"
        and record["Result"] == "signal" and record["ExecMainCode"] == "2" and record["ExecMainStatus"] == "9"
    )


def controlled_order(
    launch, pop1, term_request, term_return, cooperative, stubborn, kill_request, kill_return, empty, terminal,
):
    return (
        launch < pop1 < term_request < term_return < cooperative < stubborn < kill_request < kill_return < terminal
        and kill_request < empty and max(empty, terminal) < launch + RUNTIME
    )


def local_unit(uid, run, pre_end, deadline, stage):
    ids = validate_build(pre_end)
    mount_ok()
    m = Manager(uid, ids, pre_end)
    token = secrets.token_hex(16)
    unit = f"kopplas-e15-cgroup-{run}-{secrets.token_hex(16)}.service"
    parents = f"/user.slice/user-{uid}.slice/user@{uid}.service/app.slice"
    group = f"{parents}/{unit}"
    require(
        m.show("app.slice", ("Id", "LoadState", "ActiveState", "ControlGroup"), pre_end)
        == {"Id": "app.slice", "LoadState": "loaded", "ActiveState": "active", "ControlGroup": parents}
        and m.show(unit, ("Id", "LoadState"), pre_end) == {"Id": unit, "LoadState": "not-found"},
        "UNIT_OWNERSHIP_REFUSED",
    )
    mount_ok()
    m.check(pre_end)
    for path, key in ids.items():
        require(file_key(os.stat(path)) == key, "BUILD_REFUSED")
    args = [
        RUN, "--user", f"--unit={unit}", "--slice=app.slice", "--service-type=exec", "--quiet",
        "--pipe", "--wait", "--property=ExitType=cgroup", "--property=KillMode=control-group",
        "--property=Delegate=no", "--property=Restart=no", "--property=NoNewPrivileges=yes",
        "--property=KillSignal=SIGTERM", "--property=SendSIGKILL=yes", "--property=FinalKillSignal=SIGKILL",
        "--property=TimeoutStartSec=5s", "--property=TimeoutStopSec=3s", "--property=RuntimeMaxSec=15s",
        ENV, "-i", "PATH=/usr/bin:/bin", "LC_ALL=C", *marker_script("--leader"),
    ]
    remaining(pre_end)
    launch = now()
    horizon = min(deadline, launch + RUNTIME)
    members = []
    directory = event_fd = None
    try:
        stage["unitLaunch"] = "REQUESTED"
        with Capture(args, m.env, (token + "\n").encode()) as wrapper:
            ready_limit = min(horizon, launch + 6_000_000_000)
            ready = marker_frame(wrapper, ready_limit)
            require(
                keys_exact(ready, ("token", "pids")) and ready["token"] == token
                and isinstance(ready["pids"], list) and len(ready["pids"]) == 3
                and all(type(pid) is int and pid > 1 for pid in ready["pids"])
                and len(set(ready["pids"])) == 3,
                "MARKER_MEMBERSHIP_REFUSED",
            )
            m.check(ready_limit)
            record = m.show(unit, OBSERVABLE, ready_limit)
            invocation = require_service(record, unit, group)
            main, coop, stubborn = ready["pids"]
            require(record["MainPID"] == str(main), "MARKER_MEMBERSHIP_REFUSED")
            for pid in ready["pids"]:
                members.append(Member(pid, uid, group))
            require(
                all(child.before[:3] == (main, child.pid, child.pid) for child in members[1:]),
                "MARKER_MEMBERSHIP_REFUSED",
            )
            directory = open_group(group)
            event_fd = os.open("cgroup.events", os.O_RDONLY | os.O_NOFOLLOW | os.O_CLOEXEC, dir_fd=directory)
            event_identity = file_key(os.fstat(event_fd))
            require(populated(event_fd, event_identity), "MARKER_MEMBERSHIP_REFUSED")
            pop1 = now()
            remaining(ready_limit)
            term_request = now()
            grace_limit = bound(horizon, 2)
            require(
                m.control(["--kill-whom=all", "--signal=SIGTERM", "kill", unit], grace_limit) == "",
                "GRACEFUL_REFUSED",
            )
            term_return = now()
            ack = marker_frame(wrapper, grace_limit)
            require(
                ack == {"token": token, "cooperativeExit": 0} and members[1].exited(),
                "GRACEFUL_REFUSED",
            )
            cooperative = now()
            settle_limit = bound(horizon, 5)
            m.check(settle_limit)
            current = m.show(unit, OBSERVABLE, settle_limit)
            require_service(current, unit, group, invocation)
            require(current["MainPID"] == str(main), "UNIT_OWNERSHIP_REFUSED")
            members[0].live()
            members[2].live()
            stubborn_witness = now()
            empty = None

            def check_empty():
                nonlocal empty
                if empty is None and not populated(event_fd, event_identity):
                    empty = now()

            kill_request = now()
            require(
                m.control(["--kill-whom=all", "--signal=SIGKILL", "kill", unit], settle_limit, tick=check_empty) == "",
                "FORCED_REFUSED",
            )
            kill_return = now()
            while empty is None:
                check_empty()
                if empty is None:
                    wrapper.pump(settle_limit)
            m.check(settle_limit)
            terminal = None
            while terminal is None:
                record = m.show(unit, OBSERVABLE, settle_limit)
                require(record["Id"] == unit and record["InvocationID"] == invocation, "TERMINAL_UNAVAILABLE")
                if terminal_state(record, unit, invocation):
                    terminal = now()
                else:
                    wrapper.pump(settle_limit)
            while not wrapper.complete():
                wrapper.pump(settle_limit)
            require(
                wrapper.child.returncode == 255 and not wrapper.stdout and not wrapper.stderr
                and members[0].exited() and members[2].exited(),
                "TERMINAL_UNAVAILABLE",
            )
            require(
                controlled_order(launch, pop1, term_request, term_return, cooperative, stubborn_witness,
                                 kill_request, kill_return, empty, terminal)
                and now() < horizon,
                "RUNTIME_BACKSTOP_UNEXCLUDED",
            )
    finally:
        for member in members:
            os.close(member.fd)
        for fd in (event_fd, directory):
            if fd is not None:
                os.close(fd)


def workflow_identity(env):
    head = env.get("GITHUB_SHA", "")
    run = env.get("GITHUB_RUN_ID", "")
    if (
        env.get("GITHUB_ACTIONS") != "true" or env.get("RUNNER_OS") != "Linux"
        or env.get("RUNNER_ENVIRONMENT") != "github-hosted" or env.get("GITHUB_REPOSITORY") != REPOSITORY
        or env.get("GITHUB_REPOSITORY_ID") != "1269069679"
        or env.get("GITHUB_ACTOR") != "rthunborg" or env.get("GITHUB_TRIGGERING_ACTOR") != "rthunborg"
        or env.get("GITHUB_ACTOR_ID") != "53317458" or env.get("GITHUB_EVENT_NAME") != "push"
        or env.get("GITHUB_REF") != REF or env.get("GITHUB_JOB") != JOB or env.get("GITHUB_RUN_ATTEMPT") != "1"
        or env.get("GITHUB_WORKFLOW_REF") != f"{REPOSITORY}/{WORKFLOW}@{REF}"
        or env.get("GITHUB_WORKFLOW_SHA") != head
        or re.fullmatch(r"[a-f0-9]{40}", head) is None or re.fullmatch(r"[1-9][0-9]{0,19}", run) is None
    ):
        return None
    return head, run


def notice(head, run, reason, launch):
    observation = "VERIFIED" if reason == "NONE" else "UNAVAILABLE"
    return {
        "schema": 1, "kind": "E15_DASHBOARD_USER_CGROUP_STANDALONE_V02", "head": head, "run": run,
        "attempt": 1, "job": JOB, "state": "PASS" if reason == "NONE" else "REFUSED", "reason": reason,
        "unitLaunch": launch, "detachedMembers": 2 if reason == "NONE" else None,
        "cooperativeExit": 0 if reason == "NONE" else None,
        "manualForcedBeforeBackstop": observation,
        "sameInvocationTerminal": observation, "anchoredEmpty": observation,
        "markerWrapperExit": 255 if reason == "NONE" else None,
        "managerTerminal": ["signal", 2, 9] if reason == "NONE" else None,
        "appExecuted": False, "acceptanceCredit": 0,
    }


def foreground():
    started = now()
    identity = workflow_identity(os.environ)
    if identity is None:
        return 1
    stage = {"unitLaunch": "NOT_REQUESTED"}
    def outer_timeout(*_):
        raise Refusal("ATTEMPT_TIMEOUT")

    signal.signal(signal.SIGALRM, outer_timeout)
    signal.setitimer(signal.ITIMER_REAL, max(0.001, (started + DEADLINE - now()) / 1e9))
    try:
        uid = os.getuid()
        require(uid > 0 and os.geteuid() == uid, "LOCAL_MANAGER_REFUSED")
        local_unit(uid, identity[1], started + 5_000_000_000, started + DEADLINE, stage)
        remaining(started + DEADLINE)
        reason = "NONE"
    except Refusal as err:
        reason = err.args[0] if err.args and err.args[0] in HOLD else "NATIVE_UNAVAILABLE"
    except Exception:
        reason = "NATIVE_UNAVAILABLE"
    finally:
        signal.setitimer(signal.ITIMER_REAL, 0)
    print(f"::notice file={WORKFLOW},line=1,col=1,title={TITLE}::"
          + json.dumps(notice(*identity, reason, stage["unitLaunch"]), separators=(",", ":")), flush=True)
    return 0 if reason == "NONE" else 1


def main(args):
    try:
        if args == ["--leader"]:
            return marker_leader()
        if args in (["--child", "cooperative"], ["--child", "stubborn"]):
            child_marker(args[1])
            return 2
        if not args:
            return foreground()
        return 2
    except BaseException:
        # Never copy a native exception, captured payload or traceback into Actions output.
        return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
