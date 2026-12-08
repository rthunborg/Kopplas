import { defineConfig } from "@playwright/test";
import base from "./playwright.native-recipient-https.config";
export default defineConfig({ ...base, testMatch: ["onboarding-password-native.e2e.spec.ts"], grep: /FIRST_ADMIN_PASSWORD_LOGIN$/, reporter: [["./onboarding-first-admin-closed-reporter.ts"]] });
