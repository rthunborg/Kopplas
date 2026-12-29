import type { EmailOutboxQueueItem } from "@/server/read-models/email-outbox";

const LABELS: Record<EmailOutboxQueueItem["state"], string> = { queued: "Köad", retry: "Försök igen", failed: "Misslyckad", suppressed: "Undertryckt", cancelled: "Avbruten" };
export function EmailOutboxQueue({ items }: { readonly items: readonly EmailOutboxQueueItem[] }) {
  return <section data-testid="email-outbox-queue" aria-labelledby="email-outbox-heading" className="mt-8 min-w-0 max-w-full">
    <h2 id="email-outbox-heading" className="text-section font-medium">E-postutkö</h2>
    <table className="mt-3 w-full table-fixed border-collapse text-left text-caption text-text-primary sm:text-body">
      <colgroup><col className="w-[32%] sm:w-[34%]" /><col className="w-[24%]" /><col className="w-[16%] sm:w-[12%]" /><col className="w-[28%] sm:w-[30%]" /></colgroup>
      <thead className="border-y border-border-strong bg-sunken">
        <tr className="[&>th]:px-1 sm:[&>th]:px-2 [&>th]:py-3 [&>th]:align-top [&>th]:font-medium [&>th]:[overflow-wrap:anywhere]">
          <th scope="col">Referens</th><th scope="col">Status</th><th scope="col">Försök</th><th scope="col">Nästa försök</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-border-subtle [&>tr>td]:px-1 sm:[&>tr>td]:px-2 [&>tr>td]:py-3 [&>tr>td]:align-top [&>tr>td]:[overflow-wrap:anywhere]">
        {items.map((item) => <tr key={item.id}>
          <td>{item.reference}</td>
          <td>{item.state === "failed" ? "Misslyckad — kunde inte levereras" : LABELS[item.state]}</td>
          <td className="tabular-nums">{item.attempts}</td>
          <td className="tabular-nums">{item.nextAttemptAt ? <>Nästa försök: <time dateTime={item.nextAttemptAt}>{new Date(item.nextAttemptAt).toLocaleString("sv-SE")}</time></> : "—"}</td>
        </tr>)}
        {items.length === 0 && <tr><td colSpan={4}>Inga e-postmeddelanden i kön.</td></tr>}
      </tbody>
    </table>
  </section>;
}
