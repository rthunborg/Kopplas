import assert from "node:assert/strict";
import test from "node:test";
import { saveRecoveryPassword, verifyRecoveryBinding } from "@/server/auth/password-recovery";
import { exchangeAdminRecovery, readRecoveryHandoff, recoveryHandoffTag } from "@/server/auth/admin-recovery-intent";

const userId = "ea2ac40f-8963-4c9f-b538-208b590803b8";
const sessionId = "0ff09b43-05a2-4e8d-aef4-e5d7ee301692";
const secondSession = "cbd2771b-d346-495f-8439-e03189e8cdde";
const otherUser = "15b80069-4bc8-4d55-a143-94acf13214de";
const password = "Synthetic-abc-100!";
const rendered = `${userId}:${sessionId}`;

function fixture(options: { method?: string; id?: string; sessionId?: string; noSession?: boolean; age?: number; wrongUser?: boolean; invalidClaims?: boolean } = {}) {
  let writes = 0;
  const user = { id: options.id ?? userId, email_confirmed_at: "2026-01-01" };
  const fakeToken = "synthetic-verified-token-for-test";
  const auth = {
    getSession: async () => ({ error: null, data: { session: options.noSession ? null : { access_token: fakeToken } } }),
    getClaims: async (token: string) => {
      assert.equal(token, fakeToken);
      return { data: options.invalidClaims ? null : { claims: { sub: user.id, session_id: options.sessionId ?? sessionId,
        amr: [{ method: options.method ?? "recovery", timestamp: Math.floor(Date.now() / 1000) - (options.age ?? 10) }] } }, error: null };
    },
    getUser: async (token: string) => {
      assert.equal(token, fakeToken);
      return { error: null, data: { user: options.wrongUser ? { ...user, id: otherUser } : user } };
    },
    updateUser: async (input: { password: string }) => {
      writes += 1;
      assert.deepEqual(input, { password });
      return { error: null, data: { user } };
    },
  };
  return { auth, writes: () => writes };
}

function updateInput(callbackBinding?: string) {
  const form = new FormData();
  form.set("password", password);
  form.set("passwordConfirmation", password);
  return { renderedBinding: rendered, callbackBinding, form };
}

test("only provider-verified recovery evidence matches the callback session", async () => {
  const { auth } = fixture();
  assert.deepEqual(await verifyRecoveryBinding(auth, "synthetic-verified-token-for-test"), { userId, value: rendered });
  for (const options of [{ method: "otp" }, { method: "password" }, { age: 3600 }, { wrongUser: true }, { invalidClaims: true }]) {
    assert.equal(await verifyRecoveryBinding(fixture(options).auth), null);
  }
});

test("the rendered, callback and live bindings must refer to the same recovery user and session", async () => {
  for (const options of [{ noSession: true }, { sessionId: secondSession }, { id: otherUser }, { method: "password" }, { age: 3600 }]) {
    const subject = fixture(options);
    assert.equal((await saveRecoveryPassword(updateInput(rendered), subject.auth)).status, "lost");
    assert.equal(subject.writes(), 0);
  }
  const current = fixture();
  assert.equal((await saveRecoveryPassword(updateInput(), current.auth)).status, "lost");
  assert.equal((await saveRecoveryPassword(updateInput(`${userId}:${secondSession}`), current.auth)).status, "lost");
  assert.equal(current.writes(), 0);
  assert.equal((await saveRecoveryPassword(updateInput(rendered), current.auth)).status, "saved");
  assert.equal(current.writes(), 1);
});

test("an implicit password save requires the same session and a server reservation", async () => {
  const current = fixture({ method: "otp" });
  let reservations = 0;
  const begin = async () => { reservations += 1; return reservations === 1; };
  const swapped = fixture({ method: "otp", sessionId: secondSession });
  assert.equal((await saveRecoveryPassword(updateInput(rendered), swapped.auth, { method: "otp", begin })).status, "lost");
  assert.equal(reservations, 0);
  assert.equal((await saveRecoveryPassword(updateInput(rendered), current.auth, { method: "otp", begin })).status, "saved");
  assert.equal((await saveRecoveryPassword(updateInput(rendered), current.auth, { method: "otp", begin })).status, "lost");
  assert.equal(current.writes(), 1);
});

