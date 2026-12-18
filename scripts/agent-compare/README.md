# Execute Agent Compare

Use **Actions → Agent Compare → Run workflow** on protected `main` for optional design feedback. The job builds the reviewed PR locally on one disposable GitHub Ubuntu runner. Dispatch creates no branch, PR, deployment or Preview. Do not push comparison-only refs. Keep any separately authorized historical pilot on its own exact deployment exclusion. Ordinary product delivery is unchanged.

## Before first use

1. Merge the reviewed workflow through normal controls. Check the Actions operator has permission to dispatch it and the authorized local operator has access to the offline private key matching the RSA recipient in `seal.cjs`. If unavailable, stop and arrange a reviewed recipient rotation. Never put a private key in Actions, shell arguments, chat or the repository.
2. Review the exact same-repository PR code, dependencies, setup scripts and migration/seed effects before running. The candidate runs code on the disposable host. The candidate and capture code share a writable job. Encryption protects the images but cannot attest to the behavior of hostile code. Reject untrusted code, forks, external integrations, real data or credentials and any nonlocal runtime target.
3. Confirm the head contains the supported UI state and pinned Claude Design v1 handoff tree `2b4f52d6917578682f625ee37ea733b2d5a78744`. For another design version or route, review a matching recipe first. Report any unsupported route, role or state as **unverified**. A similar screen cannot substitute for it. In particular, use the inline CRM card only for styling observations. Exact full-record design parity remains unverified.

## Run one scenario

Supply `reviewed_main` and `candidate` as full lowercase Git SHAs, `pr` as the open PR number targeting main and `target` as one of the following. Record the run ID. A changed revision or failed phase requires investigation before a fresh dispatch.

| Target | Synthetic application | Claude Design v1 owner state |
| --- | --- | --- |
| `crm` | Kunder, selected company with facility, named Kundkort summary, then linked customer with Grunduppgifter and Kontakt | Register → Kunder, Skanska Sverige AB, then its inline card scrolled to the record heading. There is no separate full-record screen in the export. |
| `kalkyl` | Jobb → seeded accepted job → Kalkyl with two rows, section controls and price-list selectors | Jobb → PRJ-2026-0184 → Kalkyl, first section centered |

The runner checks the source, uses frozen dependencies and a local Supabase stack, then builds the production app. It signs in through the hydrated login form with a seeded administrator in a fresh browser context. A separate context renders the pinned export with integrity-checked assets. Both use a 1440 × 960 Swedish desktop viewport. Different fixture names, counts and amounts are expected. Missing permissions, linkage, labels or state are failures to compare. Report the last safe phase and cleanup outcome. Never infer a product defect from a missing fixture.

## Private review

1. Confirm the exact run, SHA pair, successful browser and database cleanup and artifact digest. Download only that run's encrypted `pair.bin` from the one-day artifact to a private directory. Discard mismatches. Recheck the PR head before attributing results to a current candidate.
2. From the trusted workflow revision, pipe the authorized local key provider's base64 PKCS8 output directly to stdin of the command below. Use a new directory inside a restricted parent. The key stays local. Use the reviewed main commit for `--packet`.

```
node scripts/agent-compare/open.cjs --file pair.bin --target crm --candidate HEAD_SHA --packet MAIN_SHA --run RUN_ID --out NEW_PRIVATE_DIR
```

3. Within the one-day retention window, give the authorized reviewer the run link, target, both SHAs, verified digest and paths to the images in the restricted local directory. The operator runs the reader. The reviewer needs only read access to those images. Never forward a key, account session or login. If no approved local handoff is available, mark the comparison unverified. Keep pilot packets with their matching pilot readers.
4. Have the reviewing agent open **both actual images** for each state. Compare role, selected record, scroll, controls, typography and spacing. Record visible differences, fixture limits and unverified states against the exact head. Never attach images, traces, keys or raw logs to public feedback. Keep decrypted files private and follow local retention policy.

Neither successful capture nor matching pixels establishes financial correctness, authorization, mobile behavior or deployed runtime parity. Keep Strict verification, agent-fix routing and [protected human Preview approval](../../docs/process/mvp.md#ui-story-references) separate. No image receipt is required for merge.

Run offline contracts with `node --test scripts/agent-compare/*.test.cjs` using Node 22. No application, credentials or provider session is needed.
