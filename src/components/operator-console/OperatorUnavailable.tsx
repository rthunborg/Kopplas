/** Uniform, non-granting recovery for operator entry denials and read failures. */
export function OperatorUnavailable() {
  return (
    <>
      <p>Åtkomst saknas.</p>
      <form action="/operator" method="get" className="mt-4">
        <button
          type="submit"
          className="inline-flex min-h-11 items-center rounded-control border border-border-strong bg-card px-3 py-2 text-label font-medium text-text-primary hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          Försök igen
        </button>
      </form>
    </>
  );
}
