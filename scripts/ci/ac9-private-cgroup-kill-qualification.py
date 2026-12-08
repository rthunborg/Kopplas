"""One inactive synthetic cgroup-v2 cleanup qualification on a disposable runner."""

import ctypes
import hashlib
import json
import os
from pathlib import Path
import re
import select
import signal
import socket
import stat
import subprocess
import sys
import time


ACTIVE = True
REF = "refs/heads/codex/diagnostic-ac9-private-cgroup-kill-20261208"
REPOSITORY = "rthunborg/Kopplas"
PROPERTIES = ("ActiveState", "ControlGroup", "Delegate", "InvocationID", "Slice", "Transient")
CGROUP_ROOT = "/sys/fs/cgroup"
BUSCTL = "/usr/bin/busctl"
SYSTEMCTL = "/usr/bin/systemctl"
STOP_SECONDS = 3.0
LEASE_SECONDS = 20.0
PACKET = __import__("struct").Struct("!cI")
CREDENTIAL = __import__("struct").Struct("=iii")


class Refused(Exception):
    pass


def closed_reason(error):
    value = str(error)
    return value if isinstance(error, Refused) and re.fullmatch("[A-Z_]{1,48}", value) else "UNAVAILABLE"


def need(condition, reason):
    if not condition:
        raise Refused(reason)


def remaining(deadline):
    value = deadline - time.monotonic()
    need(value > 0, "DEADLINE")
    return value


def bounded(path, cap=8192):
    with open(path, "rb") as handle:
        value = handle.read(cap + 1)
    need(len(value) <= cap, "READ_CAP")
    return value


def native(argv, deadline, cap=8192, operation="MANAGER_COMMAND"):
    try:
        result = subprocess.run(argv, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                                stderr=subprocess.PIPE, timeout=min(remaining(deadline), 5),
                                env={"PATH": "/usr/bin:/bin", "LC_ALL": "C"}, check=False)
    except subprocess.TimeoutExpired:
        raise Refused(operation + "_TIMEOUT") from None
    need(result.returncode == 0 and len(result.stdout) <= cap
         and len(result.stderr) <= cap, operation + "_REFUSED")
    return result.stdout.decode("utf-8", errors="strict").strip()


def proc(pid):
    raw = bounded(f"/proc/{pid}/stat", 4096)
    label, separator, tail = raw.rpartition(b") ")
    fields = tail.split()
    need(separator and label.startswith(str(pid).encode() + b" (") and len(fields) >= 20,
         "PROCESS_IDENTITY")
    return fields[0], int(fields[1]), int(fields[2]), int(fields[3]), int(fields[19])


def membership(pid):
    return bounded(f"/proc/{pid}/cgroup", 4096).decode("ascii").strip()


def root_owned_file(path):
    actual = os.path.realpath(path)
    info = os.stat(actual)
    need(stat.S_ISREG(info.st_mode) and info.st_uid == 0 and not info.st_mode & 0o022,
         "SYSTEM_EXECUTABLE")
    return hashlib.sha256(bounded(actual, 16_000_000)).hexdigest()


def open_directory(path, parent_fd=None):
    return os.open(path, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC,
                   dir_fd=parent_fd)


def interface(directory_fd, name, write=False):
    flags = (os.O_WRONLY if write else os.O_RDONLY) | os.O_NOFOLLOW | os.O_CLOEXEC
    fd = os.open(name, flags, dir_fd=directory_fd)
    info = os.fstat(fd)
    need(stat.S_ISREG(info.st_mode) and info.st_uid == 0, "CGROUP_INTERFACE")
    return fd


def read_fd(fd, cap=8192):
    value = os.pread(fd, cap + 1, 0)
    need(len(value) <= cap, "CGROUP_READ_CAP")
    return value


def members(fd):
    raw = read_fd(fd).split()
    need(len(raw) <= 8 and all(x.isdigit() for x in raw), "CGROUP_MEMBERS")
    return set(map(int, raw))


