/** Exact create-only COMP003 AC8 checkpoint; no effects on module import. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import { closeSync, constants, fsyncSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { lstat, mkdir, mkdtemp, open, readlink, realpath, rm, stat, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
const requireHere = createRequire(import.meta.url);

const STAGE_PY = "# Run only under the fixed staged-image workflow. Standard input is its Docker cp tar.\nimport hashlib\nimport json\nimport os\nfrom pathlib import Path, PurePosixPath\nimport stat\nimport sys\nimport tarfile\n\nENTRY_LIMIT = 40000\nFILE_LIMIT = 768 * 1024 * 1024\nTOTAL_LIMIT = 4 * 1024 * 1024 * 1024\nCHUNK = 64 * 1024\n\n\ndef clean(value, root_dot=False):\n    if root_dot and value == \".\":\n        return None\n    if value.startswith(\"./\"):\n        value = value[2:]\n    if not value or len(value) > 1024 or any(ord(char) < 32 or ord(char) > 126 or char == \"\\\\\" for char in value):\n        raise ValueError(\"ARCHIVE_PATH\")\n    if any(part in (\"\", \".\", \"..\") or len(part) > 255 for part in value.split(\"/\")):\n        raise ValueError(\"ARCHIVE_PATH\")\n    return value\n\n\ndef safe_relative_target(name, target):\n    if not target or target.startswith(\"/\") or len(target) > 1024 or any(ord(c) < 32 or ord(c) > 126 or c == \"\\\\\" for c in target):\n        raise ValueError(\"ARCHIVE_LINK\")\n    parts = list(PurePosixPath(name).parent.parts)\n    for part in target.split(\"/\"):\n        if part in (\"\", \".\"):\n            continue\n        if part == \"..\":\n            if not parts:\n                raise ValueError(\"ARCHIVE_LINK\")\n            parts.pop()\n        else:\n            parts.append(part)\n    if not parts:\n        raise ValueError(\"ARCHIVE_LINK\")\n\n\ndef copy_file(source, dest, length, mode, creating=True):\n    digest = hashlib.sha256()\n    remaining = length\n    descriptor = None\n    try:\n        if creating:\n            descriptor = os.open(dest, os.O_CREAT | os.O_EXCL | os.O_WRONLY | os.O_NOFOLLOW, 0o600)\n        while remaining:\n            block = source.read(min(CHUNK, remaining))\n            if not block:\n                raise ValueError(\"ARCHIVE_SHORT\")\n            if descriptor is not None:\n                view = memoryview(block)\n                while view:\n                    view = view[os.write(descriptor, view):]\n            digest.update(block)\n            remaining -= len(block)\n        if source.read(1):\n            raise ValueError(\"ARCHIVE_LONG\")\n        if descriptor is not None:\n            os.fchmod(descriptor, mode)\n    finally:\n        if descriptor is not None:\n            os.close(descriptor)\n    return digest.hexdigest()\n\n\ndef extract(input_stream, stage, receipt_path):\n    if stage.is_symlink() or stage.resolve(strict=True) != stage or not stage.is_dir() or any(stage.iterdir()):\n        raise ValueError(\"ARCHIVE_STAGE\")\n    entries, pending_links = {}, []\n    explicit_root = False\n    total = 0\n    with tarfile.open(fileobj=input_stream, mode=\"r|*\") as archive:\n        for member in archive:\n            name = clean(member.name, root_dot=True)\n            if name is None:\n                if explicit_root or not member.isdir():\n                    raise ValueError(\"ARCHIVE_ROOT\")\n                explicit_root = True\n                continue\n            if len(entries) >= ENTRY_LIMIT or name in entries or member.mode & ~0o777 or member.issparse():\n                raise ValueError(\"ARCHIVE_SHAPE\")\n            if not (member.isdir() or member.isfile() or member.issym()):\n                raise ValueError(\"ARCHIVE_TYPE\")\n            out = stage / name\n            mode = member.mode & 0o777\n            # Directory parents can be implicit during extraction, but every\n            # directory must have an exact archive record at verification.\n            if not member.issym():\n                out.parent.mkdir(parents=True, exist_ok=True, mode=0o700)\n            if member.isdir():\n                out.mkdir(exist_ok=True, mode=0o700)\n                entries[name] = [\"DIR\", mode]\n            elif member.issym():\n                if member.size != 0:\n                    raise ValueError(\"ARCHIVE_LINK\")\n                safe_relative_target(name, member.linkname)\n                pending_links.append((name, member.linkname))\n                entries[name] = [\"LINK\", mode, member.linkname]\n            else:\n                total += member.size\n                if member.size < 0 or member.size > FILE_LIMIT or total > TOTAL_LIMIT:\n                    raise ValueError(\"ARCHIVE_SIZE\")\n                with archive.extractfile(member) as source:\n                    digest = copy_file(source, out, member.size, mode)\n                entries[name] = [\"FILE\", mode, member.size, digest]\n    if not entries:\n        raise ValueError(\"ARCHIVE_EMPTY\")\n    for name in sorted(entries):\n        parent = PurePosixPath(name).parent\n        if parent.parts and entries.get(str(parent), [None])[0] != \"DIR\":\n            raise ValueError(\"ARCHIVE_PARENT\")\n    for name, target in pending_links:\n        link = stage / name\n        if link.exists() or link.is_symlink():\n            raise ValueError(\"ARCHIVE_LINK\")\n        link.symlink_to(target)\n    for name, _ in pending_links:\n        resolved = (stage / name).resolve(strict=True)\n        if resolved == stage or not resolved.is_relative_to(stage) or str(resolved.relative_to(stage)) not in entries:\n            raise ValueError(\"ARCHIVE_LINK\")\n    for name, value in entries.items():\n        if value[0] == \"DIR\":\n            os.chmod(stage / name, value[1], follow_symlinks=False)\n\n    actual = {}\n    for location, directories, files in os.walk(stage, followlinks=False):\n        for name in directories + files:\n            full = Path(location) / name\n            key = str(full.relative_to(stage))\n            info = full.lstat()\n            mode = stat.S_IMODE(info.st_mode)\n            if stat.S_ISLNK(info.st_mode):\n                actual[key] = [\"LINK\", mode, os.readlink(full)]\n            elif stat.S_ISDIR(info.st_mode):\n                actual[key] = [\"DIR\", mode]\n            elif stat.S_ISREG(info.st_mode):\n                descriptor = os.open(full, os.O_RDONLY | os.O_NOFOLLOW)\n                with os.fdopen(descriptor, \"rb\") as source:\n                    actual[key] = [\"FILE\", mode, info.st_size, copy_file(source, full, info.st_size, mode, False)]\n            else:\n                raise ValueError(\"ARCHIVE_ON_DISK\")\n    if actual != entries:\n        raise ValueError(\"ARCHIVE_ON_DISK\")\n    with receipt_path.open(\"x\", encoding=\"utf-8\") as file:\n        json.dump({\"version\": 1, \"entries\": actual}, file, ensure_ascii=True, separators=(\",\", \":\"), sort_keys=True)\n\n\nif __name__ == \"__main__\":\n    try:\n        if len(sys.argv) != 3:\n            raise ValueError(\"ARCHIVE_ARGV\")\n        extract(sys.stdin.buffer, Path(sys.argv[1]), Path(sys.argv[2]))\n    except Exception:\n        sys.exit(1)\n";

const SUPERVISOR_PY = "# Native-only hosted Linux session/subreaper supervisor. No PID/name/port/global inventory.\nimport ctypes\nimport errno\nimport json\nimport os\nimport selectors\nimport signal\nimport subprocess\nimport sys\nimport time\n\nINTERRUPTED = False\n\ndef interrupt(_signal, _frame):\n    global INTERRUPTED\n    INTERRUPTED = True\n\nCAP = 8 * 1024 * 1024\nNATIVE_TIMEOUT = 840\n\ndef hosted(env, platform):\n    return (platform == \"linux\" and env.get(\"CI\") == \"true\" and env.get(\"GITHUB_ACTIONS\") == \"true\"\n            and env.get(\"RUNNER_ENVIRONMENT\") == \"github-hosted\"\n            and env.get(\"GITHUB_JOB\") == \"comp003-checkpoint\" and env.get(\"GITHUB_RUN_ATTEMPT\") == \"1\"\n            and env.get(\"GITHUB_REF\") == \"refs/heads/codex/diagnostic-e15-comp003-booking-editor-20261205\")\n\ndef parse_stat(raw):\n    tail = raw[raw.rfind(\")\") + 2:].split()\n    if len(tail) < 20:\n        raise ValueError(\"STAT_UNAVAILABLE\")\n    return {\"state\": tail[0], \"parent\": int(tail[1]), \"group\": int(tail[2]), \"session\": int(tail[3]), \"birth\": int(tail[19])}\n\nclass Kernel:\n    def __init__(self):\n        self.pid = os.getpid()\n    def prepare(self):\n        if not hosted(os.environ, sys.platform) or not hasattr(os, \"pidfd_open\") or not hasattr(signal, \"pidfd_send_signal\"):\n            raise RuntimeError(\"CAPABILITY_UNAVAILABLE\")\n        libc = ctypes.CDLL(None, use_errno=True)\n        value = ctypes.c_int()\n        if libc.prctl(36, 1, 0, 0, 0) != 0 or libc.prctl(37, ctypes.byref(value), 0, 0, 0) != 0 or value.value != 1:\n            raise RuntimeError(\"SUBREAPER_UNAVAILABLE\")\n        if self.children(self.pid):\n            raise RuntimeError(\"INITIAL_CHILDREN_UNAVAILABLE\")\n    def children(self, pid):\n        with open(f\"/proc/{pid}/task/{pid}/children\", \"r\", encoding=\"ascii\") as stream:\n            raw = stream.read(8193)\n        if len(raw) > 8192:\n            raise RuntimeError(\"CHILD_LIST_BOUND\")\n        return [int(x) for x in raw.split()]\n    def info(self, pid):\n        with open(f\"/proc/{pid}/stat\", \"r\", encoding=\"utf-8\", errors=\"replace\") as stream:\n            raw = stream.read(8193)\n        if len(raw) > 8192:\n            raise RuntimeError(\"STAT_BOUND\")\n        return parse_stat(raw)\n    def open(self, pid):\n        return os.pidfd_open(pid, 0)\n    def send(self, fd, sig):\n        signal.pidfd_send_signal(fd, sig, None, 0)\n    def close(self, fd):\n        os.close(fd)\n    def reap(self, pid):\n        os.waitpid(pid, os.WNOHANG)\n\nclass OwnedScope:\n    def __init__(self, kernel, root):\n        self.kernel, self.root = kernel, root\n        self.records, self.groups = {}, set()\n        self.coverage = True\n    def scan(self):\n        queue, seen = [self.kernel.pid], set()\n        while queue:\n            parent = queue.pop()\n            if parent in seen:\n                continue\n            seen.add(parent)\n            if len(seen) > 129:\n                self.coverage = False\n                return\n            try:\n                children = self.kernel.children(parent)\n            except (FileNotFoundError, ProcessLookupError):\n                continue\n            except Exception:\n                self.coverage = False\n                continue\n            for pid in children:\n                try:\n                    info = self.kernel.info(pid)\n                    if info[\"parent\"] != parent:\n                        continue  # Reparent race is rescanned from the subreaper root.\n                    identity = (pid, info[\"birth\"])\n                    if identity not in self.records:\n                        if len(self.records) >= 128:\n                            self.coverage = False\n                            return\n                        fd = self.kernel.open(pid)\n                        try:\n                            again = self.kernel.info(pid)\n                        except Exception:\n                            self.kernel.close(fd)\n                            raise\n                        if again[\"birth\"] != info[\"birth\"] or again[\"parent\"] != parent:\n                            self.kernel.close(fd)\n                            continue\n                        self.records[identity] = fd\n                    self.groups.add((info[\"session\"], info[\"group\"]))\n                    queue.append(pid)\n                except (FileNotFoundError, ProcessLookupError):\n                    continue\n                except Exception:\n                    self.coverage = False\n    def signal_owned(self, sig):\n        sent = False\n        for (pid, birth), fd in list(self.records.items()):\n            try:\n                info = self.kernel.info(pid)\n                if info[\"birth\"] == birth and info[\"state\"] != \"Z\":\n                    self.kernel.send(fd, sig)  # pidfd, not a racy PID or unowned process-group number.\n                    sent = True\n            except (FileNotFoundError, ProcessLookupError):\n                pass\n            except OSError as error:\n                if error.errno != errno.ESRCH:\n                    self.coverage = False\n            except Exception:\n                self.coverage = False\n        return sent\n    def reap_adopted(self):\n        try:\n            for pid in self.kernel.children(self.kernel.pid):\n                if pid != self.root:\n                    try:\n                        self.kernel.reap(pid)\n                    except (ChildProcessError, ProcessLookupError):\n                        pass\n        except Exception:\n            self.coverage = False\n    def empty(self):\n        try:\n            return self.coverage and not self.kernel.children(self.kernel.pid)\n        except Exception:\n            self.coverage = False\n            return False\n    def close(self):\n        closed = True\n        for fd in self.records.values():\n            try:\n                self.kernel.close(fd)\n            except Exception:\n                self.coverage = False\n                closed = False\n        return closed\n\nSTAGE_WORDS = (\n    \"before-marked-setup\", \"login-open\", \"login-ready\", \"login-submit\", \"login-destination\", \"create-page\",\n    \"create-open\", \"create-input\", \"create-context-ready\", \"create-submit\", \"editor-destination\", \"editor-visible\", \"outside-setup\",\n)\nSAFE_LINES = tuple((\"E35_8_STAGE \" + name + \" FAIL\").encode(\"ascii\") for name in STAGE_WORDS)\nSAFE_LINES += tuple(json.dumps({\"event\": \"calendar_feed.response\", \"status\": status}, separators=(\",\", \":\")).encode(\"ascii\") for status in (200, 404, 429, 503))\n\nclass Pipes:\n    def __init__(self, child):\n        self.selector = selectors.DefaultSelector()\n        self.streams = [child.stdout, child.stderr]\n        self.counts, self.overflow, self.eof = [0, 0], [False, False], [False, False]\n        self.markers, self.partial = [b\"\", b\"\"], [False, False]\n        self.emitted = 0\n        for index, stream in enumerate(self.streams):\n            os.set_blocking(stream.fileno(), False)\n            self.selector.register(stream, selectors.EVENT_READ, index)\n    def pump(self, wait):\n        if not self.selector.get_map():\n            time.sleep(wait)\n            return\n        for key, _ in self.selector.select(wait):\n            index = key.data\n            amount = 65536 if self.overflow[index] else max(1, min(65536, CAP - self.counts[index] + 1))\n            try:\n                chunk = os.read(key.fileobj.fileno(), amount)\n            except BlockingIOError:\n                continue\n            if not chunk:\n                self.selector.unregister(key.fileobj)\n                key.fileobj.close()\n                self.eof[index] = True\n            else:\n                if self.counts[index] + len(chunk) > CAP:\n                    self.overflow[index] = True\n                self.counts[index] = min(CAP, self.counts[index] + len(chunk))\n                for offset, line in enumerate(chunk.split(b\"\\n\")):\n                    if offset:\n                        if not self.partial[index] and self.markers[index].rstrip(b\"\\r\") in SAFE_LINES and self.emitted < 32:\n                            stream = sys.stdout if index == 0 else sys.stderr\n                            stream.write(self.markers[index].rstrip(b\"\\r\").decode(\"ascii\") + \"\\n\")\n                            stream.flush()\n                            self.emitted += 1\n                        self.markers[index], self.partial[index] = b\"\", False\n                    if not self.partial[index]:\n                        if len(line) + len(self.markers[index]) <= 128:\n                            self.markers[index] += line\n                        else:\n                            self.markers[index], self.partial[index] = b\"\", True\n    def drained(self):\n        return all(self.eof)\n    def close(self):\n        closed = True\n        for stream in self.streams:\n            try:\n                stream.close()\n            except Exception:\n                closed = False\n        try:\n            self.selector.close()\n        except Exception:\n            closed = False\n        return closed\n\ndef supervise(kernel, launch, pipes_factory=Pipes, clock=time.monotonic):\n    receipt = {\"schemaVersion\": 1, \"mechanism\": \"LINUX_SESSION_SUBREAPER_PIDFD_V1\", \"subreaperEnabled\": False,\n               \"nativeLaunched\": False, \"ownSessionVerified\": False, \"rootReaped\": False,\n               \"nativeExitCode\": None, \"nativeSignal\": None, \"nativeTimedOut\": False,\n               \"stdoutOverflow\": False, \"stderrOverflow\": False, \"stdoutBytes\": 0, \"stderrBytes\": 0,\n               \"terminationRequested\": False, \"killEscalated\": False, \"residualAtNativeExit\": False,\n               \"ownedGroupsObserved\": 0, \"birthIdentitiesObserved\": 0, \"coverageComplete\": False,\n               \"ownedDescendantsSettled\": False, \"pipesDrained\": False, \"handlesClosed\": False,\n               \"failure\": \"NONE\"}\n    child = pipes = scope = None\n    try:\n        kernel.prepare()\n        receipt[\"subreaperEnabled\"] = True\n        start = clock()\n        child = launch()\n        receipt[\"nativeLaunched\"] = True\n        scope = OwnedScope(kernel, child.pid)\n        pipes = pipes_factory(child)\n        first = kernel.info(child.pid)\n        receipt[\"ownSessionVerified\"] = first[\"session\"] == child.pid and first[\"group\"] == child.pid\n        if not receipt[\"ownSessionVerified\"]:\n            raise RuntimeError(\"CONTAINMENT_UNAVAILABLE\")\n        while True:\n            scope.scan()\n            scope.reap_adopted()\n            status = child.poll()\n            if clock() - start >= NATIVE_TIMEOUT:\n                receipt[\"nativeTimedOut\"] = True\n                receipt[\"failure\"] = \"TIMEOUT\"\n                break\n            if status is not None:\n                receipt[\"residualAtNativeExit\"] = not scope.empty()\n                break\n            if INTERRUPTED:\n                receipt[\"failure\"] = \"SUPERVISOR_INTERRUPTED\"\n                break\n            if not scope.coverage:\n                receipt[\"failure\"] = \"CONTAINMENT_UNAVAILABLE\"\n                break\n            if any(pipes.overflow):\n                receipt[\"failure\"] = \"STDIO_LIMIT\"\n                break\n            if clock() - start >= NATIVE_TIMEOUT:\n                receipt[\"nativeTimedOut\"] = True\n                receipt[\"failure\"] = \"TIMEOUT\"\n                break\n            pipes.pump(min(0.02, max(0, NATIVE_TIMEOUT - (clock() - start))))\n    except Exception:\n        receipt[\"failure\"] = \"CONTAINMENT_UNAVAILABLE\" if child else \"CAPABILITY_OR_SPAWN_UNAVAILABLE\"\n    finally:\n        if child is not None:\n            if scope is None:\n                scope = OwnedScope(kernel, child.pid)\n            end, quiet = clock() + 6, 0\n            term_end = end - 4\n            while clock() < end:\n                scope.scan()\n                scope.reap_adopted()\n                status = child.poll()\n                if clock() < term_end:\n                    receipt[\"terminationRequested\"] = scope.signal_owned(signal.SIGTERM) or receipt[\"terminationRequested\"]\n                else:\n                    receipt[\"killEscalated\"] = scope.signal_owned(signal.SIGKILL) or receipt[\"killEscalated\"]\n                if pipes is not None:\n                    try:\n                        pipes.pump(0.02)\n                    except Exception:\n                        receipt[\"failure\"] = \"DRAIN_UNAVAILABLE\"\n                else:\n                    time.sleep(0.02)\n                if status is not None and scope.empty() and pipes is not None and pipes.drained():\n                    quiet += 1\n                    if quiet >= 2:\n                        break\n                else:\n                    quiet = 0\n            status = child.poll()\n            receipt[\"rootReaped\"] = status is not None\n            receipt[\"nativeExitCode\"] = status if status is not None and status >= 0 else None\n            receipt[\"nativeSignal\"] = (\"SIGTERM\" if status == -15 else \"SIGKILL\" if status == -9 else \"OTHER\") if status is not None and status < 0 else None\n            receipt[\"ownedDescendantsSettled\"] = receipt[\"rootReaped\"] and scope.empty()\n            receipt[\"ownedGroupsObserved\"] = len(scope.groups)\n            receipt[\"birthIdentitiesObserved\"] = len(scope.records)\n            if pipes is not None:\n                receipt[\"stdoutBytes\"], receipt[\"stderrBytes\"] = pipes.counts\n                receipt[\"stdoutOverflow\"], receipt[\"stderrOverflow\"] = pipes.overflow\n                receipt[\"pipesDrained\"] = pipes.drained()\n                pipes_closed = pipes.close()\n            else:\n                pipes_closed = True\n                for stream in [child.stdout, child.stderr]:\n                    try:\n                        stream.close()\n                    except Exception:\n                        pipes_closed = False\n            scope_closed = scope.close()\n            receipt[\"coverageComplete\"] = scope.coverage\n            receipt[\"handlesClosed\"] = pipes_closed and scope_closed\n        if receipt[\"nativeTimedOut\"]:\n            receipt[\"failure\"] = \"TIMEOUT\"\n        elif receipt[\"stdoutOverflow\"] or receipt[\"stderrOverflow\"]:\n            receipt[\"failure\"] = \"STDIO_LIMIT\"\n        elif INTERRUPTED:\n            receipt[\"failure\"] = \"SUPERVISOR_INTERRUPTED\"\n        elif receipt[\"failure\"] == \"NONE\":\n            if not receipt[\"ownedDescendantsSettled\"]:\n                receipt[\"failure\"] = \"DESCENDANTS_UNSETTLED\"\n            elif not receipt[\"pipesDrained\"]:\n                receipt[\"failure\"] = \"DRAIN_UNAVAILABLE\"\n            elif not receipt[\"handlesClosed\"]:\n                receipt[\"failure\"] = \"HANDLE_CLOSURE_UNAVAILABLE\"\n            elif receipt[\"nativeExitCode\"] != 0:\n                receipt[\"failure\"] = \"ROOT_NONZERO\"\n    return receipt\n\ndef main():\n    env = os.environ\n    if len(sys.argv) != 1 or not hosted(env, sys.platform):\n        return 1\n    folder, temp = env.get(\"COMP003_OUTPUT_SCOPE\"), env.get(\"RUNNER_TEMP\")\n    if not folder or not temp or os.path.realpath(folder) != folder or os.path.dirname(folder) != os.path.join(temp,\"epic15-comp003-\"+env.get(\"GITHUB_RUN_ID\", \"\")+\"-1-comp003-checkpoint\") or not os.path.basename(folder).startswith(\"comp003-private-\"):\n        return 1\n    run_owner = env.get(\"GITHUB_RUN_ID\", \"\") + \":1:comp003-checkpoint\"\n    if env.get(\"CALENDAR_FEED_CI_DISPOSABLE_STACK\") != run_owner or not env.get(\"GITHUB_RUN_ID\", \"\").isdigit():\n        return 1\n    command = [\"pnpm\", \"exec\", \"playwright\", \"test\", \"tests/e2e/scheduling-views.atdd.e2e.spec.ts\",\n               \"--project=chromium\", \"--grep\", \"15[.]1-COMP-003 AC8 360x640 connected agenda/summary and failed save retry preserve unsent input\", \"--retries=1\", \"--workers=1\",\n               \"--config\", os.path.join(folder, \"comp003.config.ts\")]\n    def launch():\n        kernel = Kernel()\n        with open(os.path.join(folder, \"supervisor-owner.json\"), \"x\", encoding=\"ascii\") as output:\n            json.dump({\"pid\": kernel.pid, \"birth\": kernel.info(kernel.pid)[\"birth\"], \"runOwner\": run_owner}, output, separators=(\",\", \":\"))\n        return subprocess.Popen(command, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE,\n                                start_new_session=True, close_fds=True, bufsize=0)\n    signal.signal(signal.SIGTERM, interrupt)\n    signal.signal(signal.SIGINT, interrupt)\n    receipt = supervise(Kernel(), launch)\n    with open(os.path.join(folder, \"supervision.json\"), \"x\", encoding=\"ascii\") as output:\n        json.dump(receipt, output, separators=(\",\", \":\"))\n    return 0 if receipt[\"failure\"] == \"NONE\" else 1\n\nif __name__ == \"__main__\":\n    try:\n        sys.exit(main())\n    except Exception:\n        sys.exit(1)\n";


const BASE = "a86b3dc12b93af4f390a20ac2be9bb84e6bc4c33";
export const REF = "refs/heads/codex/diagnostic-e15-comp003-booking-editor-20261205";
const IMAGE_REPO = "mcr.microsoft.com/playwright";
const IMAGE = IMAGE_REPO + ":v1.61.1-noble@sha256:5b8f294aff9041b7191c34a4bab3ac270157a28774d4b0660e9743297b697e48";
const INDEX_DIGEST = IMAGE.split("@")[1];
const CORE_PIN = "6be5c2ea035554e9b184b1dbc7aa5e7f1fb428dd1b5c202022858dcfae9bee27";
const BROWSER_VERSION = "149.0.7827.55";
const IMAGE_PLATFORM = "linux/amd64";
const SELECTOR = "chromium-headless-shell";
const LAUNCH_ENV_FORBIDDEN = [
  "PW_TEST_CONNECT_WS_ENDPOINT", "PW_TEST_CONNECT_HEADERS", "PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH",
  "PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS", "PLAYWRIGHT_HOST_PLATFORM_OVERRIDE", "SELENIUM_REMOTE_URL",
  "LD_PRELOAD", "LD_LIBRARY_PATH", "NODE_OPTIONS", "PWDEBUG", "DEBUG",
];
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const digest = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const oci = value => typeof value === "string" && /^sha256:[a-f0-9]{64}$/.test(value);
const owner = env => env.GITHUB_RUN_ID + ":1:comp003-checkpoint";
const negate = () => { throw Error("COMP003_PROVENANCE_UNAVAILABLE"); };

export function acceptHosted(env, platform = process.platform) {
  if (platform !== "linux" || env.GITHUB_ACTIONS !== "true" || env.CI !== "true" || env.RUNNER_ENVIRONMENT !== "github-hosted"
      || env.GITHUB_EVENT_NAME !== "push" || env.GITHUB_REF !== REF || env.GITHUB_RUN_ATTEMPT !== "1" || env.GITHUB_JOB !== "comp003-checkpoint"
      || env.GITHUB_SHA === BASE || !/^[a-f0-9]{40}$/.test(env.GITHUB_SHA ?? "") || !/^\d+$/.test(env.GITHUB_RUN_ID ?? "")
      || !isAbsolute(env.RUNNER_TEMP ?? "") || !isAbsolute(env.GITHUB_WORKSPACE ?? "")
      || env.VERCEL || env.VERCEL_ENV || env.CALENDAR_FEED_CI_BROWSER_SUITE !== undefined
      || env.CALENDAR_FEED_CI_FOCUSED_EXPECTED_SHA !== undefined || env.CALENDAR_FEED_CI_FOCUSED_CHECKPOINT !== undefined
      || env.CALENDAR_FEED_CI_DISPOSABLE_STACK !== owner(env) || LAUNCH_ENV_FORBIDDEN.some(key => Object.hasOwn(env, key))) negate();
  currentSource(env);
}
function acceptPath(parent, child) {
  return typeof child === "string" && isAbsolute(parent) && resolve(parent) === parent && resolve(child) === child
    && child.startsWith(parent + "/");
}
function readManifestBytes(bytes, expected) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 1 || bytes.length > 1_000_000 || !oci(expected)) negate();
  const actual = data => "sha256:" + sha(data) === expected;
  const candidate = actual(bytes) ? bytes
    : bytes.at(-1) === 10 && actual(bytes.subarray(0, -1)) ? bytes.subarray(0, -1) : null;
  if (!candidate) negate();
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(candidate));
}
export function selectStageManifest(index, indexDigest = INDEX_DIGEST) {
  const decoded = readManifestBytes(index, indexDigest);
  if (!Array.isArray(decoded.manifests) || decoded.manifests.length > 32) negate();
  const variants = decoded.manifests.filter(item => item.platform?.os === "linux" && item.platform?.architecture === "amd64" && !item.platform.variant);
  if (variants.length !== 1 || !oci(variants[0].digest) || !Number.isSafeInteger(variants[0].size) || variants[0].size <= 0) negate();
  return variants[0].digest;
}
export function exactStageContainer(container, { id, imageRef, imageId, runOwner }) {
  return !!container && digest(id) && oci(imageId) && container.Id === id && container.Image === imageId
    && container.Config?.Image === imageRef && container.Config?.Labels?.["kopplas.ci.comp003-stage-owner"] === runOwner
    && container.State?.Status === "created" && container.State?.Running === false
    && container.State?.StartedAt === "0001-01-01T00:00:00Z" && container.RestartCount === 0;
}
function capture(command, args, timeout, maxBuffer = 1_000_000, env = process.env) {
  return execFileSync(command, args, { timeout, maxBuffer, stdio: ["ignore", "pipe", "ignore"], env });
}
function inspectSingle(args) {
  const data = JSON.parse(capture("docker", args, 15_000));
  if (!Array.isArray(data) || data.length !== 1) negate();
  return data[0];
}
function scopePath(env) {
  return resolve(env.RUNNER_TEMP, "epic15-comp003-"+env.GITHUB_RUN_ID+"-1-comp003-checkpoint");
}
async function matchScope(env, scope) {
  if (!acceptPath(env.RUNNER_TEMP, scope) || await realpath(scope) !== scope
      || (await lstat(scope)).mode & 0o077 || await realpath(env.GITHUB_WORKSPACE) !== process.cwd()) negate();
}
async function archiveCopy(containerId, helper, tree, manifest) {
  const child = spawn("docker", ["cp", containerId + ":/ms-playwright/.", "-"], { stdio: ["ignore", "pipe", "ignore"] });
  const receiver = spawn("/usr/bin/python3", [helper, tree, manifest], { stdio: ["pipe", "ignore", "ignore"] });
  const wait = item => new Promise(resolveExit => {
    item.once("error", () => resolveExit(false));
    item.once("close", (code, signal) => resolveExit(code === 0 && signal === null));
  });
  const pump = pipeline(child.stdout, receiver.stdin).then(() => true, () => false);
  const own = [wait(child), wait(receiver), pump];
  let expired = false;
  const timeout = setTimeout(() => { expired = true; child.kill(); receiver.kill(); }, 180_000);
  try {
    const settled = await Promise.all(own);
    if (expired || settled.some(value => value !== true)) negate();
  } finally { clearTimeout(timeout); }
}
async function hashPath(path) {
  const before = await stat(path);
  const fd = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const actual = await fd.stat();
    if (!actual.isFile() || !sameInode(before, actual) || actual.size < 1 || actual.size > 768 * 1024 * 1024) negate();
    const digest = createHash("sha256");
    for await (const chunk of fd.createReadStream({ autoClose: false })) digest.update(chunk);
    const after = await fd.stat();
    if (!sameInode(actual, after) || after.size !== actual.size || after.mtimeMs !== actual.mtimeMs) negate();
    return { digest: digest.digest("hex"), stat: actual };
  } finally { await fd.close(); }
}
function sameInode(left, right) { return left.ino === right.ino && left.dev === right.dev; }

async function stage(env) {
  acceptHosted(env);
  if (Object.hasOwn(env, "PLAYWRIGHT_BROWSERS_PATH") || Object.hasOwn(env, "COMP003_OUTPUT_SCOPE")) negate();
  const scope = scopePath(env);
  await mkdir(scope, { mode: 0o700 });
  await matchScope(env, scope);
  const index = capture("docker", ["buildx", "imagetools", "inspect", "--raw", IMAGE], 30_000);
  const platformManifest = selectStageManifest(index);
  const imageRef = IMAGE_REPO + "@" + platformManifest;
  const platform = readManifestBytes(capture("docker", ["buildx", "imagetools", "inspect", "--raw", imageRef], 30_000), platformManifest);
  const imageId = platform.config?.digest;
  if (!oci(imageId) || !Array.isArray(platform.layers) || !platform.layers.length || platform.layers.length > 48
      || platform.layers.some(layer => !oci(layer.digest))) negate();
  capture("docker", ["pull", "--platform", IMAGE_PLATFORM, imageRef], 240_000);
  const image = inspectSingle(["image", "inspect", imageRef]);
  if (image.Id !== imageId || image.Os !== "linux" || image.Architecture !== "amd64" || !image.RepoDigests?.includes(imageRef)) negate();
  const id = capture("docker", ["create", "--platform", IMAGE_PLATFORM, "--label", "kopplas.ci.comp003-stage-owner=" + owner(env),
    imageRef, "/bin/true"], 20_000).toString("utf8").trim();
  if (!digest(id)) negate();
  const expected = { id, imageRef, imageId, runOwner: owner(env) };
  await writeFile(join(scope, "created-only.json"), JSON.stringify(expected), { flag: "wx", mode: 0o600 });
  if (!exactStageContainer(inspectSingle(["inspect", id]), expected)) negate();
  const tree = join(scope, "browsers"), manifest = join(scope, "manifest.json"), helper = join(scope, "archive.py");
  await mkdir(tree, { mode: 0o700 });
  await writeFile(helper, STAGE_PY, { flag: "wx", mode: 0o600 });
  await archiveCopy(id, helper, tree, manifest);
  if (!exactStageContainer(inspectSingle(["inspect", id]), expected)) negate();
  const inspected = await readBounded(manifest, 8_000_000);
  if (!inspected) negate();
  await writeFile(join(scope, "stage-ready.json"), JSON.stringify({
    indexDigest: INDEX_DIGEST, platformManifest, imageId, imageRef, tree, manifestHash: sha(inspected),
    runOwner: owner(env), id, stageNeverStarted: true,
  }), { flag: "wx", mode: 0o600 });
}
function installed() {
  const fromTest = createRequire(requireHere.resolve("@playwright/test/package.json"));
  const fromPlaywright = createRequire(fromTest.resolve("playwright/package.json"));
  const packagePath = fromPlaywright.resolve("playwright-core/package.json");
  const metadata = JSON.parse(readFileSync(packagePath, "utf8"));
  const corePath = join(dirname(packagePath), "lib/coreBundle.js");
  if (metadata.version !== "1.61.1" || sha(readFileSync(corePath)) !== CORE_PIN) negate();
  return requireHere(corePath);
}
async function readStage(env) {
  const scope = scopePath(env);
  await matchScope(env, scope);
  const receipt = await readFixedObject(join(scope, "stage-ready.json"), 4096);
  if (!exact(receipt, ["indexDigest", "platformManifest", "imageId", "imageRef", "tree", "manifestHash", "runOwner", "id", "stageNeverStarted"])
      || receipt.indexDigest !== INDEX_DIGEST || !oci(receipt.platformManifest) || !oci(receipt.imageId)
      || receipt.imageRef !== IMAGE_REPO + "@" + receipt.platformManifest || receipt.runOwner !== owner(env)
      || receipt.tree !== join(scope, "browsers") || await realpath(receipt.tree) !== receipt.tree
      || !digest(receipt.id) || !digest(receipt.manifestHash) || receipt.stageNeverStarted !== true) negate();
  const bytes = await readBounded(join(scope, "manifest.json"), 8_000_000);
  if (!bytes || sha(bytes) !== receipt.manifestHash) negate();
  return { receipt, manifest: JSON.parse(bytes.toString("utf8")) };
}



export const TITLE = '[P1] 15.1-COMP-003 AC8 360x640 connected agenda/summary and failed save retry preserve unsent input';
export const FILE = 'tests/e2e/scheduling-views.atdd.e2e.spec.ts';
export const GREP = '15[.]1-COMP-003 AC8 360x640 connected agenda/summary and failed save retry preserve unsent input';
export const SELECTED_ARGS = ['exec','playwright','test',FILE,'--project=chromium','--grep',GREP,'--retries=1','--workers=1'];
const WITNESS='comp003-checkpoint-closed.json', MAX=16384;
const OUTCOMES=['passed','failed','timedOut','skipped','interrupted'];
const SOURCE_KEYS=['candidateHead','candidateTree','parentHead','ref','specBlob','specLF','runnerBlob','workflowBlob'];
const RUNTIME_KEYS=['runnerExit','supervisorExit','nativeExit','nativeSignal','launches','nativeScope','keyOutcome','dbClosed','custodyRetained'];
const boundedInteger=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const exact=(v,ks)=>!!v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).sort().join()===ks.slice().sort().join()&&Object.values(Object.getOwnPropertyDescriptors(v)).every(d=>Object.hasOwn(d,'value')&&d.enumerable);
function invalid(){throw Error('COMP003_CLOSED_UNAVAILABLE');}
// Reviewed closed geometry components, lexically isolated from native control.
const PaneGeometry = (() => {
/** Pure private schema proposal. No native report/file/IO is opened on import. */
const TYPE = "kopplas-comp003-pane-geometry-v1";
const SITES = ["PANE_BOX_READ", "FOOTER_BOX_READ", "PANE_NOT_NULL", "FOOTER_NOT_NULL", "ALERT_TOP_GTE_PANE_TOP", "ALERT_BOTTOM_LTE_LIMIT"];
const BOX = ["UNOBSERVED", "NULL", "PRESENT"];
const KEYS = ["schemaVersion", "retry", "site", "availability", "reason", "boxes", "comparison", "comparisonResult", "values", "limitingMask"];
const BOUND = 16384000;

