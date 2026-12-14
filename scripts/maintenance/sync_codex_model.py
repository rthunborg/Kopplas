#!/usr/bin/env python3
"""Regenerate static Codex model fields from this workflow's .codex/config.toml.

Run with --check to report drift without writing, accessing a catalog or launching a review.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import re
import sys
import tomllib

ROOT = Path(__file__).resolve().parents[2]
sys.dont_write_bytecode = True
sys.path.insert(0, str(ROOT / ".agents/skills/auto-bmad/scripts"))

import build_auto_custom
import config_plan
from model_policy import configured_model

CONFIG = ROOT / ".codex/config.toml"
LIVE = ROOT / "_bmad-output/auto-bmad/config.yaml"
FEEDBACK = ROOT / ".github/workflows/pr-feedback.yml"


def replace_one(path: Path, text: str, pattern: str, value: str) -> str:
    updated, count = re.subn(pattern, lambda m: m[1] + value, text, flags=re.MULTILINE)
    if count != 1:
        raise ValueError(f"{path}: expected one model setting, found {count}")
    return updated


def generated(model: str):
    """Preserve unrelated text, comments and line endings in static formats."""
    for path in [CONFIG, *sorted((ROOT / ".codex/agents").glob("*.toml"))]:
        key = "default_subagent_model" if path == CONFIG else "model"
        original = config_plan._read_text(path)
        updated = replace_one(path, original, rf"""^({key}[ \t]*=[ \t]*)(?:"[^"\r\n]*"|'[^'\r\n]*')""",
                              json.dumps(model))
        parsed = tomllib.loads(updated)
        if (parsed["agents"] if path == CONFIG else parsed).get(key) != model:
            raise ValueError(f"{path}: missing {key} in expected table")
        yield path, original, updated

    for path in (ROOT / ".agents/skills/auto-bmad/assets/profiles.yaml",
                 ROOT / ".claude/skills/auto-bmad/assets/profiles.yaml", LIVE):
        original = config_plan._read_text(path)
        updated = config_plan.sync_codex_profiles(original, model)
        lines = updated.splitlines(keepends=True)
        profiles = config_plan.parse_profiles_blocks(lines, config_plan.find_block(lines, "profiles"))
        if not profiles or any(
            config_plan._profile_leaf_values(lines, p["start"], p["end"]).get("codex:model") != model
            for p in profiles.values() if path != LIVE or "codex:" in p["keys"]
        ):
            raise ValueError(f"{path}: missing or unsupported Codex model field")
        yield path, original, updated

    # This workflow is loaded from main. Never use a contributor's model or config at runtime.
    original = config_plan._read_text(FEEDBACK)
    value = config_plan.yaml_model(model)
    yield FEEDBACK, original, replace_one(FEEDBACK, original, r"^(          model:[ \t]*)[^\s#]+", value)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="report stale files without writing")
    args = parser.parse_args()
    changes = [(path, updated) for path, original, updated in generated(configured_model())
               if updated != original]
    for path, updated in changes:
        print(path.relative_to(ROOT))
        if not args.check:
            config_plan._write_text(path, updated)

    # Reuse the managed-region generator so author hooks and customizations survive.
    review = argparse.Namespace(project_root=str(ROOT), config=str(LIVE), asset=None,
                                profiles_source=None, module_yaml=None, skills_dirs=".agents/skills")
    operation = build_auto_custom.run_check if args.check else build_auto_custom.run_apply
    result, status = operation(review)
    if result["status"] not in ("fresh", "noop"):
        print(build_auto_custom.TARGET_REL, result["status"], *result["errors"])
    return status or int(args.check and bool(changes))


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, ValueError, config_plan.ConfigIOError, build_auto_custom.BuildError) as exc:
        sys.exit(f"Cannot synchronize Codex settings: {exc}")
