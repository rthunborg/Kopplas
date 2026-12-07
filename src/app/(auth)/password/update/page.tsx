import Link from "next/link";
import { cookies } from "next/headers";
import { createSupabaseServerClient } from "@/server/db/supabase-server-client";
import { recoveryBindingCookie, saveRecoveryPassword, verifyRecoveryBinding, type RecoveryPasswordState } from "@/server/auth/password-recovery";
import { PasswordUpdateForm } from "./password-update-form";

export default async function PasswordUpdatePage({ searchParams }: { searchParams: Promise<{ link?: string }> }) {
  const { link } = await searchParams;
  const renderedBinding = link !== "invalid" ? await currentBinding() : null;

  async function save(_: RecoveryPasswordState, form: FormData): Promise<RecoveryPasswordState> {
    "use server";
    const store = await cookies();
    const { auth } = await createSupabaseServerClient();
    return saveRecoveryPassword({
      renderedBinding,
      callbackBinding: store.get(recoveryBindingCookie)?.value,
      form,
    }, auth);
  }

  return <main className="mx-auto w-full max-w-sm px-gutter-field py-ds-8 text-text-primary">
    <h1 className="text-title font-medium">Välj ett nytt lösenord</h1>
    {renderedBinding ? <PasswordUpdateForm save={save} /> : <p className="mt-ds-5" role="alert">Du behöver en giltig återställningslänk. Begär en ny länk och öppna den i samma webbläsare.</p>}
    <Link href="/password/reset" className="mt-ds-5 flex min-h-control-lg items-center underline underline-offset-4">Begär en ny återställningslänk</Link>
    <Link href="/login" className="flex min-h-control-lg items-center underline underline-offset-4">Till inloggningen</Link>
  </main>;
}

async function currentBinding() {
  try {
    const marker = (await cookies()).get(recoveryBindingCookie)?.value;
    if (!marker) return null;
    const { auth } = await createSupabaseServerClient();
    return (await verifyRecoveryBinding(auth))?.value === marker ? marker : null;
  } catch {
    return null;
  }
}
