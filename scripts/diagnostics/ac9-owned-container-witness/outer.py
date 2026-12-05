"""Dormant hosted-only AC9 helper. No executable authority is present in this source."""
import datetime as dt
import hashlib
import json
import os
import pathlib
import re
import selectors
import stat
import subprocess
import time

ACTIVATION = None
HOST_PIN = None
CONFIG = "sha256:89924b46ec81c1c0eb0055a7d72790b8067a16a5d0d0512e8117a01aa4a5d7ee"
WORKER_SHA = "fa673dd74af8a3022d6fa596a36d9bf47510ac0fc8d2a49b46f9609c9450daf6"
READY = b"AC9_PARENT_READY_V03\n"
REAPED = b"AC9_PARENT_REAPED_V03\n"
ID = re.compile(r"[0-9a-f]{64}")
OWNER = "kopplas.ci.ac9-owner"
MODE = "kopplas.ci.ac9-mode"
WORKER = "kopplas.ci.ac9-worker"
DOCKER = ("/usr/bin/docker", "--host=unix:///var/run/docker.sock")
ENV = {"PATH": "/usr/bin:/bin", "LC_ALL": "C"}
GRACEFUL_POST_TERM_RULES = ('TERMINAL_INSPECT_UNAVAILABLE', 'TERMINAL_WAIT_DEADLINE', 'TERMINAL_OBJECT_REFUSED', 'HELD_CGROUP_UNAVAILABLE', 'HELD_CGROUP_POPULATED', 'CONTROL_DEADLINE')
FD = os.O_RDONLY | getattr(os, "O_CLOEXEC", 0) | getattr(os, "O_NOFOLLOW", 0)
DIR = FD | getattr(os, "O_DIRECTORY", 0)


class Refused(Exception):
    pass


class NotStarted(Refused):
    pass


def may_launch(deadline):
    if now() >= deadline:
        raise NotStarted()


def need(predicate):
    if not predicate:
        raise Refused()


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def wipe(buf):
    buf[:] = b"\0" * len(buf)


def read_fd(fd, cap):
    raw = bytearray(cap + 1)
    view = memoryview(raw)
    used = 0
    try:
        with os.fdopen(os.dup(fd), "rb", buffering=0) as source:
            while used <= cap:
                n = source.readinto(view[used:])
                if not n:
                    break
                used += n
                need(used <= cap)
        return bytes(view[:used])
    finally:
        view.release()
        wipe(raw)


def read_at(parent, name, cap):
    fd = os.open(name, FD, dir_fd=parent)
    try:
        return read_fd(fd, cap)
    finally:
        os.close(fd)


def inode(fd):
    entry = os.fstat(fd)
    return entry.st_dev, entry.st_ino


def now():
    return time.monotonic()


def check_host():
    need(HOST_PIN is not None)
    tool = os.stat(DOCKER[0], follow_symlinks=False)
    endpoint = os.stat("/run/docker.sock", follow_symlinks=False)
    need(stat.S_ISREG(tool.st_mode) and stat.S_ISSOCK(endpoint.st_mode)
         and (tool.st_dev, tool.st_ino) == HOST_PIN[0]
         and (endpoint.st_dev, endpoint.st_ino) == HOST_PIN[1]
         and os.path.samefile("/var/run/docker.sock", "/run/docker.sock"))


class Capture:
    def __init__(self, argv, cap, deadline):
        self.cap = cap
        self.out, self.err = bytearray(), bytearray()
        self.select = selectors.DefaultSelector()
        self.child = None
        try:
            try:
                check_host()
            except (OSError, Refused):
                raise NotStarted() from None
            may_launch(deadline)
            self.child = subprocess.Popen(
                argv, env=ENV, cwd="/", stdin=subprocess.DEVNULL,
                stdout=subprocess.PIPE, stderr=subprocess.PIPE, close_fds=True,
            )
            for pipe, buf in ((self.child.stdout, self.out), (self.child.stderr, self.err)):
                os.set_blocking(pipe.fileno(), False)
                self.select.register(pipe, selectors.EVENT_READ, buf)
        except BaseException:
            self.close()
            raise

    def pump(self, deadline):
        need(now() < deadline)
        if not self.select.get_map():
            time.sleep(max(0, min(deadline - now(), 0.01)))
            return
        for key, _ in self.select.select(max(0, min(deadline - now(), 0.01))):
            chunk = bytearray(256)
            try:
                n = key.fileobj.readinto(chunk)
                if n is None:
                    continue
                if n == 0:
                    self.select.unregister(key.fileobj)
                else:
                    need(len(key.data) + n <= self.cap)
                    key.data.extend(memoryview(chunk)[:n])
            finally:
                wipe(chunk)

    def complete(self):
        return not self.select.get_map() and self.child.poll() is not None

    def wait(self, deadline):
        while not self.complete():
            self.pump(deadline)
        need(now() < deadline)

    def exit_code(self):
        need(self.complete())
        code = self.child.returncode
        need(type(code) is int)
        return code

    def close(self):
        if self.child is not None:
            if self.child.poll() is None:
                # The exact locally spawned client only. SIGKILL cannot be signal-proxied by Docker attach.
                self.child.kill()
                try:
                    self.child.wait(timeout=0.25)
                except subprocess.TimeoutExpired:
                    pass
            for pipe in (self.child.stdout, self.child.stderr):
                pipe.close()
        self.select.close()
        wipe(self.out)
        wipe(self.err)


