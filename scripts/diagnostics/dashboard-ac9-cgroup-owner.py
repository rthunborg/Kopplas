"""Private root owner for one original mobile AC9 list/case; no cgroup.kill write."""
import base64, ctypes, hashlib, json, os, re, select, signal, stat, subprocess, sys, time
ACTIVE = True
REF = "refs/heads/codex/diagnostic-e15-dashboard-mobile-ac9-owned-20261208"
REPOSITORY = "rthunborg/Kopplas"
PROPERTIES = ("ActiveState", "ControlGroup", "Delegate", "InvocationID", "Slice", "Transient")
CGROUP_ROOT = "/sys/fs/cgroup"
BUSCTL = "/usr/bin/busctl"
SYSTEMCTL = "/usr/bin/systemctl"
STOP_SECONDS = 3.0
QUALIFICATION = "2ce760b00376c0e1e02ba99ef393be020b01f1eb"
MAX_CAPTURE = 1048576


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
    need(len(raw) <= 128 and all(x.isdigit() for x in raw), "CGROUP_MEMBERS")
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


def unique(pairs):
    result = {}
    for key, value in pairs:
        need(key not in result, "DUPLICATE_KEY")
        result[key] = value
    return result


def read_request():
    raw = bytearray()
    deadline = time.monotonic() + 3
    while not raw.endswith(b"\n"):
        need(select.select([0], [], [], remaining(deadline))[0], "REQUEST_TIMEOUT")
        part = os.read(0, 4096)
        need(part and len(raw) + len(part) <= 262144, "REQUEST_CAP")
        raw.extend(part)
    value = json.loads(raw, object_pairs_hook=unique)
    raw[:] = b"\x00" * len(raw)
    need(set(value) == {"schemaVersion", "mode", "node", "cwd", "parentPid", "nonce", "environmentJSON", "environmentSHA256"}
         and value["schemaVersion"] == 1 and value["mode"] in ("list", "run")
         and type(value["parentPid"]) is int and value["parentPid"] == os.getppid()
         and os.stat(f"/proc/{os.getppid()}").st_uid == 0
         and re.fullmatch("[0-9a-f]{32}", value["nonce"]), "REQUEST_IDENTITY")
    encoded = value["environmentJSON"].encode()
    need(len(encoded) <= 131072 and hashlib.sha256(encoded).hexdigest() == value["environmentSHA256"], "ENVIRONMENT_BINDING")
    env = json.loads(encoded, object_pairs_hook=unique)
    need(type(env) is dict and all(type(k) is str and type(v) is str and "\0" not in k + v for k,v in env.items()), "ENVIRONMENT_SHAPE")
    value["env"] = env
    return value