function own(value, key) {
  if (!value || typeof value !== "object") throw new Error("CLOSED_UNAVAILABLE");
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  if (!descriptor || !("value" in descriptor)) throw new Error("CLOSED_UNAVAILABLE");
  return descriptor.value;
}
function requireFact(condition) {
  if (!condition) throw new Error("CLOSED_UNAVAILABLE");
}
function exact(value, keys) {
  requireFact(value && typeof value === "object" && !Array.isArray(value));
  requireFact(Object.keys(value).length === keys.length && keys.every(key => Object.prototype.hasOwnProperty.call(value, key)));
}
function pair(value) {
  return Array.isArray(value) && value.length === 2 && value.every(n => Number.isSafeInteger(n) && Math.abs(n) <= BOUND) && value[0] <= value[1] && value[1] - value[0] <= 1;
}
function identical(a, b) { return a[0] === b[0] && a[1] === b[1]; }

function validateGeometryWitness(value) {
  exact(value, KEYS);
  const w = Object.fromEntries(KEYS.map(key => [key, own(value, key)]));
  requireFact(w.schemaVersion === 1 && (w.retry === 0 || w.retry === 1) && SITES.includes(w.site));
  requireFact(Array.isArray(w.boxes) && w.boxes.length === 2 && w.boxes.every(s => BOX.includes(s)));
  requireFact(Array.isArray(w.values) && w.values.length === 5 && w.values.every(v => v === null || pair(v)));
  requireFact(Number.isSafeInteger(w.limitingMask) && w.limitingMask >= 0 && w.limitingMask <= 7);
  const [paneState, footerState] = w.boxes;
  const observedState = state => state === "NULL" || state === "PRESENT";
  const reachable = w.site === "PANE_BOX_READ" ? paneState === "UNOBSERVED" && footerState === "UNOBSERVED"
    : w.site === "FOOTER_BOX_READ" ? observedState(paneState) && footerState === "UNOBSERVED"
    : w.site === "PANE_NOT_NULL" ? observedState(paneState) && observedState(footerState)
    : w.site === "FOOTER_NOT_NULL" ? paneState === "PRESENT" && observedState(footerState)
    : paneState === "PRESENT" && footerState === "PRESENT";
  requireFact(reachable);
  if (w.availability === "UNAVAILABLE") {
    requireFact(["ORIGINAL_BOX_READ_REJECTED", "BOUND_UNAVAILABLE"].includes(w.reason));
    requireFact(w.comparison === "NONE" && w.comparisonResult === null && w.limitingMask === 0 && w.values.every(v => v === null));
    requireFact((w.reason === "ORIGINAL_BOX_READ_REJECTED") === ["PANE_BOX_READ", "FOOTER_BOX_READ"].includes(w.site));
    if (w.reason === "BOUND_UNAVAILABLE") requireFact(["ALERT_TOP_GTE_PANE_TOP", "ALERT_BOTTOM_LTE_LIMIT"].includes(w.site));
    return w;
  }
  requireFact(w.availability === "AVAILABLE" && w.reason === "NONE" && typeof w.comparisonResult === "boolean");
  if (["PANE_NOT_NULL", "FOOTER_NOT_NULL"].includes(w.site)) {
    const observed = w.boxes[w.site === "PANE_NOT_NULL" ? 0 : 1];
    requireFact(observed !== "UNOBSERVED" && w.comparison === "NOT_NULL" && w.comparisonResult === (observed !== "NULL"));
    requireFact(w.limitingMask === 0 && w.values.every(v => v === null));
    return w;
  }
  requireFact(w.boxes.every(s => s === "PRESENT") && pair(w.values[0]) && pair(w.values[1]));
  const [observed, expected] = w.values;
  if (w.site === "ALERT_TOP_GTE_PANE_TOP") {
    requireFact(w.comparison === "GTE" && w.limitingMask === 0 && w.values.slice(2).every(v => v === null) && expected[0] >= 0);
    if (observed[0] >= expected[1]) requireFact(w.comparisonResult);
    if (observed[1] < expected[0]) requireFact(!w.comparisonResult);
    return w;
  }
  requireFact(w.site === "ALERT_BOTTOM_LTE_LIMIT" && w.comparison === "LTE" && w.limitingMask > 0);
  const [, , paneBottom, footerTop, viewport] = w.values;
  requireFact(pair(paneBottom) && pair(footerTop) && identical(viewport, [640000, 640000]));
  const limiting = [viewport, paneBottom, footerTop];
  requireFact(identical(expected, [Math.min(...limiting.map(v => v[0])), Math.min(...limiting.map(v => v[1]))]));
  for (let i = 0; i < limiting.length; i++) {
    if (w.limitingMask & (1 << i)) requireFact(identical(limiting[i], expected));
    if (expected[0] === expected[1] && identical(limiting[i], expected)) requireFact(Boolean(w.limitingMask & (1 << i)));
  }
  if (observed[1] <= expected[0]) requireFact(w.comparisonResult);
  if (observed[0] > expected[1]) requireFact(!w.comparisonResult);
  return w;
}