def command(args, deadline, cap, decode):
    cutoff = min(deadline, now() + 1)
    capture = Capture((*DOCKER, *args), cap, cutoff)
    try:
        capture.wait(cutoff)
        need(capture.exit_code() == 0 and not capture.err)
        check_host()
        need(now() < cutoff)
        value = decode(capture.out)
        need(now() < cutoff)
        return value
    finally:
        capture.close()


def create_args(worker, owner, mode, node, uid, gid):
    need(digest(worker) == WORKER_SHA and re.fullmatch(r"\d+:1:[a-z0-9-]+:[0-9a-f]{32}", owner)
         and mode in ("graceful", "forced") and node in ("/usr/bin/node", "/usr/local/bin/node")
         and type(uid) is int and uid > 0 and type(gid) is int and gid > 0)
    return ["container", "create", "--pull=never", "--platform=linux/amd64", "--network=none",
            "--ipc=private", "--cgroupns=private", "--cap-drop=ALL", "--security-opt=no-new-privileges=true",
            "--read-only", "--log-driver=none", "--pids-limit=32", "--memory=256m", "--cpus=1",
            "--init=false", "--stop-signal=SIGTERM", "--user", f"{uid}:{gid}",
            "--label", f"{OWNER}={owner}", "--label", f"{MODE}={mode}", "--label", f"{WORKER}={WORKER_SHA}",
            "--entrypoint", node, CONFIG, "-e", worker.decode("ascii"), mode]


