# Password authentication for company invitations

This owner-authorized change hardens the existing Epic 11 membership invitation and Epic 12 first-admin handoff under [ADR-B010](../../docs/decisions/ADR-B010-tenant-provisioning-production-enablement.md). Both flows use the same membership activation RPC. Its first-admin projection still follows the existing database trigger. The seven-day application invitation deadline, issued hash, confirmed recipient, tenant and role remain governed by the existing issuance and activation checks.

The database requires the GoTrue-signed `password` entry in the calling session's `amr` array. The email proof, password update response, client-supplied identity and editable user metadata carry no activation authority. The presentation reads the existing deadline and status RPC, then checks the signed AMR and its subject against the verified user. The activation RPC keeps its owner, header, token and identity checks, locks, audit and first-admin projection.

The original explicit grants revoke `PUBLIC EXECUTE` and grant `authenticated EXECUTE`. The forward migration uses `CREATE OR REPLACE FUNCTION` without any ACL statement, preserving the original owner, ACL and any effective inherited role grants. The catalogue test attests the established public/authenticated boundary. The runtime scenarios verify anonymous and service-role calls cannot activate without the recipient's verified password session, even if an existing environment grants those roles execute. The recipient-facing server command uses the cookie-bound public client. First-admin provisioning only prepares or renews invitations and the existing trigger projects the accepted membership's tenant to ready.

A recipient who needs a password uses **Välj eller återställ lösenord**, then returns to the original invitation and logs in. GoTrue can assign an unknown temporary password on invite confirmation, so the app never infers setup eligibility from a stored hash or changes a password through an invitation email session. A recipient who knows their existing password can use it directly. The original invitation stays usable until its recorded deadline if the save response or session is lost.

Signed-out recovery starts from **Glömt lösenord?**. The browser opens the native PKCE email link in the same browser that made the request. The server requires the successful code exchange and GoTrue's signed `recovery` AMR, then sets a correlation cookie for the exact subject and session. The form's encrypted Server Action closure captures that binding. The action revalidates the live recovery JWT and Auth user and requires all three bindings to match before updating.

A reload retains the verifier. Missing cookies, a switched session or a different browser lead to a fresh request from the intended browser. The provider template, 3,600-second email expiry and provisioning switch stay as deployed. The provider's PKCE flow-state timer is separate from the email expiry and needs its own native check.

Administrator recovery reserves the existing tenant-scoped operation before sending native recovery mail. A private intent holds the nonce digest, operation, tenant, active membership and stable Auth UUID. An acknowledgment after successful native dispatch starts the app context window. The versioned recovery callback holds the mailbox credential in an HttpOnly handoff. Its passive GET does not consume provider state. A deliberate same-origin POST ensures the intent is accepted before exchanging a native email token and binding the exact target and session. The recipient then reserves one password save. Only a definitive provider nonwrite can reopen the save reservation. When a submitted write is uncertain, the form closes and asks the recipient to try signing in with the submitted password or request a fresh link.

Supabase Auth verifies the native token according to its existing 3,600-second window. The app does not open a shorter timer before dispatch. The separate post-verification form window does not redeem an expired or previously consumed email. The binding is to the intended Auth user and one accepted administrator operation. The current native sender does not supply proof that the verified token came from one exact email issuance.

The strict successor rejects unbound legacy resets. Keep the old consumer serving previously issued links while fencing old producers and draining their admitted or uncertain effects. The last verified upper bound on native issuance starts the complete 3,600-second drain interval. Strict admin confirmation and its form have separate routes from the legacy callback and password form. Each accepted continuation has its own server Auth cookie name and dedicated Path. Its opaque locator is derived from the form secret, which stays in an HttpOnly cookie. The old password form still uses the ambient Auth session. Strict success or a consumed, uncertain write expires the strict continuation's own cookies. An unrelated ambient account keeps its session under the normal provider rules. Supabase still follows its same-account password-change and session-revocation policy. The independently qualified intermediate composition must keep the actual predecessor's legacy consumer available while the new route works. The template branch, local and hosted route affinity, actual cutoff, clock relationship and native test execution remain review and release conditions.

## Suggested Review Order

Author implementation pass on the private overlay based on `997dbcd0`. The two migrations have distinct activation and recovery responsibilities.

### Invitation recipient flow

The common page keeps the live invitation usable across a password setup or interrupted browser session. Its activation button follows the database's read-only password readiness.

