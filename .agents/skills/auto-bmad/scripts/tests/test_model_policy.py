"""Version-family routing, actual launch binding and retained-route regression tests."""
import contextlib
import importlib.util
import io
import json
from pathlib import Path
import sys
import sqlite3
import tempfile
import unittest
from unittest.mock import patch

SCRIPTS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SCRIPTS))
import model_policy as policy
import parallel_run as parallel
import state_update as state
import effort_policy
import cli_delegate as cli
import preflight


def entry(model, **kwargs):
    return dict(slug=model, visibility="list", supported_in_api=True, multi_agent_version="v2", **kwargs)

CATALOG = [entry(m) for m in ("gpt-6.3-astra", "gpt-6.4-astra", "gpt-6.1-sol", "gpt-6.2-sol", "gpt-6.2-astra", "gpt-6.1-terra", "gpt-6-luna")]


def capsule(model="gpt-6.3-astra", effort="low"):
    return dict(phase="build", role="build-delegate", profile="standard", model=model,
                effort=effort, host="codex", tier="subagents", route="cli:codex", escalation_reason="qualified version selection")


def seed_retained(sf, old):
    state.cmd_set(sf, {**{"selected_" + k: v for k, v in old.items() if k != "escalation_reason"},
                       "escalation_reason": old["escalation_reason"], "routing_ledger": [json.dumps(old)]})


def parallel_assignment_inputs():
    story = {
        "id": "42-a",
        "risk_domains": ["transactional-integrity"],
        "source": {"spec_folder": "docs/Stories", "story_id": "42-a"},
    }
    plan = {
        "run_id": "pilot",
        "epic": "42",
        "coordinator": "coordinator-a",
        "integration_worktree": "/repo",
        "workflow_version": "workflow-pin",
        "stories": [story],
        "repository": "example/project",
    }
    claim = {
        "story": "42-a",
        "worker": "worker-a",
        "generation": 1,
        "branch": "codex/worker-a",
        "worktree": "/worker",
        "base_sha": "base-pin",
        "state": "blocked",
    }
    return plan, claim


