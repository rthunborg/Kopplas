# Epic 24 independent preparation review

**Round 1 · 13 December 2026 · Changes required before promotion.** The two drafts cover the manual P45 workflow. They remain draft proposals. Neither story has execution authority. This is a source review by an independent native gpt-6.3-astra High delegate for tenant isolation, RBAC, transactional integrity and overlapping ownership. The Desktop catalog listed the exact model and High effort. Base commit was `9bd8c277c23fc133c6e0060269fca8adc127c469`.

## Reviewed Git blobs

| File | Staged blob |
| --- | --- |
| coordination.md including concurrent checkout readback | `b16978d753606d10d3ec0c19a2267eb8dcf00a65` |
| checkpoint.md | `27840a05f6258296bc23331b02be4f26e553b929` |
| registration.patch | `2460f0a7c197d14ed8fb3533d1d7210f4018656d` |
| spec-24-1-panels-activation-and-register-detail.md | `703b3c94e56e4fc52beeed0f6f696645ffba4ee0` |
| spec-24-2-gruppforteckning-bulk-edit-duplicate-and-print-pdf.md | `7a08559594694b5d1514b885c094cec0b4de43c9` |

## Per-story verdicts

1. **24.1 — revise AC3–4 and the checkpoint.** AC1–2 and AC5 cover same-PR activation, closed child access, tenant boundaries and connected register use. The writer exception and replay authority need a concrete reviewed contract. Remove the unsupported history requirement.
2. **24.2 — revise AC3–4 and the checkpoint.** AC1–2 and AC5 make the manual schedule, selected-row operations, failure handling and phone interaction testable. The same receipt problem affects schedule changes. The export audit needs an explicit trust boundary. Keep integrated 24.1 as a hard predecessor.

## Findings in priority order

1. **High · Both writers.** The proposed audit receipt precedent does not establish trusted provenance. The current generic Admin audit writer in `supabase/migrations/20261009091121_story_20_2_documents_lifecycle_origin_and_restore.sql` lines 254–282 reserves Documents events only. An ordinary audit row with matching text and metadata cannot prove a Panel commit. Require DB-enforced separation of authoritative outcomes, including pre-activation rows. Prove an unrelated audit cannot satisfy, block or replace a legitimate request. Use the contract below.
2. **High · 24.2 AC4.** A SQL call available to an authenticated user can prove authorization and a matching current revision. It cannot itself establish that the server generated PDF bytes. Either record only a checked export authorization after rendering, or specify an independently reviewed server-bound generation proof. Require a direct-call negative for unsupported success claims, current-access and revision recheck before release, and no response bytes on audit failure. Check persisted rows against the complete ordered snapshot, including a result larger than a normal read page.
3. **Medium · 24.1 AC3.** “Safe panel history” has no field, ordering, visibility or P45 source contract. `20260629121136_audit_events.sql` lines 254–258 limits the audit SELECT policy to tenant admins. Remove this extra UI obligation and show confirmed header values and revision. Keep operational audit private. Do not widen audit access to serve a detail view.
4. **Medium · Proposed sequencing text.** The protected base still names only E20. Commit `545c26055806b7cd26f8d2e3d95bcfb6274b6863` records a distinct E21 owner decision and edits the same three planning sources. Preserve both E20 and pending E21 decisions explicitly, leaving FR111–114 and FR116–118 at the regular checkpoint if E24 is granted. Reconcile all canonical text on the actual integration base. The coordination record correctly protects those writes.

## Preferred writer proposal for targeted review

