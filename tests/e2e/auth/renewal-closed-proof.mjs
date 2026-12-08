/* Private pure fixture predicates only. No acquisition, SQL, browser or effects. */
const hex64 = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const hex40 = value => typeof value === "string" && /^[a-f0-9]{40}$/.test(value);
const exact = (value, names) => value !== null && typeof value === "object" && !Array.isArray(value)
  && Object.keys(value).length === names.length && names.every(name => Object.hasOwn(value, name));
const refuse = () => { throw new Error("RENEWAL_CLOSED_PROOF_REFUSED"); };
const need = value => { if (!value) refuse(); };
export const CASE = "ADMIN_EXPIRED_LINK_PUBLIC_RENEWAL_FRESH_LOGIN";
export const VERIFY_BLOB = "212d7388eb65362feb311c9b1e3fa9440fd2c9f6";
const imageDigest = value => typeof value === "string" && /^supabase\/gotrue@sha256:[a-f0-9]{64}$/.test(value);

/** Root must authenticate and freeze the expected build/source receipt separately.
 * Merely supplying a version label or the CLI's default tag cannot satisfy this.
 * This function checks that observed identities match that already-qualified pin;
 * it does not manufacture image provenance or verify a registry attestation itself.
 */
export function requireRuntimeAuthSource(observed, expected) {
  const keys = ["ownerProofSHA256", "containerId", "imageId", "repoDigest", "version", "sourceRevision",
    "buildSourceReceiptSHA256", "verifyBlob", "otpSeconds"];
  need(exact(expected, keys) && exact(observed, keys));
  need(hex64(expected.ownerProofSHA256) && hex64(expected.containerId)
    && typeof expected.imageId === "string" && /^sha256:[a-f0-9]{64}$/.test(expected.imageId)
    && imageDigest(expected.repoDigest) && expected.version === "v2.195.0"
    && hex40(expected.sourceRevision) && hex64(expected.buildSourceReceiptSHA256)
    && expected.verifyBlob === VERIFY_BLOB && expected.otpSeconds === 3600);
  need(keys.every(key => observed[key] === expected[key]));
  return Object.freeze({ kind: "RENEWAL_AUTH_SOURCE_BOUND", pass: true, otpSeconds: 3600,
    providerDeadlineBasis: "RECOVERY_SENT_AT_PLUS_3600", nativeOldTokenRejectionObserved: false });
}

export const AGING_FLAGS = Object.freeze(["targetUnique", "nativeTokenSlotMatchesAndPreserved",
  "providerDeadlineElapsed", "appShortDeadlineElapsed", "guidanceStillWithin24Hours",
  "intentOneHourConstraintPreserved", "onlyPermittedTimestampsChanged", "membershipAndRolesPreserved",
  "sessionsPreserved", "operationPreserved", "unrelatedUsersAndIntentsPreserved"]);

/** Accept only positive, exact closed DB proof. No user/intent/token values return. */
export function requireFixtureAgingProof(value) {
  need(exact(value, ["kind", "ageSeconds", "otpSeconds", "userRows", "intentRows", "status", ...AGING_FLAGS]));
  need(value.kind === "RENEWAL_OWNED_EXPIRY_FIXTURE" && value.ageSeconds === 7200 && value.otpSeconds === 3600
    && value.userRows === 1 && value.intentRows === 1 && value.status === "SHORT_EXPIRED_PUBLIC_RECOVERY"
    && AGING_FLAGS.every(key => value[key] === true));
  return Object.freeze({ kind: "RENEWAL_EXPIRY_STATE_BOUND", pass: true, appGuidanceHours: 24,
    originalAuthDeadlineElapsedByState: true, nativeOldTokenRejectionObserved: false });
}

export const JOURNEY_FLAGS = Object.freeze(["ownedActorAndRecipient", "firstAdminMailCaptured",
  "twoDistinctOwnedMailPhases", "originalLinkHasNoSessionExchange", "expiredGuidanceVisible",
  "shortFormAbsent", "publicLinkNoReferrer", "publicLandingNoOldContext", "passiveLandingNoAuthOrMail",
  "oneDeliberateRecoveryRequest", "sameBrowserPKCERetained", "freshMailBoundToCurrentRecipient",
  "oneFreshVerificationAndHttpsCallback", "passwordSaved", "separateSignedOutPasswordLogin",
  "unchangedCompanyAndAdminRole", "oldPasswordRejected", "identityAndAuditHistoryPreserved",
  "allOwnedContextsClosed", "bothOwnedMailsCleaned", "ownedFixtureCleaned"]);

export function requireRenewalJourney(value) {
  need(exact(value, ["kind", "caseId", "authSourceBound", "expiryStateBound", ...JOURNEY_FLAGS]));
  need(value.kind === "RENEWAL_NATIVE_JOURNEY" && value.caseId === CASE
    && value.authSourceBound === true && value.expiryStateBound === true
    && JOURNEY_FLAGS.every(key => value[key] === true));
  return Object.freeze({ kind: "RENEWAL_NATIVE_CLOSED_RESULT", caseId: CASE, pass: true,
    originalAuthExpiry: "PROVEN_BY_BOUND_SOURCE_AND_FIXTURE_STATE",
    nativeOldTokenRejectionObserved: false, newVerification: "NATIVE_REQUIRED",
    rawRetention: false, productionOrReleaseCredit: false });
}
