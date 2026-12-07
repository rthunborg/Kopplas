import Link from "next/link";
import { createSupabaseServerClient } from "@/server/db/supabase-server-client";
import {
  recoverySessionLost, saveRecoveryPassword, verifyRecoveryBinding, type RecoveryPasswordState,
} from "@/server/auth/password-recovery";
import { adminRecoveryTransition, newRecoverySecret } from "@/server/auth/admin-recovery-intent";
import { clearAdminRecoverySession, readAdminRecoverySession } from "@/server/auth/admin-recovery-session";
import { PasswordUpdateForm } from "../update/password-update-form";

export default async function AdminPasswordUpdatePage({
  searchParams,
}: { searchParams: Promise<{ link?: string; flow?: string }> }) {
  const { link, flow } = await searchParams;
  const renderedBinding = link !== "invalid" ? await currentAdminBinding(flow) : null;

  async function save(_: RecoveryPasswordState, form: FormData): Promise<RecoveryPasswordState> {
    "use server";
    if (!renderedBinding) return recoverySessionLost;
    const current = await readAdminRecoverySession(renderedBinding.flow);
    if (!current || current.formSecret !== renderedBinding.formSecret || current.value !== renderedBinding.value) {
      return recoverySessionLost;
    }
    const client = await createSupabaseServerClient(current.scope);
    const saveSecret = newRecoverySecret();
    const result = await saveRecoveryPassword(
      { renderedBinding: renderedBinding.value, callbackBinding: current.value, form },
      client.auth,
      {
        method: "otp",
        begin: async () => !!await adminRecoveryTransition(client, "begin", current.formSecret, { saveSecret }),
        retry: async () => !!await adminRecoveryTransition(client, "retry", current.formSecret, { saveSecret }),
      },
    );
    if (result.status === "saved" || result.status === "lost") await clearAdminRecoverySession(current);
    return result;
  }

  return <main className="mx-auto w-full max-w-sm px-gutter-field py-ds-8 text-text-primary">
    <h1 className="text-title font-medium">Välj ett nytt lösenord</h1>
    <PasswordUpdateForm key={flow} save={save} unavailableMessage={renderedBinding ? undefined
      : "Du behöver en giltig återställningslänk. Begär en ny länk och öppna den i samma webbläsare."} />
    <p className="mt-ds-5">Be din administratör skicka en ny återställningslänk om den här länken har gått ut.</p>
    <Link href="/login" className="flex min-h-control-lg items-center underline underline-offset-4">Till inloggningen</Link>
  </main>;
}

async function currentAdminBinding(flow: unknown) {
  try {
    const current = await readAdminRecoverySession(flow);
    if (!current) return null;
    const client = await createSupabaseServerClient(current.scope, true);
    const live = await verifyRecoveryBinding(client.auth, undefined, "otp");
    if (live?.value !== current.value || !await adminRecoveryTransition(client, "read", current.formSecret)) return null;
    return { flow: current.flow, value: current.value, formSecret: current.formSecret };
  } catch {
    return null;
  }
}
