"""Inactive AC9 synthetic settlement capability preflight. No app entry point."""

import ctypes
import hashlib
import json
import os
from pathlib import Path
import select
import signal
import socket
import struct
import subprocess
import sys
import threading
import time


_REAP_SEAM_SHA256 = "57eb61b59260adfcf83293cc4ca199de1ecc30811e68112bd47f1e70aa35a5c5"
_SETUP_SECONDS = 3.0
_STOP_SECONDS = 3.0
_FORCED_GRACE_SECONDS = 0.300
_FIXTURE_LEASE_SECONDS = 8.0
_TICK = 0.010
_MODES = ("GRACEFUL", "FORCED")
_MESSAGE = struct.Struct("!cII")
_CRED = struct.Struct("=iii")
_SAFE_STATES = frozenset((b"R", b"S", b"D", b"I"))


class Refused(Exception):
    pass


def require(predicate):
    if not predicate:
        raise Refused


def remaining(deadline):
    left = deadline - time.monotonic()
    require(left > 0)
    return left


def small_file(path, cap):
    with open(path, "rb") as stream:
        raw = stream.read(cap + 1)
    require(len(raw) <= cap)
    return raw


def proc_fields(raw, expected):
    label, separator, tail = raw.rpartition(b") ")
    columns = tail.split()
    require(separator and label.startswith(str(expected).encode("ascii") + b" ("))
    require(len(columns) >= 20 and len(columns[0]) == 1)
    numeric = [columns[index] for index in (1, 2, 3, 19)]
    require(all(word.isdigit() for word in numeric))
    parent, group, session, birth = map(int, numeric)
    require(group > 0 and session > 0 and birth > 0)
    return columns[0], parent, group, session, birth


def proc_info(pid):
    return proc_fields(small_file(f"/proc/{pid}/stat", 4096), pid)


def live(info, parent, initial=None):
    state, observed_parent, group, session, birth = info
    require(state in _SAFE_STATES and observed_parent == parent)
    if initial is not None:
        require((group, session, birth) == initial[2:])
    return info


def children_map(pid):
    thread_ids = set()
    with os.scandir(f"/proc/{pid}/task") as entries:
        for entry in entries:
            require(len(thread_ids) < 2 and entry.name.isascii() and entry.name.isdecimal())
            thread_ids.add(int(entry.name))
    require(pid in thread_ids)
    result = {}
    for tid in thread_ids:
        words = small_file(f"/proc/{pid}/task/{tid}/children", 32).split()
        require(len(words) <= 1 and all(word.isdigit() and int(word) > 0 for word in words))
        result[tid] = tuple(map(int, words))
    return result


def check_quiet_tree(actual, owner, root, thread, leaf):
    require(len({owner, root, thread, leaf}) == 4 and min(owner, root, thread, leaf) > 1)
    require(actual == ({owner: (root,)}, {root: (), thread: (leaf,)}, {leaf: ()}))


def pid_namespace(pid):
    info = os.stat(f"/proc/{pid}/ns/pid")
    return info.st_dev, info.st_ino


def attest_live_pidfd(pid, fd, parent, initial, namespace):
    poller = select.poll()
    poller.register(fd, select.POLLIN)
    require(not poller.poll(0) and pid_namespace(pid) == namespace)
    return live(proc_info(pid), parent, initial)


def proc_uid_is_unprivileged(raw, uid, gid):
    require(uid > 0 and gid > 0)
    requested = (b"Uid", b"Gid", b"CapPrm", b"CapEff", b"CapAmb", b"TracerPid")
    values = {}
    for line in raw.splitlines():
        name, _, value = line.partition(b":")
        if name in requested:
            require(name not in values)
            values[name] = value.split()
    require(set(values) == set(requested))
    require(values[b"Uid"] == [str(uid).encode("ascii")] * 4)
    require(values[b"Gid"] == [str(gid).encode("ascii")] * 4)
    for key in requested[2:]:
        require(len(values[key]) == 1 and values[key][0] and set(values[key][0]) == {48})