function geometryFromResult(result) {
  const unavailable = reason => ({ availability: "UNAVAILABLE", reason, witness: null });
  try {
    if (own(result, "status") !== "failed" || !Array.isArray(own(result, "errors")) || own(result, "errors").length !== 1) return unavailable("NATIVE_FAILURE_NOT_SINGLE");
    const retry = own(result, "retry");
    requireFact(retry === 0 || retry === 1);
    const descriptor = Object.getOwnPropertyDescriptor(result, "annotations");
    if (!descriptor) return unavailable("NO_WITNESS");
    requireFact("value" in descriptor);
    const annotations = descriptor.value;
    requireFact(Array.isArray(annotations) && annotations.length <= 128);
    let witness = null;
    const observedRetries = new Set();
    for (const item of annotations) {
      if (own(item, "type") !== TYPE) continue;
      const description = own(item, "description");
      requireFact(typeof description === "string" && description.length > 0 && description.length <= 1024 && /^[\x20-\x7e]*$/.test(description));
      // Canonical encoding also rejects duplicate fields and non-finite numbers.
      const decoded = JSON.parse(description);
      requireFact(JSON.stringify(decoded) === description);
      const current = validateGeometryWitness(decoded);
      requireFact(current.retry <= retry && !observedRetries.has(current.retry));
      observedRetries.add(current.retry);
      if (current.retry === retry) witness = current;
    }
    return witness ? { availability: "AVAILABLE", reason: "NONE", witness } : unavailable("NO_WITNESS");
  } catch { return unavailable("MALFORMED_OR_AMBIGUOUS_WITNESS"); }
}

