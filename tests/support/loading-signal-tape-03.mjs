// One test-owned document only. The original fetch return is never observed.
export function installLoadingSignalTape(scope, expected) {
  if (scope.location.origin !== expected.origin || scope.location.pathname !== expected.listPath) return undefined;
  const apply = Reflect.apply;
  const own = Object.getOwnPropertyDescriptor;
  const nativeFetch = own(scope, "fetch");
  if (!nativeFetch?.configurable || typeof nativeFetch.value !== "function") return undefined;

  const urlPrototype = URL.prototype;
  const hrefGetter = own(urlPrototype, "href").get;
  const urlToString = own(urlPrototype, "toString").value;
  const requestUrlGetter = own(Request.prototype, "url").get;
  const abortedGetter = own(AbortSignal.prototype, "aborted").get;
  const add = EventTarget.prototype.addEventListener;
  const remove = EventTarget.prototype.removeEventListener;
  const epoch = scope.crypto.randomUUID();
  const witnesses = [];
  const pending = new Set();
  let uncertain = false;
  let stopped = false;

  function ownData(value, key) {
    const descriptor = own(value, key);
    if (!descriptor) return { ok: own(Object.prototype, key) === undefined };
    return "value" in descriptor ? { ok: true, value: descriptor.value } : { ok: false };
  }

  function target(href) {
    if (typeof href !== "string" || href.length > 2048) return "unknown";
    const url = new URL(href, expected.origin);
    if (url.origin !== expected.origin || url.pathname !== expected.detailPath) return "other";
    if (url.hash || url.username || url.password || !url.searchParams.get("_rsc")) return "unknown";
    return url.href;
  }

  function inspect([input, init]) {
    let href, kind;
    if (typeof input === "string") {
      href = input;
      kind = "string";
    } else {
      try { href = apply(hrefGetter, input, []); }
      catch {
        try {
          if (target(apply(requestUrlGetter, input, [])) === "other") return { result: "other" };
        } catch { /* Input whose wire identity is unclassified. */ }
        return { result: "unknown" };
      }
      if (Object.getPrototypeOf(input) !== urlPrototype || own(input, "toString") || own(input, Symbol.toPrimitive)
        || own(urlPrototype, "toString")?.value !== urlToString || own(urlPrototype, Symbol.toPrimitive)
        || own(Object.prototype, Symbol.toPrimitive)) return { result: "unknown" };
      kind = "native-url";
    }
    const matched = target(href);
    if (matched === "other") return { result: "other" };
    const unknown = { result: "unknown" };
    if (matched === "unknown" || !init || Object.getPrototypeOf(init) !== Object.prototype) return unknown;

    // Only the pinned Next.js plain data shape is qualified. An accessor on
    // another dictionary field could mutate .signal during native conversion.
    const knownInit = ["credentials", "headers", "priority", "signal", "method"];
    if (Reflect.ownKeys(init).some(key => typeof key !== "string" || !knownInit.includes(key) || !ownData(init, key).ok)
      || Reflect.ownKeys(Object.prototype).some(key => !["constructor", "__defineGetter__", "__defineSetter__",
        "hasOwnProperty", "__lookupGetter__", "__lookupSetter__", "isPrototypeOf", "propertyIsEnumerable",
        "toString", "valueOf", "__proto__", "toLocaleString"].includes(key))) return unknown;

    const method = ownData(init, "method");
    const headers = ownData(init, "headers");
    const signal = ownData(init, "signal");
    const credentials = ownData(init, "credentials");
    const priority = ownData(init, "priority");
    if (!method.ok || (method.value !== undefined && method.value !== "GET") || !headers.ok || !headers.value
      || Object.getPrototypeOf(headers.value) !== Object.prototype || !signal.ok || !credentials.ok || !priority.ok
      || ![undefined, "same-origin"].includes(credentials.value) || ![undefined, "auto", "low", "high"].includes(priority.value)
      || Reflect.ownKeys(headers.value).some(key => typeof key !== "string" || typeof ownData(headers.value, key).value !== "string")) return unknown;

    const headerValues = ["rsc", "next-router-state-tree", "next-router-prefetch",
      "next-router-segment-prefetch", "purpose", "sec-purpose"].map(name => ownData(headers.value, name));
    if (headerValues.some(item => !item.ok || (item.value !== undefined && typeof item.value !== "string"))) return unknown;
    const [rsc, tree, nextPrefetch, segmentPrefetch, purpose, securityPurpose] =
      headerValues.map(item => item.value);
    if (rsc === "1" && (nextPrefetch || segmentPrefetch || /prefetch/i.test(purpose ?? securityPurpose ?? ""))) {
      return { result: "prefetch", matched };
    }
    if (rsc !== "1" || !tree) return unknown;
    return { result: "candidate", matched, kind, signal: signal.value, init, headers: headers.value };
  }

  function safelyInspect(args) {
    try { return inspect(args); } catch { return { result: "unknown" }; }
  }

  function observe(before, after) {
    if (before.result !== after.result || before.result === "unknown" || before.matched !== after.matched) {
      uncertain = true;
      return;
    }
    if (before.result !== "candidate") return;
    if (witnesses.length >= 4 || before.kind !== after.kind || before.signal !== after.signal
      || before.init !== after.init || before.headers !== after.headers) {
      uncertain = true;
      return;
    }
    const row = { href: before.matched, inputKind: before.kind, suppliedSignal: "absent", genuineAbort: false };
    if (before.signal != null) {
      try {
        const already = apply(abortedGetter, before.signal, []);
        row.suppliedSignal = already ? "aborted-at-read" : "present";
        if (!already) {
          const entry = { signal: before.signal, listener: undefined };
          entry.listener = event => {
            if (stopped || event.isTrusted !== true || !apply(abortedGetter, entry.signal, [])) return;
            row.genuineAbort = true;
            apply(remove, entry.signal, ["abort", entry.listener]);
            pending.delete(entry);
          };
          apply(add, entry.signal, ["abort", entry.listener]);
          pending.add(entry);
        }
      } catch {
        uncertain = true;
        return;
      }
    }
    witnesses.push(row);
  }

  const proxy = new Proxy(nativeFetch.value, {
    apply(target, receiver, args) {
      if (stopped || uncertain) return apply(target, receiver, args);
      const before = safelyInspect(args);
      const original = apply(target, receiver, args);
      try { observe(before, safelyInspect(args)); } catch { uncertain = true; }
      return original;
    },
  });
  Object.defineProperty(scope, "fetch", { ...nativeFetch, value: proxy });
  return {
    epoch,
    snapshot: () => ({
      epoch, active: !stopped && own(scope, "fetch")?.value === proxy, uncertain,
      rows: witnesses.map(row => ({ ...row })),
    }),
    stop() {
      if (stopped) return;
      stopped = true;
      for (const entry of pending) apply(remove, entry.signal, ["abort", entry.listener]);
      pending.clear();
      if (own(scope, "fetch")?.value === proxy) Object.defineProperty(scope, "fetch", nativeFetch);
    },
  };
}

