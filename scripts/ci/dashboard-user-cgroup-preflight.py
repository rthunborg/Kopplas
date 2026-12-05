"""Read-only manager suboperation diagnostic for the reviewed Ubuntu prelaunch prefix."""
import hashlib
import json
import os
import re
import secrets
import selectors
import signal
import socket
import stat
import struct
import subprocess
import sys
import time

REF = "refs/heads/codex/diagnostic-e15-dashboard-manager-identity-20261205"
JOB = "dashboard-manager-identity"
WORKFLOW = ".github/workflows/epic-15-dashboard-user-cgroup-preflight.yml"
TITLE = "Dashboard cgroup manager identity V04"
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
CAP = 8192
HOLD = (
    "BUILD_REFUSED", "LOCAL_MANAGER_REFUSED", "CGROUP_V2_REFUSED",
    "UNIT_OWNERSHIP_REFUSED", "ATTEMPT_TIMEOUT", "NATIVE_UNAVAILABLE",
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


def dbus_owner(env, limit, stage, phase):
    def call(method, value):
        return command([
            BUSCTL, "--user", "--no-pager", "call", "org.freedesktop.DBus", "/org/freedesktop/DBus",
            "org.freedesktop.DBus", method, "s", value,
        ], env, limit)
    stage["managerOp"] = "DBUS_NAME_" + phase
    owner = re.fullmatch(r's "(:[0-9]+\.[0-9]+)"\n', call("GetNameOwner", MANAGER_NAME))
    require(owner is not None, "LOCAL_MANAGER_REFUSED")
    unique = owner[1]
    stage["managerOp"] = "DBUS_PID_" + phase
    pid = re.fullmatch(r"u ([1-9][0-9]{0,9})\n", call("GetConnectionUnixProcessID", unique))
    if pid is None:
        stage["firstManagerOutcome"] = "NATIVE_REPLY_REFUSED"
    else:
        stage["managerOp"] = "DBUS_UID_" + phase
    uid = re.fullmatch(r"u ([1-9][0-9]{0,9})\n", call("GetConnectionUnixUser", unique))
    require(pid is not None and uid is not None, "LOCAL_MANAGER_REFUSED")
    return unique, int(pid[1]), int(uid[1])


def read_manager_maps(pid, limit, stage):
    maximum = 131072
    raw = bytearray(maximum + 1)
    used = 0
    try:
        stage["managerOp"] = "MAPS_OPEN"
        remaining(limit)
        with open(f"/proc/{pid}/maps", "rb", buffering=0) as source, memoryview(raw) as view:
            stage["managerOp"] = "MAPS_READ"
            while used < len(view):
                remaining(limit)
                count = source.readinto(view[used:])
                require(type(count) is int and 0 <= count <= len(view) - used, "NATIVE_UNAVAILABLE")
                if count == 0:
                    break
                used += count
            else:
                raise Refusal("NATIVE_UNAVAILABLE")
        remaining(limit)
        del raw[used:]
        return raw
    except BaseException:
        wipe(raw)
        raise


def manager_maps(pid, library_ids, limit, stage):
    found = set()
    raw = read_manager_maps(pid, limit, stage)
    try:
        stage["managerOp"] = "MAPS_VALIDATE"
        for line in raw.splitlines():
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
        remaining(limit)
    finally:
        wipe(raw)



class Manager:
    def __init__(self, uid, ids, limit, stage):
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
        stage.update(at="MANAGER_IDENTITY", managerOp="DBUS_NAME_INITIAL")
        self.owner = dbus_owner(self.env, limit, stage, "INITIAL")
        self.pid = self.direct_peer[0]
        stage["managerOp"] = "START_TICK_INITIAL"
        self.start = process_stat(self.pid)[3]
        self.exe_key = ids[MANAGER]
        self.library_ids = {path: ids[path] for path in (SYSTEMD_CORE, SYSTEMD_SHARED, LIBSYSTEMD)}
        self.check(limit, stage)

    def check(self, limit, stage):
        stage["managerOp"] = "PRIVATE_PEER_REREAD"
        require(socket_peer(self.direct, self.uid, limit) == self.direct_peer, "LOCAL_MANAGER_REFUSED")
        stage["managerOp"] = "PUBLIC_PEER_REREAD"
        require(socket_peer(self.public, self.uid, limit) == self.pub_peer, "LOCAL_MANAGER_REFUSED")
        current_owner = dbus_owner(self.env, limit, stage, "REREAD")
        stage["managerOp"] = "OWNER_AFFINITY"
        require(current_owner == self.owner and self.owner[1:] == (self.pid, self.uid), "LOCAL_MANAGER_REFUSED")
        stage["managerOp"] = "START_TICK_REREAD"
        require(process_stat(self.pid)[3] == self.start, "LOCAL_MANAGER_REFUSED")
        stage["managerOp"] = "EXECUTABLE_IDENTITY"
        require(file_key(os.stat(f"/proc/{self.pid}/exe")) == self.exe_key, "LOCAL_MANAGER_REFUSED")
        manager_maps(self.pid, self.library_ids, limit, stage)
        stage["managerOp"] = "START_TICK_FINAL"
        require(process_stat(self.pid)[3] == self.start, "LOCAL_MANAGER_REFUSED")
        stage["managerOp"] = None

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


def prelaunch_prefix(uid, run, pre_end, stage):
    ids = validate_build(pre_end)
    stage["at"] = "CGROUP_MOUNT"
    mount_ok()
    stage["at"] = "RUNTIME_DIRECTORY_OR_SOCKET"
    m = Manager(uid, ids, pre_end, stage)
    stage["at"] = "APP_SLICE_OR_UNIT_ABSENCE"
    unit = f"kopplas-e15-cgroup-{run}-{secrets.token_hex(16)}.service"
    parents = f"/user.slice/user-{uid}.slice/user@{uid}.service/app.slice"
    require(
        m.show("app.slice", ("Id", "LoadState", "ActiveState", "ControlGroup"), pre_end)
        == {"Id": "app.slice", "LoadState": "loaded", "ActiveState": "active", "ControlGroup": parents}
        and m.show(unit, ("Id", "LoadState"), pre_end) == {"Id": unit, "LoadState": "not-found"},
        "UNIT_OWNERSHIP_REFUSED",
    )
    stage["at"] = "FINAL_EXACT_REREAD"
    mount_ok()
    m.check(pre_end, stage)
    for path, key in ids.items():
        require(file_key(os.stat(path)) == key, "BUILD_REFUSED")
    remaining(pre_end)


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


def manager_outcome(stage, error, reason):
    operation = stage["managerOp"]
    if operation is None:
        return None
    if "firstManagerOutcome" in stage:
        return stage["firstManagerOutcome"]
    if isinstance(error, PermissionError):
        return "ACCESS_DENIED"
    if isinstance(error, (FileNotFoundError, ProcessLookupError)):
        return "TARGET_UNAVAILABLE"
    if (operation.startswith("DBUS_") and isinstance(error, Refusal)
            and reason in ("LOCAL_MANAGER_REFUSED", "NATIVE_UNAVAILABLE")):
        return "NATIVE_REPLY_REFUSED"
    return "OTHER"


def notice(head, run, reason, first_refused_stage, operation, outcome):
    return {
        "schema": 1, "kind": "E15_DASHBOARD_USER_CGROUP_MANAGER_IDENTITY_V04", "head": head, "run": run,
        "attempt": 1, "job": JOB, "state": "PASS" if reason == "NONE" else "REFUSED", "reason": reason,
        "firstRefusedStage": first_refused_stage, "firstManagerOp": operation,
        "managerOpOutcome": outcome, "unitLaunch": "NOT_REQUESTED",
        "appExecuted": False, "acceptanceCredit": 0,
    }


def foreground():
    started = now()
    identity = workflow_identity(os.environ)
    if identity is None:
        return 1
    stage = {"at": "INSTALLED_PACKAGE", "managerOp": None}
    outcome = None

    def outer_timeout(*_):
        raise Refusal("ATTEMPT_TIMEOUT")

    signal.signal(signal.SIGALRM, outer_timeout)
    signal.setitimer(signal.ITIMER_REAL, max(0.001, (started + DEADLINE - now()) / 1e9))
    try:
        uid = os.getuid()
        require(uid > 0 and os.geteuid() == uid, "LOCAL_MANAGER_REFUSED")
        prelaunch_prefix(uid, identity[1], started + 5_000_000_000, stage)
        remaining(started + DEADLINE)
        reason = "NONE"
    except Refusal as err:
        reason = err.args[0] if err.args and err.args[0] in HOLD else "NATIVE_UNAVAILABLE"
        outcome = manager_outcome(stage, err, reason)
    except Exception as err:
        reason = "NATIVE_UNAVAILABLE"
        outcome = manager_outcome(stage, err, reason)
    finally:
        signal.setitimer(signal.ITIMER_REAL, 0)
    first_refused_stage = None if reason == "NONE" else stage["at"]
    print(f"::notice file={WORKFLOW},line=1,col=1,title={TITLE}::"
          + json.dumps(notice(*identity, reason, first_refused_stage, stage["managerOp"], outcome),
                       separators=(",", ":")), flush=True)
    return 0 if reason == "NONE" else 1


def main(args):
    try:
        if not args:
            return foreground()
        return 2
    except BaseException:
        # Keep native exceptions and captured provider-hosted output private.
        return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
