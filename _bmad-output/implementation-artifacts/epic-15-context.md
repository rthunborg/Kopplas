# Epic 15 Context: Scheduling Views, Time Reporting, and Calendar Feeds

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Give office staff and field workers one connected scheduling and time-reporting experience: consistent views of bookings and capacity, explicit conflict resolution, reusable reported time, personal calendar subscription, and a phone-usable daily landing. Preserve authoritative server behavior while applying the accepted Kopplas presentation direction. This context supports bounded follow-up work; it does not reopen completed stories or establish release acceptance.

## Stories

- Story 15.1: The Five Scheduling Views
- Story 15.2: Recurring Bookings — Series, Materialized Occurrences, Exceptions
- Story 15.3: Conflict Resolver
- Story 15.4: Time Reporting — Filing, Timesheet, Review
- Story 15.5: Personal Calendar Feed (ADR-B004 Surface #1)
- Story 15.6: Min Dag — the Field Landing

## Requirements & Constraints

Scheduling, resource, team, capacity and personal-calendar views project one booking/filter model. Team grouping uses the booking’s displayed work role, including a clearly labelled group without a work role; it introduces no named-team entity, membership model or administration. UXB-A9 is resolved: further Lovable observation is no prerequisite, and no verified legacy-parity claim follows.

Field experiences require connectivity and remain usable at 360×640. Preserve suitable unsent input through transient request failures, identify it honestly, and offer explicit retry. Submitted or stored status requires server-confirmed persistence. Failed reads must not masquerade as an empty calendar or an offline list. PWA installation, service-worker caching, durable offline storage, local queues, synchronization and native applications remain outside Phase B.

Time filing supports booking-prefilled and standalone entry, personal weekly reporting, and role-scoped review. Reports contain duration and connections, not money. The shipped status is submitted-only; review and annotation do not introduce a hard approval workflow. Downstream economy and billing consumers reuse reports without re-entry and apply their own entitlement-controlled valuation.

The scope manifest governs navigation and every live surface. Pending modules acquire no working-looking controls, widgets or destinations. Presentation work must preserve authorization, row scope, validation, disabled behavior, command semantics and protected draft handling.

## Technical Decisions

Reuse the existing application substrate and domain contracts. Accepted DESIGN owns appearance; EXPERIENCE owns shared interaction and incorporates the detailed Phase B UX and approved story contracts. Written rules outrank prototype styling. These documents establish direction, not an automatic implementation assignment or proof of readiness.

Scheduling conflict detection and recurrence expansion remain deterministic shared engines. Recurrence uses bounded rules with required end conditions and materialized booking occurrences. Preserve exception identity, cancellation history, conflict participation and timezone/DST behavior. Instants remain UTC while scheduling interpretation uses the tenant timezone, defaulting to Europe/Stockholm.

Conflict suggestions are conveniences, never write authority. Acceptance requires the current reviewed warning set and explicit reason through the checked command path. Resolution records outcomes and relevant audit/notification effects.

Own-report access and wider review access remain distinct. Personal calendar feeds expose only the owner’s minimal booking data through the existing closed public-token contract: hashed tokens, rotation/revocation, generic invalid-token responses, rate limits and shell isolation. Feed shipment requires the complete applicable abuse suite.

A visual correction must not introduce autosave, optimistic persistence, replay or changed operation identity. Browser history, late asynchronous results and explicit retry continue to follow the existing feature protections.

## UX & Interaction Patterns

Use the accepted quiet white surfaces, near-black text/actions and restrained semantic color. Fields retain persistent labels, associated help/errors, valid input and visible keyboard focus. Accepted field focus is an ink inset treatment; actual control boundaries and focus indicators must satisfy applicable non-text contrast requirements against their real surfaces. All text, including disabled text, requires 4.5:1 actual-surface contrast. Disabled state is not conveyed through whole-control fading.

Keep sizing and interaction semantics appropriate to the existing surface. Primary field targets are at least 48px and other interactive targets at least 44px. Avoid color-only status, hover-only instructions and precision-drag-only operations. Calendar drag/resize retains keyboard/dialog equivalents. Preserve logical keyboard order, semantic names/states, meaningful announcements, error focus, and dialog focus restoration.

Desktop sheets and phone task layouts must keep labels, validation and actions reachable under long Swedish content, text enlargement and keyboard use. A stored receipt belongs only to the authoritative completed operation; independent actions must not share a misleading success receipt.

Visual comparison and accessibility evidence must identify actual viewport, state and rendering conditions. Token arithmetic, source checks, historical captures and bounded raster samples each retain their own limits. They do not establish whole-screen fidelity, physical-device behavior, assistive-technology acceptance or formal release approval.

## Cross-Story Dependencies

Epic 14 supplies booking, person/resource, capacity and conflict foundations. Its October 8 accepted-with-open-items retrospective is current; the earlier rejection remains historical and does not restart acceptance review.

Contract D leaves Story 15.1 responsible for actual Schema and Resurser empty-slot click/drag entry into the shared booking editor, including interval/person prefill. A reusable editor-seam test does not replace browser evidence in those hosts.

Reminder and booking-change producers use Epic 13’s registry. Min Dag activates the field landing while its Mina jobb section contributes nothing until Epic 16 is active. Time reports feed later job-economy and billing consumers without changing their authority boundaries.

Existing formal acceptance holds remain separate. Current qualified captures may support a comparison only with positive candidate/state/reference applicability; prior completed obligations may be reused only under the same discipline. A bounded presentation follow-up does not reopen unrelated stories or waive human, physical-device, assistive-technology or final-base release gates.
