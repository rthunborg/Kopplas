import Link from "next/link";
import { InviteAcceptanceForm, InvitationContinuationForm } from "@/components/admin-users/InviteAcceptanceForm";
import { INVITATION_PURPOSE, isInvitationContext } from "@/features/admin-users/auth-email-callback";
export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" as const };
export default async function InviteAcceptPage({ searchParams }: { searchParams: Promise<{ membershipId?: string; attempt?: string; purpose?: string }> }) {
  const { membershipId, attempt, purpose } = await searchParams;
  const legacy = purpose === undefined;
  const valid = legacy ? typeof membershipId === "string" && typeof attempt === "string"
    : purpose === INVITATION_PURPOSE && isInvitationContext(membershipId, attempt);
  return <main className="mx-auto max-w-lg p-8"><h1 className="text-2xl font-semibold">Bekräfta inbjudan</h1>
    {!legacy && <p>Efter inloggning kontrolleras om den aktuella inbjudan fortfarande gäller. En äldre länk kan ha ersatts eller återkallats.</p>}
    {valid && typeof membershipId === "string" && typeof attempt === "string"
      ? legacy ? <InviteAcceptanceForm membershipId={membershipId} attempt={attempt} />
        : <InvitationContinuationForm membershipId={membershipId} attempt={attempt} />
      : <p role="alert" className="mt-3">Inbjudan kan inte bekräftas.</p>}
    <Link className="mt-5 inline-block text-blue-700" href="/password/update">Välj ett eget lösenord</Link>
    {!valid && <Link className="ml-4 mt-5 inline-block text-blue-700" href="/">Fortsätt</Link>}
  </main>;
}