def populated(fd):
    rows = dict(line.split(b" ", 1) for line in read_fd(fd).strip().splitlines())
    need(rows.get(b"populated") in (b"0", b"1"), "CGROUP_EVENTS")
    return rows[b"populated"] == b"1"


def same_directory(fd, before):
    info = os.fstat(fd)
    need((info.st_dev, info.st_ino) == before, "CGROUP_DIRECTORY_CHANGED")


def cgroup_filesystem(fd):
    result = ctypes.create_string_buffer(256)
    libc = ctypes.CDLL(None, use_errno=True)
    need(libc.fstatfs(fd, ctypes.byref(result)) == 0
         and ctypes.c_long.from_buffer(result).value == 0x63677270, "CGROUP_V2_FILESYSTEM")


def wait_named(pid, deadline):
    while True:
        remaining(deadline)
        observed, status = os.waitpid(pid, os.WNOHANG)
        remaining(deadline)
        if observed == pid:
            need(os.WIFEXITED(status) or os.WIFSIGNALED(status), "NATIVE_STATUS")
            return os.waitstatus_to_exitcode(status)
        need(observed == 0, "WRONG_NATIVE_CHILD")
        time.sleep(min(0.005, remaining(deadline)))


def child_hardening(uid, gid, parent):
    libc = ctypes.CDLL(None, use_errno=True)
    os.setgroups([])
    os.setresgid(gid, gid, gid)
    os.setresuid(uid, uid, uid)
    # Credential changes clear this setting, so establish it after the drop.
    need(libc.prctl(1, signal.SIGKILL, 0, 0, 0) == 0, "PARENT_DEATH_SIGNAL")
    need(os.getppid() == parent, "PARENT_CHANGED")
    need(libc.prctl(38, 1, 0, 0, 0) == 0, "NO_NEW_PRIVILEGES")
    rows = {}
    for line in bounded("/proc/self/status").splitlines():
        key, _, value = line.partition(b":")
        if key in (b"Uid", b"Gid", b"CapEff", b"CapPrm", b"CapAmb", b"TracerPid"):
            rows[key] = value.split()
    need(rows[b"Uid"] == [str(uid).encode()] * 4 and rows[b"Gid"] == [str(gid).encode()] * 4
         and all(set(rows[k][0]) == {48} for k in (b"CapEff", b"CapPrm", b"CapAmb", b"TracerPid")),
         "UNPRIVILEGED_CHILD")


def announce(peer, role, value=0):
    need(peer.send(PACKET.pack(role, value)) == PACKET.size, "PRIVATE_PACKET")


def leased_wait(peer, lease):
    while time.monotonic() < lease:
        readable, _, _ = select.select([peer], [], [], min(0.02, max(0, lease - time.monotonic())))
        if readable:
            need(peer.recv(1) == b"", "UNEXPECTED_OWNER_INPUT")
            return


def fixture(peer, lease):
    # The controller closed its endpoint in every child. EOF ends every role.
    cooperative = os.fork()
    if cooperative == 0:
        def finish(_sig, _frame):
            os._exit(0)
        signal.signal(signal.SIGTERM, finish)
        announce(peer, b"C")
        leased_wait(peer, lease)
        os._exit(2)
    intermediate = os.fork()
    if intermediate == 0:
        signal.signal(signal.SIGTERM, signal.SIG_IGN)
        leaf = os.fork()
        if leaf == 0:
            os.setsid()
            announce(peer, b"L")
            leased_wait(peer, lease)
            os._exit(2)
        announce(peer, b"I", leaf)
        leased_wait(peer, lease)
        os._exit(2)
    announce(peer, b"R", intermediate)
    leased_wait(peer, lease)
    os._exit(2)


