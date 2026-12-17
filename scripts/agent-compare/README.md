# Agent Compare

Manual, optional read-only Preview check. Ordinary CI stays isolated from demo.
This checks login, company and route readiness. A human or an authorized agent
still compares the rendered state with the design. A passing check cannot
approve a design or establish the existence of a linked job.

## Current state

The approval map in `attest.mjs` is empty. Dispatch stops before browser setup
or private inputs. The GitHub environment must remain empty until independent
review of the deployed receivers and runner is complete.

## Enabling a reviewed target

1. Confirm the exact PR head, immutable Vercel Preview, project and deployment ID
   in `check.mjs` and GitHub deployment ID in `attest.mjs`. Inspect the code that
   receives the form inputs and the authenticated route. Verify the effective
   browser and server Auth destinations for this deployment independently.
   A public browser bundle alone cannot establish server configuration.
2. Confirm protection and a reviewed Vercel Trusted Sources rule for the exact
   protected-main workflow. See the identity boundary below. The runner requests
   identity only after deployment/server/receiver approval. No provider change
   is made by this code, and an empty approval map prevents token acquisition.
3. Confirm an isolated, synthetic-only Elpro Demo AB identity with just the
   required rights and no other memberships. Review the tenant and route data
   for read-only access. Reconfirm after access or deployment changes.
4. Add a short-lived review record through protected review. Key the map by
   deployment ID. The record fields are checked in `verify`. Bind the exact
   origin, head, deployment IDs, approved receiver and evidence SHA-256
   (`reviewHash`). Use UTC epoch milliseconds for `expires`. Keep underlying
   evidence private. Only the operator can verify the evidence behind the hash.
5. Keep `agent-compare-preview` restricted to the main branch. Review all
   workflows able to access that environment. After approval, bind only
   `AGENT_COMPARE_DEMO_EMAIL` and `AGENT_COMPARE_DEMO_PASSWORD` through the
   private environment interface. Never use repository-wide secrets.

## Operation

Dispatch from protected main with its reviewed full SHA and either `crm` or
`kalkyl`. The workflow checks the current branch and deployment before using
private inputs. Each job starts fresh. It permits one normal sign-in and checks
the company on the dashboard before opening the selected route. There is no
saved browser state, trace, screenshot or exported record. Treat any refusal,
missing evidence or failed cleanup as incomplete. Revoke stale approvals.

For offline validation use Node 22 in this directory. Run `node dry-run.mjs`
and `node --test attest.test.mjs identity.test.mjs`. Neither requires network or
credentials.

## Short-lived identity boundary

The compare job alone has `id-token: write`. GitHub exposes token-minting
capability to every step in that job: retain the reviewed main-only dispatch,
SHA-pinned actions, isolated runner and pinned browser dependency. Installation
unsets the identity-request inputs and uses disabled package scripts. Chromium
receives an explicit environment containing only HOME, PATH and LANG.

`identity.mjs` binds the manual event, protected main ref, exact workflow ref and
workflow SHA to the full operator-reviewed main SHA. The short-lived token is
requested from GitHub with audience `https://github.com/rthunborg`. Local claim
checks additionally bind repository ID `1269069679`, owner ID `53317458`, the
`agent-compare-preview` environment, run/attempt, workflow and expiry. Both
GitHub's documented default and immutable environment subjects are accepted;
the numeric identity checks apply to both. Local decoding is a consistency
check; Vercel validates GitHub's token signature.

The administrator's separately reviewed Trusted Sources rule must keep `aud`,
`repository_id`, `repository_owner_id`, `repository`, `ref`, `environment`,
`event_name`, `workflow_ref` and exact reviewed `workflow_sha` in one rule and
allow only `to.slugs: [preview]`. Advance the workflow SHA only through a new
reviewed rule update. Preserve existing project/provider maps when using
Vercel's Update Project API, which replaces those maps. This implementation
does not grant access or update that rule.

Only a policy-approved Node-side request to the exact pinned Preview origin
receives `x-vercel-trusted-oidc-idp-token`. The token is not a browser/context
header, browser value, step output, file or environment variable. Requests use
`maxRedirects: 0`; an external redirect is refused before a second request.
Supabase receives the normal permitted form submission without that identity
header. Page-supplied copies of the identity header are removed on every send.
Refused URLs cannot invoke the send callback and a latched refusal blocks later
requests. No cookies, profiles or sessions are reused or exported.

The inert identity tests prove zero sends (therefore neither dummy credentials
nor identity) for refused destinations, exact-origin injection, no identity on
the Auth receiver, no redirect following, expired identity refusal and dispatch
claim rejection. They do not prove deployed backend binding, provider access,
real sign-in or rendered design equivalence. Those remain separately gated.

Provider contract: [Vercel Trusted Sources](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/trusted-sources).
