import Link from "next/link";
import { InvitationContinuationForm } from "@/components/admin-users/InviteAcceptanceForm";
import { INVITATION_PURPOSE, isInvitationContext, isInvitationCredential } from "@/features/admin-users/auth-email-callback";
export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" as const };
export default async function InviteAcceptPage({ searchParams }: { searchParams: Promise<{ membershipId?: string; attempt?: string; purpose?: string }> }) {
  const { membershipId, attempt, purpose } = await searchParams;
  const legacy = purpose === undefined;
  const valid = legacy ? isInvitationCredential(membershipId, attempt)
    : purpose === INVITATION_PURPOSE && isInvitationContext(membershipId, attempt);
  return <main className="mx-auto w-full max-w-lg px-gutter-field py-ds-8 text-text-primary"><h1 className="text-title font-medium">Bekräfta inbjudan</h1>
    {valid && <p className="mt-ds-5">Använd e-postadressen som fick inbjudan. Logga in med ditt lösenord eller välj ett via återställning innan du aktiverar åtkomsten.</p>}
    {valid && typeof membershipId === "string" && typeof attempt === "string"
      ? <InvitationContinuationForm membershipId={membershipId} attempt={attempt} />
      : <p role="alert" className="mt-ds-5">Inbjudan kan inte bekräftas.</p>}
    {!valid && <Link className="mt-ds-5 inline-block underline" href="/login">Till inloggningen</Link>}
  </main>;
}