def recv_exact(channel, deadline, label, sender=None):
    channel.settimeout(remaining(deadline))
    raw, anc, flags, _ = channel.recvmsg(_MESSAGE.size + 1, socket.CMSG_SPACE(_CRED.size))
    require(flags in (0, socket.MSG_EOR) and len(raw) == _MESSAGE.size and len(anc) == 1)
    level, kind, value = anc[0]
    require((level, kind, len(value)) == (socket.SOL_SOCKET, socket.SCM_CREDENTIALS, _CRED.size))
    actual_pid, uid, gid = _CRED.unpack(value)
    require(uid == os.getuid() and gid == os.getgid() and actual_pid > 1)
    require(sender is None or actual_pid == sender)
    marker, first, second = _MESSAGE.unpack(raw)
    require(marker == label)
    remaining(deadline)
    return actual_pid, first, second


def transmit(channel, marker, first=0, second=0):
    require(channel.send(_MESSAGE.pack(marker, first, second)) == _MESSAGE.size)


def owner_still_holds(channel, timeout):
    readable, _, _ = select.select([channel], [], [], timeout)
    if not readable:
        return True
    require(channel.recv(1) == b"")
    return False


def leaf_process(mode, channel):
    mask = {signal.SIGTERM}
    old_mask = signal.pthread_sigmask(signal.SIG_BLOCK, mask)
    require(signal.SIGTERM not in old_mask)
    channel.settimeout(0.1)
    transmit(channel, b"L")
    deadline = time.monotonic() + _FIXTURE_LEASE_SECONDS
    acknowledged = False
    while owner_still_holds(channel, min(remaining(deadline), _TICK)):
        if not acknowledged and signal.sigtimedwait(mask, 0) is not None:
            transmit(channel, b"T")
            acknowledged = True
            if mode == "GRACEFUL":
                return 0
    return 2


def command(role, mode, *descriptors):
    return [sys.executable, "-I", "-B", os.path.abspath(__file__), role, mode,
            *map(str, descriptors)]


def root_process(mode, root_channel, leaf_peer):
    require(signal.getsignal(signal.SIGTERM) == signal.SIG_DFL)
    # Keep the Popen object and the creating nonleader thread alive while quiet.
    # This process is the only holder of its end of root_channel.
    release = threading.Event()
    deadline = time.monotonic() + _FIXTURE_LEASE_SECONDS

    def create_one_leaf():
        try:
            child = subprocess.Popen(
                command("LEAF", mode, leaf_peer.fileno()), stdin=subprocess.DEVNULL,
                close_fds=True, pass_fds=(leaf_peer.fileno(),), start_new_session=True,
                env={},
            )
            leaf_peer.close()
            transmit(root_channel, b"R", threading.get_native_id(), child.pid)
            release.wait(remaining(deadline))
        except Exception:
            return

    root_channel.settimeout(0.1)
    worker = threading.Thread(target=create_one_leaf, daemon=True)
    worker.start()
    owner_still_holds(root_channel, remaining(deadline))
    release.set()
    return 2


def named_wait(pid, deadline):
    while True:
        remaining(deadline)
        waited, status = os.waitpid(pid, os.WNOHANG)
        remaining(deadline)
        if waited == pid:
            require(os.WIFEXITED(status) or os.WIFSIGNALED(status))
            return status
        require((waited, status) == (0, 0))
        time.sleep(min(remaining(deadline), _TICK))


def eof_only(stream, deadline):
    readable, _, _ = select.select([stream], [], [], remaining(deadline))
    require(readable and os.read(stream.fileno(), 1) == b"")
    remaining(deadline)


