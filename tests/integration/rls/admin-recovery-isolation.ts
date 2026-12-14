import { randomBytes, randomUUID } from "node:crypto";
import { expect } from "vitest";
import { adminSession } from "../../factories/admin-sql";
import type { TwoTenantFixture } from "../../factories/tenants";

// PostgREST cannot address this private schema. Run each H4 assertion on one
// connection, with the actor and the actual relation verified before the probe.
type Session = Parameters<Parameters<typeof adminSession>[0]>[0];
type Actor = { role: "authenticated"; userId: string } | { role: "anon" };

const statements = {
  SELECT: "select 1 from admin_recovery_private.intents where operation_id = $1",
  INSERT: `insert into admin_recovery_private.intents
             (operation_id, tenant_id, membership_id, user_id, token_digest, prepared_at)
           values ($1, $2, $3, $4, $5, statement_timestamp())`,
  UPDATE: `update admin_recovery_private.intents set superseded_at = statement_timestamp()
           where operation_id = $1`,
  DELETE: "delete from admin_recovery_private.intents where operation_id = $1",
} as const;

async function inRollback(run: (session: Session) => Promise<void>): Promise<void> {
  await adminSession(async (session) => {
    await session.query("begin");
    try {
      await run(session);
    } finally {
      await session.query("rollback");
    }
  });
}

async function intentSnapshot({ query }: Session, operationId: string) {
  // Compare the entire row without returning intent contents to the test.
  return query<{ same_relation: boolean; fingerprint: string }>(
    `select i.tableoid = 'admin_recovery_private.intents'::regclass as same_relation,
            encode(sha256(convert_to(to_jsonb(i)::text, 'UTF8')), 'hex') as fingerprint
       from admin_recovery_private.intents i where i.operation_id = $1`,
    [operationId],
  );
}

async function assertDenied(
  session: Session,
  actor: Actor,
  operationId: string,
  operation: keyof typeof statements,
  params: readonly unknown[],
): Promise<void> {
  const { query } = session;
  const before = await intentSnapshot(session, operationId);
  if (operation === "INSERT") {
    expect(before).toEqual([]);
  } else {
    expect(before).toEqual([{ same_relation: true, fingerprint: expect.any(String) }]);
  }

  await query("savepoint recovery_probe");
  if (actor.role === "authenticated") {
    expect(await query("select 1 as present from auth.users where id = $1", [actor.userId]))
      .toEqual([{ present: 1 }]);
    await query("select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)",
      [actor.userId, JSON.stringify({ sub: actor.userId, role: actor.role })]);
    await query("set local role authenticated");
    expect(await query("select current_user as principal, auth.uid() = $1::uuid as matches", [actor.userId]))
      .toEqual([{ principal: "authenticated", matches: true }]);
  } else {
    await query(`select set_config('request.jwt.claim.sub', '', true),
                        set_config('request.jwt.claims', '{"role":"anon"}', true)`);
    await query("set local role anon");
    expect(await query("select current_user as principal, auth.uid() is null as anonymous"))
      .toEqual([{ principal: "anon", anonymous: true }]);
  }

  // Only the fixed target statement can earn denial credit.
  await expect(query(statements[operation], params)).rejects.toMatchObject({ code: "42501" });
  await query("rollback to savepoint recovery_probe");
  expect(await intentSnapshot(session, operationId)).toEqual(before);
}

/** Role inventory uses its own committed, nonempty operation fixture. */
export async function assertRecoveryReadDenied(userId: string, operationId: string): Promise<void> {
  await inRollback(async (session) => {
    await assertDenied(session, { role: "authenticated", userId }, operationId, "SELECT", [operationId]);
  });
}

export async function assertRecoveryIsolation(
  fixture: TwoTenantFixture,
  role: Actor["role"],
  operation: keyof typeof statements,
): Promise<void> {
  await inRollback(async (session) => {
    const { query } = session;
    const { tenantA, tenantB, adminA, adminB } = fixture;
    const operationId = randomUUID();
    const [target] = await query<{ id: string }>(
      `select b.id from public.tenant_memberships b
        where b.tenant_id = $1 and b.user_id = $2 and b.status = 'active' and b.role = 'tenant_admin'
          and b.tenant_id <> $3 and b.user_id <> $4
          and exists (select 1 from public.tenant_memberships a
                       where a.tenant_id = $3 and a.user_id = $4 and a.status = 'active' and a.role = 'tenant_admin')
          and not exists (select 1 from public.tenant_memberships foreign_member
                           where foreign_member.tenant_id = $1 and foreign_member.user_id = $4)`,
      [tenantB.id, adminB.id, tenantA.id, adminA.id],
    );
    if (!target) throw new Error("Missing distinct recovery admin and foreign membership fixtures");
    await query(
      `insert into public.membership_admin_operations (id, tenant_id, actor_user_id, membership_id, action, outcome)
       values ($1, $2, $3, $4, 'reset', 'pending')`,
      [operationId, tenantB.id, adminB.id, target.id],
    );

    // Prove the exact INSERT is valid, then vacate its key for the INSERT case.
    const row = [operationId, tenantB.id, target.id, adminB.id, randomBytes(32).toString("hex")];
    await query("savepoint valid_intent");
    await query(statements.INSERT, row);
    expect(await query(
      `select 1 as present from admin_recovery_private.intents
        where tableoid = 'admin_recovery_private.intents'::regclass
          and operation_id = $1 and tenant_id = $2 and membership_id = $3 and user_id = $4`,
      row.slice(0, 4),
    )).toEqual([{ present: 1 }]);
    if (operation === "INSERT") await query("rollback to savepoint valid_intent");

    const actor: Actor = role === "authenticated" ? { role, userId: adminA.id } : { role };
    await assertDenied(session, actor, operationId, operation, operation === "INSERT" ? row : [operationId]);
  });
}
