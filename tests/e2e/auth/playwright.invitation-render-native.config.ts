import { defineConfig } from "@playwright/test";
import base from "./playwright.native-recipient-https.config";
export default defineConfig({ ...base, testMatch: ["onboarding-invitation-render-native.e2e.spec.ts"], grep: /INVITATION_SIGNED_OUT_RENDER_ONLY$/, reporter: [["./onboarding-invitation-render-closed-reporter.ts"]] });
