/**
 * Converts the resource read model's full-day optional time representation to
 * the command input shape. Invalid history is deliberately retained so the
 * command validator rejects it instead of turning client-controlled data into
 * a valid write.
 */
export function normalizeStoredExceptions(raw: unknown): unknown[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((value) => {
    if (!value || typeof value !== "object") return value;
    const exception = { ...(value as Record<string, unknown>) };
    if (exception.start === null) delete exception.start;
    if (exception.end === null) delete exception.end;
    return exception;
  });
}

function renderedTime(value: string): string { return value.slice(0, 5); }

/** Keeps the exact read-model time when the minute-granular form did not change it. */
export function mergeRenderedException(submitted: unknown, existing: readonly unknown[]): unknown[] {
  if (!submitted || typeof submitted !== "object") return [submitted, ...existing.slice(1)];
  const prior = existing[0];
  if (!prior || typeof prior !== "object") return [submitted, ...existing.slice(1)];
  const next = submitted as { kind?: unknown; date?: unknown; start?: unknown; end?: unknown };
  const stored = prior as { kind?: unknown; date?: unknown; start?: unknown; end?: unknown };
  if (next.kind !== stored.kind || next.date !== stored.date) return [submitted, ...existing.slice(1)];
  if (typeof next.start === "string" && typeof next.end === "string"
    && typeof stored.start === "string" && typeof stored.end === "string") {
    // Only an exact unchanged compact value may recover the corresponding stored precision.
    const start = next.start === renderedTime(stored.start) ? stored.start : next.start;
    const end = next.end === renderedTime(stored.end) ? stored.end : next.end;
    if (start === stored.start && end === stored.end) return [prior, ...existing.slice(1)];
    return [{ ...next, start, end }, ...existing.slice(1)];
  }
  const sameFullDay = next.start === undefined && next.end === undefined && stored.start === undefined && stored.end === undefined;
  if (sameFullDay) return [prior, ...existing.slice(1)];
  return [submitted, ...existing.slice(1)];
}
