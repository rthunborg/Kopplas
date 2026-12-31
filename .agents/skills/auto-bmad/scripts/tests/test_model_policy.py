"""Current policy for new and existing assignments. No live execution."""
import contextlib
import io
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

SCRIPTS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SCRIPTS))
import model_policy as policy
import state_plan
import state_update as state
import effort_policy
import cli_delegate as cli
import preflight


def entry(model, **kwargs):
    return dict(slug=model, visibility="list", supported_in_api=True, multi_agent_version="v2", **kwargs)

CURRENT = "opaque-executor"
DECOY = "unrelated-executor"
CATALOG = [entry(CURRENT, service_tiers=[{"id": "priority"}]), entry(DECOY), entry(CURRENT + "-preview")]


class ModelPolicyTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        workflow = self.root / "protected"
        self.setting = workflow / ".codex/config.toml"
        self.setting.parent.mkdir(parents=True)
        self.setting.write_text(f'model = "{CURRENT}"\n[agents]\nmax_depth = 1\n', encoding="utf-8")
        self.candidate = self.root / "candidate"
        (self.candidate / ".codex").mkdir(parents=True)
        (self.candidate / ".codex/config.toml").write_text(f'model = "{DECOY}"', encoding="utf-8")
        for key, value in (("WORKFLOW_ROOT", workflow), ("codex_executable", lambda: "/qualified/codex")):
            patcher = patch.object(policy, key, value)
            patcher.start()
            self.addCleanup(patcher.stop)
        self.config = self.candidate / "config.yaml"
        source = (SCRIPTS.parent / "assets/profiles.yaml").read_text(encoding="utf-8")
        self.config.write_text("delegation:\n  cli_phases:\n    build: codex\n"
                               "code_review:\n  cross_model_layer: codex\n" + source, encoding="utf-8")
        self.sf = self.root / "state.yaml"
        state.cmd_init(self.sf, {"story_key": "routing-task"})

    def run_cli(self, *args):
        argv = ["cli_delegate.py", "--config", str(self.config), "--project-root", str(self.candidate),
                "--story-key", "routing-task", *args]
        with patch.object(sys, "argv", argv), contextlib.redirect_stdout(io.StringIO()) as out, \
                patch.object(cli, "validate", side_effect=lambda plan, *a, **kw: plan.update(ok=True)):
            rc = cli.main()
        return rc, json.loads(out.getvalue())

    def test_malformed_catalog_capability_warning_and_exact_preflight_executable(self):
        models, error = preflight._probe_codex_model_versions(lambda argv: (0, '{"models":[null,{}, {"slug":""}]}', ""))
        self.assertEqual({}, models)
        self.assertIn("no named models", error)
        result = type("Result", (), {"returncode": 0, "stdout": "{}", "stderr": ""})()
        with patch.object(preflight.subprocess, "run", return_value=result) as run:
            preflight.real_runner(["codex", "debug", "models"])
            self.assertEqual("/qualified/codex", run.call_args.args[0][0])

    def test_auth_validation_probes_the_recorded_executable_even_on_codex_host(self):
        plan = dict(tool="codex", phase="build", executor="/qualified/codex", errors=[])
        with patch.object(cli.shutil, "which", return_value="/qualified/codex"), patch.object(cli, "_skills_dirs", return_value=[]), patch.object(cli, "_probe_auth", return_value=("ok", None)) as probe:
            cli.validate(plan, "/project", host="codex")
            probe.assert_called_once_with("codex", "/qualified/codex")
            self.assertEqual("/qualified/codex", plan["validation"]["binary_path"])

    def test_dispatch_reads_current_config_and_exact_visible_catalog_entry(self):
        for phase in state._GOVERNED_CODEX_ROUTES:
            self.assertEqual(CURRENT, effort_policy.select_effort(phase, catalog_entries=CATALOG)["model"])
        for override in ([], [dict(entry(CURRENT), visibility="hide")],
                         [dict(entry(CURRENT), supported_in_api=False)]):
            entries = CATALOG[1:] + override
            with self.assertRaisesRegex(ValueError, "exact model unavailable"):
                effort_policy.select_effort("build", catalog_entries=entries)
        for text in ("", "model = 12", 'model = ""', 'model = "bad option"', "[invalid"):
            self.setting.write_text(text, encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "project model"):
                policy.resolve(CATALOG)

    def test_catalog_probe_reused_by_preflight_and_fails_closed(self):
        runner = lambda argv: (0, json.dumps({"models": CATALOG}), "")
        models, error = preflight._probe_codex_model_versions(runner)
        self.assertIsNone(error)
        self.assertEqual("v2", models[CURRENT])
        for result in ((1, "", "denied"), (0, "not-json", ""), (0, "{}", "")):
            with self.assertRaises(ValueError):
                policy.catalog(lambda argv: result)

    def test_identical_resume_rechecks_catalog_without_writing_a_model(self):
        request = effort_policy.select_effort("build", ["rbac"], catalog_entries=CATALOG)
        first = state.cmd_route_select(self.sf, request, catalog_entries=CATALOG)
        self.assertEqual(CURRENT, first["selection"]["model"])
        before = self.sf.read_bytes()
        self.assertNotIn(CURRENT.encode(), before)
        self.assertNotIn(b"selected_model", before)
        self.assertEqual(["rbac"], state_plan.read_state_file(self.sf)["selected_risk_domains"])
        for version in ("disabled", "unknown", "v1"):
            with self.subTest(version=version), self.assertRaises(state.ContractError):
                state.cmd_route_select(self.sf, request, catalog_entries=[dict(entry(CURRENT), multi_agent_version=version)])
        with self.assertRaisesRegex(state.ContractError, "exact model unavailable"):
            state.cmd_route_select(self.sf, request, catalog_entries=CATALOG[1:])
        self.setting.write_text(f'model = "{DECOY}"', encoding="utf-8")
        resumed = state.cmd_route_select(self.sf, request, catalog_entries=CATALOG)
        self.assertEqual(DECOY, resumed["selection"]["model"])
        self.assertTrue(resumed["resumed"])
        self.assertEqual(before, self.sf.read_bytes())

    def test_historical_metadata_is_ignored_in_resume_and_effort_floor_remains(self):
        request = effort_policy.select_effort("build", route="cli:codex", catalog_entries=CATALOG)
        request.pop("model")
        state.cmd_route_select(self.sf, request, catalog_entries=CATALOG)
        with self.sf.open("a", encoding="utf-8") as fh:
            fh.write("selected_model: ignored-arbitrary-value\n")
        self.assertNotIn("selected_model", state_plan.read_state_file(self.sf))
        self.assertTrue(state.cmd_route_select(self.sf, request, catalog_entries=CATALOG)["resumed"])
        with self.assertRaisesRegex(state.ContractError, "escalation_reason"):
            state.cmd_route_select(self.sf, dict(request, effort="high", escalation_reason=""), catalog_entries=CATALOG)
        high = dict(request, risk_domains=["permissions"], effort="high", escalation_reason="permissions")
        state.cmd_route_select(self.sf, high, catalog_entries=CATALOG)
        with self.assertRaisesRegex(state.ContractError, "downgrade"):
            state.cmd_route_select(self.sf, request, catalog_entries=CATALOG)
        saved = state.load_state(self.sf)
        self.assertNotIn("selected_model", saved)
        self.assertTrue(all("model" not in json.loads(e) for e in saved["routing_ledger"]))

    def test_native_preflight_never_substitutes_an_installed_cli(self):
        path = self.root / "catalog.json"
        flags = ["preflight.py", "--host", "codex", "--tier", "subagents",
                 "--project-root", str(self.candidate), "--model-catalog", str(path)]
        preflight._write_bmad_project(self.candidate)
        run = preflight._fake_runner(preflight._ALL_OK)
        with patch.object(sys, "argv", flags), patch.object(preflight, "real_runner", side_effect=lambda argv, **_: run(argv)), \
                patch.object(preflight.shutil, "which", return_value=None), patch.object(policy, "catalog") as probe:
            for entries, expected in ((CATALOG, "ok"), (CATALOG[1:], "hard_stop")):
                path.write_text(json.dumps({"models": entries}), encoding="utf-8")
                with contextlib.redirect_stdout(io.StringIO()) as out:
                    preflight.main()
                result = json.loads(out.getvalue())["nesting"]
                self.assertEqual(expected, result["status"], result)
                self.assertIn("native-host:catalog", result["sources"])
            probe.assert_not_called()
        with patch.object(policy, "catalog", side_effect=ValueError("CLI unavailable")):
            result = preflight.preflight(self.candidate, host="codex", tier="subagents",
                                         run=run, which=lambda name: None, env={}, home=self.root)
            self.assertEqual("hard_stop", result["nesting"]["status"])
            self.assertIn("CLI unavailable", result["nesting"]["detail"])

    def test_interleaved_review_keeps_build_floor_until_explicit_completion(self):
        def select(phase, domains=()):
            return effort_policy.select_effort(phase, domains, route="cli:codex", catalog_entries=CATALOG)
        high = select("build", ["rls"])
        low = select("build")
        state.cmd_route_select(self.sf, high, catalog_entries=CATALOG)
        state.cmd_route_select(self.sf, select("cross_model_layer"), catalog_entries=CATALOG)
        state.cmd_phase_done(self.sf, 2, None)
        before = self.sf.read_bytes()
        with self.assertRaisesRegex(state.ContractError, "downgrade"):
            state.cmd_route_select(self.sf, low, catalog_entries=CATALOG)
        self.assertEqual(before, self.sf.read_bytes())
        state.cmd_route_select(self.sf, high, catalog_entries=CATALOG)
        state.cmd_phase_done(self.sf, 5, None)
        self.assertIsNone(state.load_state(self.sf)["selected_phase"])
        result = state.cmd_route_select(self.sf, low, catalog_entries=CATALOG)
        self.assertEqual("low", result["selection"]["effort"])

    def test_flat_work_record_without_ledger_retains_unfinished_effort(self):
        state.cmd_set(self.sf, {"selected_phase": "build", "selected_effort": "high",
                                "selected_host": "codex", "selected_risk_domains": ["rls"]})
        review = effort_policy.select_effort("cross_model_layer", catalog_entries=CATALOG)
        state.cmd_route_select(self.sf, review, catalog_entries=CATALOG)
        retry = effort_policy.select_effort("build", catalog_entries=CATALOG)
        with self.assertRaisesRegex(state.ContractError, "downgrade"):
            state.cmd_route_select(self.sf, retry, catalog_entries=CATALOG)

    def test_candidate_cannot_relax_nested_depth_or_select_a_model(self):
        (self.candidate / ".codex/config.toml").write_text(
            f'model = "{DECOY}"\n[agents]\nmax_depth = 8\n', encoding="utf-8")
        entries = [dict(entry(CURRENT), multi_agent_version="v1"), entry(DECOY)]
        with self.assertRaisesRegex(ValueError, "V1/legacy"):
            policy.resolve(entries, phase="build", nested=True, cwd=self.candidate)
        self.assertEqual(CURRENT, policy.resolve(entries, phase="build", nested=False, cwd=self.candidate))

    def test_speed_requires_exact_visible_priority_offer(self):
        for tiers in (None, "priority", [None], [{"id": "default"}]):
            self.assertEqual([], policy.speed_args(CURRENT, [entry(CURRENT, service_tiers=tiers)]))
        for override in ({"visibility": "hide"}, {"supported_in_api": False}):
            self.assertEqual([], policy.speed_args(CURRENT, [dict(CATALOG[0], **override)]))

    def test_phase_and_review_dispatch_preserve_identity_and_assessed_risk(self):
        for phase, flags in (("build", ["--phase", "build"]), ("cross_model_layer", ["--layer-argv"])):
            with self.subTest(phase=phase), patch.object(policy, "catalog", return_value=CATALOG):
                self.setting.write_text(f'model = "{CURRENT}"\n[agents]\nmax_depth = 1\n', encoding="utf-8")
                request = effort_policy.select_effort(phase, ["rls"], route="cli:codex")
                state.cmd_route_select(self.sf, request)
                with self.sf.open("a", encoding="utf-8") as fh:
                    fh.write("selected_model: ignored\n")
                rc, refused = self.run_cli(*flags)
                self.assertEqual(2, rc)
                self.assertIn("--route-state", refused["error"])
                self.assertNotIn("command", refused)
                self.assertNotIn("argv", refused)
                flags += ["--route-state", str(self.sf)]
                for expected in (CURRENT, DECOY):
                    self.setting.write_text(f'model = "{expected}"', encoding="utf-8")
                    rc, plan = self.run_cli(*flags)
                    self.assertEqual(0, rc, plan)
                    self.assertEqual(expected, plan["model"])
                    launch = plan["launch_cmd"] if phase == "build" else plan["command"]
                    self.assertEqual(int(expected == CURRENT), launch.count("service_tier=fast"))
                    self.assertEqual("/qualified/codex", plan["executor"])
                    self.assertEqual("high", plan["effort"])
                    if phase == "build":
                        self.assertEqual(expected, plan["argv"][plan["argv"].index("-m") + 1])
                        self.assertIn("model_reasoning_effort=high", plan["argv"])
                    else:
                        self.assertIn(expected, plan["command"])
                        self.assertIn("read-only", plan["command"])
                for extra in (["--codex-effort", "low"], ["--story-key", "unrelated"]):
                    self.assertEqual(2, self.run_cli(*flags, *extra)[0])
                with patch.object(policy, "catalog", return_value=CATALOG[:1]):
                    self.assertEqual(2, self.run_cli(*flags)[0])
                state.cmd_set(self.sf, {"selected_effort": "low"})
                self.assertEqual(2, self.run_cli(*flags)[0])

    def test_independent_review_is_exclusive_ephemeral_and_uses_current_model(self):
        diff = self.root / "change.diff"
        diff.write_text("test diff", encoding="utf-8")
        result = Path(str(diff) + ".review")
        argv = ["model_policy.py", "--review-diff", str(diff), "--root", str(self.candidate), "--effort", "high"]

        def launch(command, **kwargs):
            self.assertTrue(result.exists())
            self.assertEqual("/qualified/codex", command[0])
            self.assertEqual(["-c", "service_tier=fast"], command[2:4])
            self.assertEqual(CURRENT, command[command.index("-m") + 1])
            for flag in ("model_reasoning_effort=high", "read-only", "--ephemeral", "approval_policy=never"):
                self.assertIn(flag, command)
            self.assertEqual(1200, kwargs["timeout"])
            result.write_text("No findings.", encoding="utf-8")
            return type("Result", (), {"returncode": 0})()

        with patch.object(sys, "argv", argv), patch.object(policy.subprocess, "run", side_effect=launch) as run, \
                contextlib.redirect_stdout(io.StringIO()):
            with patch.object(policy, "catalog", return_value=CATALOG[1:]):
                self.assertEqual(2, policy.main())
                self.assertFalse(result.exists())
                run.assert_not_called()
            with patch.object(policy, "catalog", return_value=CATALOG):
                self.assertEqual(0, policy.main())
                self.assertEqual(2, policy.main())
            run.assert_called_once()
            self.assertFalse(Path(str(diff) + ".route.yaml").exists())
            self.assertEqual("No findings.", result.read_text(encoding="utf-8"))

    def test_delegation_capability_gate_keeps_disabled_and_leaf_models_out(self):
        entries = [dict(entry(CURRENT), multi_agent_version="disabled")]
        for slug in (CURRENT, preflight._CODEX_LEAF_ONLY_PREFIXES[0]):
            with self.subTest(slug=slug):
                result = preflight.classify_nesting(
                    "codex", "subagents", self.root, env={}, home=self.root,
                    codex_models=[slug], catalog_entries=entries)
                self.assertEqual("hard_stop", result["status"])


if __name__ == "__main__":
    unittest.main()
