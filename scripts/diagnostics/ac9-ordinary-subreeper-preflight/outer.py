"""Fixed inert AC9 foreground binder and closed notice producer."""

import hashlib
import os
from pathlib import Path
import re
import selectors
import stat
import subprocess
import sys
import tempfile
import time


WORKFLOW = ".github/workflows/epic-15-ac9-ordinary-subreeper-preflight.yml"
PREFIX = "scripts/diagnostics/ac9-ordinary-subreeper-preflight"
TITLE = "AC9 ordinary synthetic settlement preflight"
REF = "refs/heads/codex/diag-e15-ac9-ordinary-subreeper-20261206"
JOB = "ac9-ordinary-subreeper-preflight"
REPO = "rthunborg/Kopplas"
PARENT = "997dbcd0e3eb7c825682cbe48b329337c1e6333c"
PYTHON = "/usr/bin/python3"
PAIRS = {
    "ac9-ordinary-subreeper-preflight-02.py": (
        14910, "2011bb37778d8f2d349323bc48090c7249b5c86faa7b726ecc69acf0d3755be6",
    ),
    "ac9-final-owned-echild-v02.py": (
        1286, "57eb61b59260adfcf83293cc4ca199de1ecc30811e68112bd47f1e70aa35a5c5",
    ),
}
PATHS = {WORKFLOW, f"{PREFIX}/outer.py", *(f"{PREFIX}/{name}" for name in PAIRS)}
NATIVE_OK = (b'{"disposition":"OBSERVED","gracefulWait":{"root":15,"leaf":0},'
             b'"forcedWait":{"root":15,"leaf":9},"acceptance":0}\n')
NATIVE_REFUSAL = b'{"disposition":"UNAVAILABLE","acceptance":0}\n'
MESSAGES = {
    "OBSERVED": "AC9_SUBREAPER_V1 OBSERVED TERM15_EXIT0 TERM15_KILL9 EOF ECHILD ACCEPTANCE0",
    "NATIVE_REFUSED": "AC9_SUBREAPER_V1 NATIVE_REFUSED ACCEPTANCE0",
    "UNAVAILABLE": "AC9_SUBREAPER_V1 UNAVAILABLE ACCEPTANCE0",
}


def need(condition):
    if not condition:
        raise ValueError("AC9_SUBREAPER_UNAVAILABLE")


def remaining(deadline):
    left = deadline - time.monotonic()
    need(left > 0)
    return left


def captured(argv, cwd, env, seconds, cap):
    # This wants only stdout on an exact, small, non-shell foreground command.
    # Any stderr byte, failed settlement, overflow, or late output refuses.
    output = bytearray()
    deadline = time.monotonic() + seconds
    process = subprocess.Popen(
        argv, cwd=cwd, env=env, stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, close_fds=True,
    )
    try:
        with selectors.DefaultSelector() as selector:
            selector.register(process.stdout, selectors.EVENT_READ, True)
            selector.register(process.stderr, selectors.EVENT_READ, False)
            while selector.get_map():
                events = selector.select(remaining(deadline))
                need(events)
                for key, _ in events:
                    chunk = os.read(key.fd, cap - len(output) + 1 if key.data else 1)
                    if not chunk:
                        selector.unregister(key.fileobj)
                    else:
                        need(key.data and len(output) + len(chunk) <= cap)
                        output.extend(chunk)
            native = process.wait(timeout=remaining(deadline))
            remaining(deadline)
            return native, bytes(output)
    finally:
        output[:] = bytes(len(output))
        if process.poll() is None:
            process.kill()
            try:
                process.wait(timeout=0.25)
            except subprocess.TimeoutExpired:
                pass
        process.stdout.close()
        process.stderr.close()


def fingerprint(item):
    return (item.st_dev, item.st_ino, item.st_size, item.st_mode, item.st_uid,
            item.st_gid, item.st_mtime_ns, item.st_ctime_ns)


def pinned_local(path, expected):
    size, digest = expected
    initial = path.lstat()
    need(stat.S_ISREG(initial.st_mode) and initial.st_size == size and initial.st_nlink == 1)
    fd = os.open(path, os.O_RDONLY | os.O_NONBLOCK | os.O_NOFOLLOW | os.O_CLOEXEC)
    with os.fdopen(fd, "rb") as stream:
        need(fingerprint(os.fstat(stream.fileno())) == fingerprint(initial))
        raw = stream.read(size + 1)
        need(fingerprint(os.fstat(stream.fileno())) == fingerprint(initial)
             and fingerprint(path.lstat()) == fingerprint(initial))
    need(len(raw) == size and hashlib.sha256(raw).hexdigest() == digest)
    return raw


