import { cookies } from "next/headers";
import Link from "next/link";
import { adminRecoveryHandoffCookie, adminRecoveryHandoffPath, readRecoveryHandoff } from "@/server/auth/admin-recovery-intent";
import { readAdminRecoveryLinkStatus } from "@/server/auth/admin-user-service";

export const dynamic = "force-dynamic";
export const metadata = { referrer: "origin", robots: "noindex,nofollow" };

export default async function AdminRecoveryConfirmation({ searchParams }: {
  searchParams: Promise<{ handoff?: string }>;
}) {
  const { handoff } = await searchParams;
  const bound = readRecoveryHandoff((await cookies()).get(adminRecoveryHandoffCookie)?.value, handoff);
  const status = bound ? await readAdminRecoveryLinkStatus(bound.intent) : "UNAVAILABLE";
  const allowShortForm = status === "SHORT" || status === "PENDING" || status === "STATUS_UNAVAILABLE";

  return <main className="mx-auto w-full max-w-sm px-gutter-field py-ds-8">
    <h1 className="text-title font-medium">Bekräfta återställning</h1>
    {allowShortForm && bound && <>
      {status === "PENDING" && <p role="status">Begäran behandlas fortfarande. Försök igen om en stund.</p>}
      <form method="post" action={adminRecoveryHandoffPath}>
        <input type="hidden" name="handoff" value={handoff} />
        <button className="mt-ds-5 min-h-control-lg rounded-control bg-ink px-ds-4 text-inverse-text">Fortsätt</button>
      </form>
    </>}
    {status === "SHORT_EXPIRED_PUBLIC_RECOVERY" && <>
      <p className="mt-ds-5" role="alert">Länken för att byta lösenord har gått ut. Du kan själv begära en ny länk. Ange din nuvarande e-postadress och öppna det nya mejlet i samma webbläsare.</p>
      {/* Use document navigation so the browser applies the link's referrer policy. */}
      <a href="/password/reset" referrerPolicy="no-referrer" className="mt-ds-5 inline-block underline">Begär en ny återställningslänk</a>
      <p className="mt-ds-5">Använd ett privat fönster om någon annan är inloggad. Gör både begäran och öppna det nya mejlet där.</p>
    </>}
    {status === "ORIGINAL_GUIDANCE_EXPIRED" && <p className="mt-ds-5" role="alert">Tiden för den här återställningslänken har gått ut.</p>}
    {status === "UNAVAILABLE" && <p role="alert">Länken kunde inte bekräftas.</p>}
    {status !== "SHORT_EXPIRED_PUBLIC_RECOVERY" && <p className="mt-ds-5">Be din administratör skicka en ny återställningslänk om den här länken har gått ut.</p>}
    <Link href="/login" prefetch={false} className="mt-ds-5 inline-block underline">Till inloggningen</Link>
  </main>;
}