def held_child(uid, gid, parent, peer, owner_end, anchor, deadline, pipe_fds,
               stdout=None, stderr=None):
    pid = os.fork()
    if pid != 0:
        while True:
            remaining(deadline)
            observed, status = os.waitpid(pid, os.WUNTRACED | os.WNOHANG)
            if observed:
                break
            time.sleep(min(0.005, remaining(deadline)))
        need(observed == pid and os.WIFSTOPPED(status) and os.WSTOPSIG(status) == signal.SIGSTOP,
             "HELD_CHILD_REQUIRED")
        return pid
    try:
        owner_end.close()
        if stdout is not None:
            os.dup2(stdout, 1)
            os.dup2(stderr, 2)
        else:
            null = os.open("/dev/null", os.O_RDWR | os.O_CLOEXEC)
            os.dup2(null, 1)
            os.dup2(null, 2)
            os.close(null)
        for fd in pipe_fds:
            os.close(fd)
        child_hardening(uid, gid, parent)
        signal.signal(signal.SIGTERM, signal.SIG_DFL)
        os.kill(os.getpid(), signal.SIGSTOP)
        # A refused owner can close the socket before resuming the held child.
        if select.select([peer], [], [], 0)[0]:
            os._exit(2)
        lease = time.monotonic() + LEASE_SECONDS
        if anchor:
            leased_wait(peer, lease)
            os._exit(2)
        fixture(peer, lease)
    except BaseException:
        os._exit(2)


def receive(owner, deadline, uid, gid):
    owner.settimeout(remaining(deadline))
    raw, anc, flags, _ = owner.recvmsg(PACKET.size + 1, socket.CMSG_SPACE(CREDENTIAL.size))
    need(len(raw) == PACKET.size and flags in (0, socket.MSG_EOR) and len(anc) == 1,
         "PRIVATE_PACKET")
    level, kind, value = anc[0]
    need((level, kind, len(value)) == (socket.SOL_SOCKET, socket.SCM_CREDENTIALS, CREDENTIAL.size),
         "PRIVATE_SENDER")
    pid, actual_uid, actual_gid = CREDENTIAL.unpack(value)
    need((actual_uid, actual_gid) == (uid, gid), "PRIVATE_SENDER")
    role, other = PACKET.unpack(raw)
    return role, pid, other