return { validateGeometryWitness, geometryFromResult };
})();

const PANE_GEOMETRY_REGIONS = {"PANE_BOX_READ":"SAVE_ERROR_BOX_ACQUISITION_SITE","FOOTER_BOX_READ":"SAVE_ERROR_BOX_ACQUISITION_SITE","PANE_NOT_NULL":"SAVE_ERROR_BOX_REQUIRED_SITE","FOOTER_NOT_NULL":"SAVE_ERROR_BOX_REQUIRED_SITE","ALERT_TOP_GTE_PANE_TOP":"SAVE_ERROR_PANE_TOP_SITE","ALERT_BOTTOM_LTE_LIMIT":"SAVE_ERROR_LOWER_CLEARANCE_SITE"};
const PANE_GEOMETRY_UNAVAILABLE = ['NATIVE_FAILURE_NOT_SINGLE','NO_WITNESS','MALFORMED_OR_AMBIGUOUS_WITNESS','NATIVE_SITE_NOT_COMPATIBLE'];
function paneGeometryScope(attempt) {
 const d=attempt.reportedSourceLocation;
 return attempt.status==='failed' && attempt.errorCount===1 && d.locationStatus==='AVAILABLE_REPORTED_SOURCE_SITE' && d.sourceAlias==='COMP003_SPEC' && Object.values(PANE_GEOMETRY_REGIONS).includes(d.lexicalRegion);
}
function noPaneGeometry(reason){return {availability:'UNAVAILABLE',reason,witness:null};}
function paneGeometryFromResult(result,location) {
 const attempt={status:result.status,errorCount:result.errors.length,reportedSourceLocation:location};
 if(attempt.status!=='failed'||attempt.errorCount!==1)return noPaneGeometry('NATIVE_FAILURE_NOT_SINGLE');
 if(!paneGeometryScope(attempt))return noPaneGeometry('NATIVE_SITE_NOT_COMPATIBLE');
 const g=PaneGeometry.geometryFromResult(result);
 if(g.availability==='AVAILABLE'&&PANE_GEOMETRY_REGIONS[g.witness.site]!==location.lexicalRegion)return noPaneGeometry('NATIVE_SITE_NOT_COMPATIBLE');
 return g;
}
function validatePaneGeometry(g,attempt) {
 if(!exact(g,['availability','reason','witness'])||Buffer.byteLength(JSON.stringify(g),'ascii')>1536)invalid();
 if(g.availability==='UNAVAILABLE'){
  if(!PANE_GEOMETRY_UNAVAILABLE.includes(g.reason)||g.witness!==null)invalid();
  if(attempt.status!=='failed'||attempt.errorCount!==1){if(g.reason!=='NATIVE_FAILURE_NOT_SINGLE')invalid();}
  else if(!paneGeometryScope(attempt)){if(g.reason!=='NATIVE_SITE_NOT_COMPATIBLE')invalid();}
  else if(g.reason==='NATIVE_FAILURE_NOT_SINGLE')invalid();
  return;
 }
 if(g.availability!=='AVAILABLE'||g.reason!=='NONE'||!paneGeometryScope(attempt))invalid();
 const w=PaneGeometry.validateGeometryWitness(g.witness);
 if(w.retry!==attempt.retry||PANE_GEOMETRY_REGIONS[w.site]!==attempt.reportedSourceLocation.lexicalRegion)invalid();
}

