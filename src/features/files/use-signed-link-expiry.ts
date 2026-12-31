"use client";

/**
 * Shared client hook for the signed-link expiry→refresh contract (Story 8.3, extracted for the
 * epic-8 review finding: the `/files` index row diverged from the shared row's timer machinery).
 *
 * Given a per-file `SignedAccessState`, this returns:
 *   - `hasFreshLink` — a signed URL is present AND still within its TTL (render the open link);
 *   - `linkExpired`  — a signed URL was minted but its TTL has PASSED (hide the stale URL, offer
 *     "open again"; the stale URL is NEVER reused — re-invoking the action re-runs the full auth).
 *
 * A result-local external clock supplies a current render snapshot, one bounded/rearmed timer,
 * and ordinary tab-resume checks. The pure `isSignedUrlExpired` decision remains authoritative
 * for this display verdict. No re-sign, no cached/reused URL (R-810).
 */
import { useMemo, useSyncExternalStore } from "react";
import {
  isSignedUrlExpired,
  type SignedAccessState,
} from "@/features/files/signed-access-state";

export interface SignedLinkExpiry {
  /** A signed URL is present AND still within its TTL — render the open link. */
  readonly hasFreshLink: boolean;
  /** A signed URL was minted but its TTL has passed — hide the stale URL, offer "open again". */
  readonly linkExpired: boolean;
}

/**
 * PURE derivation of the fresh/expired render verdict for a per-file signed-access `state` as of
 * `nowIso`. Only a SUCCESS state with a URL can be fresh-or-expired; idle/error is neither. Split
 * out (no wall-clock read) so `node --test` covers every branch — this is the exact decision that
 * drives BOTH the shared `FilePreviewRow` and the `/files` index row (epic-8 review finding).
 */
export function deriveSignedLinkExpiry(
  state: SignedAccessState,
  nowIso: string,
): SignedLinkExpiry {
  const hasSignedUrl = state.status === "success" && state.signedUrl !== null;
  const expired = isSignedUrlExpired(state.expiresAt, nowIso);
  return {
    hasFreshLink: hasSignedUrl && !expired,
    linkExpired: hasSignedUrl && expired,
  };
}

// Keep long expiries below platform timer limits and periodically re-read the clock.
const MAX_CLOCK_RECHECK_MS = 60_000;

/** A result-local display clock. It retains no URL and never requests a new one. */
function createExpiryStore(active: boolean, expiresAt: string | null) {
  const expiryMs = expiresAt === null ? Number.NaN : Date.parse(expiresAt);
  let expired = !active || !Number.isFinite(expiryMs);
  const getSnapshot = () => {
    // Once observed expired, this result stays closed even if the clock moves back.
    expired ||= isSignedUrlExpired(expiresAt, new Date(Date.now()).toISOString());
    return expired;
  };
  const subscribe = (onStoreChange: () => void) => {
    if (getSnapshot()) return () => {};
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const browserWindow = typeof window === "undefined" ? undefined : window;
    const browserDocument = typeof document === "undefined" ? undefined : document;
    const check = () => {
      if (disposed) return;
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
      const closed = getSnapshot();
      onStoreChange();
      // An early timer must rearm, and a suspended tab rechecks on ordinary resume.
      if (!closed && !disposed) {
        const remaining = expiryMs - Date.now();
        timer = setTimeout(check, Math.min(MAX_CLOCK_RECHECK_MS, Math.max(1, remaining)));
      }
    };
    browserWindow?.addEventListener("focus", check);
    browserWindow?.addEventListener("pageshow", check);
    browserDocument?.addEventListener("visibilitychange", check);
    check();
    return () => {
      disposed = true;
      if (timer !== undefined) clearTimeout(timer);
      browserWindow?.removeEventListener("focus", check);
      browserWindow?.removeEventListener("pageshow", check);
      browserDocument?.removeEventListener("visibilitychange", check);
    };
  };
  return { getSnapshot, subscribe };
}

export function useSignedLinkExpiry(state: SignedAccessState): SignedLinkExpiry {
  // New action results receive independent lifetimes, even with the same expiry.
  // The subscription stores only presence/expiry; React already owns the result.
  const store = useMemo(() => createExpiryStore(
    state.status === "success" && state.signedUrl !== null,
    state.expiresAt,
  ), [state]);
  // Reading the external clock snapshot also guards the first render of a late result.
  // SSR has no client clock subscription: withhold links until the client snapshot.
  const expired = useSyncExternalStore(store.subscribe, store.getSnapshot, () => true);
  const hasSignedUrl = state.status === "success" && state.signedUrl !== null;
  return { hasFreshLink: hasSignedUrl && !expired, linkExpired: hasSignedUrl && expired };
}