def admit(request):
    need(ACTIVE and sys.platform == "linux" and os.geteuid() == 0 and sys.flags.isolated
         and sys.flags.no_site and sys.dont_write_bytecode, "INACTIVE_OR_PLATFORM")
    env = request["env"]
    expected = {"CI": "true", "GITHUB_ACTIONS": "true", "RUNNER_ENVIRONMENT": "github-hosted",
                "RUNNER_OS": "Linux", "RUNNER_ARCH": "X64", "GITHUB_RUN_ATTEMPT": "1",
                "GITHUB_REPOSITORY": REPOSITORY, "GITHUB_ACTOR": "rthunborg", "GITHUB_ACTOR_ID": "53317458",
                "GITHUB_TRIGGERING_ACTOR": "rthunborg", "GITHUB_EVENT_NAME": "push", "GITHUB_REF": REF,
                "GITHUB_JOB": "dashboard-mobile-ac9"}
    need(all(env.get(k) == v for k,v in expected.items()), "PROVIDER_IDENTITY")
    run = env.get("GITHUB_RUN_ID", "")
    need(re.fullmatch(r"[1-9][0-9]{0,19}", run), "RUN_IDENTITY")
    event = json.loads(bounded(env["GITHUB_EVENT_PATH"], 256000))
    need(event.get("created") is True and event.get("deleted") is False and event.get("forced") is False
         and event.get("before") == "0" * 40 and event.get("ref") == REF
         and event.get("after") == env.get("GITHUB_SHA")
         and re.fullmatch("[0-9a-f]{40}", env.get("GITHUB_SHA", "")), "FIRST_CREATE_EVENT")
    need(sys.version_info[:3] == (3,12,3), "PYTHON_IDENTITY")
    release = dict(line.split("=", 1) for line in bounded("/etc/os-release").decode().splitlines() if "=" in line)
    need(release.get("ID") == "ubuntu" and release.get("VERSION_ID") == '"24.04"', "RUNNER_DISTRIBUTION")
    need(os.path.realpath(request["cwd"]) == os.path.realpath(env["GITHUB_WORKSPACE"])
         and os.getcwd() == request["cwd"], "WORKSPACE_IDENTITY")
    info = os.stat(request["cwd"])
    uid, gid = info.st_uid, info.st_gid
    need(uid > 0 and gid > 0 and os.getuid() == 0 and signal.getsignal(signal.SIGCHLD) == signal.SIG_DFL,
         "RUNNER_PRIVILEGE")
    need(os.path.isabs(request["node"]) and stat.S_ISREG(os.stat(request["node"]).st_mode), "NODE_IDENTITY")
    need(hasattr(os, "pidfd_open") and hasattr(signal, "pidfd_send_signal"), "PIDFD_SUPPORT")
    setup_deadline = time.monotonic() + 15
    manager = os.path.realpath("/proc/1/exe")
    tools = {"busctl": root_owned_file(BUSCTL), "systemctl": root_owned_file(SYSTEMCTL),
             "python": root_owned_file(sys.executable), "manager": root_owned_file(manager)}
    version = native([SYSTEMCTL,"--version"], setup_deadline, operation="SYSTEMCTL_VERSION").splitlines()[0]
    need(version.startswith("systemd 255") and "systemd" in manager
         and native([BUSCTL,"--version"],setup_deadline,operation="BUSCTL_VERSION").splitlines()[0] == version
         and native([manager,"--version"],setup_deadline,operation="MANAGER_VERSION").splitlines()[0] == version,
         "MANAGER_VERSION_BINDING")
    tools["version"] = hashlib.sha256(version.encode()).hexdigest()
    need(native([BUSCTL,"--system","call","org.freedesktop.DBus","/org/freedesktop/DBus",
                 "org.freedesktop.DBus","GetConnectionUnixProcessID","s","org.freedesktop.systemd1"],
                setup_deadline,operation="SYSTEM_BUS_PEER") == "u 1", "LOCAL_SYSTEM_MANAGER")
    need(os.stat("/proc/1").st_uid == 0 and "systemd" in manager, "MANAGER_PROCESS")
    need(bounded("/proc/self/cgroup").startswith(b"0::/") and os.path.exists(CGROUP_ROOT + "/cgroup.controllers"), "UNIFIED_HIERARCHY")
    need(os.stat("/proc/self/ns/pid").st_ino == os.stat("/proc/1/ns/pid").st_ino, "HOST_PID_NAMESPACE")
    libc = ctypes.CDLL(None,use_errno=True)
    observed = ctypes.c_int()
    need(libc.prctl(36,1,0,0,0) == 0 and libc.prctl(37,ctypes.byref(observed),0,0,0) == 0
         and observed.value == 1, "EXCLUSIVE_SUBREAPER")
    need(not bounded(f"/proc/{os.getpid()}/task/{os.getpid()}/children").strip(), "EXCLUSIVE_OWNER")
    return run,uid,gid,tools,setup_deadline


def held_child(uid,gid,parent,anchor,deadline,pipe_fds,request,stdout=None,stderr=None):
    pid = os.fork()
    if pid != 0:
        while True:
            remaining(deadline)
            observed,status = os.waitpid(pid,os.WUNTRACED | os.WNOHANG)
            if observed: break
            time.sleep(min(.005,remaining(deadline)))
        need(observed == pid and os.WIFSTOPPED(status) and os.WSTOPSIG(status) == signal.SIGSTOP, "HELD_CHILD_REQUIRED")
        return pid
    try:
        null = os.open("/dev/null",os.O_RDWR | os.O_CLOEXEC)
        os.dup2(null,0)
        os.dup2(stdout if stdout is not None else null,1)
        os.dup2(stderr if stderr is not None else null,2)
        os.close(null)
        for fd in set((*pipe_fds,3)):
            if fd > 2:
                try: os.close(fd)
                except OSError: pass
        child_hardening(uid,gid,parent)
        signal.signal(signal.SIGTERM,signal.SIG_DFL)
        os.chdir(request["cwd"])
        os.kill(os.getpid(),signal.SIGSTOP)
        if anchor:
            time.sleep(800)
            os._exit(2)
        env = dict(request["env"],KOPPLAS_DASHBOARD_BOX_REPORT_MODE=request["mode"])
        reporter = os.path.join(request["cwd"],"scripts/diagnostics/dashboard-box-closed-reporter.mjs")
        args = [request["node"],os.path.join(request["cwd"],"node_modules/@playwright/test/cli.js"),
                "test","--config","tests/e2e/dashboard/playwright.ci.config.ts","--project=chromium",
                "--workers=1","--retries=0","--repeat-each=1","--trace=off","--reporter=" + reporter,"--grep",
                r"(?:^| )\[P1\] 19\.1-E2E-010 mobile live full-width row fits \[AC9\]$",
                r"(?:^|/)tests/e2e/dashboard/dashboard-pipeline\.e2e\.spec\.ts$"]
        if request["mode"] == "list": args.append("--list")
        os.execve(request["node"],args,env)
    except BaseException:
        os._exit(2)