class Docker:
    def __init__(self, worker, owner, mode, node, uid, gid):
        self.create_args = create_args(worker, owner, mode, node, uid, gid)
        self.worker, self.owner, self.mode, self.node, self.uid, self.gid = worker, owner, mode, node, uid, gid

    def create(self, deadline):
        def decode(raw):
            value = bytes(raw).decode("ascii").removesuffix("\n")
            need(ID.fullmatch(value) is not None)
            return value
        return command(self.create_args, deadline, 128, decode)

    def inspect(self, cid, deadline):
        need(ID.fullmatch(cid) is not None)

        def decode(raw):
            [obj] = json.loads(raw)
            cfg, host, labels, state = obj["Config"], obj["HostConfig"], obj["Config"]["Labels"], obj["State"]
            need(obj["Id"] == cid and obj["Image"] == CONFIG and cfg["Image"] == CONFIG
                 and labels[OWNER] == self.owner and labels[MODE] == self.mode and labels[WORKER] == WORKER_SHA
                 and cfg["Entrypoint"] == [self.node] and cfg["Cmd"] == ["-e", self.worker.decode("ascii"), self.mode]
                 and cfg["User"] == f"{self.uid}:{self.gid}" and cfg.get("Tty") is False
                 and cfg.get("OpenStdin") is False and not cfg.get("Volumes")
                 and host["NetworkMode"] == "none" and host["PidMode"] == "" and host["IpcMode"] == "private"
                 and host["CgroupnsMode"] == "private" and host["Privileged"] is False
                 and host["ReadonlyRootfs"] is True and host["AutoRemove"] is False
                 and not host.get("Init") and host.get("CapDrop") == ["ALL"] and not host.get("CapAdd")
                 and host.get("SecurityOpt") == ["no-new-privileges=true"]
                 and host["LogConfig"]["Type"] == "none" and not obj["Mounts"]
                 and all(not host.get(k) for k in ("Binds", "Mounts", "VolumesFrom", "Devices", "DeviceRequests",
                                                   "PortBindings", "PublishAllPorts", "Tmpfs", "UTSMode", "UsernsMode"))
                 and host["RestartPolicy"]["Name"] in ("", "no"))
            return {k: state[k] for k in ("Pid", "Running", "ExitCode", "OOMKilled", "Status")}
        return command(("container", "inspect", cid), deadline, 16384, decode)

    def attach(self, cid, deadline):
        need(self.inspect(cid, deadline)["Status"] == "created")
        may_launch(deadline)
        return Capture((*DOCKER, "container", "start", "--attach", cid), 128, deadline)

    def send(self, cid, signal, deadline):
        need(signal in ("TERM", "KILL") and self.inspect(cid, deadline)["Running"] is True)
        may_launch(deadline)
        def decode(raw):
            need(bytes(raw) == cid.encode("ascii") + b"\n")
        command(("container", "kill", "--signal=" + signal, cid), deadline, 128, decode)

    def events(self, cid, since, until, deadline):
        need(ID.fullmatch(cid) is not None)

        def decode(raw):
            rows = [json.loads(line) for line in raw.splitlines()]
            order, previous = [], 0
            for row in rows:
                attrs = row["Actor"]["Attributes"]
                stamp = row["timeNano"]
                need(row["Type"] == "container" and row["Actor"]["ID"] == cid
                     and attrs[OWNER] == self.owner and attrs[MODE] == self.mode
                     and type(stamp) is int and stamp > previous)
                previous = stamp
                if row["Action"] == "kill" and attrs.get("signal") in ("15", "9"):
                    order.append("TERM" if attrs["signal"] == "15" else "KILL")
                elif row["Action"] == "die" and attrs.get("exitCode") in ("0", "137"):
                    order.append("EXIT_" + attrs["exitCode"])
                else:
                    raise Refused()
            return order
        return command(("system", "events", "--since", since, "--until", until,
                        "--filter", "type=container", "--filter", "container=" + cid,
                        "--filter", "event=kill", "--filter", "event=die", "--filter", "event=oom",
                        "--format", "{{json .}}"), deadline, 4096, decode)


def kv(raw, separator):
    lines = [line.split(separator, 1) for line in raw.splitlines() if separator in line]
    need(len({key for key, _ in lines}) == len(lines))
    return {key: value.strip() for key, value in lines}