def setup_owner():
    require(sys.platform == "linux" and sys.flags.isolated and sys.flags.dont_write_bytecode)
    require(all(os.environ.get(key) == value for key, value in {
        "CI": "true", "GITHUB_ACTIONS": "true", "RUNNER_ENVIRONMENT": "github-hosted",
        "RUNNER_OS": "Linux", "RUNNER_ARCH": "X64", "GITHUB_RUN_ATTEMPT": "1",
    }.items()))
    require(hasattr(os, "pidfd_open") and hasattr(signal, "pidfd_send_signal"))
    require(signal.getsignal(signal.SIGCHLD) == signal.SIG_DFL)
    proc_uid_is_unprivileged(small_file("/proc/self/status", 8192), os.getuid(), os.getgid())
    libc = ctypes.CDLL(None, use_errno=True)
    observed = ctypes.c_int()
    require(libc.prctl(36, 1, 0, 0, 0) == 0)
    require(libc.prctl(37, ctypes.byref(observed), 0, 0, 0) == 0 and observed.value == 1)
    owner = os.getpid()
    require(children_map(owner) == {owner: ()})
    return owner, pid_namespace(owner)


def load_exact_reap_seam():
    path = Path(__file__).with_name("ac9-final-owned-echild-v02.py")
    raw = small_file(path, 1286)
    require(len(raw) == 1286 and hashlib.sha256(raw).hexdigest() == _REAP_SEAM_SHA256)
    module = {}
    exec(compile(raw, path.name, "exec"), module)
    return module["final_owned_echild"]


def finish_after_refusal(proc, deadline):
    # The control peers are already closed. No signals, broad wait or success
    # credit on this fallback. The synthetic children also have fixed leases.
    if proc is not None and proc.returncode is None and time.monotonic() < deadline:
        try:
            proc.returncode = os.waitstatus_to_exitcode(named_wait(proc.pid, deadline))
        except (OSError, Refused):
            pass