def signal_private(payload,identity,payload_procs,cgroup,uid,sig,deadline):
    same_directory(payload,identity)
    type_fd = interface(payload,"cgroup.type")
    try:
        need(read_fd(type_fd).strip() == b"domain", "PRIVATE_DOMAIN")
    finally:
        os.close(type_fd)
    for pid in members(payload_procs):
        remaining(deadline)
        need(pid != os.getpid(), "OWNER_OUTSIDE")
        try:
            fd = os.pidfd_open(pid)
        except ProcessLookupError:
            continue
        try:
            before = proc(pid)
            need(membership(pid) == "0::" + cgroup + "/payload"
                 and os.stat(f"/proc/{pid}").st_uid == uid and proc(pid)[4] == before[4], "SIGNAL_OWNERSHIP")
            if not select.select([fd],[],[],0)[0]: signal.pidfd_send_signal(fd,sig)
        except ProcessLookupError:
            pass
        finally:
            os.close(fd)




def application(request):
    run, uid, gid, tools, setup_deadline = admit(request)
    parent = os.getpid()
    unit = f"ac9-app-{run}-1-{os.urandom(4).hex()}.scope"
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
        anchor = held_child(uid, gid, parent, True, setup_deadline, pipe_fds, request)
        children.append(anchor)
        pilot = held_child(uid, gid, parent, False, setup_deadline, pipe_fds, request,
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
        fds.extend((payload_procs, kind, events))
        need(read_fd(kind).strip() == b"domain" and members(payload_procs) == {pilot}
             and members(scope_procs) == {anchor} and membership(pilot) == "0::" + cgroup + "/payload"
             and membership(parent) != "0::" + cgroup + "/payload", "PRIVATE_CHILD")
        need(proc(pilot) == birth[pilot] and proc(anchor) == birth[anchor], "HELD_BIRTH_BRACKET")
        phase = "APPLICATION"
        # Only the unprivileged application owns these two write endpoints now.
        for fd in (output_read,error_read): os.set_blocking(fd,False)
        signal.pidfd_send_signal(pidfds[anchor],signal.SIGCONT)
        signal.pidfd_send_signal(pidfds[pilot],signal.SIGCONT)
        budget = time.monotonic() + (60 if request["mode"] == "list" else 720)
        raw = bytearray()
        counts = {output_read:0,error_read:0}
        eof = set()
        root_status = None
        state = None
        native_observed = False
        killed = False
        reaps = 0
        while True:
            now = time.monotonic()
            if not native_observed:
                observed,status = os.waitpid(pilot,os.WNOHANG)
                if observed:
                    need(observed == pilot and (os.WIFEXITED(status) or os.WIFSIGNALED(status)), "NATIVE_STATUS")
                    root_status = os.waitstatus_to_exitcode(status)
                    native_observed = True
                    children.remove(pilot)
                    if stop_start is None: stop_start = now
            if state is None and not native_observed and now >= budget:
                state = "TIMED_OUT"
                stop_start = now
            # A bounded parent stop message is only an additional conservative abort.
            if select.select([0],[],[],0)[0]:
                control = os.read(0,32)
                need(control in (b"",b"TIMED_OUT\n",b"OVERFLOW\n",b"IO_REFUSED\n"), "PARENT_CONTROL")
                if state is None:
                    state = control.strip().decode() if control else "IO_REFUSED"
                    if stop_start is None: stop_start = now
            if stop_start is not None:
                deadline = stop_start + STOP_SECONDS
                remaining(deadline)
                if populated(events):
                    signal_private(payload,identity,payload_procs,cgroup,uid,
                                   signal.SIGKILL if killed else signal.SIGTERM,deadline)
                if now >= stop_start + .3: killed = True
            readers = [fd for fd in counts if fd not in eof]
            ready = select.select(readers,[],[],.005)[0] if readers else []
            if not readers: time.sleep(.005)
            for fd in ready:
                try: data = os.read(fd,65536)
                except BlockingIOError: continue
                if not data:
                    eof.add(fd)
                    continue
                counts[fd] += len(data)
                if counts[fd] > MAX_CAPTURE:
                    if state is None:
                        state = "OVERFLOW"
                        if stop_start is None: stop_start = time.monotonic()
                    raw.clear()
                elif fd == output_read and state is None:
                    raw.extend(data)
            if native_observed and not populated(events) and not members(payload_procs):
                # Empty kernel membership alone is not the native/EOF/ECHILD proof.
                if len(eof) != 2: continue
                same_directory(payload,identity)
                remaining(deadline)
                signal.pidfd_send_signal(pidfds[anchor],signal.SIGTERM)
                need(wait_named(anchor,deadline) == -signal.SIGTERM, "ANCHOR_NATIVE_STATUS")
                children.remove(anchor)
                while True:
                    remaining(deadline)
                    try: observed,status = os.waitpid(-1,os.WNOHANG | 0x40000000)
                    except ChildProcessError: break
                    need(observed != 0 and reaps < 128 and (os.WIFEXITED(status) or os.WIFSIGNALED(status)), "ALL_CHILDREN_REAPED")
                    reaps += 1
                settled = time.monotonic()
                need(settled < deadline, "DEADLINE")
                encoded = base64.b64encode(raw).decode() if state is None else ""
                raw[:] = b"\x00" * len(raw)
                raw.clear()
                return {"state":state or "SETTLED","native":root_status,"stdoutBase64":encoded,
                        "mode":request["mode"],"nonce":request["nonce"],"supplierPid":parent,
                        "environmentSHA256":request["environmentSHA256"],"qualification":QUALIFICATION,
                        "privateChildEmpty":True,"allOwnedChildrenReaped":True,"pipeEofs":2,
                        "elapsedMs":int((settled-stop_start)*1000),"kernelKillWrites":0,"descendantReaps":reaps,
                        "scopeBindingSHA256":hashlib.sha256((unit+values["InvocationID"]+str(identity)).encode()).hexdigest()}
    except Exception as error:
        return {"state":"UNSETTLED","reason":closed_reason(error),"native":None,
                "stdoutBase64":"","mode":request["mode"],"nonce":request["nonce"],"supplierPid":parent,
                "environmentSHA256":request["environmentSHA256"],"qualification":QUALIFICATION,
                "privateChildEmpty":False,"allOwnedChildrenReaped":False,"pipeEofs":0,
                "elapsedMs":None,"kernelKillWrites":0,"descendantReaps":None,"scopeBindingSHA256":None}
    finally:
        # This is scoped fallback containment only, never a successful measured stop.
        # Revalidate the manager's exact InvocationID before requesting stop.
        if children:
            try:
                fallback = time.monotonic() + 1
                current = native([SYSTEMCTL,"show",unit,"--property=InvocationID","--value"],fallback,operation="FALLBACK_IDENTITY")
                if 'values' in locals() and current == values["InvocationID"]:
                    native([SYSTEMCTL,"--no-block","stop",unit],fallback,operation="FALLBACK_STOP")
            except Exception:
                pass
        # Still-stopped setup failures have fixed birth/pidfd bindings. Resume only
        # after an exact pidfd SIGKILL; no process-group or name/port operation.
        for pid in children:
            try:
                fd = pidfds.get(pid)
                if fd is not None and not select.select([fd],[],[],0)[0]:
                    signal.pidfd_send_signal(fd,signal.SIGKILL)
                    signal.pidfd_send_signal(fd,signal.SIGCONT)
            except OSError:
                pass
        for fd in (output_read,output_write,error_read,error_write,*fds,*pidfds.values()):
            if fd is not None:
                try: os.close(fd)
                except OSError: pass


def main():
    result = None
    try:
        request = read_request()
        result = application(request)
        encoded = json.dumps(result,separators=(",",":")).encode() + b"\n"
        need(len(encoded) <= 1500000, "PRIVATE_RESULT_CAP")
        # fd3 belongs to root Node, is closed before the uid-dropped app executes,
        # and is never copied into logs, an artifact, or the public notice.
        view = memoryview(encoded)
        while view:
            count = os.write(3,view)
            need(count > 0,"PRIVATE_RESULT_WRITE")
            view = view[count:]
        return 0 if result["state"] != "UNSETTLED" else 1
    except BaseException:
        return 1
    finally:
        try: os.close(3)
        except OSError: pass


if __name__ == "__main__":
    sys.exit(main())