class Kernel:
    """Hold only the proven proc root, cgroup root, exact cgroup leaf and exact proc fds."""
    def __init__(self, uid):
        self.uid, self.fds = uid, []
        try:
            self.proc = self.open("/proc")
            self.base = self.open("/sys/fs/cgroup")
            self.selfproc = self.open(str(os.getpid()), self.proc)
            mounts = read_at(self.selfproc, "mountinfo", 65536).splitlines()
            roots = [line for line in mounts if line.split(b" ")[4:5] == [b"/sys/fs/cgroup"]]
            need(len(roots) == 1 and roots[0].split(b" ")[3] == b"/" and b" - cgroup2 " in roots[0])
            self.host_ns = {ns: self.namespace(self.selfproc, ns) for ns in ("pid", "ipc", "cgroup", "net")}
        except BaseException:
            self.close()
            raise

    def open(self, name, parent=None):
        fd = os.open(name, DIR, dir_fd=parent)
        self.fds.append(fd)
        return fd

    def release(self, fd):
        self.fds.remove(fd)
        os.close(fd)

    def close(self):
        for fd in reversed(self.fds):
            os.close(fd)
        self.fds.clear()

    def namespace(self, proc, name):
        fd = self.open("ns", proc)
        try:
            # Namespace magic links are opened only by stat, in the held exact PID's ns directory.
            row = os.stat(name, dir_fd=fd, follow_symlinks=True)
            return row.st_dev, row.st_ino
        finally:
            self.release(fd)

    def process(self, fd, pid):
        def read_stat():
            b = read_at(fd, "stat", 8192)
            fields = b.rsplit(b") ", 1)[1].split()
            need(int(b.split(b" ", 1)[0]) == pid and len(fields) >= 20 and fields[0] not in (b"Z", b"X"))
            return int(fields[1]), int(fields[2]), int(fields[19])
        birth = read_stat()
        s = kv(read_at(fd, "status", 16384), b":")
        need([int(v) for v in s[b"Uid"].split()] == [self.uid] * 4 and s[b"NoNewPrivs"] == b"1"
             and all(int(s[k], 16) == 0 for k in (b"CapEff", b"CapPrm", b"CapBnd", b"CapAmb")))
        namespaces = {ns: self.namespace(fd, ns) for ns in self.host_ns}
        need(all(namespaces[ns] != self.host_ns[ns] for ns in self.host_ns))
        [group] = read_at(fd, "cgroup", 8192).splitlines()
        need(group.startswith(b"0::/") and not group.endswith(b" (deleted)"))
        path = group.removeprefix(b"0::/").decode("ascii").split("/")
        need(path and all(re.fullmatch(r"[a-zA-Z0-9._-]+", part) and part not in (".", "..") for part in path))
        need(read_stat() == birth)
        return birth, namespaces, path, [int(v) for v in s[b"NSpid"].split()]

    def admit(self, pid, cid):
        need(type(pid) is int and pid > 1)
        self.parent_pid = pid
        self.parent_fd = self.open(str(pid), self.proc)
        self.parent = self.process(self.parent_fd, pid)
        need(self.parent[3][-1] == 1 and self.parent[2][-1] in (cid, f"docker-{cid}.scope"))
        scope = self.base
        for part in self.parent[2]:
            previous = scope
            scope = self.open(part, previous)
            if previous != self.base:
                self.release(previous)
        self.group = scope
        self.group_identity = inode(scope)
        pids = [int(x) for x in read_at(scope, "cgroup.procs", 4096).split()]
        need(len(pids) == 2 and len(set(pids)) == 2 and pid in pids)
        [self.child_pid] = [x for x in pids if x != pid]
        self.child_fd = self.open(str(self.child_pid), self.proc)
        self.child = self.process(self.child_fd, self.child_pid)
        need(self.child[0][0] == pid and self.child[0][1] != self.parent[0][1]
             and self.child[1] == self.parent[1]
             and self.child[2] == self.parent[2] and self.child[3][-1] != 1)
        self.survives(pid)

    def survives(self, pid):
        need(pid == self.parent_pid and inode(self.group) == self.group_identity
             and self.process(self.parent_fd, pid) == self.parent
             and self.process(self.child_fd, self.child_pid) == self.child
             and {int(x) for x in read_at(self.group, "cgroup.procs", 4096).split()} == {pid, self.child_pid}
             and kv(read_at(self.group, "cgroup.events", 4096), b" ")[b"populated"] == b"1")

    def empty(self, mark=None):
        if inode(self.group) != self.group_identity:
            raise Refused()
        populated = kv(read_at(self.group, "cgroup.events", 4096), b" ")[b"populated"]
        if mark is not None and populated == b"1":
            mark("HELD_CGROUP_POPULATED")
        need(populated == b"0")
        return True


def utc():
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec="microseconds")


def verified_terminal(state):
    return (state["Running"] is False and type(state["Pid"]) is int and state["Pid"] == 0
            and state["Status"] == "exited" and state["OOMKilled"] is False)


def stop_readback(docker, cid, deadline, mark=None):
    while now() < deadline:
        if mark is not None:
            mark("TERMINAL_INSPECT_UNAVAILABLE")
        state = docker.inspect(cid, deadline)
        if mark is not None:
            mark(None)
        if state["Running"] is False:
            within_terminal_deadline = now() < deadline
            if mark is not None:
                mark("TERMINAL_OBJECT_REFUSED" if within_terminal_deadline else "TERMINAL_WAIT_DEADLINE")
            need(within_terminal_deadline and verified_terminal(state))
            return state
        time.sleep(0.01)
    if mark is not None:
        mark("TERMINAL_WAIT_DEADLINE")
    raise Refused()


