export const recoveryLinkUnavailableMessage = "Länken har gått ut eller är inte längre giltig. Begär en ny länk och försök igen.";
export const recoveryLinkFeedbackParam = "recoveryLink";
export const recoveryLinkFeedbackValue = "unavailable";
export const recoveryLinkGenericValue = "generic";

const invitationContextParams = ["membershipId", "attempt", "purpose", "deadline"];
const otherCredentialParams = ["access_token", "refresh_token", "token", "provider_token", "provider_refresh_token"];
const credentialParams = ["code", "token_hash", ...otherCredentialParams];

/** Presentation only. An unlabeled provider error may follow the legacy reset redirect. */
function isRecoveryEmailLinkContext(params: URLSearchParams): boolean {
  const types = params.getAll("type");
  return (types.length === 0 || (types.length === 1 && types[0] === "recovery"))
    && !invitationContextParams.some(name => params.has(name));
}

export function allowsRecoveryFragmentNotice(params: URLSearchParams): boolean {
  return isRecoveryEmailLinkContext(params) && !credentialParams.some(name => params.has(name))
    && !params.has(recoveryLinkFeedbackParam);
}

export function hasSingleRecoveryCredential(params: URLSearchParams): boolean {
  const codes = params.getAll("code");
  const hashes = params.getAll("token_hash");
  return isRecoveryEmailLinkContext(params) && !otherCredentialParams.some(name => params.has(name))
    && ((codes.length === 1 && codes[0].trim() !== "" && hashes.length === 0)
      || (hashes.length === 1 && hashes[0].trim() !== "" && codes.length === 0));
}

export function hasUnavailableRecoveryFragment(fragment: URLSearchParams, query: URLSearchParams): boolean {
  const errors = fragment.getAll("error");
  const codes = fragment.getAll("error_code");
  return allowsRecoveryFragmentNotice(fragment) && allowsRecoveryFragmentNotice(query)
    && errors.length === 1 && errors[0] === "access_denied"
    && codes.length === 1 && codes[0] === "otp_expired";
}

export function isUnavailableRecoveryProviderError(error: { name: string; code?: string }): boolean {
  return error.name === "AuthApiError" && error.code === "otp_expired";
}

export function hasRecoveryLinkFeedback(params: Pick<URLSearchParams, "getAll"> | null): boolean {
  const values = params?.getAll(recoveryLinkFeedbackParam);
  return values?.length === 1 && values[0] === recoveryLinkFeedbackValue;
}