const UNKNOWN='UNKNOWN';

// V2 diagnostic-only constants; no native error/attachment values are decoded.
export const LOCATION_MAP_CANONICAL_JSON = "{\"helperLexicalRegion\":\"SHARED_HELPER_SITE\",\"reportedPathPrefix\":\"/home/runner/work/Kopplas/Kopplas/\",\"schemaVersion\":1,\"sources\":[{\"LF_SHA256\":\"b3cc8b7351ded03d5cedcb47aca1d40423c11659e6aff08eda2b44b560f2fa84\",\"alias\":\"COMP003_SPEC\",\"gitBlob\":\"a715ec335a60f03ce7299dcf3f8d14bd8091969c\",\"lineCount\":2277,\"repositoryRelativePath\":\"tests/e2e/scheduling-views.atdd.e2e.spec.ts\"},{\"LF_SHA256\":\"d649d32dbb65ec60b560864142a265926e1a3278752c363ef8f01217d047454e\",\"alias\":\"SCHEDULING_SHARED_FIXTURE\",\"gitBlob\":\"5f82013a9b0bce4eeedfbb94cd5f6e97054bc545\",\"lineCount\":752,\"repositoryRelativePath\":\"tests/e2e/support/scheduling-views-atdd.ts\"},{\"LF_SHA256\":\"75b3ff3636ff483e7faf77a98476e7f2ecc625e00137e59bda1aceb25387875a\",\"alias\":\"BOOKING_SHARED_FIXTURE\",\"gitBlob\":\"180b48b5c4a43585ea7fc8225109bc7557e8243b\",\"lineCount\":555,\"repositoryRelativePath\":\"tests/e2e/support/booking-editor-atdd.ts\"},{\"LF_SHA256\":\"c904322c0897223b02663da0d1c820750f68cfc9d74737894dc0b1b1d0c9c804\",\"alias\":\"RESOURCE_SHARED_FIXTURE\",\"gitBlob\":\"4473538bc594f9b75ec1e7be718c151da6100bdf\",\"lineCount\":67,\"repositoryRelativePath\":\"tests/e2e/support/resource-cdp-attachment.ts\"}],\"specRanges\":[[13,14,\"MODULE_CONFIGURATION_SITE\"],[233,248,\"FILE_AFTER_EACH_SITE\"],[249,253,\"SHARED_CAPTURE_HELPER_SITE\"],[2029,2029,\"COMP003_REGISTRATION_SITE\"],[2030,2030,\"INITIAL_SEED_VIEWPORT_OPEN_SITE\"],[2031,2031,\"INITIAL_AGENDA_ASSERTION_SITE\"],[2033,2035,\"AGENDA_SCROLL_SNAPSHOT_SITE\"],[2036,2046,\"AGENDA_PROBE_REGION\"],[2047,2052,\"AGENDA_RESTORATION_OR_RETHROW_SITE\"],[2054,2056,\"PHONE_CONTROLS_SITE\"],[2057,2079,\"CAPACITY_PROBE_OR_RESTORATION_REGION\"],[2081,2090,\"EDITOR_DRAFT_VIEWPORT_REGION\"],[2091,2098,\"SAVE_FAILURE_UNSENT_INPUT_REGION\"],[2099,2103,\"SAVE_ERROR_SCROLL_SNAPSHOT_REGION\"],[2104,2108,\"SAVE_ERROR_ALERT_COUNT_TEXT_REGION\"],[2109,2113,\"SAVE_ERROR_ALERT_VIEWPORT_REGION\"],[2114,2114,\"SAVE_ERROR_BOX_ACQUISITION_SITE\"],[2115,2115,\"SAVE_ERROR_BOX_REQUIRED_SITE\"],[2116,2116,\"SAVE_ERROR_PANE_TOP_SITE\"],[2117,2117,\"SAVE_ERROR_LOWER_CLEARANCE_SITE\"],[2118,2118,\"SAVE_ERROR_CAPTURE_SITE\"],[2119,2120,\"SAVE_ERROR_HANDLER_SITE\"],[2121,2121,\"SAVE_ERROR_PANE_RESTORE_SITE\"],[2122,2122,\"SAVE_ERROR_MAIN_RESTORE_SITE\"],[2123,2124,\"SAVE_ERROR_PAGE_RESTORE_REGION\"],[2125,2125,\"SAVE_ERROR_ORIGINAL_RETHROW_SITE\"],[2126,2127,\"SAVE_ERROR_CLEANUP_AGGREGATE_SITE\"],[2128,2132,\"SAVE_ERROR_DESKTOP_RETURN_REGION\"],[2133,2141,\"CONFIRMED_RETRY_VIEWPORT_REGION\"]]}";
const LOCATION_SOURCE_MAP = JSON.parse(LOCATION_MAP_CANONICAL_JSON);
const LOCATION_REASONS = ["NONE","NO_NATIVE_ERROR","NO_ERROR_LOCATION","MULTIPLE_NATIVE_ERRORS","LOCATION_SHAPE_UNSUPPORTED","REPORTED_PATH_UNSUPPORTED","SOURCE_UNBOUND","LINE_OR_COLUMN_UNSUPPORTED","LEXICAL_RANGE_UNMAPPED","AMBIGUOUS_OR_DUPLICATE"];
function noLocation(reason){return {locationStatus:'UNAVAILABLE',reason,sourceAlias:null,lexicalRegion:null};}
export function classifyLocation(value,errorCount){
 if(!boundedInteger(errorCount,0,32))invalid();
 if(errorCount===0)return noLocation('NO_NATIVE_ERROR');
 if(errorCount>1)return noLocation('MULTIPLE_NATIVE_ERRORS');
 if(value===undefined||value===null)return noLocation('NO_ERROR_LOCATION');
 if(!exact(value,['file','line','column'])||typeof value.file!=='string'||value.file.length>1024)return noLocation('LOCATION_SHAPE_UNSUPPORTED');
 if(!boundedInteger(value.line,1,Number.MAX_SAFE_INTEGER)||!boundedInteger(value.column,1,65536))return noLocation('LINE_OR_COLUMN_UNSUPPORTED');
 const matches=LOCATION_SOURCE_MAP.sources.filter(s=>value.file===LOCATION_SOURCE_MAP.reportedPathPrefix+s.repositoryRelativePath);
 if(!matches.length)return noLocation('REPORTED_PATH_UNSUPPORTED');
 if(matches.length!==1)return noLocation('AMBIGUOUS_OR_DUPLICATE');
 const source=matches[0];if(value.line>source.lineCount)return noLocation('LINE_OR_COLUMN_UNSUPPORTED');
 let region=LOCATION_SOURCE_MAP.helperLexicalRegion;
 if(source.alias==='COMP003_SPEC'){
  const regions=LOCATION_SOURCE_MAP.specRanges.filter(([low,high])=>low<=value.line&&value.line<=high);
  if(!regions.length)return noLocation('LEXICAL_RANGE_UNMAPPED');
  if(regions.length!==1)return noLocation('AMBIGUOUS_OR_DUPLICATE');
  region=regions[0][2];
 }
 return {locationStatus:'AVAILABLE_REPORTED_SOURCE_SITE',reason:'NONE',sourceAlias:source.alias,lexicalRegion:region};
}
function locationFromResult(result,errorCount){
 // Do not access even the location property on zero/multiple errors.
 if(errorCount!==1)return classifyLocation(undefined,errorCount);
 const descriptor=Object.getOwnPropertyDescriptor(result,'errorLocation');
 if(descriptor&&(!Object.hasOwn(descriptor,'value')||!descriptor.enumerable))return noLocation('LOCATION_SHAPE_UNSUPPORTED');
 return classifyLocation(descriptor?.value,errorCount);
}
function validateLocation(d,errorCount){
 if(!exact(d,['locationStatus','reason','sourceAlias','lexicalRegion'])||!LOCATION_REASONS.includes(d.reason))invalid();
 if(d.locationStatus==='AVAILABLE_REPORTED_SOURCE_SITE'){
  if(errorCount!==1||d.reason!=='NONE')invalid();
  const aliases=LOCATION_SOURCE_MAP.sources.filter(s=>s.alias===d.sourceAlias);if(aliases.length!==1)invalid();
  if(d.sourceAlias==='COMP003_SPEC'){
   if(!LOCATION_SOURCE_MAP.specRanges.some(([, ,region])=>region===d.lexicalRegion))invalid();
  }else if(d.lexicalRegion!==LOCATION_SOURCE_MAP.helperLexicalRegion)invalid();
 }else if(d.locationStatus==='UNAVAILABLE'){
  if(d.reason==='NONE'||d.sourceAlias!==null||d.lexicalRegion!==null)invalid();
  if(errorCount===0){if(d.reason!=='NO_NATIVE_ERROR')invalid();}
  else if(errorCount>1){if(d.reason!=='MULTIPLE_NATIVE_ERRORS')invalid();}
  else if(['NO_NATIVE_ERROR','MULTIPLE_NATIVE_ERRORS'].includes(d.reason))invalid();
 }else invalid();
}
export function unavailable(){return {availability:'UNAVAILABLE',caseOutcome:UNKNOWN,globalErrorCount:UNKNOWN,attempts:[]};}
function inferredOutcome(rows){
 const s=rows.map(x=>x.status);if(s.slice(0,-1).includes('passed'))invalid();
 // Exact PW1.61.1 expectedStatus=passed aggregate semantics: interrupted/skipped do not count as unexpected.
 const expected=s.filter(x=>x==='passed').length,unexpected=s.filter(x=>x==='failed'||x==='timedOut').length;
 if(expected===0&&unexpected===0)return 'skipped';
 if(unexpected===0)return 'expected';
 if(expected===0)return 'unexpected';
 return 'flaky';
}
function validateNative(n){
 if(!exact(n,['availability','caseOutcome','globalErrorCount','attempts'])||!Array.isArray(n.attempts))invalid();
 if(n.availability==='UNAVAILABLE'){
  if(n.caseOutcome!==UNKNOWN||n.globalErrorCount!==UNKNOWN||n.attempts.length)invalid();return;
 }
 if(n.availability!=='AVAILABLE'||n.globalErrorCount!==0||n.attempts.length<1||n.attempts.length>2)invalid();
 for(const [i,r] of n.attempts.entries())if(!exact(r,['retry','status','errorCount','reportedSourceLocation','paneGeometry'])||r.retry!==i||!OUTCOMES.includes(r.status)||!boundedInteger(r.errorCount,0,32)||r.status==='passed'&&r.errorCount!==0)invalid();
 for(const r of n.attempts){validateLocation(r.reportedSourceLocation,r.errorCount);validatePaneGeometry(r.paneGeometry,r);}
 if(n.caseOutcome!==inferredOutcome(n.attempts))invalid();
}
export function projectNative(report){
 try{
  let selected=null,count=0;
  function visit(s,depth){
   if(!s||typeof s!=='object'||++count>32||depth>10||!Array.isArray(s.specs)||(s.suites!==undefined&&!Array.isArray(s.suites)))invalid();
   for(const sp of s.specs){
    if(selected||sp?.title!==TITLE||![FILE,'scheduling-views.atdd.e2e.spec.ts'].includes(sp.file)||sp.line!==2029||!Array.isArray(sp.tests)||sp.tests.length!==1)invalid();selected=sp.tests[0];
   }
   for(const child of s.suites??[])visit(child,depth+1);
  }
  if(!Array.isArray(report?.errors)||report.errors.length!==0||!Array.isArray(report.suites))invalid();
  for(const s of report.suites)visit(s,0);
  if(!selected||selected.projectName!=='chromium'||selected.expectedStatus!=='passed'||!['expected','unexpected','flaky','skipped'].includes(selected.status)||!Array.isArray(selected.results)||selected.results.length<1||selected.results.length>2)invalid();
  const attempts=[];
  for(const [i,r] of selected.results.entries()){
   if(r?.retry!==i||!OUTCOMES.includes(r.status)||!Array.isArray(r.errors)||r.errors.length>32||!Array.isArray(r.stdout)||r.stdout.length>32||!Array.isArray(r.stderr)||r.stderr.length>32||!Array.isArray(r.attachments)||r.attachments.length>10000||r.status==='passed'&&r.errors.length)invalid();
   // V2 reads only the structured reported location; raw error/stdio/attachment values remain untouched.
   const reportedSourceLocation=locationFromResult(r,r.errors.length);
   attempts.push({retry:r.retry,status:r.status,errorCount:r.errors.length,reportedSourceLocation,paneGeometry:paneGeometryFromResult(r,reportedSourceLocation)});
  }
  const n={availability:'AVAILABLE',caseOutcome:selected.status,globalErrorCount:0,attempts};validateNative(n);return n;
 }catch{return unavailable();}
}
function validateRuntime(r){
 if(!exact(r,RUNTIME_KEYS)||!(r.runnerExit===UNKNOWN||r.runnerExit===0||r.runnerExit===1)||!(r.supervisorExit===UNKNOWN||boundedInteger(r.supervisorExit,0,255))||!(r.nativeExit===UNKNOWN||boundedInteger(r.nativeExit,0,255))||!['NONE','SIGTERM','SIGKILL','OTHER',UNKNOWN].includes(r.nativeSignal)||!(r.launches===0||r.launches===1||r.launches===UNKNOWN)||!['SETTLED','SETTLED_WITH_FAILURE',UNKNOWN].includes(r.nativeScope)||!['not-attempted','rollback-confirmed','deleted-confirmed','unverified'].includes(r.keyOutcome)||![true,false,UNKNOWN].includes(r.dbClosed)||![true,false,UNKNOWN].includes(r.custodyRetained))invalid();
 if(r.nativeSignal!== 'NONE'&&r.nativeExit!==UNKNOWN)invalid();
 if(r.launches===0&&(r.nativeExit!==UNKNOWN||r.nativeSignal!==UNKNOWN||r.nativeScope!==UNKNOWN))invalid();
}
function validateSource(s){
 if(!exact(s,SOURCE_KEYS)||s.parentHead!==BASE||s.ref!==REF||s.specBlob!=='a715ec335a60f03ce7299dcf3f8d14bd8091969c'||s.specLF!=='b3cc8b7351ded03d5cedcb47aca1d40423c11659e6aff08eda2b44b560f2fa84'||['candidateHead','candidateTree','parentHead','specBlob','runnerBlob','workflowBlob'].some(k=>typeof s[k]!=='string'||!/^[a-f0-9]{40}$/.test(s[k]))||s.candidateHead===BASE)invalid();
}
export function encodeClosed(native,runtime,ephemeralRemoved,source){
 validateNative(native);validateRuntime(runtime);validateSource(source);
 if(native.availability==='AVAILABLE'&&(runtime.launches!==1||!['SETTLED','SETTLED_WITH_FAILURE'].includes(runtime.nativeScope)||runtime.nativeSignal===UNKNOWN||runtime.nativeSignal==='NONE'&&runtime.nativeExit===UNKNOWN))invalid();
 if(![true,false,UNKNOWN].includes(ephemeralRemoved))invalid();
 const v={schemaVersion:3,kind:'EPIC15_COMP003_SINGLE_LEAF_NATIVE',source,native,runtime,ephemeralRemoved,acceptance:0,cause:UNKNOWN};
 const b=Buffer.from(JSON.stringify(v)+'\n');if(b.length>MAX)invalid();return b;
}
export function decodeClosed(bytes){
 if(!Buffer.isBuffer(bytes)||bytes.length<1||bytes.length>MAX)invalid();
 const v=parseJSON(bytes,MAX);
 if(!exact(v,['schemaVersion','kind','source','native','runtime','ephemeralRemoved','acceptance','cause'])||v.schemaVersion!==3||v.kind!=='EPIC15_COMP003_SINGLE_LEAF_NATIVE'||v.acceptance!==0||v.cause!==UNKNOWN)invalid();
 if(!bytes.equals(encodeClosed(v.native,v.runtime,v.ephemeralRemoved,v.source)))invalid();return v;
}
export function wrapperExit(v){
 // Native outcome is retained independently; structurally valid never means successful.
 decodeClosed(encodeClosed(v.native,v.runtime,v.ephemeralRemoved,v.source));
 const r=v.runtime,n=v.native;
 return n.availability==='AVAILABLE'&&['expected','flaky'].includes(n.caseOutcome)&&n.attempts.at(-1).status==='passed'&&n.globalErrorCount===0&&r.runnerExit===0&&r.supervisorExit===0&&r.nativeExit===0&&r.nativeSignal==='NONE'&&r.launches===1&&r.nativeScope==='SETTLED'&&r.keyOutcome==='deleted-confirmed'&&r.dbClosed===true&&r.custodyRetained===false&&v.ephemeralRemoved===true?0:1;
}
export function parseJSON(bytes,cap=67108864){
 if(!Buffer.isBuffer(bytes)||bytes.length<1||bytes.length>cap)invalid();const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);let i=0,nodes=0;
 const ws=()=>{while(i<text.length&&/[\x20\t\r\n]/.test(text[i]))i++;};
 function str(){const begin=i++;while(i<text.length){const c=text[i++];if(c==='"')return JSON.parse(text.slice(begin,i));if(c==='\\')i++;else if(c.charCodeAt(0)<32)invalid();}invalid();}
 function value(depth){if(depth>64||++nodes>1000000)invalid();ws();const c=text[i];
  if(c==='{'){i++;ws();const seen=new Set();if(text[i]==='}'){i++;return;}while(true){ws();if(text[i]!== '"')invalid();const key=str();if(seen.has(key))invalid();seen.add(key);ws();if(text[i++]!==':')invalid();value(depth+1);ws();const end=text[i++];if(end==='}')return;if(end!==',')invalid();}}
  if(c==='['){i++;ws();if(text[i]===']'){i++;return;}while(true){value(depth+1);ws();const end=text[i++];if(end===']')return;if(end!==',')invalid();}}
  if(c==='"'){str();return;}
  const m=/^(?:true|false|null|-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?)/.exec(text.slice(i));if(!m)invalid();i+=m[0].length;
 }
 value(0);ws();if(i!==text.length)invalid();return JSON.parse(text);
}
function currentSource(env){
 const cwd=env.GITHUB_WORKSPACE;if(resolve(cwd)!==process.cwd())negate();
 const rg=args=>capture('git',args,10000).toString('utf8').trim();
 const changes='M\t.github/workflows/epic-15-comp003-checkpoint.yml\nM\tscripts/diagnostics/comp003-checkpoint-hosted-runner.mjs\nM\tsrc/components/resources/BookingEditor.tsx';
 if(rg(['rev-parse','HEAD'])!==env.GITHUB_SHA||rg(['rev-list','--parents','-n','1','HEAD'])!==env.GITHUB_SHA+' '+BASE||rg(['status','--porcelain','--untracked-files=no'])!==''||rg(['diff-tree','--no-commit-id','--name-status','-r','HEAD'])!==changes)negate();
 const blob=rel=>{const x=rg(['ls-tree','HEAD',rel]);if(!/^100644 blob [a-f0-9]{40}\t/.test(x))negate();const h=x.split(' ')[2].split('\t')[0];const b=readFileSync(join(cwd,rel));if(createHash('sha1').update(Buffer.from('blob '+b.length+'\0')).update(b).digest('hex')!==h)negate();return h;};
 if(blob('src/components/resources/BookingEditor.tsx')!=='3a47b9336da506a1da46900c59324243d8207d6b')negate();
 const source={candidateHead:env.GITHUB_SHA,candidateTree:rg(['rev-parse','HEAD^{tree}']),parentHead:BASE,ref:REF,specBlob:blob(FILE),specLF:sha(readFileSync(join(cwd,FILE))),runnerBlob:blob('scripts/diagnostics/comp003-checkpoint-hosted-runner.mjs'),workflowBlob:blob('.github/workflows/epic-15-comp003-checkpoint.yml')};validateSource(source);return source;
}