- Amend Cross-Epic Rule 5 and architecture §14 for this specific exception before implementation. Use authenticated, operation-specific `SECURITY DEFINER` wrappers, a dedicated non-login, non-inheriting owner without RLS bypass, narrowly scoped grants and policies, and private `SECURITY INVOKER` logic callable only by the owner. Enforce an empty search path and qualified references. Deny direct DML and test actual inherited privileges. Keep the command envelope for validation and capability checks with exactly one transactional audit by SQL.
- Follow the coordination order in `20261019191746_e16_16_2_job_members.sql` lines 91–130. Use the existing transaction-scoped tenant gate, lock actor membership and role rows in deterministic order, then parent and ordered affected children. Derive actor from `auth.uid()`, verify the current tenant, View plus operation entitlement and live ancestry under lock. Reauthorize even on replay. Serialize create before an ID exists. Recheck all requested rows and the final unique schedule before commit.
- To retain two module tables, use a protected typed receipt marker on the shared append-only audit relation, null on historical and generic writes, set only by the checked writer. Require a unique partial key for tenant, actor, operation and command UUID. Bind the canonical digest to target, expected revision and normalized operation inputs. Keep the original result IDs, committed revision and count. Return an exact replay before stale rejection, reject changed input, and roll back every effect together. Coordinate the shared schema, policy and fixture change explicitly. A dedicated receipt relation would require revisiting the two-table proposal, manifest and H4. Neither option has been approved.

## Checks and boundaries

1. Compared PRD P45/P46, FR115, AC-B2-1/8, epics Rules 1–6 and lines 1698–1725, UX lines 106/419/499, the historical audit and the October 15 workflow decision. The private register has no hard E22 assignment, QR, E13 or E14 dependency. Keep the B2 tag and E24 identity. Rule 4 and explicit 24.3 VOID govern cutover. No legacy observation, import, AI or public artifact is required.
2. Compared architecture §§3.3A–3.5, 5.5, 9.3, 12, 12B and 14, the pending manifest entry, shell grouping, command envelope, H4 inventory and exact-policy test location. The proposed six empty surfaces before activation, absent deferred token and registration boundaries match the base. Owner decisions remain open for early sequencing and placement, Montör access, fields, row-copy meaning and transient PDF. No role discrepancy was silently resolved.
3. `git diff --cached --check` and `git apply --check` for the unapplied patch passed. The staged patch SHA-256 matches the supplied two-order registration receipt. That receipt records five Rentals and two Panels backlog entries with identical resulting blob `7499c0c64e64976e95eedff32a24624256e129bc`. Reviewed the receipt without applying either patch. The private checkout inventory contained 180 successful reads and preserved the Epic 12 changes.
4. At 17:42 UTC a read-only transaction matched all eight run hashes and states and all ten claim generations and states against the shared snapshot. The 35.6, 35.8 and 19.2 runs retain blocked claims. Independently counted 464, 640 and 1,020 shared, story and legacy path entries with zero prefix intersections for both preparation directories. All three plans intersect sprint, manifest, shell, command enrollment, migrations and H4. The 35.8 plan also covers new server paths. Checked the retained E15 reservations, E17 migration order, E18.1 custody, E19 preflight, Preferences park and latest Coordinator handoff. No Panel slot, fixture, ownership transfer or independent product lane follows.
5. Require targeted review of changed blobs, recorded decisions, exclusive registration and canonical source custody, ordered SQL ownership, fresh admission, then separate UI story PRs with verified labels and qualified 24.1 integration. Both stories retain isolated required-mode integration/RLS, production-server smoke, current-revision visual acceptance, independent review and completion gates. This documents-only review exercised no application, SQL migration, browser, provider or release gate. It grants no approval or readiness status.

## Round 2 · Targeted High recheck · 13 December 2026

**All four findings are addressed in the revised proposals.** No new serious regression was identified in the fixes. This disposition supersedes the first-round change requests for the exact blobs below. Both drafts remain subject to owner scope decisions and project admission.

Compared the staged delta from `1ce6dd34d8b320a970dcf371191c8e547e22f5a0`. The staged diff check passed. The coordination record and unapplied registration were unchanged, so their first-round checks stand.

