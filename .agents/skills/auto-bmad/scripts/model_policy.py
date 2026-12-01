#!/usr/bin/env python3
"""Resolve released Codex family versions from the executing environment's catalog.

No bundled fallback: a failed account catalog must never invent availability.
The optional runner/catalog are injection seams for focused tests and host catalogs.
"""
from __future__ import annotations
import argparse
import json
import re
import subprocess
import shutil
import os

_PATTERN = re.compile(r"gpt-(\d+)(?:\.(\d+))?-(sol|astra|terra|luna)\Z")

def family(model):
    match = _PATTERN.fullmatch(model) if isinstance(model, str) else None
    if not match:
        raise ValueError(f"not a released family model ID: {model!r}")
    return match[3]

def codex_executable():
    # Windows shell shims can target a different catalog from CreateProcess.
    # Pin the executable for both account discovery and subsequent execution.
    binary = shutil.which("codex.exe" if os.name == "nt" else "codex")
    if not binary:
        raise ValueError("Codex executable unavailable in this execution environment")
    return binary.replace("\\", "/")

def catalog(run=None, *, cwd=None):
    executable = "codex" if run is not None else codex_executable()
    if run is None:
        def run(argv):
            result = subprocess.run(argv, capture_output=True, text=True, timeout=30, cwd=cwd)
            return result.returncode, result.stdout, result.stderr
    try:
        rc, stdout, stderr = run([executable, "debug", "models"])
        if rc:
            raise ValueError(f"Codex account catalog failed (exit {rc})")
        data = json.loads(stdout)
        entries = data.get("models") if isinstance(data, dict) else None
        if not isinstance(entries, list) or not entries:
            raise ValueError("Codex account catalog has no models")
        return entries
    except (OSError, subprocess.SubprocessError, TypeError, json.JSONDecodeError) as exc:
        raise ValueError(f"Codex account catalog unavailable: {exc}") from exc

def read_catalog(path):
    from pathlib import Path
    try:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
        entries = data.get("models") if isinstance(data, dict) else None
        if not isinstance(entries, list) or not entries:
            raise ValueError("executing host catalog must contain a nonempty models list")
        return entries
    except (OSError, UnicodeError, json.JSONDecodeError) as exc:
        raise ValueError(f"executing host catalog unreadable: {exc}") from exc

def resolve(assigned, entries=None):
    target = assigned if assigned in {"sol", "astra", "terra", "luna"} else family(assigned)
    candidates = []
    for entry in catalog() if entries is None else entries:
        if not isinstance(entry, dict):
            continue
        slug = entry.get("slug", "")
        match = _PATTERN.fullmatch(slug) if isinstance(slug, str) else None
        if (match and match[3] == target and entry.get("visibility") == "list"
                and entry.get("supported_in_api") is True):
            candidates.append(((int(match[1]), int(match[2] or 0)), slug))
    if not candidates:
        raise ValueError(f"no released available model in assigned {target} family")
    return max(candidates)[1]

def require_available(model, entries=None):
    family(model)
    models = catalog() if entries is None else entries
    if not any(isinstance(e, dict) and e.get("slug") == model
               and e.get("visibility") == "list" and e.get("supported_in_api") is True for e in models):
        raise ValueError(f"recorded model no longer available: {model}")
    return model

def require_selected(model, entries=None):
    selected = resolve(model, entries)
    if model != selected:
        raise ValueError(f"future dispatch requires newest available {family(model)} model {selected}; got {model}")
    return model

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--family", required=True, choices=("sol", "astra", "terra", "luna"))
    parser.add_argument("--model-catalog", help="Fresh actual native-host catalog JSON; not for CLI execution")
    parser.add_argument("--review-diff")
    parser.add_argument("--root")
    parser.add_argument("--effort", choices=("low", "medium", "high"), default="low")
    args = parser.parse_args()
    try:
        entries = read_catalog(args.model_catalog) if args.model_catalog else catalog(cwd=args.root)
        model = resolve(args.family, entries)
        if args.review_diff:
            if args.model_catalog:
                raise ValueError("CLI review must use its own account catalog")
            if args.family != "sol" or not args.root:
                raise ValueError("independent review requires Sol and an explicit project root")
            from pathlib import Path
            from state_update import cmd_init, cmd_route_select
            from cli_delegate import CROSS_MODEL_REVIEW_PROMPT
            args.root = str(Path(args.root).resolve())
            state = Path(args.review_diff + ".route.yaml")
            if state.exists():
                raise ValueError("review route evidence already exists; use a fresh diff path for a new assignment")
            cmd_init(state, {"story_key": "independent-review"})
            capsule = dict(phase="cross_model_layer", role="independent-reviewer", profile="diverse_review",
                           model=model, effort=args.effort, host="codex", tier="subagents", route="cli:codex",
                           escalation_reason="Independent review; actual diff risk assessed by parent")
            cmd_route_select(state, capsule, catalog_entries=entries)
            review = args.review_diff + ".review"
            prompt = CROSS_MODEL_REVIEW_PROMPT.replace("<DIFF_FILE>", args.review_diff)
            argv = [codex_executable(), "exec", "-m", model, "-c", "model_reasoning_effort=" + args.effort,
                    "-c", "approval_policy=never", "-s", "read-only", "-C", args.root,
                    "--ephemeral", "-o", review, prompt]
            result = subprocess.run(argv, stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=1200)
            if result.returncode:
                raise ValueError(f"independent reviewer failed (exit {result.returncode})")
            print(Path(review).read_text(encoding="utf-8"))
            return 0
        print(json.dumps({"family": args.family, "model": model, "source": "native-host:" + args.model_catalog if args.model_catalog else "codex debug models", "executor": None if args.model_catalog else codex_executable()}))
        return 0
    except (ValueError, OSError, subprocess.SubprocessError) as exc:
        print(json.dumps({"ok": False, "error": str(exc)}))
        return 2

if __name__ == "__main__":
    raise SystemExit(main())
