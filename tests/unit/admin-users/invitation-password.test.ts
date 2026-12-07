import assert from "node:assert/strict";
import test from "node:test";
import { authenticateInvitationPassword } from "@/server/commands/admin-users/invitation-password";

const user = { id: "ea2ac40f-8963-4c9f-b538-208b590803b8", email: "synthetic@example.test", email_confirmed_at: "2026-01-01" };
const password = "Synthetic-abc-100!";

function form(intent = "password") {
  const data = new FormData();
  data.set("intent", intent);
  data.set("membershipId", "a21b56fc-23b0-4a04-be4f-9282332c1f36");
  data.set("attempt", "A".repeat(43));
  data.set("email", "SYNTHETIC@example.test");
  data.set("password", password);
  return data;
}

function fixture(options: { mismatchedRecipient?: boolean; otherEmail?: boolean; rejected?: boolean; proofMissing?: boolean; stale?: boolean } = {}) {
  const calls: string[] = [];
  const client = {
    auth: {
      getUser: async () => ({ data: { user: options.mismatchedRecipient ? { ...user, id: "wrong-user" } : user }, error: null }),
      getClaims: async () => ({ data: { claims: { sub: user.id, amr: [{ method: options.proofMissing ? "recovery" : "password" }] } }, error: null }),
      signInWithPassword: async (input: { email: string; password: string }) => {
        assert.deepEqual(input, { email: user.email, password });
        calls.push("authenticate");
        if (options.rejected) return { data: { user: null, session: null }, error: { code: "invalid_credentials" } };
        return { data: { user: options.otherEmail ? { ...user, email: "wrong@example.test" } : user, session: {} }, error: null };
      },
    },
    rpc: async () => {
      calls.push("read");
      return { data: options.stale ? null : { deadline: "2099-12-11T12:34:56.123456Z", status: "current" }, error: null };
    },
  };
  return { client, calls };
}

test("invitation signs in with the existing password and checks current recipient proof", async () => {
  const { client, calls } = fixture();
  assert.equal(await authenticateInvitationPassword(form(), client), null);
  assert.deepEqual(calls, ["authenticate", "read"]);
});

test("wrong recipient, missing password AMR or outdated invitation do not authorize activation", async () => {
  for (const options of [{ mismatchedRecipient: true }, { otherEmail: true }, { rejected: true }, { proofMissing: true }, { stale: true }]) {
    const { client, calls } = fixture(options);
    assert.notEqual(await authenticateInvitationPassword(form(), client), null);
    assert.equal(calls[0], "authenticate");
  }
});

test("an old invitation password setup submission cannot reach any provider operation", async () => {
  const { client, calls } = fixture();
  assert.notEqual(await authenticateInvitationPassword(form("setup-password"), client), null);
  assert.deepEqual(calls, []);
});
