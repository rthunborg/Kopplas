import { isChunkLike, type CookieOptions } from "@supabase/ssr";

export type ServerAuthCookieScope = {
  name: string;
  path: string;
  maxAge: number;
  secure: boolean;
  httpOnly: true;
  sameSite: "lax";
};

type ScopedCookieStore = {
  getAll(): { name: string; value: string }[];
  set(name: string, value: string, options: CookieOptions): unknown;
};

export function scopedServerAuthCookies(store: ScopedCookieStore, scope: ServerAuthCookieScope, readOnly = false) {
  const { name: storageKey, ...rules } = scope;
  return {
    getAll() {
      return store.getAll().filter(({ name }) => isChunkLike(name, storageKey));
    },
    setAll(changes: { name: string; value: string; options: CookieOptions }[]) {
      if (readOnly) return;
      for (const { name, value, options } of changes) {
        if (isChunkLike(name, storageKey)) {
          // SSR 0.12.0 replaces a configured positive Max-Age with its long default.
          const maxAge = Math.min(rules.maxAge, options.maxAge ?? rules.maxAge);
          store.set(name, value, { ...rules, maxAge });
        }
      }
    },
  };
}
