import { createHash } from "node:crypto";

const configSHA256 = "2e705621c89872cc0291e3ee54a08e55e072a14272b43e6248874650549bdfed";
export const onboardingOrigin = "https://127.0.0.1:58343";
export const recoveryTemplatePath = "./supabase/templates/onboarding-local-recovery.html";
export const recoverySubject = "Återställ lösenord för det isolerade Kopplas-testet";
export const mailBudgets = Object.freeze({
  "era-seven-day-capture-20261204@example.test": 4,
  "era-password-projektledare-20261207@example.test": 3,
  "era-password-admin-reset-20261207@example.test": 1,
  "era-password-self-reset-20261207@example.test": 1,
});

export const mailpitRecipientPattern = `^(?:${Object.keys(mailBudgets).map(address => address.replaceAll(".", "[.]")).join("|")})$`;

const replaceOne = (source, before, after) => {
  if (source.split(before).length !== 2) throw new Error("ONBOARDING_PROFILE_ONE_SEAM_REQUIRED");
  return source.replace(before, after);
};

/** Use the existing stock recipient profile derivation first. Write nothing. */
export function deriveOnboardingProfile(original, deriveRecipientProfile) {
  if (typeof original !== "string" || createHash("sha256").update(original).digest("hex") !== configSHA256
      || typeof deriveRecipientProfile !== "function") throw new Error("ONBOARDING_EXACT_APP_PROFILE_REQUIRED");
  const earned = deriveRecipientProfile(original);
  if (typeof earned !== "string" || !earned.includes(`site_url = "${onboardingOrigin}/"`)
      || !earned.includes('max_frequency = "60s"') || !earned.includes("otp_length = 8")
      || !earned.includes("otp_expiry = 3600") || !earned.includes("email_sent = 12")
      || earned.includes("[auth.email.template.recovery]")) throw new Error("ONBOARDING_EARNED_PROFILE_REQUIRED");
  const before = `additional_redirect_urls = ["${onboardingOrigin}/auth/invite/confirm", "${onboardingOrigin}/invite/accept"]`;
  const after = `additional_redirect_urls = ["${onboardingOrigin}/auth/invite/confirm", "${onboardingOrigin}/invite/accept", "${onboardingOrigin}/auth/admin-recovery"]`;
  const recovery = `[auth.email.template.recovery]\nsubject = "${recoverySubject}"\ncontent_path = "${recoveryTemplatePath}"\n\n`;
  return replaceOne(replaceOne(earned, before, after), "[auth.email.template.invite]", recovery + "[auth.email.template.invite]");
}