// Node-side-only projection. The original Request remains Playwright-owned.
export function projectLoadingSignal(snapshot, initialEpoch, original) {
  const unknown = { relation: "unknown", inputKind: "unknown", suppliedSignal: "unknown",
    observedSignalAbort: "unknown", ordering: "not-established", cancellationSource: "unknown" };
  if (!snapshot || !/^[0-9a-f-]{36}$/.test(initialEpoch ?? "") || snapshot.epoch !== initialEpoch
    || snapshot.active !== true || snapshot.uncertain !== false || !Array.isArray(snapshot.rows)
    || snapshot.rows.length !== 1 || !original || original.redirected
    || original.exactMainFrameNonPrefetchRscCount !== 1) return unknown;
  const [row] = snapshot.rows;
  if (!row || Object.keys(row).length !== 4 || row.href !== original.originalUrl
    || !["string", "native-url"].includes(row.inputKind)
    || !["absent", "present", "aborted-at-read"].includes(row.suppliedSignal)
    || typeof row.genuineAbort !== "boolean" || (row.genuineAbort && row.suppliedSignal !== "present")) return unknown;
  return {
    relation: "unique-exact-url-and-owned-request",
    inputKind: row.inputKind,
    suppliedSignal: row.suppliedSignal,
    observedSignalAbort: row.genuineAbort || row.suppliedSignal === "aborted-at-read" ? "observed" : "unknown",
    ordering: "not-established",
    cancellationSource: "unknown",
  };
}

// Node-side post-verdict discriminator only. Original projector above is unchanged.
export const loadingSignalJoinRefusals = Object.freeze([
  "NONE", "SNAPSHOT_ABSENT", "EPOCH_INVALID", "EPOCH_MISMATCH", "TAPE_INACTIVE",
  "TAPE_UNCERTAIN", "ROWS_NOT_ARRAY", "ROWS_ZERO", "ROWS_MULTIPLE", "ORIGINAL_ABSENT",
  "ORIGINAL_REDIRECTED", "OWNED_REQUEST_COUNT_NOT_ONE", "ROW_SHAPE", "URL_MISMATCH",
  "INPUT_KIND", "SIGNAL_SHAPE", "ABORT_SHAPE", "ABORT_WITHOUT_SIGNAL", "INPUT_UNAVAILABLE",
]);

export function projectLoadingSignalJoinRefusal(snapshot, initialEpoch, original) {
  try {
    if (!snapshot) return "SNAPSHOT_ABSENT";
    if (!/^[0-9a-f-]{36}$/.test(initialEpoch ?? "")) return "EPOCH_INVALID";
    if (snapshot.epoch !== initialEpoch) return "EPOCH_MISMATCH";
    if (snapshot.active !== true) return "TAPE_INACTIVE";
    if (snapshot.uncertain !== false) return "TAPE_UNCERTAIN";
    if (!Array.isArray(snapshot.rows)) return "ROWS_NOT_ARRAY";
    if (snapshot.rows.length === 0) return "ROWS_ZERO";
    if (snapshot.rows.length !== 1) return "ROWS_MULTIPLE";
    if (!original) return "ORIGINAL_ABSENT";
    if (original.redirected) return "ORIGINAL_REDIRECTED";
    if (original.exactMainFrameNonPrefetchRscCount !== 1) return "OWNED_REQUEST_COUNT_NOT_ONE";
    const [row] = snapshot.rows;
    if (!row || Object.keys(row).length !== 4) return "ROW_SHAPE";
    if (row.href !== original.originalUrl) return "URL_MISMATCH";
    if (!["string", "native-url"].includes(row.inputKind)) return "INPUT_KIND";
    if (!["absent", "present", "aborted-at-read"].includes(row.suppliedSignal)) return "SIGNAL_SHAPE";
    if (typeof row.genuineAbort !== "boolean") return "ABORT_SHAPE";
    if (row.genuineAbort && row.suppliedSignal !== "present") return "ABORT_WITHOUT_SIGNAL";
    return "NONE";
  } catch { return "INPUT_UNAVAILABLE"; }
}