def run_control(docker, kernel_factory, mode, expected_attach_exit):
    need(type(expected_attach_exit) is int and
         expected_attach_exit in ((0,) if mode == "graceful" else (0, 137)))
    started = now()
    since = utc()
    deadline = started + 5.0
    cid = capture = kernel = None
    original_identity = False
    ready = False
    stopped = False
    create_state = "NOT_DISPATCHED"
    term_state = kill_state = "NOT_REQUESTED"
    attach_exit = None
    attach_frames = "UNAVAILABLE"
    qualified = False
    graceful_rule = graceful_failure = None

    def mark_graceful(rule):
        nonlocal graceful_rule
        graceful_rule = rule

    try:
        create_state = "UNCERTAIN"
        try:
            cid = docker.create(deadline)
        except NotStarted:
            create_state = "NOT_DISPATCHED"
            raise
        create_state = "RETURNED_UNVERIFIED"
        need(docker.inspect(cid, deadline)["Status"] == "created")
        original_identity = True
        create_state = "OWNED"
        capture = docker.attach(cid, deadline)
        while capture.out != READY:
            need(not capture.complete() and not capture.err and READY.startswith(capture.out))
            capture.pump(min(deadline, started + 1.0))
        need(not capture.err and now() - started <= 1.0)
        state = docker.inspect(cid, deadline)
        need(state["Running"] is True)
        kernel = kernel_factory()
        kernel.admit(state["Pid"], cid)
        ready = True
        term_state = "UNCERTAIN"
        try:
            docker.send(cid, "TERM", deadline)
        except NotStarted:
            term_state = "NOT_DISPATCHED"
            raise
        term_state = "ACKNOWLEDGED"
        acknowledged = now()
        if mode == "forced":
            while now() < acknowledged + 1.0:
                need(not capture.complete() and not capture.err and capture.out == READY)
                capture.pump(min(deadline, acknowledged + 1.0 + 0.02))
            state = docker.inspect(cid, deadline)
            need(state["Running"] is True)
            kernel.survives(state["Pid"])
            observed = now()
            kill_deadline = min(deadline, observed + 0.25)
            kill_state = "UNCERTAIN"
            try:
                may_launch(kill_deadline)
                docker.send(cid, "KILL", kill_deadline)
            except NotStarted:
                kill_state = "NOT_DISPATCHED"
                raise
            kill_state = "ACKNOWLEDGED"
            result = stop_readback(docker, cid, deadline)
            need(verified_terminal(result) and kernel.empty() and now() < deadline)
        else:
            result = stop_readback(docker, cid, min(acknowledged + 1.0, deadline), mark_graceful)
            mark_graceful("TERMINAL_OBJECT_REFUSED")
            need(verified_terminal(result))
            mark_graceful("HELD_CGROUP_UNAVAILABLE")
            need(kernel.empty(mark_graceful))
            mark_graceful(None)
            within_control_deadline = now() < deadline
            if not within_control_deadline:
                mark_graceful("CONTROL_DEADLINE")
            need(within_control_deadline)
        stopped = True
        capture.wait(deadline)
        attach_exit = capture.exit_code()
        expected = 0 if mode == "graceful" else 137
        needed = READY + REAPED if mode == "graceful" else READY
        if not capture.err and capture.out == needed:
            attach_frames = "REAPED" if mode == "graceful" else "READY"
        # This is the attached Docker client, not the inspected container's native exit.
        need(attach_exit == expected_attach_exit and attach_frames != "UNAVAILABLE")
        order = ["TERM", "EXIT_0"] if mode == "graceful" else ["TERM", "KILL", "EXIT_137"]
        need(result["ExitCode"] == expected
             and docker.events(cid, since, utc(), deadline) == order and now() < deadline)
        qualified = True
    except Exception:
        graceful_failure = graceful_rule
    finally:
        if original_identity and not stopped and cid is not None:
            try:
                # The same positively authenticated ID only. This cleanup cannot qualify an inert control.
                limit = now() + 1.0
                state = docker.inspect(cid, limit)
                if state["Running"] is True:
                    docker.send(cid, "KILL", limit)
                    state = stop_readback(docker, cid, limit)
                if verified_terminal(state) and ready and kernel is not None:
                    stopped = kernel.empty() and now() < limit
            except Exception:
                pass
        if capture is not None:
            capture.close()
        if kernel is not None:
            kernel.close()
    # Do not publish IDs, times, tool messages or runtime payloads.
    row = {"readiness": "OBSERVED" if ready else "UNAVAILABLE",
            "create": create_state, "term": term_state, "forcedKill": kill_state,
            "settlement": "VERIFIED" if stopped else "UNKNOWN",
            "attachClientExit": attach_exit if attach_exit in (0, 137) else
                "OTHER" if attach_exit is not None else "UNAVAILABLE",
            "attachFrames": attach_frames,
            "state": "QUALIFIED" if qualified else "UNAVAILABLE"}
    if graceful_failure is not None:
        row["gracefulPostTermRule"] = graceful_failure
    return row


