"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { activeNotificationPreferenceCategories } from "@/server/notifications/registry";

const ACTIVE_CATEGORIES = activeNotificationPreferenceCategories();

export function NotificationPreferences() {
  const [enabled, setEnabled] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<Record<string, boolean>>({});
  const [saveFailures, setSaveFailures] = useState<Record<string, boolean>>({});
  const [readState, setReadState] = useState<"loading" | "ready" | "failed">("loading");
  const loadVersion = useRef(0);
  const mounted = useRef(false), available = useRef(false);
  const retryVersion = useRef<number | null>(null);
  const writes = useRef(new Map<string, { phase: "writing" | "verifying" }>());

  const loadPreferences = useCallback(() => {
    const requestVersion = ++loadVersion.current;
    const verifying = [...writes.current].filter(([, owner]) => owner.phase === "verifying");
    let request: Promise<Response>;
    try { request = fetch("/api/notifications/preferences"); }
    catch { request = Promise.reject(new Error("Could not load preferences")); }
    return request.then(response => {
      if (!response.ok) throw new Error("Could not load preferences");
      return response.json();
    }).then(data => {
      if (!mounted.current || requestVersion !== loadVersion.current) return;
      const values = Object.fromEntries(data.preferences.map((preference: { category: string; channel: string; enabled: boolean }) => [
        `${preference.category}:${preference.channel}`,
        preference.enabled,
      ]));
      setEnabled(values);
      available.current = true;
      setReadState("ready");
      setError(null);
      const verified: string[] = [];
      for (const [key, owner] of verifying) {
        if (writes.current.get(key) === owner) { writes.current.delete(key); verified.push(key); }
      }
      setSaving(current => {
        const next = { ...current };
        for (const key of verified) delete next[key];
        return next;
      });
    }).catch(() => {
      if (mounted.current && requestVersion === loadVersion.current) {
        available.current = false;
        setReadState("failed");
        setError("Kunde inte hämta inställningarna. Försök igen.");
      }
    });
  }, []);

  useEffect(() => {
    mounted.current = true;
    void loadPreferences();
    return () => { mounted.current = false; loadVersion.current += 1; };
  }, [loadPreferences]);

  function retryRead() {
    if (retryVersion.current !== null && retryVersion.current === loadVersion.current) return;
    available.current = false;
    setReadState("loading");
    setError(null);
    const read = loadPreferences(), version = loadVersion.current;
    retryVersion.current = version;
    void read.finally(() => { if (retryVersion.current === version) retryVersion.current = null; });
  }

  async function savePreference(category: string, channel: "in_app" | "email", next: boolean) {
    const key = `${category}:${channel}`;
    if (!available.current || writes.current.has(key)) return;
    const owner = { phase: "writing" as "writing" | "verifying" };
    writes.current.set(key, owner);
    loadVersion.current += 1;
    setSaving(current => ({ ...current, [key]: true }));
    setSaveFailures(current => { const next = { ...current }; delete next[key]; return next; });
    setError(null);
    let failed = false;
    try {
      const response = await fetch("/api/notifications/preferences", {
        method: "PUT", headers: { "content-type": "application/json" },
        body: JSON.stringify({ category, channel, enabled: next }),
      });
      failed = !response.ok;
    } catch { failed = true; }
    if (!mounted.current || writes.current.get(key) !== owner) return;
    if (failed) setSaveFailures(current => ({ ...current, [key]: true }));
    owner.phase = "verifying";
    await loadPreferences();
  }

  const currentError = error ?? (Object.keys(saveFailures).length ? "Kunde inte spara inställningen. Försök igen." : null);

  return (
    <section>
      <h1 className="text-2xl font-semibold">Notisinställningar</h1>
      <p>E-postinställningar är tillgängliga när leverans är aktiverad på servern.</p>
      {readState === "loading" && <p role="status">Hämtar inställningar…</p>}
      {readState === "failed" && <button type="button" className="mt-4 min-h-11 rounded-md border border-zinc-300 px-4 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600" onClick={retryRead}>Försök igen</button>}
      {readState === "ready" && (
      <fieldset className="mt-4" aria-label="Notiskategorier">
        <legend className="font-semibold">Notiskategorier</legend>
        <table>
          <thead>
            <tr>
              <th scope="col">Kategori</th>
              <th scope="col">I appen</th>
              <th scope="col">E-post</th>
            </tr>
          </thead>
          <tbody>
            {ACTIVE_CATEGORIES.map((category) => {
              const label = category.label;
              const value = enabled[`${category.category}:in_app`] ?? category.defaultEnabled;
              const emailValue = enabled[`${category.category}:email`] ?? category.defaultEnabled;

              return (
                <tr key={category.category}>
                  <th scope="row">
                    {label}
                    {category.essential && <span>Obligatorisk notis</span>}
                  </th>
                  <td>
                    <label>
                      <span className="sr-only">I appen</span>
                      <input
                        role="switch"
                        aria-label={`${label} i appen`}
                        type="checkbox"
                        checked={value}
                        disabled={category.essential || !!saving[`${category.category}:in_app`]}
                        onChange={(event) => savePreference(category.category, "in_app", event.target.checked)}
                      />
                    </label>
                  </td>
                  <td>
                    {(category.channels as readonly string[]).includes("email") ? <input
                      role="switch"
                      aria-label={`${label} e-post`}
                      type="checkbox"
                      checked={emailValue}
                      disabled={category.essential || !!saving[`${category.category}:email`]}
                      onChange={(event) => savePreference(category.category, "email", event.target.checked)}
                    /> : <span>Ej tillgängligt</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </fieldset>
      )}
      {currentError && <p role="alert">{currentError}</p>}
    </section>
  );
}