def admit():
    need(ACTIVE and sys.platform == "linux" and os.geteuid() == 0
         and sys.flags.isolated and sys.flags.no_site and sys.dont_write_bytecode,
         "INACTIVE_OR_PLATFORM")
    expected = {"CI": "true", "GITHUB_ACTIONS": "true", "RUNNER_ENVIRONMENT": "github-hosted",
                "RUNNER_OS": "Linux", "RUNNER_ARCH": "X64", "GITHUB_RUN_ATTEMPT": "1",
                "GITHUB_REPOSITORY": REPOSITORY, "GITHUB_ACTOR": "rthunborg",
                "GITHUB_EVENT_NAME": "push", "GITHUB_REF": REF, "GITHUB_JOB": "qualification"}
    need(all(os.environ.get(k) == v for k, v in expected.items()), "PROVIDER_IDENTITY")
    run = os.environ.get("GITHUB_RUN_ID", "")
    need(re.fullmatch(r"[1-9][0-9]{0,19}", run), "RUN_IDENTITY")
    event = json.loads(bounded(os.environ["GITHUB_EVENT_PATH"], 256_000))
    need(event.get("created") is True and event.get("deleted") is False
         and event.get("forced") is False and event.get("ref") == REF
         and event.get("after") == os.environ.get("GITHUB_SHA")
         and re.fullmatch("[0-9a-f]{40}", os.environ.get("GITHUB_SHA", "")), "FIRST_CREATE_EVENT")
    need(hashlib.sha256(bounded(__file__, 40_000)).hexdigest() == os.environ.get("AC9_SOURCE_SHA"),
         "EXACT_EXECUTED_SOURCE")
    need(sys.version_info[:3] == (3, 12, 3), "PYTHON_IDENTITY")
    release = dict(line.split("=", 1) for line in bounded("/etc/os-release").decode().splitlines() if "=" in line)
    need(release.get("ID") == "ubuntu" and release.get("VERSION_ID") == '"24.04"', "RUNNER_DISTRIBUTION")
    uid, gid = int(os.environ["SUDO_UID"]), int(os.environ["SUDO_GID"])
    need(uid > 0 and gid > 0 and os.getuid() == 0 and signal.getsignal(signal.SIGCHLD) == signal.SIG_DFL,
         "RUNNER_PRIVILEGE")
    need(hasattr(os, "pidfd_open") and hasattr(signal, "pidfd_send_signal"), "PIDFD_SUPPORT")
    setup_deadline = time.monotonic() + 15
    manager = os.path.realpath("/proc/1/exe")
    tools = {"busctl": root_owned_file(BUSCTL), "systemctl": root_owned_file(SYSTEMCTL),
             "python": root_owned_file(sys.executable), "manager": root_owned_file(manager)}
    version = native([SYSTEMCTL, "--version"], setup_deadline, operation="SYSTEMCTL_VERSION").splitlines()[0]
    need(version.startswith("systemd 255") and "systemd" in manager
         and native([BUSCTL, "--version"], setup_deadline, operation="BUSCTL_VERSION").splitlines()[0] == version
         and native([manager, "--version"], setup_deadline, operation="MANAGER_VERSION").splitlines()[0] == version,
         "MANAGER_VERSION_BINDING")
    tools["version"] = hashlib.sha256(version.encode()).hexdigest()
    need(native([BUSCTL, "--system", "call", "org.freedesktop.DBus", "/org/freedesktop/DBus",
                 "org.freedesktop.DBus", "GetConnectionUnixProcessID", "s", "org.freedesktop.systemd1"],
                setup_deadline, operation="SYSTEM_BUS_PEER") == "u 1", "LOCAL_SYSTEM_MANAGER")
    need(os.stat("/proc/1").st_uid == 0 and "systemd" in os.path.realpath("/proc/1/exe"), "MANAGER_PROCESS")
    need(bounded("/proc/self/cgroup").startswith(b"0::/") and os.path.exists(CGROUP_ROOT + "/cgroup.controllers"),
         "UNIFIED_HIERARCHY")
    need(os.stat("/proc/self/ns/pid").st_ino == os.stat("/proc/1/ns/pid").st_ino,
         "HOST_PID_NAMESPACE")
    libc = ctypes.CDLL(None, use_errno=True)
    observed = ctypes.c_int()
    need(libc.prctl(36, 1, 0, 0, 0) == 0
         and libc.prctl(37, ctypes.byref(observed), 0, 0, 0) == 0 and observed.value == 1,
         "EXCLUSIVE_SUBREAPER")
    need(not bounded(f"/proc/{os.getpid()}/task/{os.getpid()}/children").strip(), "EXCLUSIVE_OWNER")
    return run, uid, gid, tools, setup_deadline


