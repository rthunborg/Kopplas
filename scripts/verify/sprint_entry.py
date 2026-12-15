"""Read-only check of one independently approved backlog registration commit.

Use a trusted checkout and an independently retained scope SHA-256. A match
confers no rights and says nothing about current tip freshness or other writers.
--base and --candidate are full lowercase Git commit IDs. The candidate must
be a single-parent child that changes only the regular sprint file.

--scope is UTF-8 JSON with exactly these fields. --scope-sha256 pins its raw
bytes separately from the candidate.
    base              same full commit ID as --base
    path              _bmad-output/implementation-artifacts/sprint-status.yaml
    before_sha256     lowercase SHA-256 of the baseline sprint blob
    after_sha256      lowercase SHA-256 of the approved resulting blob
    epic              positive integer for one empty backlog epic
    before_comment    old epic comment text without the "  # " prefix
    after_comment     approved replacement, same format
    keys              ordered nonempty array of unsplit N-S-lowercase-slug keys

Local proof requires full history including #181 and #182.
    python -B scripts/verify/test_sprint_entry.py
"""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]
SPRINT = "_bmad-output/implementation-artifacts/sprint-status.yaml"
PICKER = ROOT / ".agents/skills/auto-bmad/scripts/story_plan.py"
FIELDS = {"base", "path", "before_sha256", "after_sha256", "epic",
          "before_comment", "after_comment", "keys"}


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def unique_object(items):
    result = dict(items)
    require(len(items) == len(result), "duplicate scope field")
    return result


def git(*args):
    # No replacement objects, lazy network fetches, external index or repo overrides.
    return subprocess.check_output(
        ["git", "--no-optional-locks", "--no-replace-objects", "--no-lazy-fetch", *args],
        cwd=ROOT, env={k: v for k, v in os.environ.items() if not k.startswith("GIT_")},
        stderr=subprocess.DEVNULL, timeout=15,
    )


def sprint_blobs(base, candidate):
    for oid in (base, candidate):
        require(re.fullmatch("[0-9a-f]{40}", oid), "full commit SHA required")
        require(git("cat-file", "-t", oid) == b"commit\n", "expected commit")
    header = git("cat-file", "commit", candidate).partition(b"\n\n")[0]
    parents = [line[7:] for line in header.split(b"\n") if line.startswith(b"parent ")]
    require(parents == [base.encode()], "candidate must directly follow the approved base")
    delta = git("diff-tree", "-r", "--raw", "--no-abbrev", "--no-renames",
                "--ignore-submodules=none", "-z", base, candidate)
    change = re.fullmatch(rb":100644 100644 ([0-9a-f]{40}) ([0-9a-f]{40}) M\0"
                          + re.escape(SPRINT.encode()) + rb"\0", delta)
    require(change, "only the regular sprint file may change")
    return tuple(git("cat-file", "blob", oid.decode()) for oid in change.groups())


def check_picker(text, epic, keys):
    # Load only the trusted local picker. Supply the immutable Git blob to its
    # read seam in this private module instance, without a temporary checkout.
    spec = importlib.util.spec_from_file_location("story_plan", PICKER)
    picker = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(picker)
    picker._read_text = lambda path: (text, None)
    result = picker.build_epic_result(ROOT / SPRINT, str(epic))
    require(not result["hard_stop"] and result["epic_status"] == "backlog"
            and result["retrospective_status"] == "optional"
            and [(r["key"], r["status"]) for r in result["epic_stories"]]
            == [(key, "backlog") for key in keys], "picker disagrees with approved order")


def sprint_section(text):
    # The picker reads the first block. Restrict the entire top-level mapping
    # so another YAML reader cannot select a second explicit or escaped key.
    reason = "expected one canonical LF sprint block and unique plain top-level keys"
    require("\r" not in text, reason)
    lines = text.split("\n")
    top = {}
    for index, line in enumerate(lines):
        if not line or line.startswith("#"):
            continue
        if line.startswith(" "):
            require(not re.match(r"""['"]?development_status['"]?\s*:""", line.lstrip()), reason)
            continue
        key = re.fullmatch(r"([a-z][a-z0-9_]*):(?: .*)?", line)
        require(key and key[1] not in top, reason)
        top[key[1]] = index
    start = top.get("development_status")
    require(start is not None and lines[start] == "development_status:", reason)
    return "\n".join(lines[start + 1:])


