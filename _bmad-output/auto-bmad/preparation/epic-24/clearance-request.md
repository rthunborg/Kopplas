# Epic 24 shared changes requiring Coordinator clearance

13 December 2026 · [Owner decisions](owner-decision.md) · [Initial inventory](coordination.md) · [Scope and technical decisions](../../../planning-artifacts/epic-24-electrical-panels/checkpoint.md)

The owner approved independent early B2 scope, Admin and Projektledare access and the manual scope for 24.1 and 24.2. This supersedes the earlier pending product decisions. There is no request for a change to any other assignment or for a parallel worker inside Epic 24. The exact product implementation remains unallocated.

| Order | Change requested | Evidence needed before writing |
| --- | --- | --- |
| 1 | Register the two backlog keys using the [proposed patch](../../../planning-artifacts/epic-24-electrical-panels/registration.patch) and adopt the approved sources. | Epic 15 sprint writer disposition, reconciliation with Epic 12’s pending file and Epic 21’s five-key proposal, refreshed main and a single designated writer. Preserve the UX reservation and carry the approved role decision into the authorized crosswalk update. |
| 2 | Activate 24.1 with the register, detail, manifest, navigation, permissions and tenant inventory. | Resolve the 35.6, 35.8 and 19.2 shared manifest interest and the Epic 15 and 35.7-P reservations. Bind the exact story worktree, path list and semantic domains. |
| 3 | Add the checked panel commands and forward database changes in the same activation PR. | Resolve the 35.8 server and Supabase scope, 35.6 migrations and shared audit ownership. Record the actual SQL object set and forward ordering with Auth, Material, Diary and Rentals. Independently review the exact writer and audit implementation at High. |
| 4 | Run database, RLS and browser verification. | Allocate isolated fixtures and runtime resources. Keep General browser ownership intact. Qualify actual hosted isolation separately for any CI route. Preserve visual acceptance, review and merge requirements. |

For the first three rows the last reviewed plans remain in effect. The shared store recheck found the same eight runs, ten claims and three blocked generations recorded in the initial inventory. No native release or permission to write was inferred. The unregistered sprint still stops the normal epic picker before an anchor can be created. The first actionable integration point is the sprint writer disposition. Further changes require a fresh ownership check.

The [sequential policy](../../../../.agents/skills/auto-bmad/references/sequential-pr-strategy.md) requires verified integration of 24.1 before 24.2. The two UI story PRs remain the expected publication route. This handoff is local preparation and does not authorize an extra prerequisite PR or a provider action.
