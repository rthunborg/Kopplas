"use client";
import Link from "next/link";
import { NavigationPendingHint } from "@/components/ui/NavigationPendingHint";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Dialog } from "@/components/crm/Dialog";
import { inviteAdminUserAction } from "@/features/admin-users/actions";
import { ADMIN_USERS_INITIAL, operationIdForAdminUsersSubmit } from "@/features/admin-users/action-state";
import type { AdminUserRow } from "@/features/admin-users/read";
import type { RoleCatalogue } from "@/server/authz/role-catalogue";
const modeTab = "inline-flex min-h-control-lg shrink-0 items-center justify-center rounded-control px-ds-6 text-label font-medium text-text-secondary hover:bg-n-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink aria-selected:bg-ink aria-selected:text-white sm:pointer-fine:min-h-control-md";
export function UsersPage({ rows, catalogue, loadError }: { rows: readonly AdminUserRow[]; catalogue: RoleCatalogue | null; loadError: string | null }) {
 const [open,setOpen]=useState(false); const [operationId,setOperationId]=useState(""); const [state,action,pending]=useActionState(inviteAdminUserAction,ADMIN_USERS_INITIAL);
 const [tab, setTab] = useState<"users" | "roles">("users");
 const router = useRouter();
 const [retryPending, startRetry] = useTransition();
 const retryInFlight = useRef(false);
 useEffect(() => { if (!retryPending) retryInFlight.current = false; }, [retryPending]);
 const retryRead = () => {
   if (retryInFlight.current) return;
   retryInFlight.current = true;
   startRetry(() => router.refresh());
 };
 const submit=(form:FormData)=>{ const next=operationIdForAdminUsersSubmit(state,operationId); if(next!==operationId){ setOperationId(next); form.set("operationId",next); } return action(form); };
 const openInvite=()=>{ setOperationId(crypto.randomUUID()); setOpen(true); }; const closeInvite=()=>{ setOpen(false); setOperationId(""); };
 return <section className="flex flex-col gap-5 p-6" aria-labelledby="users-heading"><div className="flex items-center justify-between"><h1 id="users-heading" className="text-2xl font-semibold">Användare &amp; roller</h1>{tab === "users" && <button onClick={openInvite} className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white">Bjud in användare</button>}</div><div role="tablist" aria-label="Användare och roller" className="inline-flex w-fit max-w-full items-center gap-ds-4 rounded-control bg-sunken p-ds-2"><button role="tab" className={modeTab} aria-selected={tab === "users"} onClick={() => setTab("users")}>Användare</button><button role="tab" className={modeTab} aria-selected={tab === "roles"} onClick={() => setTab("roles")}>Roller</button></div>{loadError&&<div className="flex flex-wrap items-center gap-3"><p role="alert">{loadError}</p><button type="button" onClick={retryRead} disabled={retryPending} aria-busy={retryPending} className="inline-flex min-h-11 w-fit items-center rounded-control border border-border-strong bg-card px-3 py-1.5 text-sm font-medium text-text-primary enabled:hover:bg-hover disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">Försök igen</button><span role="status" aria-live="polite">{retryPending ? "Hämtar användare och roller…" : ""}</span></div>}{tab === "users" ? <><p className="text-sm text-zinc-600">När en användare inaktiveras eller avslutas tas åtkomsten bort för detta företag. Historiken behålls.</p><ul className="divide-y rounded border">
   {rows.map(r => {
     const href = `/admin/users/${r.id}`;
     const name = r.email ?? "Inväntar inbjuden användare";
     return (
       <li key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-ds-4 p-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
         <Link
           href={href}
           aria-label={name}
           className="col-span-2 inline-flex min-h-11 min-w-0 items-center justify-self-start rounded-control underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink md:col-span-1"
         >
           <span className="min-w-0 [overflow-wrap:anywhere]">{name}</span>
           <NavigationPendingHint label="Öppnar användare…" />
         </Link>
         <span className="min-w-0 [overflow-wrap:anywhere]">{r.status} · {r.roles.join(", ")}</span>
         <Link
           href={href}
           aria-label="Händelser"
           className="inline-flex min-h-11 items-center rounded-control underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
         >
           Händelser
           <NavigationPendingHint label="Öppnar användardetaljer…" />
         </Link>
       </li>
     );
   })}
 </ul></> : catalogue && <div><p className="mb-3 text-sm text-zinc-600">{catalogue.arbetsledareGuidance}</p><div className="grid gap-3 md:grid-cols-2">{catalogue.roles.map(role => <article key={role.role} className="rounded border p-4"><h2 className="font-semibold">{role.label}</h2><p className="text-sm">{role.description}</p><p className="mt-2">{role.activeMemberLabel}: {role.activeMemberCount}</p><ul className="mt-2 text-sm">{role.grants.map(grant => <li key={`${grant.module}:${grant.capability}`}>{grant.moduleLabel} ({grant.wave}) · {grant.capability}</li>)}</ul>{role.sensitiveEntitlements.length > 0 && <p className="mt-2 text-sm">Känsliga fält: {role.sensitiveEntitlements.join(", ")}</p>}</article>)}</div></div>}<Dialog open={open} onClose={closeInvite} title="Bjud in användare" busy={pending}><form action={submit} className="flex flex-col gap-3"><input type="hidden" name="operationId" value={operationId}/><label>E-post<input name="email" type="email" required className="ml-2 border" /></label><fieldset><legend>Roller</legend>{catalogue?.roles.map(({role,label})=><label className="mr-3" key={role}><input name="roles" type="checkbox" value={role}/>{label}</label>)}</fieldset>{state.status!=="idle"&&<p role={state.status==="error"?"alert":"status"}>{state.message}</p>}<button disabled={pending || !operationId} className="rounded bg-blue-700 px-3 py-2 text-white">{pending?"Skickar…":"Skicka inbjudan"}</button></form></Dialog></section>;
}