| Revised file | Git blob | Disposition |
| --- | --- | --- |
| checkpoint.md | `8e0637c22c794c6167b886c30f564ec8aacb146e` | Suitable for a scope decision and formal architecture reconciliation |
| 24.1 register/detail | `949089580319719c991593683ae6e182cebc021f` | AC3–4 findings closed at draft level |
| 24.2 schedule and output | `9fc90776788647068d0884ec9f526ddb512c8e71` | AC3–4 findings closed at draft level, dependent on qualified 24.1 integration |

1. **Receipt authority.** The typed marker, exclusive insertion guard, scoped partial uniqueness, SQL-owned digest and single transactional result separate historical and generic audit rows from replay. The revised tests cover current authority, same-key races, mismatched reuse and rollback. Prove effective ACLs, RLS, real membership locks and guard behavior on the actual SQL.
2. **Export.** The final checked authorization revalidates the ordered snapshot, current permission and revision before releasing bytes. Its fresh attempt cannot be reused. No event claims generation or delivery. The revised tests include truncation, changed order, revocation and no bytes on failure.
3. **Register.** AC3 limits detail to confirmed designation, location and revision. Existing audit access stays unchanged.
4. **Sequencing.** The proposed text preserves the distinct E20 and pending E21 decisions, including reconciliation on the actual integration base. Remaining FR111–114 and FR116–118 keep their wave gates.

**Who decides the writer design.** This is a project architecture and Coordinator gate. No separate owner sign-off solely for the checked wrappers or audit marker was found in AGENTS.md, the supersession notice in ADR-0001 or `docs/process/agent-workflow.md` lines 119–126. The approved story or ADR-backed scope must cover the shared change. Record the narrow Rule 5 and architecture §§9.3/14 amendments, assign exclusive shared SQL custody and require independent High review of the exact implementation. Coordinator custody alone cannot override the current architecture. The owner's sequencing, access and manual-deliverable decisions remain separate. No runtime, architecture amendment, assignment or approval is established by this review.

## Approval and architecture delta · 13 December 2026

**No material finding in the eight-file amendment.** This targeted independent High review covers only the changes from `82af6f0f63d26c51791d530691691e73a53756ff` to staged tree `e80f534c445aa8dd0e8bf5d8df6e8b9d27dd3e78`, before this review entry. The index matched the stated tree. I checked the shared planning text against local `origin/main` at `9bd8c277c23fc133c6e0060269fca8adc127c469` and the supplied combined tree with PR 180, `e717631de0903f88520c6784a736b0a30a887f6c`. The latter is a proposed combination only.

1. **Owner scope.** The three previously open product decisions are settled. The PRD, epics, checkpoint and both draft stories consistently keep E24 separate from E22, limit access to active tenant Admin or Projektledare and cover manual RCD data, bulk editing, within-schedule row duplication and private A4 output. The older UX Montör entry is explicitly superseded. AI and legacy transfer stay excluded.
2. **Combined sequencing.** The specific E24 override in the PRD and binding epics amendment govern FR115 despite the broader FR111–118 wording in the Rentals amendment. E20 and all five E21 stories retain their separate conditions. FR111–114 and FR116–118 keep the regular checkpoint. Recheck the actual integration base at handoff.
3. **Engineering.** The Rule 5 and §§9.3/14 amendments agree with the reviewed writer design. They limit the exception to the six authenticated operations, preserve the existing audit table owner, distinguish protected mutation receipts from fresh export authorization and retain direct-write denial, current authority, isolation and rollback requirements. The owner scope decision does not certify the SQL. Actual grants, lock behavior, shared guard and caller compatibility still require independent High review and isolated proof.
4. **Handoff.** Both stories retain draft and execution-pending status. The clearance request preserves incumbent reservations and identifies the sprint writer disposition as the next coordination step. No implementation authority, sprint change, allocation, merge or deployment follows. Reuse the earlier checks for unchanged material. The architecture file retains its tracked CRLF convention. The default whitespace check flagged carriage returns and the check with `core.whitespace=cr-at-eol` passed.
