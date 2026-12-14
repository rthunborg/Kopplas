"""Read-only overlap probes for Epic 21 preparation. Never issues an assignment."""
import json
import sqlite3
import subprocess
from contextlib import closing
from pathlib import Path

# Existing paths and proposed integration points, never a worker allocation.
PROBES = {
    "planning": (
        "_bmad-output/planning-artifacts/prd-phase-b.md",
        "_bmad-output/planning-artifacts/epics-phase-b.md",
        "_bmad-output/planning-artifacts/architecture-phase-b.md",
        "_bmad-output/planning-artifacts/sprint-change-proposal-2026-10-07.md",
        "_bmad-output/planning-artifacts/epic-21-rentals/",
        "_bmad-output/auto-bmad/preparation/epic-21/",
    ),
    "activation": (
        "src/scope/manifest.ts", "src/components/app-shell/nav-items.ts",
        "src/server/authz/permission-matrix.ts", "src/server/commands/envelope.ts",
        "src/server/commands/rentals/", "src/server/read-models/rentals.ts",
        "supabase/migrations/", "src/features/rentals/", "src/components/rentals/",
        "src/app/(app)/rentals/",
    ),
    "tests": (
        "tests/unit/scope/manifest-shape.test.ts", "tests/unit/scope/manifest-derivations.test.ts",
        "tests/unit/scope/manifest-invariants.test.ts", "tests/unit/features/files/file-index.test.ts",
        "tests/unit/server/authz/permission-matrix.test.ts", "tests/integration/rls/tenant-table-inventory.ts",
        "tests/integration/rls/cross-tenant-isolation.rls.test.ts", "tests/support/authz/role-harness.ts",
        "tests/integration/rls/role-harness.atdd.int.test.ts", "tests/e2e/crm/customers.e2e.spec.ts",
        "tests/e2e/files/file-index-scope.e2e.spec.ts",
    ),
    "conditional": (
        "src/lib/money/", "src/server/notifications/registry.ts", "src/components/scheduling/",
        "src/server/read-models/document-context.ts", "src/components/files/",
        "src/components/documents/", "src/server/commands/files/", "src/server/storage/",
        "src/app/globals.css", "playwright.config.ts",
    ),
    "registration": ("_bmad-output/implementation-artifacts/sprint-status.yaml",),
}
DOMAINS = {
    "command enrollment", "migrations", "permission matrix", "scope/nav registries",
    "shared fixtures", "sprint-status", "schema:migrations", "registry:scope-manifest",
    "auth:command-enrollment", "tests:shared-fixtures-resources", "test:general-browser-runtime",
    "test:e2e-crm-customers",
}


def overlaps(a, b):
    a, b = a.casefold().rstrip("/"), b.casefold().rstrip("/")
    return a == b or a.startswith(b + "/") or b.startswith(a + "/")


def hits(paths, domains=()):
    found = {key: [path for path in probes if any(overlaps(path, p) for p in paths)]
             for key, probes in PROBES.items()}
    found["domain_probes"] = sorted(DOMAINS.intersection(d.casefold() for d in domains))
    return {key: value for key, value in found.items() if value}


def inspect():
    common = subprocess.check_output(
        ["git", "--no-optional-locks", "rev-parse", "--path-format=absolute", "--git-common-dir"],
        text=True,
    ).strip()
    uri = (Path(common) / "auto-bmad-parallel.sqlite3").as_uri() + "?mode=ro"
    results = []
    with closing(sqlite3.connect(uri, uri=True, timeout=2)) as db:
        db.execute("PRAGMA query_only=ON")
        db.execute("BEGIN")
        for run, state, digest, raw in db.execute(
            "SELECT run,state,plan_hash,plan FROM runs WHERE state <> 'finalized' ORDER BY run"
        ):
            plan = json.loads(raw)
            workers = []
            for key, generation, status in db.execute(
                "SELECT story,generation,state FROM claims WHERE run=? ORDER BY story", (run,)
            ):
                story, = [s for s in plan["stories"] if s["id"] == key]
                workers.append(dict(story=key, generation=generation, state=status,
                                    path_count=len(story["write_paths"]),
                                    hits=hits(story["write_paths"], story["conflict_domains"])))
            legacy = [dict(row=i, epic=r["epic"], hits=hits(r["write_paths"], r["conflict_domains"]))
                      for i, r in enumerate(plan["legacy_reservations"], 1)]
            results.append(dict(run=run, state=state, plan_hash=digest, workers=workers,
                                shared=hits(plan["shared_paths"]), legacy=legacy))
    return results


if __name__ == "__main__":
    print(json.dumps(inspect(), indent=2))