def authorize():
    # This omission is intentional until a separately reviewed exact carrier binds all fields.
    global HOST_PIN
    need(type(ACTIVATION) is dict)
    a = ACTIVATION
    fields = ("repository", "head", "ref", "run", "job", "actor", "nonce")
    need(set(a) == set(fields) | {"authority", "uid", "gid", "node", "dockerTool", "dockerEndpoint",
                                   "dockerToolSHA256", "attachExpected"})
    need(os.name == "posix" and os.uname().sysname == "Linux"
         and os.environ.get("GITHUB_ACTIONS") == "true"
         and os.environ.get("RUNNER_ENVIRONMENT") == "github-hosted"
         and os.environ.get("GITHUB_RUN_ATTEMPT") == "1"
         and os.environ.get("GITHUB_ACTOR_ID") == "53317458"
         and os.environ.get("GITHUB_TRIGGERING_ACTOR") == "rthunborg"
         and all(os.environ.get(key) == a[field] for key, field in (
             ("GITHUB_REPOSITORY", "repository"), ("GITHUB_SHA", "head"), ("GITHUB_REF", "ref"),
             ("GITHUB_RUN_ID", "run"), ("GITHUB_JOB", "job"), ("GITHUB_ACTOR", "actor")))
         and a["repository"] == "rthunborg/Kopplas" and a["actor"] == "rthunborg"
         and re.fullmatch(r"[0-9a-f]{40}", a["head"]) and ID.fullmatch(a["authority"])
         and re.fullmatch(r"[0-9a-f]{32}", a["nonce"]) and type(a["uid"]) is int and type(a["gid"]) is int
         and (os.getuid(), os.getgid()) == (a["uid"], a["gid"]))
    need(a["uid"] > 0 and a["gid"] > 0 and a["node"] in ("/usr/bin/node", "/usr/local/bin/node"))
    attach = a["attachExpected"]
    need(type(attach) is dict and set(attach) == {"graceful", "forced"}
         and type(attach["graceful"]) is int and attach["graceful"] == 0
         and type(attach["forced"]) is int and attach["forced"] in (0, 137)
         and ID.fullmatch(a["dockerToolSHA256"]))
    parent_fd = os.open(pathlib.Path(__file__).resolve().parent, DIR)
    try:
        authority = read_at(parent_fd, "reviewed-native-effect-authority.json", 4096)
        need(digest(authority) == a["authority"])
        receipt = json.loads(authority)
        need(receipt == {**{field: a[field] for field in fields},
                         "kind": "E15_AC9_INERT_OWNED_CONTAINER_ONCE",
                         "attempt": 1, "imageConfig": CONFIG, "workerSHA256": WORKER_SHA,
                         "attachExpected": attach, "dockerToolSHA256": a["dockerToolSHA256"]})
        worker = read_at(parent_fd, "worker.snapshot", 8192)
        need(digest(worker) == WORKER_SHA)
    finally:
        os.close(parent_fd)
    HOST_PIN = (tuple(a["dockerTool"]), tuple(a["dockerEndpoint"]))
    check_host()
    tool_fd = os.open(DOCKER[0], FD)
    try:
        need(inode(tool_fd) == HOST_PIN[0] and 0 < os.fstat(tool_fd).st_size <= 134217728)
        sha = hashlib.sha256()
        with os.fdopen(os.dup(tool_fd), "rb") as binary:
            for chunk in iter(lambda: binary.read(1 << 20), b""):
                sha.update(chunk)
        need(sha.hexdigest() == a["dockerToolSHA256"])
    finally:
        os.close(tool_fd)
    check_host()
    return a, worker


def main():
    a, worker = authorize()
    # The carrier must independently prove the pinned OCI chain and actual daemon/tool affinity before activation.
    def image_identity(raw):
        [row] = json.loads(raw)
        need(row["Id"] == CONFIG and row["Os"] == "linux" and row["Architecture"] == "amd64")
    command(("image", "inspect", CONFIG), now() + 1.0, 16384, image_identity)
    owner = f'{a["run"]}:1:{a["job"]}:{a["nonce"]}'
    runs = []
    for mode in ("graceful", "forced"):
        value = run_control(Docker(worker, owner, mode, a["node"], a["uid"], a["gid"]), lambda: Kernel(a["uid"]), mode, a["attachExpected"][mode])
        runs.append(value)
        if value["state"] != "QUALIFIED":
            break
    return {"controls": runs, "state": "QUALIFIED" if len(runs) == 2 and runs[-1]["state"] == "QUALIFIED" else "UNAVAILABLE"}


if __name__ == "__main__":
    try:
        result = main()
        print(json.dumps(result, separators=(",", ":")))
    except Exception:
        print('{"state":"UNAVAILABLE","reason":"PREFLIGHT_NOT_ADMITTED_OR_UNAVAILABLE"}')
        raise SystemExit(2)