test("a known nonwrite releases its own reservation, whereas an ambiguous write does not", async () => {
  const current = fixture({ method: "otp" });
  let releases = 0;
  const options = { method: "otp" as const, begin: async () => true, retry: async () => { releases += 1; return true; } };
  const rejected = { ...current.auth, updateUser: async () => ({ data: { user: null }, error: { code: "same_password" } }) };
  assert.equal((await saveRecoveryPassword(updateInput(rendered), rejected, options)).status, "error");
  assert.equal(releases, 1);
  const transportLoss = { ...current.auth, updateUser: async () => { throw new Error("transport loss"); } };
  const unknown = await saveRecoveryPassword(updateInput(rendered), transportLoss, options);
  assert.equal(unknown.status, "lost");
  assert.equal(unknown.reason, "write_unconfirmed");
  assert.match(unknown.message, /Prova att logga in/);
  assert.doesNotMatch(unknown.message, /Försök igen/);
  assert.equal(releases, 1);
  assert.equal((await saveRecoveryPassword(updateInput(rendered), rejected, { ...options, retry: async () => false })).status, "lost");
  const unavailableRetry = await saveRecoveryPassword(updateInput(rendered), rejected, {
    ...options,
    retry: async () => { throw new Error("reservation release response unavailable"); },
  });
  assert.equal(unavailableRetry.status, "lost");
  assert.equal(unavailableRetry.reason, undefined);
});

test("a missing reservation response never enters the password provider and asks for a fresh link", async () => {
  const current = fixture({ method: "otp" });
  const denied = await saveRecoveryPassword(updateInput(rendered), current.auth, {
    method: "otp",
    begin: async () => { throw new Error("reservation response unavailable"); },
  });
  assert.equal(denied.status, "lost");
  assert.equal(denied.reason, undefined);
  assert.equal(current.writes(), 0);
});

test("pending mail can be confirmed again without consuming the provider token early", async () => {
  const effects: string[] = [];
  let pending = true;
  const steps = {
    reserve: async () => { effects.push("reserve"); return pending ? "pending" as const : "reserved" as const; },
    exchange: async () => { effects.push("exchange"); return "provider session"; },
    claim: async (session: string) => { effects.push(session); return true; },
    install: async () => { effects.push("install"); return true; },
    release: async () => { effects.push("release"); },
  };
  assert.equal(await exchangeAdminRecovery(steps), "pending");
  assert.deepEqual(effects, ["reserve"]);
  pending = false;
  assert.equal(await exchangeAdminRecovery(steps), "ready");
  assert.deepEqual(effects, ["reserve", "reserve", "exchange", "provider session", "install"]);
});

test("unknown provider effects stay reserved and a rejected target never installs its session", async () => {
  const effects: string[] = [];
  const options = {
    reserve: async () => "reserved" as const,
    exchange: async () => "provider session",
    claim: async () => false,
    install: async () => { effects.push("install"); return true; },
    release: async () => { effects.push("release"); },
  };
  assert.equal(await exchangeAdminRecovery({ ...options, exchange: async () => { throw new Error("transport loss"); } }), "invalid");
  assert.deepEqual(effects, []);
  assert.equal(await exchangeAdminRecovery(options), "invalid");
  assert.deepEqual(effects, ["release"]);
});

test("admin confirmation pairs one 64-hex app nonce with a 56-hex unprefixed provider token", () => {
  const intent = "a".repeat(64);
  const nativeToken = "b".repeat(56);
  const handoff = `${intent}.${nativeToken}`;
  const tag = recoveryHandoffTag(handoff);
  assert.deepEqual(readRecoveryHandoff(handoff, tag), { intent, nativeToken });
  assert.equal(readRecoveryHandoff(handoff, "a".repeat(32)), null);
  const prefixed = `${intent}.pkce_${nativeToken}`;
  assert.equal(readRecoveryHandoff(prefixed, recoveryHandoffTag(prefixed)), null);
});