const SCOPE_FAILURES = ['NONE','CAPABILITY_OR_SPAWN_UNAVAILABLE','CONTAINMENT_UNAVAILABLE','DESCENDANTS_UNSETTLED','DRAIN_UNAVAILABLE','HANDLE_CLOSURE_UNAVAILABLE','SUPERVISOR_INTERRUPTED','TIMEOUT','STDIO_LIMIT','ROOT_NONZERO'];
const SUPERVISOR_KEYS = ['schemaVersion','mechanism','subreaperEnabled','nativeLaunched','ownSessionVerified','rootReaped','nativeExitCode','nativeSignal','nativeTimedOut','stdoutOverflow','stderrOverflow','stdoutBytes','stderrBytes','terminationRequested','killEscalated','residualAtNativeExit','ownedGroupsObserved','birthIdentitiesObserved','coverageComplete','ownedDescendantsSettled','pipesDrained','handlesClosed','failure'];
export function projectScope(value) {
  if (!exact(value, SUPERVISOR_KEYS) || value.schemaVersion !== 1 || value.mechanism !== "LINUX_SESSION_SUBREAPER_PIDFD_V1") return "UNKNOWN";
  const booleans = ["subreaperEnabled","nativeLaunched","ownSessionVerified","rootReaped","nativeTimedOut","stdoutOverflow","stderrOverflow",
    "terminationRequested","killEscalated","residualAtNativeExit","coverageComplete","ownedDescendantsSettled","pipesDrained","handlesClosed"];
  if (booleans.some(key => typeof value[key] !== "boolean") || !SCOPE_FAILURES.includes(value.failure)
      || ![null, "SIGTERM", "SIGKILL", "OTHER"].includes(value.nativeSignal)
      || (value.nativeExitCode !== null && !boundedInteger(value.nativeExitCode, 0, 255))
      || !boundedInteger(value.ownedGroupsObserved, 0, 129) || !boundedInteger(value.birthIdentitiesObserved, 0, 128)
      || !boundedInteger(value.stdoutBytes, 0, 8_388_608) || !boundedInteger(value.stderrBytes, 0, 8_388_608)) return "UNKNOWN";
  if (["subreaperEnabled","nativeLaunched","ownSessionVerified","rootReaped","coverageComplete","ownedDescendantsSettled","pipesDrained","handlesClosed"].some(key => !value[key])) return "UNKNOWN";
  if (["nativeTimedOut","stdoutOverflow","stderrOverflow","terminationRequested","killEscalated","residualAtNativeExit"].some(key => value[key])
      || value.nativeSignal !== null || !value.ownedGroupsObserved || !value.birthIdentitiesObserved) return "SETTLED_WITH_FAILURE";
  return value.failure === "NONE" && value.nativeExitCode === 0 ? "SETTLED" : "SETTLED_WITH_FAILURE";
}
/** The original native verdict belongs to the validated inner supervision receipt. */
function knownSupervision(v){
 if(!exact(v,SUPERVISOR_KEYS)||v.schemaVersion!==1||v.mechanism!=='LINUX_SESSION_SUBREAPER_PIDFD_V1'||!SCOPE_FAILURES.includes(v.failure))return false;
 const bools=['subreaperEnabled','nativeLaunched','ownSessionVerified','rootReaped','nativeTimedOut','stdoutOverflow','stderrOverflow','terminationRequested','killEscalated','residualAtNativeExit','coverageComplete','ownedDescendantsSettled','pipesDrained','handlesClosed'];
 return bools.every(k=>typeof v[k]==='boolean')&&[null,'SIGTERM','SIGKILL','OTHER'].includes(v.nativeSignal)&&(v.nativeExitCode===null||boundedInteger(v.nativeExitCode,0,255))&&boundedInteger(v.stdoutBytes,0,8388608)&&boundedInteger(v.stderrBytes,0,8388608)&&boundedInteger(v.ownedGroupsObserved,0,129)&&boundedInteger(v.birthIdentitiesObserved,0,128);
}
export function projectRuntime(receipt,code,launches,supervision){
 const known=knownSupervision(supervision), reaped=known&&supervision.nativeLaunched&&supervision.rootReaped;
 const nativeSignal=reaped?(supervision.nativeSignal===null?'NONE':supervision.nativeSignal):UNKNOWN;
 const nativeExit=reaped&&nativeSignal==='NONE'&&boundedInteger(supervision.nativeExitCode,0,255)?supervision.nativeExitCode:UNKNOWN;
 let keyOutcome=['not-attempted','rollback-confirmed','deleted-confirmed','unverified'].includes(receipt?.keyOutcome)?receipt.keyOutcome:'unverified';
 if(keyOutcome==='deleted-confirmed'&&receipt?.keyDeleted!==true)keyOutcome='unverified';
 return {runnerExit:code===0||code===1?code:UNKNOWN,supervisorExit:Array.isArray(receipt?.childExitCodes)&&receipt.childExitCodes.length===1&&boundedInteger(receipt.childExitCodes[0],0,255)?receipt.childExitCodes[0]:UNKNOWN,nativeExit,nativeSignal,launches:launches===0||launches===1?launches:UNKNOWN,nativeScope:projectScope(supervision),keyOutcome,dbClosed:typeof receipt?.dbClosed==='boolean'?receipt.dbClosed:UNKNOWN,custodyRetained:receipt&&Object.hasOwn(receipt,'custody')?(receipt.custody===null?false:typeof receipt.custody==='object'?true:UNKNOWN):UNKNOWN};
}
async function readBounded(path, maximum, fixedSize = true) {
  let handle, bytes;
  try {
    const expected = await lstat(path);
    if (!expected.isFile() || (fixedSize && (expected.size < 1 || expected.size > maximum))) return undefined;
    handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
    const actual = await handle.stat();
    if (!actual.isFile() || !sameInode(actual, expected) || actual.size !== expected.size) return undefined;
    bytes = Buffer.alloc((fixedSize ? actual.size : maximum) + 1);
    let at = 0;
    while (at < bytes.length) {
      const result = await handle.read(bytes, at, bytes.length - at, null);
      if (!result.bytesRead) break;
      at += result.bytesRead;
    }
    if (at < 1 || at > maximum || (fixedSize && at !== actual.size)) return undefined;
    return Buffer.from(bytes.subarray(0, at));
  } finally { bytes?.fill(0); await handle?.close(); }
}
async function readFixedObject(path, size) {
  let bytes;
  try {
    bytes = await readBounded(path, size);
    return bytes ? parseJSON(bytes,size) : undefined;
  } catch { return undefined; }
  finally { bytes?.fill(0); }
}
export function configSource(cwd, folder) {
  return "import base from " + JSON.stringify(join(cwd, "playwright.config.ts")) + ";\n"
    + "const cwd = " + JSON.stringify(cwd) + ";\n"
    + "const duration = Array.isArray(base.reporter) ? base.reporter.filter(r=>Array.isArray(r)&&r[0]===\"./tests/e2e/ci-duration-budget-reporter.ts\") : [];\n"
    + "if(duration.length!==1||duration[0][1]?.maxMs!==800000) throw Error(\"COMP003_DURATION_REPORTER_UNAVAILABLE\");\n"
    + "export default { ...base, reporter:[[cwd+\"/tests/e2e/ci-duration-budget-reporter.ts\",duration[0][1]],[\"json\"]], testDir:" + JSON.stringify(join(cwd, "tests/e2e"))
    + ", preserveOutput:\"never\", outputDir:" + JSON.stringify(join(folder, "output"))
    + ", globalSetup:base.globalSetup.map(p=>cwd+\"/\"+p), globalTeardown:cwd+\"/\"+base.globalTeardown,"
    + " webServer:{...base.webServer,cwd}, use:{...base.use,headless:true,trace:\"off\",video:\"off\",screenshot:\"off\"} };\n";
}
/** Require the exact inner scope disposition before the retained outer runtime settles. */
export function bindOwnedScope(handle, readScope, reflect, onSettled) {
  let scope = "UNKNOWN";
  const done = handle.done.then(async result => {
    const supervision = await readScope();
    scope = projectScope(supervision);
    reflect(scope, supervision);
    return result.code === 0 && scope !== "SETTLED" ? { ...result, code: 1 } : result;
  });
  return { ...handle, done, async stop() {
    const stopped = await handle.stop();
    await done;
    if (scope === "UNKNOWN" || stopped?.forced || stopped?.signal) throw Error("COMP003_SCOPE_DISPOSAL_UNVERIFIED");
    onSettled();
    return stopped;
  } };
}

