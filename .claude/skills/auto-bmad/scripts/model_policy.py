#!/usr/bin/env python3
"""Verify the exact project Codex model from the executing environment's catalog.

No bundled fallback: a failed account catalog must never invent availability.
The optional runner/catalog are injection seams for focused tests and host catalogs.
"""
from __future__ import annotations
import argparse
import json
import re
import tomllib
from pathlib import Path
import subprocess
import shutil
import os

# This file runs from the qualified workflow checkout. A review's --root,
# working directory and candidate profiles do not select execution policy.
WORKFLOW_ROOT = Path(__file__).resolve().parents[4]


def configured_model() -> str:
    path = WORKFLOW_ROOT / ".codex" / "config.toml"
    try:
        model = tomllib.loads(path.read_text(encoding="utf-8")).get("model")
    except (OSError, ValueError) as exc:
        raise ValueError(f"cannot read project model from {path}: {exc}") from exc
    # The same opaque ID also appears in generated YAML and shell commands.
    if not isinstance(model, str) or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._:/+-]*", model):
        raise ValueError(f"invalid project model in {path}")
    return model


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
            result = subprocess.run(argv, capture_output=True, encoding="utf-8", timeout=30, cwd=cwd)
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
    except (OSError, subprocess.SubprocessError, TypeError, UnicodeError, json.JSONDecodeError) as exc:
        raise ValueError(f"Codex account catalog unavailable: {exc}") from exc

def read_catalog(path):
    try:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
        entries = data.get("models") if isinstance(data, dict) else None
        if not isinstance(entries, list) or not entries:
            raise ValueError("executing host catalog must contain a nonempty models list")
        return entries
    except (OSError, UnicodeError, json.JSONDecodeError) as exc:
        raise ValueError(f"executing host catalog unreadable: {exc}") from exc

def resolve(entries=None, *, cwd=None, phase=None, nested=False) -> str:
    model = configured_model()
    if entries is None:
        entries = catalog(cwd=cwd)
    if not any(isinstance(e, dict) and e.get("slug") == model
               and e.get("visibility") == "list" and e.get("supported_in_api") is True
               for e in entries):
        raise ValueError(f"exact model unavailable: {model}")
    if phase in ("build", "followup_review", "final_convergence"):
        # A resumed task can encounter a different executor after preflight.
        # Reuse the current account snapshot and apply the same nesting gate.
        from preflight import _classify_codex_nesting
        verdict = _classify_codex_nesting(
            "codex", "subagents" if nested else "inline", WORKFLOW_ROOT,
            os.environ, Path.home(), [model], None, entries=entries)
        if verdict["status"] != "ok":
            raise ValueError(verdict["detail"])
    return model


def speed_args(model, entries):
    """Only request Fast for the exact eligible executor in this launch's catalog."""
    for entry in entries:
        if (isinstance(entry, dict) and entry.get("slug") == model
                and entry.get("visibility") == "list" and entry.get("supported_in_api") is True):
            tiers = entry.get("service_tiers")
            if isinstance(tiers, list) and any(
                    isinstance(t, dict) and t.get("id") == "priority" for t in tiers):
                return ["-c", "service_tier=fast"]
    return []


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model-catalog", help="Fresh actual native-host catalog JSON; not for CLI execution")
    parser.add_argument("--review-diff")
    parser.add_argument("--root")
    parser.add_argument("--effort", choices=("low", "medium", "high"), default="low")
    args = parser.parse_args()
    try:
        entries = read_catalog(args.model_catalog) if args.model_catalog else catalog(cwd=args.root)
        model = resolve(entries)
        if args.review_diff:
            if args.model_catalog:
                raise ValueError("CLI review must use its own account catalog")
            if not args.root:
                raise ValueError("independent review requires an explicit project root")
            from cli_delegate import CROSS_MODEL_REVIEW_PROMPT
            args.root = str(Path(args.root).resolve(strict=True))
            diff = Path(args.review_diff).resolve(strict=True)
            review = str(diff) + ".review"
            # Reserve the result before dispatch, including concurrent callers.
            # A failed or uncertain run needs a fresh diff path before retry.
            try:
                Path(review).touch(exist_ok=False)
            except FileExistsError as exc:
                raise ValueError("review result already reserved; use a fresh diff path") from exc
            prompt = CROSS_MODEL_REVIEW_PROMPT.replace("<DIFF_FILE>", str(diff))
            argv = [codex_executable(), "exec", *speed_args(model, entries), "-m", model, "-c", "model_reasoning_effort=" + args.effort,
                    "-c", "approval_policy=never", "-s", "read-only", "-C", args.root,
                    "--ephemeral", "-o", review, prompt]
            result = subprocess.run(argv, stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=1200)
            if result.returncode:
                raise ValueError(f"independent reviewer failed (exit {result.returncode})")
            output = Path(review).read_text(encoding="utf-8")
            if not output.strip():
                raise ValueError("independent reviewer returned no result")
            print(output)
            return 0
        print(json.dumps({"model": model, "source": "native-host:" + args.model_catalog if args.model_catalog else "codex debug models", "executor": None if args.model_catalog else codex_executable()}))
        return 0
    except (ValueError, OSError, subprocess.SubprocessError) as exc:
        print(json.dumps({"ok": False, "error": str(exc)}))
        return 2

if __name__ == "__main__":
    raise SystemExit(main())
