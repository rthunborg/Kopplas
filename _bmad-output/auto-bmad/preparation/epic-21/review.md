# Independent preparation review · 13 December 2026

The context-free reviewer on the [High route](independent.route.yaml) inspected base `9bd8c277c23fc133c6e0060269fca8adc127c469` through `545c26055806b7cd26f8d2e3d95bcfb6274b6863`. Scope included all five stories, owner decisions, planning amendments, contract and synthetic examples. This was a preparation review only.

| Draft | Disposition at first review |
| --- | --- |
| 21.1 | Activation, field permissions, isolation and archive rules align. |
| 21.2 | Stock locking, exclusive dates, price confirmation and release are covered. |
| 21.3 | Draft passes. Add line-specific replay examples that preserve current holds. |
| 21.4 | Event-bound provenance, access checks, prior events and failure recovery are covered. |
| 21.5 | Draft passes. Address the same shared replay example gap. |

The initial 40 synthetic checks passed. The reviewer's additional probe showed that the replay example assumed both lines had returned and no hold existed. A receipt for one returned line must work before the second return and after an audited hold. Replaying the first return must preserve later events and hold state.

The qualification author revised the [examples and assertions](qualification/README.md) to cover these cases and reject changed identity, money, hold and later-return data. The author reported 50 passing checks with no skips. Verify the revised checks against the final PR revision. Keep actual database races, RLS, product behavior, storage, visual and release checks open.