def qualify():
    run, uid, gid, tools, setup_deadline = admit()
    parent = os.getpid()
    unit = f"ac9-qual-{run}-1-{os.urandom(4).hex()}.scope"
    owner, peer = socket.socketpair(socket.AF_UNIX, socket.SOCK_SEQPACKET)
    owner.setsockopt(socket.SOL_SOCKET, socket.SO_PASSCRED, 1)
    output_read, output_write = os.pipe()
    error_read, error_write = os.pipe()
    fds = []
    children = []
    birth = {}
    pidfds = {}
    writes = 0
    stop_start = None
    phase = "HELD_SETUP"
    try:
        pipe_fds = (output_read, output_write, error_read, error_write)
        anchor = held_child(uid, gid, parent, peer, owner, True, setup_deadline, pipe_fds)
        children.append(anchor)
        pilot = held_child(uid, gid, parent, peer, owner, False, setup_deadline, pipe_fds,
                           output_write, error_write)
        children.append(pilot)
        for pid in children:
            birth[pid] = proc(pid)
            need(birth[pid][0] == b"T" and birth[pid][1] == parent, "HELD_IDENTITY")
            pidfds[pid] = os.pidfd_open(pid, 0)
        os.close(output_write)
        output_write = None
        os.close(error_write)
        error_write = None
        phase = "MANAGER_CREATE"
        native([BUSCTL, "--system", "call", "org.freedesktop.systemd1", "/org/freedesktop/systemd1",
                "org.freedesktop.systemd1.Manager", "StartTransientUnit", "ssa(sv)a(sa(sv))",
                unit, "fail", "3", "PIDs", "au", "2", str(anchor), str(pilot),
                "Delegate", "b", "true", "Slice", "s", "system.slice", "0"], setup_deadline,
               operation="SCOPE_CREATE")
        properties = native([SYSTEMCTL, "show", unit, *["--property=" + p for p in PROPERTIES]],
                            setup_deadline, operation="SCOPE_PROPERTIES")
        values = dict(row.split("=", 1) for row in properties.splitlines())
        cgroup = "/system.slice/" + unit
        need(set(values) == set(PROPERTIES) and values["ActiveState"] == "active"
             and values["ControlGroup"] == cgroup and values["Delegate"] == "yes"
             and values["Transient"] == "yes" and values["Slice"] == "system.slice"
             and re.fullmatch("[0-9a-f]{32}", values["InvocationID"]), "EXACT_SCOPE")
        # Numeric PID enrollment is bracketed by a stopped birth-pinned child and live pidfd.
        for pid in children:
            need(proc(pid) == birth[pid] and membership(pid) == "0::" + cgroup, "HELD_ENROLLMENT")
            need(not select.select([pidfds[pid]], [], [], 0)[0], "HELD_PIDFD")
        phase = "PRIVATE_CHILD"
        scope_fd = open_directory(CGROUP_ROOT + cgroup)
        fds.append(scope_fd)
        cgroup_filesystem(scope_fd)
        need(os.getxattr(scope_fd, "user.delegate") == b"1", "DELEGATION_ATTRIBUTE")
        need(os.stat(CGROUP_ROOT + cgroup, follow_symlinks=False).st_ino == os.fstat(scope_fd).st_ino,
             "SCOPE_PATH_IDENTITY")
        scope_procs = interface(scope_fd, "cgroup.procs")
        fds.append(scope_procs)
        need(members(scope_procs) == {anchor, pilot}, "SCOPE_EXCLUSIVE")
        subtree = interface(scope_fd, "cgroup.subtree_control")
        fds.append(subtree)
        need(read_fd(subtree).strip() == b"", "NO_CONTROLLER_CHANGE")
        os.mkdir("payload", mode=0o700, dir_fd=scope_fd)
        payload = open_directory("payload", scope_fd)
        fds.append(payload)
        cgroup_filesystem(payload)
        identity = (os.fstat(payload).st_dev, os.fstat(payload).st_ino)
        procs = interface(payload, "cgroup.procs", write=True)
        fds.append(procs)
        need(os.write(procs, str(pilot).encode()) == len(str(pilot)), "HELD_CHILD_MIGRATION")
        payload_procs = interface(payload, "cgroup.procs")
        kind = interface(payload, "cgroup.type")
        events = interface(payload, "cgroup.events")
        kill = interface(payload, "cgroup.kill", write=True)
        fds.extend((payload_procs, kind, events, kill))
        need(read_fd(kind).strip() == b"domain" and members(payload_procs) == {pilot}
             and members(scope_procs) == {anchor} and membership(pilot) == "0::" + cgroup + "/payload"
             and membership(parent) != "0::" + cgroup + "/payload", "PRIVATE_CHILD")
        need(proc(pilot) == birth[pilot] and proc(anchor) == birth[anchor], "HELD_BIRTH_BRACKET")
        phase = "FIXTURE"
        signal.pidfd_send_signal(pidfds[anchor], signal.SIGCONT)
        signal.pidfd_send_signal(pidfds[pilot], signal.SIGCONT)
        peer.close()
        received = {}
        for _ in range(4):
            role, pid, related = receive(owner, setup_deadline, uid, gid)
            need(role in (b"C", b"I", b"L", b"R") and role not in received, "FIXTURE_ROLES")
            received[role] = (pid, related)
        cooperative = received[b"C"][0]
        intermediate = received[b"I"][0]
        leaf = received[b"L"][0]
        need(received[b"R"] == (pilot, intermediate) and received[b"I"][1] == leaf,
             "FIXTURE_CHAIN")
        roles = {pilot, cooperative, intermediate, leaf}
        need(len(roles) == 4 and anchor not in roles and members(payload_procs) == roles
             and members(scope_procs) == {anchor}, "PAYLOAD_EXCLUSIVE")
        for pid in (cooperative, intermediate, leaf):
            pidfds[pid] = os.pidfd_open(pid, 0)
            children.append(pid)
        need(proc(cooperative)[1] == pilot and proc(intermediate)[1] == pilot
             and proc(leaf)[1] == intermediate and proc(leaf)[2:4] == (leaf, leaf), "DETACHED_CHAIN")
        for pid in roles:
            need(membership(pid) == "0::" + cgroup + "/payload"
                 and not select.select([pidfds[pid]], [], [], 0)[0], "LIVE_PAYLOAD_BOUND")
        same_directory(payload, identity)
        need(populated(events), "POPULATED_BEFORE_TERM")
        # No process launch, manager command or cgroup path resolution occurs in this window.
        phase = "TERM"
        stop_start = time.monotonic()
        deadline = stop_start + STOP_SECONDS
        signal.pidfd_send_signal(pidfds[cooperative], signal.SIGTERM)
        signal.pidfd_send_signal(pidfds[pilot], signal.SIGTERM)
        root_status = wait_named(pilot, deadline)
        children.remove(pilot)
        cooperative_status = wait_named(cooperative, deadline)
        children.remove(cooperative)
        need(root_status == -signal.SIGTERM and cooperative_status == 0, "TERM_NATIVE_STATUS")
        need(not select.select([pidfds[intermediate], pidfds[leaf]], [], [], 0)[0]
             and members(payload_procs) == {intermediate, leaf}, "FORCE_SURVIVORS")
        same_directory(payload, identity)
        need(read_fd(kind).strip() == b"domain" and populated(events), "FORCE_TARGET")
        remaining(deadline)
        phase = "FORCE"
        writes += 1
        need(writes == 1 and os.write(kill, b"1") == 1, "SINGLE_CGROUP_KILL")
        forced_status = wait_named(intermediate, deadline)
        children.remove(intermediate)
        leaf_status = wait_named(leaf, deadline)
        children.remove(leaf)
        need(forced_status == -signal.SIGKILL and leaf_status == -signal.SIGKILL, "FORCED_NATIVE_STATUS")
        while populated(events):
            time.sleep(min(0.005, remaining(deadline)))
        need(members(payload_procs) == set(), "POSITIVE_CHILD_EMPTY")
        for fd in (output_read, error_read):
            need(select.select([fd], [], [], remaining(deadline))[0]
                 and os.read(fd, 1) == b"", "GENUINE_STREAM_EOF")
        signal.pidfd_send_signal(pidfds[anchor], signal.SIGTERM)
        anchor_status = wait_named(anchor, deadline)
        children.remove(anchor)
        need(anchor_status == -signal.SIGTERM, "ANCHOR_NATIVE_STATUS")
        try:
            os.waitpid(-1, os.WNOHANG | 0x40000000)
        except ChildProcessError:
            pass
        else:
            raise Refused("FINAL_ECHILD_REQUIRED")
        settled_at = time.monotonic()
        need(settled_at < deadline, "DEADLINE")
        phase = "COMPLETE"
        return {"status": "PASS", "phase": phase, "forceWrites": writes,
                "elapsedMs": int((settled_at - stop_start) * 1000),
                "rootNative": root_status, "cooperativeNative": cooperative_status,
                "intermediateNative": forced_status, "leafNative": leaf_status,
                "anchorNative": anchor_status, "pipeEofs": 2, "privateChildEmpty": True,
                "allOwnedChildrenReaped": True, "tools": tools,
                "scopeBindingSHA256": hashlib.sha256((unit + values["InvocationID"] + str(identity)).encode()).hexdigest()}
    except Exception as error:
        return {"status": "FAIL", "phase": phase, "forceWrites": writes,
                "elapsedMs": None if stop_start is None else int((time.monotonic() - stop_start) * 1000),
                "reason": closed_reason(error), "cleanup": "UNKNOWN"}
    finally:
        # Owner EOF and fixed leases end the cooperative synthetic roles after a refusal.
        # This fallback supplies no cleanup success and never repeats cgroup.kill.
        owner.close()
        peer.close()
        for pid in children:
            try:
                fd = pidfds.get(pid)
                if fd is not None and not select.select([fd], [], [], 0)[0]:
                    signal.pidfd_send_signal(fd, signal.SIGCONT)
            except OSError:
                pass
        for fd in (output_read, output_write, error_read, error_write, *fds, *pidfds.values()):
            if fd is not None:
                try:
                    os.close(fd)
                except OSError:
                    pass