def check_registration(scope, before, after):
    require(set(scope) == FIELDS and scope["path"] == SPRINT, "unsupported scope")
    require(hashlib.sha256(before).hexdigest() == scope["before_sha256"], "stale sprint")
    require(hashlib.sha256(after).hexdigest() == scope["after_sha256"], "wrong postimage")
    epic, keys = scope["epic"], scope["keys"]
    require(type(epic) is int and epic > 0 and isinstance(keys, list) and keys,
            "one epic and a nonempty key list required")
    numbers = set()
    for key in keys:
        match = re.fullmatch(rf"{epic}-([1-9][0-9]*)-[a-z0-9]+(?:-[a-z0-9]+)*", key)
        require(match and match[1] not in numbers, "invalid or repeated story identity")
        numbers.add(match[1])

    old, new = scope["before_comment"], scope["after_comment"]
    require(all(isinstance(s, str) and s and s.isprintable() and s == s.strip()
                for s in (old, new)), "expected single-line epic comments")
    text = before.decode("utf-8")
    section = sprint_section(text)
    anchor = f"  epic-{epic}: backlog  # {old}\n"
    # The canonical picker ignores quoted keys and empty values. Fail closed
    # on ambiguous spellings, including folded or aliased pre-existing keys.
    seen = set()
    # The pilot bases wrap the done value on 8-1 and 11-2. Join these
    # historical lines only for key checks, never in the compared blobs.
    rows = re.sub(r"(?m)^(  (?:8-1|11-2)-[a-z0-9-]+: )\n    done$", r"\1done", section)
    for line in rows.splitlines():
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        if not line.startswith(" "):
            break
        match = re.fullmatch(r"  (epic-[1-9][0-9]*(?:-retrospective)?|"
                             r"[1-9][0-9]*-[1-9][0-9]*[a-z]?-[a-z0-9-]+): [a-z-]+ *(?:#.*)?", line)
        require(match, "noncanonical sprint key")
        require(match[1] not in seen, "duplicate sprint key")
        seen.add(match[1])
        require(not match[1].startswith(f"{epic}-"), "epic already has stories")
        if match[1] == f"epic-{epic}":
            require(line + "\n" == anchor, "stale epic comment")
    require(f"epic-{epic}" in seen and text.count("\n" + anchor) == 1
            and anchor + f"  epic-{epic}-retrospective: optional\n" in section,
            "expected a single empty backlog epic")
    replacement = f"  epic-{epic}: backlog  # {new}\n" + "".join(
        f"  {key}: backlog\n" for key in keys)
    expected = text.replace("\n" + anchor, "\n" + replacement)
    require(after == expected.encode(), "unapproved sprint changes")
    check_picker(expected, epic, keys)


def verify(raw, digest, base, candidate):
    require(hashlib.sha256(raw).hexdigest() == digest, "scope digest mismatch")
    scope = json.loads(raw.decode("utf-8"), object_pairs_hook=unique_object)
    require(isinstance(scope, dict) and scope.get("base") == base, "scope base mismatch")
    check_registration(scope, *sprint_blobs(base, candidate))
    return {"ok": True, "base": base, "candidate": candidate,
            "scope_sha256": digest, "keys": scope["keys"]}


def main():
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--scope", type=Path, required=True)
    parser.add_argument("--scope-sha256", required=True)
    parser.add_argument("--base", required=True)
    parser.add_argument("--candidate", required=True)
    args = parser.parse_args()
    try:
        result = verify(args.scope.read_bytes(), args.scope_sha256, args.base, args.candidate)
    except (OSError, subprocess.SubprocessError, TypeError, RecursionError):
        result = {"ok": False, "reason": "unavailable input or invalid scope type"}
    except ValueError as exc:
        result = {"ok": False, "reason": str(exc)}
    print(json.dumps(result))
    return 0 if result["ok"] else 1


if __name__ == "__main__":
    sys.dont_write_bytecode = True
    sys.exit(main())
