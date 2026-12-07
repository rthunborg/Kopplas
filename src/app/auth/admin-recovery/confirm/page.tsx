import Link from "next/link";
import { adminRecoveryHandoffPath, isHandoffTag } from "@/server/auth/admin-recovery-intent";

export const metadata = { referrer: "origin", robots: "noindex,nofollow" };

export default async function AdminRecoveryConfirmation({ searchParams }: {
  searchParams: Promise<{ handoff?: string; pending?: string }>;
}) {
  const { handoff, pending } = await searchParams;
  return <main className="mx-auto w-full max-w-sm px-gutter-field py-ds-8">
    <h1 className="text-title font-medium">Bekräfta återställning</h1>
    {isHandoffTag(handoff) ? <>
      {pending === "1" && <p role="status">Begäran behandlas fortfarande. Försök igen om en stund.</p>}
      <form method="post" action={adminRecoveryHandoffPath}>
        <input type="hidden" name="handoff" value={handoff} />
        <button className="mt-ds-5 min-h-control-lg rounded-control bg-ink px-ds-4 text-inverse-text">Fortsätt</button>
      </form>
    </> : <p role="alert">Länken kunde inte bekräftas.</p>}
    <p className="mt-ds-5">Be din administratör skicka en ny återställningslänk om den här länken har gått ut.</p>
    <Link href="/login" className="mt-ds-5 inline-block underline">Till inloggningen</Link>
  </main>;
}