class ModelPolicyTests(unittest.TestCase):
    def setUp(self):
        patcher = patch.object(policy, "codex_executable", return_value="/qualified/codex")
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_model_marker_is_atomic_and_does_not_relabel_retained_claims(self):
        claim = dict(run="r", story="s", worker="w", branch="b", worktree="/worker")
        with contextlib.closing(sqlite3.connect(":memory:")) as db:
            self.assertFalse(parallel.exact_claim(db, claim))
            db.execute("BEGIN")
            parallel.record_claim_model(db, claim)
            self.assertTrue(parallel.exact_claim(db, claim))
            db.rollback()
            self.assertFalse(parallel.exact_claim(db, claim))
            parallel.record_claim_model(db, claim)
            self.assertFalse(parallel.exact_claim(db, {**claim, "story": "old"}))
            with self.assertRaises(parallel.Refusal):
                parallel.exact_claim(db, {**claim, "worker": "different"})
            with self.assertRaises(sqlite3.IntegrityError):
                db.execute("DELETE FROM claim_models")

    def test_retained_parallel_packets_keep_exact_historical_shape(self):
        plan, claim = parallel_assignment_inputs()
        legacy = {
            "schema_version": 1,
            "run_id": "pilot",
            "epic": "42",
            "owner": "coordinator-a",
            "repo": "/repo",
            "story": plan["stories"][0],
            "worker": "worker-a",
            "generation": 1,
            "branch": "codex/worker-a",
            "worktree": "/worker",
            "base_sha": "base-pin",
            "workflow_version": "workflow-pin",
            "state": "blocked",
            "model": "gpt-6.1-sol",
            "required_effort": "high",
            "worker_phases": ["test", "build", "independent-review", "review-fix"],
            "forbidden_phases": ["epic-reconciliation", "epic-finalization", "publish-pr", "merge-base"],
        }
        story_pr = {
            **legacy,
            "schema_version": 2,
            "story_source": "stories",
            "publication_strategy": "story-pr",
            "repository": "example/project",
            "base_branch": "main",
            "source": {"spec_folder": "docs/Stories", "story_id": "42-a"},
            "source_namespace": "docs/stories",
            "worker_phases": ["test", "build", "independent-review", "review-fix", "publish-story-pr"],
            "forbidden_phases": ["epic-reconciliation", "epic-finalization", "merge-base"],
        }
        self.assertEqual(parallel.canonical(legacy), parallel.canonical(parallel.assignment(plan, claim)))
        self.assertEqual(parallel.canonical(story_pr), parallel.canonical(parallel.story_pr_assignment(plan, claim)))

    def test_fresh_parallel_claims_pin_exact_model_before_executor_catalog_check(self):
        plan, claim = parallel_assignment_inputs()
        claim["state"] = "claimed"
        for make_packet in (parallel.assignment, parallel.story_pr_assignment):
            with self.subTest(packet=make_packet.__name__), patch.object(policy, "catalog") as catalog:
                retained = make_packet(plan, claim)
                fresh = make_packet(plan, claim, future=True)
                catalog.assert_not_called()
                self.assertEqual("astra", fresh.pop("model_family"))
                self.assertEqual("exact", fresh.pop("model_selection_policy"))
                self.assertEqual("gpt-6.1-sol", retained.pop("model"))
                self.assertEqual("gpt-6.3-astra", fresh.pop("model_seed"))
                self.assertEqual(fresh, retained)

    def test_parallel_review_evidence_accepts_sol_versions_and_keeps_effort_floor(self):
        evidence = {
            "approved": True,
            "reviewer": "reviewer-a",
            "commit": "reviewed-sha",
            "model": "gpt-6.2-sol",
            "effort": "high",
            "unresolved": [],
        }
        domains = ["transactional-integrity"]
        for model in ("gpt-6.1-sol", "gpt-6.2-sol", "gpt-6.3-astra"):
            parallel.review({**evidence, "model": model}, "reviewed-sha", "worker-a", domains)
        with self.assertRaisesRegex(parallel.Refusal, "Invalid review model"):
            parallel.review(evidence, "reviewed-sha", "worker-a", domains, retained=False)
        parallel.review({**evidence, "model": "gpt-6.3-astra"}, "reviewed-sha", "worker-a", domains, retained=False)
        with self.assertRaisesRegex(parallel.Refusal, "Invalid review model"):
            parallel.review({**evidence, "model": "gpt-6.2-astra"}, "reviewed-sha", "worker-a", domains)
        with self.assertRaisesRegex(parallel.Refusal, "requires high effort"):
            parallel.review({**evidence, "effort": "low"}, "reviewed-sha", "worker-a", domains)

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

    def test_fresh_routing_requires_exact_release_even_when_newer_is_present(self):
        for phase in state._GOVERNED_CODEX_ROUTES:
            self.assertEqual("gpt-6.3-astra", effort_policy.select_effort(phase, catalog_entries=CATALOG)["model"])
        for bad in ("sol", "gpt-6.2-astra", "gpt-6.4-astra", "gpt-6.3-astra-preview"):
            with self.assertRaises(ValueError):
                policy.resolve(bad, CATALOG)
        for override in ([], [dict(entry("gpt-6.3-astra"), visibility="hide")],
                         [dict(entry("gpt-6.3-astra"), supported_in_api=False)]):
            entries = CATALOG[1:] + override
            with self.assertRaises(ValueError):
                effort_policy.select_effort("build", catalog_entries=entries)
            with self.assertRaises(ValueError):
                policy.resolve("astra", entries)
        for bad in (None, 7, [], "gpt-reserve", "gpt-6.2-sol-custom"):
            with self.assertRaises(ValueError):
                policy.family(bad)

    def test_catalog_probe_reused_by_preflight_and_fails_closed(self):
        runner = lambda argv: (0, json.dumps({"models": CATALOG}), "")
        models, error = preflight._probe_codex_model_versions(runner)
        self.assertIsNone(error)
        self.assertEqual("v2", models["gpt-6.2-sol"])
        for result in ((1, "", "denied"), (0, "not-json", ""), (0, "{}", "")):
            with self.assertRaises(ValueError):
                policy.catalog(lambda argv: result)

    def test_resolution_validation_evidence_and_launch_are_same_id(self):
        with tempfile.TemporaryDirectory() as td, patch.object(policy, "catalog", return_value=CATALOG):
            sf = Path(td)/"state.yaml"
            state.cmd_init(sf, {"story_key": "routing-task"})
            selected = effort_policy.select_effort("build", route="cli:codex")
            state.cmd_route_select(sf, selected)
            saved = state.full_state(state.load_state(sf))
            config = "delegation:\n  cli_phases:\n    build: codex\n" + (SCRIPTS.parent/"assets/profiles.yaml").read_text(encoding="utf-8")
            plan = cli.resolve("build", config, td, codex_model=saved["selected_model"], codex_effort=saved["selected_effort"])
            self.assertEqual(selected["model"], json.loads(saved["routing_ledger"][-1])["model"])
            self.assertEqual(selected["model"], plan["argv"][plan["argv"].index("-m")+1])
            self.assertEqual("gpt-6.3-astra", selected["model"])

    def test_effort_floor_sensitive_direct_high_and_version_change(self):
        with tempfile.TemporaryDirectory() as td:
            sf = Path(td)/"state.yaml"
            state.cmd_init(sf, {"story_key": "routing-task"})
            old = capsule("gpt-6.1-sol", "high")
            seed_retained(sf, old)
            before = sf.read_bytes()
            self.assertTrue(state.cmd_route_select(sf, old)["resumed"])
            self.assertEqual(before, sf.read_bytes())
            with self.assertRaisesRegex(state.ContractError, "downgrade"):
                state.cmd_route_select(sf, capsule(effort="low"), catalog_entries=CATALOG)
            state.cmd_route_select(sf, capsule(effort="high"), catalog_entries=CATALOG)
            self.assertEqual(json.loads(state.full_state(state.load_state(sf))["routing_ledger"][0]), old)
        for domain in effort_policy.SENSITIVE_DOMAINS:
            self.assertEqual("high", effort_policy.select_effort("build", [domain], catalog_entries=CATALOG)["effort"])
        self.assertEqual("high", effort_policy.select_effort("build", current_effort="high", catalog_entries=CATALOG)["effort"])

    def test_new_route_rejects_other_versions_and_families(self):
        with tempfile.TemporaryDirectory() as td:
            sf=Path(td)/"state.yaml"
            state.cmd_init(sf, {"story_key": "routing-task"})
            before=sf.read_bytes()
            for model in ("gpt-6.4-astra", "gpt-6.1-sol", "gpt-6.2-astra", "gpt-6.1-terra", "gpt-6-luna"):
                with self.assertRaises(state.ContractError):
                    state.cmd_route_select(sf, capsule(model), catalog_entries=CATALOG)
                self.assertEqual(before, sf.read_bytes())

    def test_historical_other_family_resume_is_byte_preserving(self):
        with tempfile.TemporaryDirectory() as td:
            sf=Path(td)/"state.yaml"
            state.cmd_init(sf, {"story_key": "routing-task"})
            old=capsule("gpt-5.6-terra", "high")
            state.cmd_set(sf, {**{"selected_"+k:v for k,v in old.items() if k!="escalation_reason"},
                              "escalation_reason":old["escalation_reason"], "routing_ledger":[json.dumps(old)]})
            before=sf.read_bytes()
            self.assertTrue(state.cmd_route_select(sf,old)["resumed"])
            self.assertEqual(before,sf.read_bytes())

    def test_cli_retained_route_binds_story_model_effort_and_sol_family(self):
        with tempfile.TemporaryDirectory() as td, patch.object(policy,"catalog",return_value=CATALOG):
            sf=Path(td)/"state.yaml"
            state.cmd_init(sf,{"story_key":"routing-task"})
            seed_retained(sf, capsule("gpt-6.1-sol", "high"))
            config=Path(td)/"config.yaml"
            config.write_text("delegation:\n  cli_phases:\n    build: codex\n"+(SCRIPTS.parent/"assets/profiles.yaml").read_text(encoding="utf-8"),encoding="utf-8")
            base=["cli_delegate.py","--phase","build","--config",str(config),"--project-root",td,"--story-key","routing-task"]
            def run(extra):
                out=io.StringIO()
                with patch.object(sys,"argv",base+extra),contextlib.redirect_stdout(out),patch.object(cli,"validate",side_effect=lambda plan,*a,**kw:plan.update(ok=True)):
                    result=cli.main()
                return result,json.loads(out.getvalue())
            rc,plan=run(["--route-state",str(sf)])
            self.assertEqual(0,rc)
            self.assertEqual("gpt-6.1-sol",plan["model"])
            self.assertEqual("/qualified/codex",plan["argv"][0])
            self.assertEqual("high",plan["effort"])
            for extra in (["--codex-model","gpt-6.2-astra"],
                          ["--route-state",str(sf),"--codex-model","gpt-6.2-sol"],
                          ["--route-state",str(sf),"--codex-effort","low"],
                          ["--route-state",str(sf),"--story-key","another-task"]):
                self.assertEqual(2,run(extra)[0])
            with patch.object(policy, "catalog", return_value=CATALOG[1:]):
                self.assertEqual(2, run([])[0])
                self.assertEqual(0, run(["--route-state", str(sf)])[0])
            rc,plan=run([])
            self.assertEqual(0,rc)
            self.assertEqual("gpt-6.3-astra",plan["model"])

    def test_unavailable_review_model_refuses_before_creating_route_or_launching(self):
        with tempfile.TemporaryDirectory() as td, patch.object(policy, "catalog", return_value=CATALOG[1:]):
            diff = Path(td)/"change.diff"
            argv = ["model_policy.py", "--family", "astra", "--review-diff", str(diff), "--root", td]
            with patch.object(sys, "argv", argv), patch.object(policy.subprocess, "run") as launch, contextlib.redirect_stdout(io.StringIO()):
                self.assertEqual(2, policy.main())
            launch.assert_not_called()
            self.assertFalse(Path(str(diff)+".route.yaml").exists())

    def test_independent_review_wrapper_records_then_launches_same_model_readonly(self):
        with tempfile.TemporaryDirectory() as td,patch.object(policy,"catalog",return_value=CATALOG):
            diff=Path(td)/"change.diff"
            diff.write_text("test diff",encoding="utf-8")
            def launch(argv,**kwargs):
                saved=state.full_state(state.load_state(Path(str(diff)+".route.yaml")))
                self.assertEqual("/qualified/codex",argv[0])
                self.assertEqual(saved["selected_model"],argv[argv.index("-m")+1])
                self.assertEqual("gpt-6.3-astra",saved["selected_model"])
                self.assertEqual("high",saved["selected_effort"])
                self.assertIn("read-only",argv)
                self.assertEqual(1200,kwargs["timeout"])
                Path(str(diff)+".review").write_text("No findings.",encoding="utf-8")
                return type("Result",(),{"returncode":0})()
            with patch.object(sys,"argv",["model_policy.py","--family","astra","--review-diff",str(diff),"--root",td,"--effort","high"]),patch.object(policy.subprocess,"run",side_effect=launch),contextlib.redirect_stdout(io.StringIO()):
                self.assertEqual(0,policy.main())

    def test_delegation_capability_gate_keeps_disabled_and_leaf_models_out(self):
        run=lambda argv:(0,json.dumps({"models":[dict(entry("gpt-6.2-sol"),multi_agent_version="disabled")]}),"")
        with tempfile.TemporaryDirectory() as td:
            result=preflight._classify_codex_nesting("codex","subagents",Path(td),{},Path(td),["gpt-6.2-sol"],run)
            self.assertEqual("hard_stop",result["status"])
            result=preflight._classify_codex_nesting("codex","subagents",Path(td),{},Path(td),["gpt-5.6-luna"],run)
            self.assertEqual("hard_stop",result["status"])

if __name__ == "__main__":
    unittest.main()