def positive_result(result):
    return (result.get("status") == "PASS" and result.get("phase") == "COMPLETE"
            and type(result.get("forceWrites")) is int and result["forceWrites"] == 1
            and type(result.get("elapsedMs")) is int and 0 <= result["elapsedMs"] < 3000
            and all(type(result.get(key)) is int for key in (
                "rootNative", "cooperativeNative", "intermediateNative", "leafNative", "anchorNative"))
            and result.get("rootNative") == -15 and result.get("cooperativeNative") == 0
            and result.get("intermediateNative") == -9 and result.get("leafNative") == -9
            and result.get("anchorNative") == -15 and result.get("pipeEofs") == 2
            and result.get("privateChildEmpty") is True and result.get("allOwnedChildrenReaped") is True)


def main():
    try:
        result = qualify()
    except Exception as error:
        result = {"status": "REFUSED", "phase": "ADMISSION", "forceWrites": 0,
                  "reason": closed_reason(error), "cleanup": "UNKNOWN"}
    need(result.get("status") != "PASS" or positive_result(result), "POSITIVE_RESULT_CONTRADICTION")
    result.update({"kind": "AC9_PRIVATE_CGROUP_KILL_QUALIFICATION", "schemaVersion": 1,
                   "applicationExecuted": False, "releaseAcceptance": False, "rawRetention": False})
    target = os.environ.get("AC9_CLOSED_RESULT")
    need(target == str(Path(os.environ["RUNNER_TEMP"]) / "ac9-private-cgroup-closed.json"), "RESULT_PATH")
    raw = (json.dumps(result, separators=(",", ":"), sort_keys=True) + "\n").encode()
    need(len(raw) <= 4096, "RESULT_CAP")
    with open(target, "xb") as handle:
        handle.write(raw)
        # The fixed receipt contains only the reviewed closed schema; the uploader is unprivileged.
        os.fchmod(handle.fileno(), 0o644)
    print("AC9_QUALIFIED" if result["status"] == "PASS" else "AC9_UNQUALIFIED")
    return 0 if result["status"] == "PASS" else 1


if __name__ == "__main__":
    sys.exit(main())
