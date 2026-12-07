import assert from "node:assert/strict";
import { test } from "node:test";
import { clearAuthCookiesAtScopes, createServerClient, type CookieOptions } from "@supabase/ssr";
import { scopedServerAuthCookies, type ServerAuthCookieScope } from "@/server/db/supabase-cookie-scope";

const storageKey = "kopplas-admin-recovery-session-" + "a".repeat(32);
const otherKey = "kopplas-admin-recovery-session-" + "b".repeat(32);
const ambient = "sb-project-auth-token";
const scope: ServerAuthCookieScope = {
  name: storageKey, path: "/password/admin-recovery", maxAge: 3600, secure: true, httpOnly: true, sameSite: "lax",
};

function jar() {
  const values = new Map([
    [ambient + ".0", "existing other-account ambient session"],
    [ambient + ".1", "second ambient chunk"],
    [otherKey, "another scoped context"],
  ]);
  const writes: { name: string; options: CookieOptions }[] = [];
  const store = {
    getAll: () => [...values].map(([name, value]) => ({ name, value })),
    set(name: string, value: string, options: CookieOptions) {
      writes.push({ name, options });
      if (options.maxAge === 0) values.delete(name);
      else values.set(name, value);
    },
  };
  return { values, writes, store };
}

test("isolated SSR uses its own storage key and leaves the pre-existing ambient session intact", async () => {
  const { values, writes, store } = jar();
  const prior = [...values];
  const scoped = scopedServerAuthCookies(store, scope);
  const target = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  let syntheticReads = 0;
  const client = createServerClient("https://project.supabase.invalid", "synthetic-anon-key", {
    cookieOptions: scope,
    cookies: scoped,
    global: {
      fetch: async (input, init) => {
        assert.equal(new URL(String(input)).pathname, "/auth/v1/user");
        assert.equal(init?.method, "GET");
        syntheticReads += 1;
        return Response.json({ id: target, aud: "authenticated", role: "authenticated" });
      },
    },
  });
  const jwt = [
    { alg: "HS256", typ: "JWT" },
    { sub: target, exp: Math.floor(Date.now() / 1000) + 3600, fill: "x".repeat(3200) },
  ].map((part) => Buffer.from(JSON.stringify(part)).toString("base64url")).concat(Buffer.from("synthetic signature").toString("base64url")).join(".");
  const result = await client.auth.setSession({ access_token: jwt, refresh_token: "synthetic-refresh" });
  assert.equal(result.error, null);
  assert.equal(result.data.user?.id, target);
  assert.equal(syntheticReads, 1);
  assert.ok(writes.length > 1);
  assert.ok(writes.every(({ name, options }) => name.startsWith(storageKey + ".") && options.path === scope.path
    && options.httpOnly && options.secure && options.sameSite === "lax" && options.maxAge === 3600));
  assert.deepEqual(scoped.getAll().map(({ name }) => name), writes.map(({ name }) => name));
  assert.deepEqual([...values].filter(([name]) => !name.startsWith(storageKey + ".")), prior);
  assert.equal((await client.auth.getSession()).data.session?.user.id, target);
  assert.equal(syntheticReads, 1);
});

test("expiry removes only the owned chunks and other paths cannot use this session", async () => {
  const { values, writes, store } = jar();
  values.set(storageKey + ".0", "strict part one");
  values.set(storageKey + ".1", "strict part two");
  const scoped = scopedServerAuthCookies(store, scope);
  assert.deepEqual(scoped.getAll().map(({ name }) => name), [storageKey + ".0", storageKey + ".1"]);
  scoped.setAll([
    { name: ambient + ".0", value: "", options: { maxAge: 0 } },
    { name: otherKey, value: "", options: { maxAge: 0 } },
  ]);
  assert.equal(writes.length, 0);
  const outsidePath = scopedServerAuthCookies({ ...store, getAll: () => store.getAll().filter((cookie) =>
    !cookie.name.startsWith(storageKey + ".")) }, scope);
  assert.deepEqual(outsidePath.getAll(), []);
  await clearAuthCookiesAtScopes({ ...scoped, storageKey, scopes: [scope] });
  assert.deepEqual(writes.map(({ name }) => name), [storageKey + ".0", storageKey + ".1"]);
  assert.ok(writes.every(({ options }) => options.path === scope.path && options.maxAge === 0));
  assert.deepEqual([...values.keys()], [ambient + ".0", ambient + ".1", otherKey]);
});

test("render-time adapter does not mutate any cookie if the SDK requests a write", () => {
  const { writes, store } = jar();
  scopedServerAuthCookies(store, scope, true).setAll([
    { name: storageKey, value: "render-time state", options: { maxAge: 3600 } },
  ]);
  assert.equal(writes.length, 0);
});