- `src/app/(auth)/invite/accept/page.tsx:6` — `InviteAcceptPage` opens current and legacy invitation contexts.
- `src/server/commands/admin-users/invitation-password.ts:13` — `authenticateInvitationPassword` confirms password sign-in and the current recipient.
- `supabase/migrations/20261207115843_invitation_password_authentication.sql:17` — Password proof gates the existing authenticated activation transaction.

### Password recovery

The ordinary login page links to recovery. Only a verified recovery session arms the password form. An older form cannot target a later session.

- `src/app/(auth)/password/reset/page.tsx:8` — `PasswordResetPage` requests a reset with a neutral response.
- `src/app/auth/invite/confirm/route.ts:6` — `GET` retains V2 self-service recovery and the invitation callback.
- `src/app/auth/admin-recovery/route.ts:41` — `GET` passively handles the email link and strips both credentials from the destination.
- `src/app/auth/admin-recovery/route.ts:76` — `POST` checks the same-origin handoff and opens only the dedicated strict continuation after a verified claim.
- `src/app/(auth)/password/admin-recovery/page.tsx:10` — `AdminPasswordUpdatePage` binds the dedicated form to its exact scoped session and reservation, then clears it on a terminal result.
- `src/server/auth/admin-recovery-session.ts:31` — `readAdminRecoverySession` binds one opaque continuation locator to its server-held form secret and Auth cookie scope.
- `src/server/db/supabase-cookie-scope.ts:17` — `scopedServerAuthCookies` filters out other Auth cookie names and preserves the strict path and age on writes.
- `src/app/(auth)/password/update/page.tsx:7` — `PasswordUpdatePage` preserves the standard V2 self-service continuation in the final successor.
- `src/server/auth/password-recovery.ts:63` — `saveRecoveryPassword` revalidates the live identity and closes the form on a consumed, uncertain write.

### Administrator intent and legacy denial

The existing operation starts dispatch. The migration separates issuer access from recipient access and scopes recovery state to one audited operation and recipient.

- `supabase/migrations/20261207110046_admin_password_recovery_intents.sql:35` — `admin_prepare_password_recovery` pins the durable operation, active issuer and stable recipient.
- `supabase/migrations/20261207110046_admin_password_recovery_intents.sql:93` — `admin_acknowledge_password_recovery` opens the app window only after provider acceptance.
- `supabase/migrations/20261207110046_admin_password_recovery_intents.sql:126` — `admin_password_recovery_confirmation` prevents early provider consumption and serializes confirmation.
- `supabase/migrations/20261207110046_admin_password_recovery_intents.sql:188` — `admin_password_recovery_transition` owns atomic claim and save reservation.

### Verification

The unit cases cover account matching, password save/sign-in ordering, response loss and callback origin. The integration cases obtain real Auth-issued sessions. The browser cases exercise the rendered flows.

- `tests/integration/commands/admin-user-management.int.test.ts:373` — Email authentication leaves ordinary membership invited until password sign-in.
- `tests/factories/platform-operators.ts:622` — `requirePending` exercises first-admin denial before and after password save.
- `tests/e2e/auth/auth-mail-callback.e2e.spec.ts:104` — Original invitation resumes after deliberately clearing browser cookies.
- `tests/e2e/auth/auth-mail-callback.e2e.spec.ts:188` — The strict successor refuses a native old link even for the audited active recipient.
- `tests/e2e/auth/auth-mail-callback.e2e.spec.ts:234` — The prepared Mailpit case checks that a different signed-in account keeps its ambient cookies through strict confirmation, definitive retry and terminal save, and that strict cookies stay off the old path.
- `tests/e2e/auth/auth-mail-callback.e2e.spec.ts:401` — A stale form cannot change either account after switching sessions.
- `tests/integration/commands/admin-password-recovery.int.test.ts:13` — Competing claims and saves exercise native Auth signatures and database serialization.

Native PostgreSQL, Auth, SMTP and browser verification require the isolated test route. Run the integration and browser files with `SUPABASE_TEST_REQUIRED=1` after applying the exact migration to the qualified local or hosted test stack. Check executed counts, effective function privileges and unchanged invitation-template projections before release.

References for the provider boundary. [Supabase JWT claim methods](https://supabase.com/docs/guides/auth/jwt-fields), [GoTrue proof issuance during PKCE exchange](https://github.com/supabase/auth/blob/v2.196.0/internal/api/token.go#L1392-L1409), [GoTrue implicit and typed verification](https://github.com/supabase/auth/blob/v2.196.0/internal/api/verify.go), [Supabase PKCE verifier lifecycle](https://supabase.com/docs/guides/auth/sessions/pkce-flow#limitations).
