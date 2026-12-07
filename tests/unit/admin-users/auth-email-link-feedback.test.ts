import assert from "node:assert/strict";
import test from "node:test";
import { hasRecoveryLinkFeedback, hasSingleRecoveryCredential, hasUnavailableRecoveryFragment,
  isUnavailableRecoveryProviderError } from "@/features/admin-users/auth-email-link-feedback";

test("recognizes the legacy provider form with an ambiguous unusable link", () => {
  const expiry = new URLSearchParams("error=access_denied&error_code=otp_expired&error_description=ignored");
  assert.equal(hasUnavailableRecoveryFragment(expiry, new URLSearchParams()), true);
  assert.equal(hasUnavailableRecoveryFragment(expiry, new URLSearchParams("membershipId=ignored&attempt=ignored")), false);
  for (const suffix of ["&access_token=", "&refresh_token=placeholder", "&code=", "&type=invite",
    "&type=recovery&type=invite", "&error_code=otp_expired", "&error=access_denied"]) {
    assert.equal(hasUnavailableRecoveryFragment(new URLSearchParams(expiry.toString() + suffix), new URLSearchParams()), false);
  }
  assert.equal(hasUnavailableRecoveryFragment(new URLSearchParams("error_code=otp_expired"), new URLSearchParams()), false);
});

test("maps only the structured provider code, never text or exchange-state errors", () => {
  assert.equal(isUnavailableRecoveryProviderError({ name: "AuthApiError", code: "otp_expired" }), true);
  assert.equal(isUnavailableRecoveryProviderError({ name: "AuthRetryableFetchError", code: "otp_expired" }), false);
  assert.equal(isUnavailableRecoveryProviderError({ name: "AuthApiError", code: "flow_state_expired" }), false);
  assert.equal(isUnavailableRecoveryProviderError({ name: "AuthApiError" }), false);
});

test("server notice requires exactly one nonempty code or token hash", () => {
  for (const value of ["code=sample", "token_hash=sample&type=recovery"]) {
    assert.equal(hasSingleRecoveryCredential(new URLSearchParams(value)), true, value);
  }
  for (const value of ["code=one&code=two", "code=one&token_hash=two", "code=one&token_hash=",
    "code=", "code=%20", "token_hash=one&token_hash=two&type=recovery", "code=one&access_token=other",
    "code=one&type=invite", "code=one&membershipId=present"]) {
    assert.equal(hasSingleRecoveryCredential(new URLSearchParams(value)), false, value);
  }
});

test("fragment notice rejects conflicting context in either location and keeps the genuine unlabeled form", () => {
  const expiry = "error=access_denied&error_code=otp_expired";
  const fragment = (suffix: string) => new URLSearchParams(expiry + suffix);
  for (const [hash, query] of [
    ["", "type=invite"], ["&type=recovery", "type=signup"], ["&type=invite", "type=recovery"],
    ["&membershipId=present", ""], ["&attempt=present", ""], ["&purpose=membership-invitation-v1", ""],
    ["", "code=present"], ["", "token_hash="], ["", "access_token=present"],
    ["", "provider_refresh_token=present"], ["", "recoveryLink=generic"],
  ]) {
    assert.equal(hasUnavailableRecoveryFragment(fragment(hash), new URLSearchParams(query)), false, `${hash} / ${query}`);
  }
  assert.equal(hasUnavailableRecoveryFragment(fragment(""), new URLSearchParams()), true);
  assert.equal(hasUnavailableRecoveryFragment(fragment("&type=recovery"), new URLSearchParams("type=recovery")), true);
});

test("login reads only one fixed, presentation-only notice value", () => {
  assert.equal(hasRecoveryLinkFeedback(new URLSearchParams("recoveryLink=unavailable")), true);
  assert.equal(hasRecoveryLinkFeedback(new URLSearchParams("recoveryLink=unavailable&recoveryLink=unavailable")), false);
  assert.equal(hasRecoveryLinkFeedback(new URLSearchParams("recoveryLink=expired&error_description=ignore")), false);
  assert.equal(hasRecoveryLinkFeedback(null), false);
});