def ancestry_and_paths(workspace, head, git_env):
    native, lineage = captured(["/usr/bin/git", "rev-list", "--parents", "-n1", "HEAD"],
                               workspace, git_env, 2, 128)
    need(native == 0 and lineage == f"{head} {PARENT}\n".encode("ascii"))
    native, raw_delta = captured(
        ["/usr/bin/git", "diff-tree", "--no-commit-id", "--name-status", "-z", "--no-renames",
         "-r", PARENT, head], workspace, git_env, 2, 512,
    )
    entries = raw_delta.decode("ascii").split("\x00")
    need(native == 0 and len(entries) == 2 * len(PATHS) + 1 and entries[-1] == ""
         and all(status == "A" for status in entries[0:-1:2])
         and set(entries[1:-1:2]) == PATHS)


def bind(env):
    carried = {"CI": "true", "GITHUB_ACTIONS": "true", "RUNNER_ENVIRONMENT": "github-hosted",
               "RUNNER_OS": "Linux", "RUNNER_ARCH": "X64", "GITHUB_RUN_ATTEMPT": "1"}
    head = env.get("GITHUB_SHA")
    need(type(head) is str and re.fullmatch(r"[a-f0-9]{40}", head) and head != PARENT)
    expected = dict(carried, GITHUB_REF=REF, GITHUB_EVENT_NAME="push", GITHUB_JOB=JOB,
                    GITHUB_REPOSITORY=REPO, GITHUB_REPOSITORY_ID="1269069679",
                    GITHUB_ACTOR="rthunborg", GITHUB_ACTOR_ID="53317458",
                    GITHUB_TRIGGERING_ACTOR="rthunborg", GITHUB_WORKFLOW_SHA=head,
                    GITHUB_WORKFLOW_REF=f"{REPO}/{WORKFLOW}@{REF}")
    need(all(env.get(name) == value for name, value in expected.items()))
    need(sys.platform == "linux" and os.getuid() == os.geteuid() and os.getuid() != 0
         and sys.executable == PYTHON and sys.version_info[:2] == (3, 12))
    workspace = Path(env["GITHUB_WORKSPACE"])
    need(workspace.is_absolute() and workspace.resolve(strict=True) == workspace and Path.cwd() == workspace)
    for folder in (workspace / "scripts", workspace / "scripts" / "diagnostics", workspace / PREFIX):
        need(stat.S_ISDIR(folder.lstat().st_mode))
    return workspace, head, carried


def project(returned, raw):
    if type(returned) is int and returned == 0 and raw == NATIVE_OK:
        return "OBSERVED"
    if type(returned) is int and returned == 2 and raw == NATIVE_REFUSAL:
        return "NATIVE_REFUSED"
    return "UNAVAILABLE"


def main():
    result = "UNAVAILABLE"
    try:
        workspace, head, carried = bind(os.environ)
        ancestry_and_paths(workspace, head, {"GIT_CONFIG_NOSYSTEM": "1", "GIT_CONFIG_GLOBAL": "/dev/null",
                                            "GIT_OPTIONAL_LOCKS": "0", "LC_ALL": "C"})
        with tempfile.TemporaryDirectory(prefix="ac9-ordinary-preflight-") as created:
            private = Path(created)
            info = private.lstat()
            need(info.st_uid == os.getuid() and stat.S_ISDIR(info.st_mode)
                 and stat.S_IMODE(info.st_mode) == 0o700)
            for name, expected in PAIRS.items():
                raw = pinned_local(workspace / PREFIX / name, expected)
                with (private / name).open("xb") as file:
                    need(file.write(raw) == len(raw))
            native, raw = captured(
                [PYTHON, "-I", "-B", str(private / "ac9-ordinary-subreeper-preflight-02.py"),
                 "--run-inert-pair"], private, carried, 14, 256,
            )
            result = project(native, raw)
    except Exception:
        result = "UNAVAILABLE"
    print(f"::notice file={WORKFLOW},line=1,title={TITLE}::{MESSAGES[result]}", flush=True)
    return 0 if result == "OBSERVED" else 2


if __name__ == "__main__":
    sys.exit(main())
