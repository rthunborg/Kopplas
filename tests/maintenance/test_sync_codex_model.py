"""Exercise the actual offline generator in a disposable workflow checkout."""
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import tomllib
import unittest


REPO = Path(__file__).resolve().parents[2]
SYNC = "scripts/maintenance/sync_codex_model.py"
SKILL = ".agents/skills/auto-bmad"
LIVE = "_bmad-output/auto-bmad/config.yaml"


class SyncCodexModelTests(unittest.TestCase):
    def test_change_one_setting_regenerates_only_model_fields(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        files = [
            SYNC, ".codex/config.toml", LIVE, ".github/workflows/pr-feedback.yml",
            "_bmad/custom/bmad-build-auto.toml", ".agents/skills/bmad-build-auto/customize.toml",
            ".claude/skills/auto-bmad/assets/profiles.yaml", f"{SKILL}/assets/profiles.yaml",
            f"{SKILL}/assets/module.yaml", f"{SKILL}/assets/bmad-custom/bmad-build-auto.toml",
            *(f"{SKILL}/scripts/{name}.py" for name in
              ("model_policy", "cli_delegate", "config_plan", "build_auto_custom")),
            *(p.relative_to(REPO) for p in (REPO / ".codex/agents").glob("*.toml")),
        ]
        for path in files:
            (root / path).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(REPO / path, root / path)

        def run(expected, *args):
            result = subprocess.run([sys.executable, "-B", root / SYNC, *args], cwd=root,
                                    capture_output=True, encoding="utf-8", timeout=30)
            self.assertEqual(expected, result.returncode, result.stdout + result.stderr)

        def snapshot():
            return {p.relative_to(root): p.read_bytes() for p in root.rglob("*") if p.is_file()}

        config = root / ".codex/config.toml"
        model = tomllib.loads(config.read_text(encoding="utf-8"))["model"]
        # A YAML boolean lookalike must remain a string in both profiles and GitHub Actions.
        new = b"true" if model != "true" else b"false"
        literal = b'"' + new + b'"'
        config.write_bytes(re.sub(rb'^model = "[^"]+"', b"model = " + literal, config.read_bytes()))
        with (root / LIVE).open("ab") as live:
            live.write(b'\nlocal_note: "keep me" # unrelated customization\n')

        before = snapshot()
        times = {path: (root / path).stat().st_mtime_ns for path in before}
        run(1, "--check")
        self.assertEqual(before, snapshot())
        self.assertEqual(times, {path: (root / path).stat().st_mtime_ns for path in before})
        run(0)
        after = snapshot()
        # Compare every byte, including all efforts, permissions, other providers and author hooks.
        self.assertEqual(before.keys(), after.keys())
        for path, data in before.items():
            expected = data
            if path == Path(".codex/config.toml") or path.parent == Path(".codex/agents"):
                key = b"default_subagent_model" if path.name == "config.toml" else b"model"
                expected = re.sub(rb'(?m)^' + key + rb' = "[^"]+"', key + b" = " + literal, data)
            elif path.name == "profiles.yaml" or path == Path(LIVE):
                expected, count = re.subn(rb'(?m)^(    codex:\r?\n      model: )\S+',
                                          lambda m: m[1] + literal, data)
                self.assertEqual(5, count)
            elif path.name == "pr-feedback.yml":
                expected = re.sub(rb"(?m)^          model: \S+", b"          model: " + literal, data)
            elif path == Path("_bmad/custom/bmad-build-auto.toml"):
                expected = data.replace(b"`" + model.encode() + b"`", b"`" + new + b"`")
            self.assertEqual(expected, after[path], str(path))
        run(0, "--check")
        run(0)
        self.assertEqual(after, snapshot())


if __name__ == "__main__":
    unittest.main()
