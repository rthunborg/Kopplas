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
2. Confirm protection and an approved GitHub-hosted access route for that exact
   Preview. This runner does not implement a protection exception or forward
   provider headers. If Vercel requires machine authorization, stop until that
   route is approved and independently reviewed. Never turn off protection.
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
and `node --test attest.test.mjs`. Neither requires network or credentials.