def exercise_case(mode, owner, namespace, final_reap):
    setup_deadline = time.monotonic() + _SETUP_SECONDS
    stop_deadline = None
    proc = None
    root_pidfd = leaf_pidfd = None
    require(children_map(owner) == {owner: ()})
    root_channel, root_peer = socket.socketpair(socket.AF_UNIX, socket.SOCK_SEQPACKET)
    try:
        with root_channel, root_peer:
            leaf_channel, leaf_peer = socket.socketpair(socket.AF_UNIX, socket.SOCK_SEQPACKET)
            with leaf_channel, leaf_peer:
                root_channel.setsockopt(socket.SOL_SOCKET, socket.SO_PASSCRED, 1)
                leaf_channel.setsockopt(socket.SOL_SOCKET, socket.SO_PASSCRED, 1)
                proc = subprocess.Popen(
                    command("ROOT", mode, root_peer.fileno(), leaf_peer.fileno()),
                    stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                    close_fds=True, pass_fds=(root_peer.fileno(), leaf_peer.fileno()), env={},
                )
                root_peer.close()
                leaf_peer.close()
                root = proc.pid
                _, thread, leaf = recv_exact(root_channel, setup_deadline, b"R", root)
                require(len({owner, root, thread, leaf}) == 4 and min(owner, root, thread, leaf) > 1)
                require(recv_exact(leaf_channel, setup_deadline, b"L", leaf) == (leaf, 0, 0))
                root_before = live(proc_info(root), owner)
                leaf_before = live(proc_info(leaf), root)
                require(leaf_before[2:4] == (leaf, leaf) and root_before[2] != leaf)
                root_pidfd = os.pidfd_open(root, 0)
                leaf_pidfd = os.pidfd_open(leaf, 0)
                quiet_tree = lambda: (children_map(owner), children_map(root), children_map(leaf))
                check_quiet_tree(quiet_tree(), owner, root, thread, leaf)
                attest_live_pidfd(root, root_pidfd, owner, root_before, namespace)
                attest_live_pidfd(leaf, leaf_pidfd, root, leaf_before, namespace)
                check_quiet_tree(quiet_tree(), owner, root, thread, leaf)
                readable, _, _ = select.select([root_channel, leaf_channel], [], [], 0)
                require(not readable)
                remaining(setup_deadline)

                stop_start = time.monotonic()
                stop_deadline = stop_start + _STOP_SECONDS
                signal.pidfd_send_signal(leaf_pidfd, signal.SIGTERM)
                term_sent = time.monotonic()
                require(recv_exact(leaf_channel, stop_deadline, b"T", leaf) == (leaf, 0, 0))
                attest_live_pidfd(root, root_pidfd, owner, root_before, namespace)
                remaining(stop_deadline)
                signal.pidfd_send_signal(root_pidfd, signal.SIGTERM)
                root_status = named_wait(root, stop_deadline)
                # This same foreground code is the sole waiter for the Popen child.
                proc.returncode = os.waitstatus_to_exitcode(root_status)
                require(root_status == signal.SIGTERM)

                if mode == "FORCED":
                    force_eligible_at = term_sent + _FORCED_GRACE_SECONDS
                    require(force_eligible_at < stop_deadline)
                    while time.monotonic() < force_eligible_at:
                        time.sleep(min(remaining(stop_deadline), _TICK))
                    require(children_map(owner) == {owner: (leaf,)})
                    require(children_map(leaf) == {leaf: ()})
                    attest_live_pidfd(leaf, leaf_pidfd, owner, leaf_before, namespace)
                    remaining(stop_deadline)
                    signal.pidfd_send_signal(leaf_pidfd, signal.SIGKILL)
                leaf_status = named_wait(leaf, stop_deadline)
                require(leaf_status == (signal.SIGKILL if mode == "FORCED" else 0))
                eof_only(proc.stdout, stop_deadline)
                eof_only(proc.stderr, stop_deadline)
                require(final_reap(root_reaped=True, coverage_complete=True,
                                   owner_closed_to_spawns=True, deadline=stop_deadline)
                        == "ALL_OWNED_CHILDREN_REAPED")
                remaining(stop_deadline)
                return root_status, leaf_status
    finally:
        if proc is not None:
            proc.stdout.close()
            proc.stderr.close()
        for fd in (root_pidfd, leaf_pidfd):
            if fd is not None:
                os.close(fd)
        finish_after_refusal(proc, stop_deadline if stop_deadline is not None else setup_deadline)


def main(argv):
    # Child entry points accept only inherited private descriptors. They never
    # signal another process and do not emit any public output.
    if len(argv) in (3, 4) and argv[0] in ("ROOT", "LEAF") and argv[1] in _MODES:
        try:
            if argv[0] == "ROOT" and len(argv) == 4:
                with socket.socket(fileno=int(argv[2])) as root_channel:
                    with socket.socket(fileno=int(argv[3])) as leaf_peer:
                        return root_process(argv[1], root_channel, leaf_peer)
            if argv[0] == "LEAF" and len(argv) == 3:
                with socket.socket(fileno=int(argv[2])) as channel:
                    return leaf_process(argv[1], channel)
        except Exception:
            return 2
        return 2
    if argv != ["--run-inert-pair"]:
        return 2
    try:
        owner, namespace = setup_owner()
        final_reap = load_exact_reap_seam()
        graceful = exercise_case("GRACEFUL", owner, namespace, final_reap)
        forced = exercise_case("FORCED", owner, namespace, final_reap)
        result = {"disposition": "OBSERVED",
                  "gracefulWait": {"root": graceful[0], "leaf": graceful[1]},
                  "forcedWait": {"root": forced[0], "leaf": forced[1]},
                  "acceptance": 0}
    except Exception:
        result = {"disposition": "UNAVAILABLE", "acceptance": 0}
    print(json.dumps(result, separators=(",", ":")), flush=True)
    return 0 if result["disposition"] == "OBSERVED" else 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
