# Signed-out Agent Compare transport

The optional manual workflow runs only proof.mjs from protected main. Select
crm or kalkyl and supply that reviewed 40-character main SHA. No browser,
demo credentials, cookie store, or sign-in runs. The dormant browser runner
still has an empty approval map. A successful response proves the signed-out
resolver check only. Never infer tenant access or UI acceptance.

## Operator prerequisites

1. Restrict agent-compare-preview to main. Independently check the exact Git
   deployment, protection, build source, no overrides, intended backend,
   credential receiver and demo-only scope before issuing a review. Revoke
   the record on drift. A hash alone cannot authenticate a reviewer.
2. Keep the GitHub Trusted Sources rule scoped to enhancior/kopplas. Require
   GitHub issuer, audience https://github.com/rthunborg, repository
   rthunborg/Kopplas (1269069679), owner ID 53317458, refs/heads/main,
   workflow_dispatch, environment agent-compare-preview, workflow_ref
   rthunborg/Kopplas/.github/workflows/agent-compare.yml@refs/heads/main
   and workflow_sha equal to the final reviewed protected commit in one rule,
   with only to.slugs [preview]. Preserve other provider maps on updates.
3. Independently administer environment variables AGENT_COMPARE_CRM_REVIEW
   and AGENT_COMPARE_KALKYL_REVIEW. Verify there are no same-name repository
   or organization fallbacks before enabling. Do not dispatch if provenance
   is uncertain. Use canonical compact JSON with target, workflow, environment,
   guard, issued, receipt and vercel as checked by reviewed-challenge.mjs
   and beginComparison. Bind receipt.main to the final protected SHA,
   issued and receipt.expires to UTC milliseconds at most one hour apart,
   and reviewHash to the independent evidence digest. Keep secrets out.
4. Dispatch each target separately. The runner checks GitHub lineage and
   current deployment status, then sends one short-lived identity only to
   the pinned comparison host on GET /login with a fresh 15-second challenge.
   No redirects or retries. Only a verified response with loginAllowed false
   counts. The workflow never changes provider settings.

Offline checks from this directory use Node 22 and node --test *.test.mjs.