function operationBinding(env) {
  return {
    version: 1, runOwner: owner(env), source: env.GITHUB_SHA,
    config: sha(readFileSync(join(env.GITHUB_WORKSPACE, "supabase/config.toml"))),
  };
}
function equalBinding(given, expected) {
  return exact(given, Object.keys(expected)) && Object.keys(expected).every(key => given[key] === expected[key]);
}
function exclusiveReceipt(path, value) {
  const descriptor = openSync(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
  try { writeFileSync(descriptor, JSON.stringify(value)); fsyncSync(descriptor); }
  finally { closeSync(descriptor); }
}
function exclusiveBytes(path,bytes){
 const fd=openSync(path,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);
 try{writeFileSync(fd,bytes);fsyncSync(fd);}finally{closeSync(fd);}
}
async function stackIntent(env) {
  acceptHosted(env);
  await readStage(env);
  exclusiveReceipt(join(scopePath(env), "stack-intent.json"), operationBinding(env));
}
export function dependencyStopAdmitted(expected, intent, attempt, disposal) {
  if (!equalBinding(intent, expected)) return false;
  if (attempt === null) return true; // Exact confirmed absence, not read failure.
  return equalBinding(attempt, expected) && exact(disposal, [...Object.keys(expected), "scope", "outerSettled"])
    && equalBinding(Object.fromEntries(Object.keys(expected).map(key => [key, disposal[key]])), expected)
    && ["SETTLED", "SETTLED_WITH_FAILURE"].includes(disposal.scope) && disposal.outerSettled === true;
}
async function stopStack(env) {
  acceptHosted(env);
  const scope = scopePath(env);
  await matchScope(env, scope);
  const expected = operationBinding(env);
  const intent = await readFixedObject(join(scope, "stack-intent.json"), 4096);
  const attemptPath = join(scope, "probe-native-intent.json");
  let attempt;
  try {
    await lstat(attemptPath);
    attempt = await readFixedObject(attemptPath, 4096);
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
    attempt = null;
  }
  const disposal = attempt === null ? undefined : await readFixedObject(join(scope, "probe-disposal.json"), 4096);
  if (!dependencyStopAdmitted(expected, intent, attempt, disposal)) negate();
  capture("supabase", ["stop"], 60_000);
}
async function run(env) {
  acceptHosted(env);
  if (Object.hasOwn(env, "PLAYWRIGHT_BROWSERS_PATH") || Object.hasOwn(env, "COMP003_OUTPUT_SCOPE")) negate();
  const { receipt } = await readStage(env);
  if (!exactStageContainer(inspectSingle(["inspect", receipt.id]), {
    id: receipt.id, imageRef: receipt.imageRef, imageId: receipt.imageId, runOwner: receipt.runOwner,
  })) negate();
  const binding = operationBinding(env);
  const ownScope = scopePath(env);
  if (!equalBinding(await readFixedObject(join(ownScope, "stack-intent.json"), 4096), binding)) negate();
  const cwd = process.cwd();
  const folder = await mkdtemp(join(ownScope, "comp003-private-"));
  await matchScope(env, folder);
  const config = join(folder, "comp003.config.ts"), nativePath = join(folder, "native.json");
  const script = join(folder, "supervisor.py"), supervisionReceiptPath = join(folder, "supervision.json");
  const source = currentSource(env);
  let native = unavailable(), lifecycle = projectRuntime(undefined, undefined, 0, undefined);
  let ephemeralRemoved = false, launches = 0, outcome = "UNKNOWN", settledOuter = false, supervision;
  try {
    await writeFile(config, configSource(cwd, folder), { flag: "wx", mode: 0o600 });
    await writeFile(script, SUPERVISOR_PY, { flag: "wx", mode: 0o600 });
    const childEnv = { ...env, PLAYWRIGHT_BROWSERS_PATH: receipt.tree, COMP003_OUTPUT_SCOPE: folder,
      PLAYWRIGHT_JSON_OUTPUT_NAME: nativePath };
    const { runCalendarFeedRuntime, launchOwned, BROWSER_ARGS } = await import("../ci/with-calendar-feed-runtime.mjs");
    const result = await runCalendarFeedRuntime({ mode: "browser", env: childEnv, cwd }, {
      launch(command, args, currentEnv, observe) {
        assert.equal(launches, 0); assert.equal(command, "pnpm"); assert.deepEqual(args, BROWSER_ARGS);
        exclusiveReceipt(join(ownScope, "probe-native-intent.json"), binding);
        launches = 1;
        // Original launchOwned owns the outer group. Its key/dependency
        // settlement is gated on the inner session/subreaper receipt.
        const handle = launchOwned("/usr/bin/python3", [script], currentEnv, cwd, observe);
        return bindOwnedScope(handle, () => readFixedObject(supervisionReceiptPath, 4096),
          (scope, observed) => { outcome = scope; supervision = observed; }, () => {
            exclusiveReceipt(join(ownScope, "probe-disposal.json"), { ...binding, scope: outcome, outerSettled: true });
            settledOuter = true;
          });
      },
    });
    if (settledOuter) native = projectNative(await readFixedObject(nativePath, 64 * 1024 * 1024));
    lifecycle = projectRuntime(result.receipt, result.exitCode, launches, supervision);
  } catch {
    // All raw errors stay private; a missing awaited receipt never passes.
    lifecycle = projectRuntime(undefined, undefined, launches > 0 ? 1 : 0, supervision);
  } finally {
    if (launches === 0 || settledOuter) {
      try { await rm(folder, { recursive: true, force: false }); ephemeralRemoved = true; }
      catch { /* Exact private ephemeral-report folder only. */ }
    }
  }
  try { if(JSON.stringify(currentSource(env))!==JSON.stringify(source))throw Error(); }
  catch { native=unavailable();lifecycle={...lifecycle,runnerExit:1}; }
  const bytes = encodeClosed(native, lifecycle, ephemeralRemoved, source);
  exclusiveBytes(join(env.RUNNER_TEMP, WITNESS),bytes);
  process.exitCode = wrapperExit(decodeClosed(bytes));
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const action = process.argv[2];
  const noExtras = process.argv.length <= 3;
  const task = noExtras && action === "--stage" ? stage(process.env)
    : noExtras && action === "--stack-intent" ? stackIntent(process.env)
    : noExtras && action === "--stop-stack" ? stopStack(process.env)
    : noExtras && action === undefined ? run(process.env) : Promise.reject(Error("COMP003_ARGUMENT_REFUSED"));
  task.catch(() => { console.error("comp003-checkpoint-control-unavailable"); process.exitCode = 1; });
}
