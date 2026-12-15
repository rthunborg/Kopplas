/**
 * Story 7.3 — the `updateJob` allowed-edit command: the Phase-A-safe edit surface (AC4), the
 * immutable-refs-cannot-be-mutated gate (AC4), the audit-hygiene + job_events lifecycle append
 * (AC4), and the tenant-isolation negatives on the LIVE command (AC3). These are the load-bearing
 * behavioral proofs — a UI mirror is NOT the guarantee (the client cannot bypass the server
 * re-validation; architecture §9).
 *
 *   - 7.3-INT-02 (P1, AC4, R-708/R-711): an allowed edit (title / status / planned dates) persists
 *     through the audited `updateJob` command — EXACTLY ONE `audit_events` row with `{ targetId }` on
 *     the `target_id` COLUMN + `metadata` `{}` (NO PII/price/customer/title), and a `job_events`
 *     lifecycle row is appended WHEN the status changes. An attempt to smuggle an immutable/commitment
 *     field (`quote_version_id` / `quote_acceptance_id` / `customer_id` / `accepted_price_ore` /
 *     `evidence_*` / `accepted_at` / `channel` / `tenant_id`) is REJECTED with VALIDATION_FAILED
 *     (unknown field — the immutable fields are NOT part of the input shape; a client cannot smuggle
 *     them). Client-supplied `tenant_id` is NEVER read (the resolved tenant is the only authority).
 *   - AC3 (cross-tenant + anon, LIVE command negatives): `updateJob` on a foreign-tenant job id ⇒
 *     TENANT_ACCESS_DENIED BEFORE execute (RLS invisibility → envelope verifyOwnership; NO existence
 *     disclosure). An anon (unauthenticated) caller ⇒ UNAUTHENTICATED.
 *
 * The `updateJob` UPDATE targets `jobs` ONLY, touching ONLY the four Phase-A-safe columns, so the
 * COMING 7.4 `jobs` immutability trigger does not fire on an allowed edit. The empty-patch short-
 * circuit (epic-3/epic-5 deferral fix) returns the target id unchanged rather than issuing
 * `.update({})` AND writes NO audit row for the no-op.
 *
 * Harness conventions mirror `accept-quote-and-create-job.int.test.ts`: per-run unique ids, raw pg
 * readback via the BYPASSRLS admin helpers, the injected `ctx.clock.now()` for the job_events
 * `occurred_at`, runs against the LOCAL Supabase stack ONLY + visibly skips per-test when unreachable.
 * The job is produced by the REAL sent→accept→create-job chain (never a hand-inserted `jobs` row).
 * No PII/orgnr in fixtures; every öre value < 10 digits (R-717).
 *
 * [Source: test-design-epic-7.md#7.3-INT-02 + #Cross-tenant/anon (AC3); story 7.3 AC3/AC4 + Task 4;
 *  src/server/commands/crm/customers.ts (the defineCommand + ownership + empty-patch pattern);
 *  tests/integration/commands/accept-quote-and-create-job.int.test.ts (the real chain + audit shape)]
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import {
  createTwoTenantFixture,
  makeAuthedServerClient,
  makeAnonServerClient,
  cleanupFixture,
  adminInsertCustomer,
  adminInsertCalculation,
  adminInsertQuote,
  adminInsertQuoteVersion,
  adminSelectJobRow,
  adminSelectJobsForAcceptance,
  adminSelectJobEventsForJob,
  type TwoTenantFixture,
  type TestServerClient,
  type FixtureTenant,
} from "../../factories/tenants";
import { adminSelectAuditEvents } from "../../factories/audit-events";
import { adminQuery, adminSession } from "../../factories/admin-sql";
import { isLocalStackReachable } from "../../support/test-env";
import { skipUnlessStack } from "../../support/stack-gate";
import { expectDatabaseOwnedTimestamp, readDatabaseNow } from "../../support/database-time";
import { observeQuoteSendRpcs } from "../../support/quote-send-diagnostics";
import { establishCurrentQuotePdf } from "../../support/quote-pdf";
import { runCommand } from "@/server/commands/envelope";
import {
  markQuoteVersionSent,
  acceptQuoteAndCreateJob,
} from "@/server/commands/quotes";
import { updateJob } from "@/server/commands/jobs";
import type { CommandClock } from "@/server/commands/clock";

const ACCEPTED_ISO = "2026-07-10T08:30:00.000Z";
const fixedClock: CommandClock = { now: () => new Date("2026-07-10T09:00:00.000Z") };
const SOURCE_SENT_TOTAL_ORE = 125_000; // < 10 digits (R-717)

const JOB_STATUSES = ["created", "in_progress", "done", "cancelled"] as const;
const TERMINAL_STATUSES = ["done", "cancelled"] as const;
const JOB_ACTORS = ["Admin", "Projektledare"] as const;
type JobStatus = (typeof JOB_STATUSES)[number];
type JobActor = (typeof JOB_ACTORS)[number];
type SqlSession = { query: typeof adminQuery };
type SqlOutcome = { ok: true } | { ok: false; code: string | undefined };
type JobSnapshot = {
  job: Record<string, unknown>;
  events: Record<string, unknown>[];
  audits: Record<string, unknown>[];
};

const TERMINAL_EXITS = TERMINAL_STATUSES.flatMap(from =>
  JOB_STATUSES.filter(to => to !== from).map(to => ({ from, to })),
);
const OPEN_TRANSITIONS = (["created", "in_progress"] as const).flatMap(from =>
  JOB_STATUSES.filter(to => to !== from).map(to => ({ from, to })),
);

async function jobSnapshot(jobId: string, sql: SqlSession = { query: adminQuery }): Promise<JobSnapshot> {
  const rows = await sql.query<{ snapshot: JobSnapshot }>(
    `select jsonb_build_object(
       'job', (select to_jsonb(job) from public.jobs job where job.id=$1),
       'events', coalesce((select jsonb_agg(to_jsonb(event) order by event.id)
         from public.job_events event where event.job_id=$1), '[]'::jsonb),
       'audits', coalesce((select jsonb_agg(to_jsonb(audit) order by audit.id)
         from public.audit_events audit where audit.target_type='job' and audit.target_id=$1), '[]'::jsonb)
     ) as snapshot`,
    [jobId],
  );
  expect(rows).toHaveLength(1);
  expect(rows[0].snapshot.job).not.toBeNull();
  return rows[0].snapshot;
}

async function inJobTransaction(run: (sql: SqlSession) => Promise<void>): Promise<void> {
  await adminSession(async sql => {
    await sql.query("begin isolation level read committed");
    try {
      await sql.query("set local statement_timeout='8s'");
      await sql.query("set local lock_timeout='6s'");
      await sql.query("set local idle_in_transaction_session_timeout='15s'");
      await run(sql);
    } finally {
      await sql.query("rollback");
    }
  });
}

async function asJobActor(sql: SqlSession, userId: string): Promise<void> {
  await sql.query("select set_config('request.jwt.claim.sub',$1,true), set_config('request.jwt.claims',$2,true)",
    [userId, JSON.stringify({ sub: userId, role: "authenticated" })]);
  await sql.query("set local role authenticated");
}

async function checkedJobSql(
  sql: SqlSession, tenantId: string, userId: string, jobId: string,
  patch: Record<string, unknown>, correlationId: string,
): Promise<void> {
  const rows = await sql.query<{ id: string }>(
    "select public.update_job_with_audit($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::jsonb,$6::timestamptz) as id",
    [tenantId, userId, correlationId, jobId, JSON.stringify(patch), fixedClock.now().toISOString()],
  );
  expect(rows).toEqual([{ id: jobId }]);
}

function settledSql(operation: Promise<void>): Promise<SqlOutcome> {
  return operation.then(() => ({ ok: true }), (error: unknown) => ({
    ok: false,
    code: typeof error === "object" && error !== null && "code" in error ? String(error.code) : undefined,
  }));
}

async function waitForJobLock(holder: SqlSession, waitingPid: number, holdingPid: number): Promise<void> {
  const deadline = performance.now() + 3_000;
  while (performance.now() < deadline) {
    await holder.query("select pg_stat_clear_snapshot()");
    const observed = await holder.query<{ blocked: boolean }>(
      `select exists(select 1 from pg_stat_activity
        where pid=$1 and wait_event_type='Lock' and $2=any(pg_blocking_pids(pid))) as blocked`,
      [waitingPid, holdingPid],
    );
    if (observed[0]?.blocked) return;
  }
  throw new Error("Required independent job lock wait was not observed within the bound");
}

function protectedJobFacts(snapshot: JobSnapshot): Record<string, unknown> {
  return Object.fromEntries(Object.entries(snapshot.job).filter(([key]) =>
    !["title", "status", "planned_start_date", "planned_end_date", "updated_at"].includes(key)));
}

describe("7.3-INT-02 + AC3: updateJob — allowed edits audited, immutable refs non-editable, tenant-isolated (R-708/R-710/R-711)", () => {
  let stackUp = false;
  let fx: TwoTenantFixture;
  let clientA: TestServerClient;
  let projectManager: TestServerClient;

  beforeAll(async () => {
    stackUp = await isLocalStackReachable();
    if (!stackUp) return;
    fx = await createTwoTenantFixture();
    clientA = await makeAuthedServerClient(fx.adminA);
    const { adminInsertMembership } = await import("../../factories/tenants");
    await adminInsertMembership({ tenant_id: fx.tenantA.id, user_id: fx.orphanUser.id, role: "projektledare", status: "active" });
    projectManager = await makeAuthedServerClient(fx.orphanUser);
  });

  afterAll(async () => {
    if (stackUp && fx) await cleanupFixture(fx);
  });

  /** Seed a REAL sent→accepted→job chain in the given tenant; return the created job id. */
  async function seedJob(
    tenant: FixtureTenant,
    client: TestServerClient,
    orgNr: string,
  ): Promise<string> {
    const customerId = await adminInsertCustomer({
      tenant_id: tenant.id,
      display_name: "Jobbkund",
      customer_type: "company",
      org_nr: orgNr,
    });
    await adminQuery("update public.customers set email=$2 where id=$1", [
      customerId,
      `job-customer-${crypto.randomUUID().slice(0, 8)}@example.test`,
    ]);
    const calcId = await adminInsertCalculation({
      tenant_id: tenant.id,
      customer_id: customerId,
    });
    const quoteId = await adminInsertQuote({
      tenant_id: tenant.id,
      customer_id: customerId,
    });
    const versionId = await adminInsertQuoteVersion({
      tenant_id: tenant.id,
      quote_id: quoteId,
      calculation_id: calcId,
      status: "draft",
      accepted_price_ore: SOURCE_SENT_TOTAL_ORE,
    });
    await establishCurrentQuotePdf({
      client, tenantId: tenant.id, quoteVersionId: versionId,
      actorUserId: tenant.id === fx.tenantA.id ? fx.adminA.id : fx.adminB.id,
      occurredAt: fixedClock.now().toISOString(),
    });
    const observed = observeQuoteSendRpcs(client);
    const sent = await runCommand(markQuoteVersionSent, {
      client: observed.client as never,
      clock: fixedClock,
      correlationId: crypto.randomUUID(),
      input: {
        quote_version_id: versionId,
        recipient_source_type: "customer",
        recipient_source_id: customerId,
      },
    });
    expect(sent.ok, sent.ok ? undefined : JSON.stringify({ code: sent.code, message: sent.message, rpc: observed.diagnostics })).toBe(true);
    const accepted = await runCommand(acceptQuoteAndCreateJob, {
      client: client as never,
      clock: fixedClock,
      correlationId: crypto.randomUUID(),
      input: {
        quote_version_id: versionId,
        accepted_at: ACCEPTED_ISO,
        accepted_price_ore: SOURCE_SENT_TOTAL_ORE,
        channel: "verbal",
      },
    });
    expect(accepted.ok).toBe(true);
    if (!accepted.ok) throw new Error("seedJob: accept failed");
    const jobs = await adminSelectJobsForAcceptance(accepted.data.acceptanceId);
    expect(jobs.length).toBe(1);
    return String(jobs[0]?.id);
  }

  function actorClient(actor: JobActor): TestServerClient {
    return actor === "Admin" ? clientA : projectManager;
  }

  function actorId(actor: JobActor): string {
    return actor === "Admin" ? fx.adminA.id : fx.orphanUser.id;
  }

  async function freshJob(): Promise<string> {
    return seedJob(fx.tenantA, clientA, "556100-0017");
  }

  async function historicalJob(status: JobStatus): Promise<string> {
    const jobId = await freshJob();
    const before = await jobSnapshot(jobId);
    await adminQuery("update public.jobs set status=$2 where id=$1 and tenant_id=$3",
      [jobId, status, fx.tenantA.id]);
    const after = await jobSnapshot(jobId);
    expect(after.job.status).toBe(status);
    expect(protectedJobFacts(after)).toEqual(protectedJobFacts(before));
    expect(after.events).toEqual(before.events);
    expect(after.audits).toEqual(before.audits);
    return jobId;
  }

  describe("17.1 permanent terminal status prerequisite", () => {
    for (const actor of JOB_ACTORS) {
      for (const origin of ["checked", "historical"] as const) {
        for (const { from, to } of TERMINAL_EXITS) {
          it(`[P0] ${actor} ${origin} terminal ${from} -> ${to} is generic VALIDATION_FAILED with exact rollback`, async testCtx => {
            if (skipUnlessStack(testCtx, stackUp)) return;
            const jobId = origin === "historical" ? await historicalJob(from) : await freshJob();
            if (origin === "checked") {
              const entered = await runCommand(updateJob, {
                client: actorClient(actor) as never, clock: fixedClock, correlationId: crypto.randomUUID(),
                input: { id: jobId, status: from },
              });
              expect(entered.ok).toBe(true);
            }
            const before = await jobSnapshot(jobId);
            const correlationId = crypto.randomUUID();
            const result = await runCommand(updateJob, {
              client: actorClient(actor) as never, clock: fixedClock, correlationId,
              input: { id: jobId, status: to, title: "Must roll back with the rejected transition" },
            });
            expect(result.ok).toBe(false);
            if (!result.ok) {
              expect(result.code).toBe("VALIDATION_FAILED");
              expect(JSON.stringify(result)).not.toMatch(/23514|JOB_TERMINAL_STATUS_IMMUTABLE|public\.jobs|Must roll back/);
            }
            expect(await jobSnapshot(jobId)).toEqual(before);
            expect(await adminSelectAuditEvents({ correlationId })).toEqual([]);
          });
        }
      }

      for (const { from, to } of OPEN_TRANSITIONS) {
        it(`[P0] ${actor} legal ${from} -> ${to} preserves facts and commits one event and audit`, async testCtx => {
          if (skipUnlessStack(testCtx, stackUp)) return;
          const jobId = await historicalJob(from);
          const before = await jobSnapshot(jobId);
          const correlationId = crypto.randomUUID();
          const result = await runCommand(updateJob, {
            client: actorClient(actor) as never, clock: fixedClock, correlationId,
            input: { id: jobId, status: to },
          });
          expect(result.ok).toBe(true);
          const after = await jobSnapshot(jobId);
          expect(after.job.status).toBe(to);
          expect(protectedJobFacts(after)).toEqual(protectedJobFacts(before));
          expect(after.events.filter(event => !before.events.some(prior => prior.id === event.id)))
            .toEqual([expect.objectContaining({ event_type: to, job_id: jobId, tenant_id: fx.tenantA.id })]);
          expect(after.events).toHaveLength(before.events.length + 1);
          expect(after.audits).toHaveLength(before.audits.length + 1);
          expect(await adminSelectAuditEvents({ correlationId })).toEqual([
            expect.objectContaining({ command: "job.update", event_type: "job.updated", target_id: jobId,
              actor_user_id: actorId(actor), tenant_id: fx.tenantA.id, metadata: {} }),
          ]);
        });
      }

      for (const status of JOB_STATUSES) {
        it(`[P0] ${actor} ${status} same-status, permitted edits and id-only preserve the existing contract`, async testCtx => {
          if (skipUnlessStack(testCtx, stackUp)) return;
          const jobId = await historicalJob(status);
          const before = await jobSnapshot(jobId);
          for (const patch of [
            { status },
            { title: "Permitted edit", planned_start_date: "2026-12-10", planned_end_date: "2026-12-11" },
            { title: null, planned_start_date: null, planned_end_date: null },
          ]) {
            const correlationId = crypto.randomUUID();
            const previous = await jobSnapshot(jobId);
            expect((await runCommand(updateJob, {
              client: actorClient(actor) as never, clock: fixedClock, correlationId,
              input: { id: jobId, ...patch },
            })).ok).toBe(true);
            const after = await jobSnapshot(jobId);
            expect(after.job).toMatchObject(patch);
            expect(after.job.status).toBe(status);
            expect(protectedJobFacts(after)).toEqual(protectedJobFacts(before));
            expect(after.events).toEqual(before.events);
            expect(after.audits).toHaveLength(previous.audits.length + 1);
            expect(await adminSelectAuditEvents({ correlationId })).toEqual([
              expect.objectContaining({ event_type: "job.updated", target_id: jobId, metadata: {} }),
            ]);
          }
          const beforeNoop = await jobSnapshot(jobId);
          const correlationId = crypto.randomUUID();
          expect((await runCommand(updateJob, {
            client: actorClient(actor) as never, clock: fixedClock, correlationId, input: { id: jobId },
          })).ok).toBe(true);
          expect(await jobSnapshot(jobId)).toEqual(beforeNoop);
          expect(await adminSelectAuditEvents({ correlationId })).toEqual([]);
        });
      }

      for (const rollback of ["explicit", "terminal rejection"] as const) {
        it(`[P0] ${actor} ${rollback} restores the entire row, lifecycle and audit transaction`, async testCtx => {
          if (skipUnlessStack(testCtx, stackUp)) return;
          const jobId = await freshJob();
          const before = await jobSnapshot(jobId);
          const correlationId = crypto.randomUUID();
          await inJobTransaction(async sql => {
            await asJobActor(sql, actorId(actor));
            await checkedJobSql(sql, fx.tenantA.id, actorId(actor), jobId,
              { status: "done", title: "Transaction-local change" }, correlationId);
            await sql.query("reset role");
            const inside = await jobSnapshot(jobId, sql);
            expect(inside.job.status).toBe("done");
            expect(inside.events).toHaveLength(before.events.length + 1);
            expect(inside.audits).toHaveLength(before.audits.length + 1);
            if (rollback === "terminal rejection") {
              await asJobActor(sql, actorId(actor));
              await expect(checkedJobSql(sql, fx.tenantA.id, actorId(actor), jobId,
                { status: "created" }, crypto.randomUUID())).rejects.toMatchObject({ code: "23514" });
            }
          });
          expect(await jobSnapshot(jobId)).toEqual(before);
          expect(await adminSelectAuditEvents({ correlationId })).toEqual([]);
        });
      }
    }

    for (const { from, to } of TERMINAL_EXITS) {
      it(`[P0] ordinary service_role SQL historical ${from} -> ${to} raises fixed 23514 and preserves exact state`, async testCtx => {
        if (skipUnlessStack(testCtx, stackUp)) return;
        const jobId = await historicalJob(from);
        const before = await jobSnapshot(jobId);
        await inJobTransaction(async sql => {
          await sql.query("set local role service_role");
          await expect(sql.query("update public.jobs set status=$2,title='Rejected SQL edit' where id=$1", [jobId, to]))
            .rejects.toMatchObject({ code: "23514", message: "JOB_TERMINAL_STATUS_IMMUTABLE" });
        });
        expect(await jobSnapshot(jobId)).toEqual(before);
      });
    }

    for (const status of JOB_STATUSES) {
      it(`[P0] ordinary SQL ${status} same-status and nonstatus edits remain allowed without invented lifecycle facts`, async testCtx => {
        if (skipUnlessStack(testCtx, stackUp)) return;
        const jobId = await historicalJob(status);
        const before = await jobSnapshot(jobId);
        await adminQuery("update public.jobs set status=$2 where id=$1", [jobId, status]);
        await adminQuery("update public.jobs set title='Ordinary allowed edit',planned_start_date='2026-12-10',planned_end_date='2026-12-11' where id=$1", [jobId]);
        const after = await jobSnapshot(jobId);
        expect(after.job).toMatchObject({ status, title: "Ordinary allowed edit", planned_start_date: "2026-12-10", planned_end_date: "2026-12-11" });
        expect(protectedJobFacts(after)).toEqual(protectedJobFacts(before));
        expect(after.events).toEqual(before.events);
        expect(after.audits).toEqual(before.audits);
      });
    }

    it("[P0] effective terminal trigger, helper security, ACL and prior trigger order are intact", async testCtx => {
      if (skipUnlessStack(testCtx, stackUp)) return;
      const triggers = await adminQuery<{
        tgname: string; tgenabled: string; tgtype: number; columns: string[];
        function_name: string; no_predicate: boolean;
      }>(`select trigger.tgname,trigger.tgenabled,trigger.tgtype,procedure.proname as function_name,
          trigger.tgqual is null as no_predicate,
          array(select attribute.attname::text from unnest(trigger.tgattr::smallint[]) with ordinality as target(attnum,position)
            join pg_attribute attribute on attribute.attrelid=trigger.tgrelid and attribute.attnum=target.attnum
            order by target.position) as columns
        from pg_trigger trigger join pg_proc procedure on procedure.oid=trigger.tgfoid
        where trigger.tgrelid='public.jobs'::regclass and not trigger.tgisinternal order by trigger.tgname`);
      expect(triggers).toEqual([
        { tgname: "job_type_one_way", tgenabled: "O", tgtype: 19, columns: ["type"], function_name: "job_type_one_way_internal", no_predicate: true },
        { tgname: "jobs_set_updated_at", tgenabled: "O", tgtype: 19, columns: [], function_name: "set_updated_at", no_predicate: true },
        { tgname: "jobs_source_ref_lock", tgenabled: "O", tgtype: 19, columns: [], function_name: "enforce_job_source_ref_lock", no_predicate: true },
        { tgname: "jobs_status_terminal_guard", tgenabled: "O", tgtype: 19, columns: ["status"], function_name: "job_status_terminal_guard_internal", no_predicate: true },
      ]);
      const helpers = await adminQuery<{
        arguments: number; result: string; security_definer: boolean; configuration: string[];
        language: string; same_owner: boolean; body: string;
      }>(`select procedure.pronargs as arguments,procedure.prorettype::regtype::text as result,
          procedure.prosecdef as security_definer,procedure.proconfig as configuration,
          language.lanname as language,procedure.proowner=relation.relowner as same_owner,procedure.prosrc as body
        from pg_proc procedure join pg_language language on language.oid=procedure.prolang
        cross join pg_class relation where procedure.oid='public.job_status_terminal_guard_internal()'::regprocedure
          and relation.oid='public.jobs'::regclass`);
      expect(helpers).toHaveLength(1);
      expect(helpers[0]).toMatchObject({ arguments: 0, result: "trigger", security_definer: false,
        configuration: ['search_path=""'], language: "plpgsql", same_owner: true });
      expect(helpers[0].body.replace(/\s+/g, " ").trim()).toBe(
        "begin if old.status in ('done', 'cancelled') and new.status is distinct from old.status then raise exception 'JOB_TERMINAL_STATUS_IMMUTABLE' using errcode = '23514'; end if; return new; end;",
      );
      const grants = await adminQuery<{ grantee: string; privilege_type: string }>(
        `select case when acl.grantee=0 then 'PUBLIC' else acl.grantee::regrole::text end as grantee,acl.privilege_type
         from pg_proc procedure cross join lateral aclexplode(coalesce(procedure.proacl,acldefault('f',procedure.proowner))) acl
         where procedure.oid='public.job_status_terminal_guard_internal()'::regprocedure and acl.grantee<>procedure.proowner`,
      );
      expect(grants).toEqual([]);
      const permissions = await adminQuery<{
        role_name: string; helper_execute: boolean; rpc_execute: boolean;
        job_insert: boolean; job_update: boolean; event_insert: boolean; event_update: boolean;
      }>(`select role_name,
          has_function_privilege(role_name,'public.job_status_terminal_guard_internal()','EXECUTE') as helper_execute,
          has_function_privilege(role_name,'public.update_job_with_audit(uuid,uuid,uuid,uuid,jsonb,timestamptz)','EXECUTE') as rpc_execute,
          has_table_privilege(role_name,'public.jobs','INSERT') as job_insert,
          has_table_privilege(role_name,'public.jobs','UPDATE') as job_update,
          has_table_privilege(role_name,'public.job_events','INSERT') as event_insert,
          has_table_privilege(role_name,'public.job_events','UPDATE') as event_update
        from unnest(array['anon','authenticated','service_role']) role_name order by role_name`);
      expect(permissions).toEqual([
        { role_name: "anon", helper_execute: false, rpc_execute: false, job_insert: false, job_update: false, event_insert: false, event_update: false },
        { role_name: "authenticated", helper_execute: false, rpc_execute: true, job_insert: false, job_update: false, event_insert: false, event_update: false },
        { role_name: "service_role", helper_execute: false, rpc_execute: false, job_insert: true, job_update: true, event_insert: true, event_update: true },
      ]);
    });

    for (const role of ["montor", "disabled"] as const) {
      it(`[P0] ${role} checked SQL authority is denied without row, lifecycle or audit effects`, async testCtx => {
        if (skipUnlessStack(testCtx, stackUp)) return;
        const jobId = await freshJob();
        const before = await jobSnapshot(jobId);
        const correlationId = crypto.randomUUID();
        await inJobTransaction(async sql => {
          if (role === "montor") {
            await sql.query("update public.tenant_memberships set role='montor' where tenant_id=$1 and user_id=$2", [fx.tenantA.id, fx.orphanUser.id]);
          } else {
            await sql.query("update public.tenant_memberships set status='disabled',disabled_at=statement_timestamp() where tenant_id=$1 and user_id=$2", [fx.tenantA.id, fx.orphanUser.id]);
          }
          await asJobActor(sql, fx.orphanUser.id);
          await expect(checkedJobSql(sql, fx.tenantA.id, fx.orphanUser.id, jobId, { status: "done" }, correlationId))
            .rejects.toMatchObject({ code: "42501" });
        });
        expect(await jobSnapshot(jobId)).toEqual(before);
        expect(await adminSelectAuditEvents({ correlationId })).toEqual([]);
      });
    }

    for (const actor of JOB_ACTORS) {
      for (const terminal of TERMINAL_STATUSES) {
        it(`[P0] ${actor} waiting writer observes committed ${terminal} and cannot reopen`, async testCtx => {
          if (skipUnlessStack(testCtx, stackUp)) return;
          const jobId = await freshJob();
          const before = await jobSnapshot(jobId);
          const winnerCorrelation = crypto.randomUUID();
          const waitingCorrelation = crypto.randomUUID();
          await inJobTransaction(async holder => {
            const [{ pid: holdingPid }] = await holder.query<{ pid: number }>("select pg_backend_pid() as pid");
            await holder.query("select id from public.jobs where id=$1 for update", [jobId]);
            await inJobTransaction(async waiter => {
              const [{ pid: waitingPid }] = await waiter.query<{ pid: number }>("select pg_backend_pid() as pid");
              expect(waitingPid).not.toBe(holdingPid);
              await asJobActor(waiter, actorId(actor));
              const pending = settledSql(checkedJobSql(waiter, fx.tenantA.id, actorId(actor), jobId,
                { status: "in_progress" }, waitingCorrelation));
              try {
                await waitForJobLock(holder, waitingPid, holdingPid);
                await asJobActor(holder, fx.adminA.id);
                await checkedJobSql(holder, fx.tenantA.id, fx.adminA.id, jobId, { status: terminal }, winnerCorrelation);
                await holder.query("commit");
                expect(await pending).toEqual({ ok: false, code: "23514" });
              } finally {
                await holder.query("rollback");
                await pending;
              }
            });
          });
          const after = await jobSnapshot(jobId);
          expect(after.job.status).toBe(terminal);
          expect(protectedJobFacts(after)).toEqual(protectedJobFacts(before));
          expect(after.events).toHaveLength(before.events.length + 1);
          expect(after.events.filter(event => !before.events.some(prior => prior.id === event.id)))
            .toEqual([expect.objectContaining({ event_type: terminal })]);
          expect(after.audits).toHaveLength(before.audits.length + 1);
          expect(await adminSelectAuditEvents({ correlationId: winnerCorrelation })).toHaveLength(1);
          expect(await adminSelectAuditEvents({ correlationId: waitingCorrelation })).toEqual([]);
        });
      }

      it(`[P0] ${actor} waiting writer can proceed after the terminal transaction rolls back`, async testCtx => {
        if (skipUnlessStack(testCtx, stackUp)) return;
        const jobId = await freshJob();
        const before = await jobSnapshot(jobId);
        const winnerCorrelation = crypto.randomUUID();
        const waitingCorrelation = crypto.randomUUID();
        await inJobTransaction(async holder => {
          const [{ pid: holdingPid }] = await holder.query<{ pid: number }>("select pg_backend_pid() as pid");
          await asJobActor(holder, fx.adminA.id);
          await checkedJobSql(holder, fx.tenantA.id, fx.adminA.id, jobId, { status: "done" }, winnerCorrelation);
          await holder.query("reset role");
          await inJobTransaction(async waiter => {
            const [{ pid: waitingPid }] = await waiter.query<{ pid: number }>("select pg_backend_pid() as pid");
            expect(waitingPid).not.toBe(holdingPid);
            await asJobActor(waiter, actorId(actor));
            const pending = settledSql(checkedJobSql(waiter, fx.tenantA.id, actorId(actor), jobId,
              { status: "in_progress" }, waitingCorrelation));
            try {
              await waitForJobLock(holder, waitingPid, holdingPid);
              await holder.query("rollback");
              expect(await pending).toEqual({ ok: true });
              await waiter.query("reset role");
              const inside = await jobSnapshot(jobId, waiter);
              expect(inside.job.status).toBe("in_progress");
              expect(inside.events).toHaveLength(before.events.length + 1);
              expect(inside.audits).toHaveLength(before.audits.length + 1);
            } finally {
              await holder.query("rollback");
              await pending;
            }
          });
        });
        expect(await jobSnapshot(jobId)).toEqual(before);
        expect(await adminSelectAuditEvents({ correlationId: winnerCorrelation })).toEqual([]);
        expect(await adminSelectAuditEvents({ correlationId: waitingCorrelation })).toEqual([]);
      });
    }

    it("[P0] required current Projektledare authority is rechecked after the observed job-lock wait", async testCtx => {
      if (skipUnlessStack(testCtx, stackUp)) return;
      const jobId = await freshJob();
      const before = await jobSnapshot(jobId);
      const correlationId = crypto.randomUUID();
      const membership = await adminQuery<{ id: string; role: string }>(
        "select id,role from public.tenant_memberships where tenant_id=$1 and user_id=$2 and status='active'",
        [fx.tenantA.id, fx.orphanUser.id]);
      expect(membership).toHaveLength(1);
      expect(membership[0].role).toBe("projektledare");
      try {
        await inJobTransaction(async holder => {
          const [{ pid: holdingPid }] = await holder.query<{ pid: number }>("select pg_backend_pid() as pid");
          await holder.query("select id from public.jobs where id=$1 for update", [jobId]);
          await inJobTransaction(async waiter => {
            const [{ pid: waitingPid }] = await waiter.query<{ pid: number }>("select pg_backend_pid() as pid");
            expect(waitingPid).not.toBe(holdingPid);
            await asJobActor(waiter, fx.orphanUser.id);
            const pending = settledSql(checkedJobSql(waiter, fx.tenantA.id, fx.orphanUser.id, jobId,
              { title: "Requires current authority after waiting" }, correlationId));
            try {
              await waitForJobLock(holder, waitingPid, holdingPid);
              await holder.query("update public.tenant_memberships set role='montor' where id=$1 and status='active'", [membership[0].id]);
              await holder.query("commit");
              expect(await pending).toEqual({ ok: false, code: "42501" });
            } finally {
              await holder.query("rollback");
              await pending;
            }
          });
        });
      } finally {
        await adminQuery("update public.tenant_memberships set role=$2 where id=$1", [membership[0].id, membership[0].role]);
      }
      expect(await jobSnapshot(jobId)).toEqual(before);
      expect(await adminSelectAuditEvents({ correlationId })).toEqual([]);
    });
  });

  // ── AC3: LIVE-command tenant-isolation negatives (negatives BEFORE positives) ────────────────

  it("[P0] AC3: updateJob on a foreign-tenant job id ⇒ TENANT_ACCESS_DENIED (RLS invisible, no existence disclosure)", async (testCtx) => {
    if (skipUnlessStack(testCtx, stackUp)) return;
    const clientB = await makeAuthedServerClient(fx.adminB);
    const foreignJobId = await seedJob(fx.tenantB, clientB, "556100-0001");
    const result = await runCommand(updateJob, {
      client: clientA as never,
      clock: fixedClock,
      correlationId: crypto.randomUUID(),
      input: { id: foreignJobId, title: "hijack attempt" },
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("TENANT_ACCESS_DENIED");
  });

  it("[P0] AC3: an anon (unauthenticated) caller ⇒ UNAUTHENTICATED", async (testCtx) => {
    if (skipUnlessStack(testCtx, stackUp)) return;
    const jobId = await seedJob(fx.tenantA, clientA, "556100-0002");
    const anon = await makeAnonServerClient();
    const result = await runCommand(updateJob, {
      client: anon as never,
      clock: fixedClock,
      correlationId: crypto.randomUUID(),
      input: { id: jobId, title: "anon attempt" },
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("UNAUTHENTICATED");
  });

  // ── AC4: immutable/commitment fields cannot be smuggled through the command ──────────────────

  it("[P1] 7.3-INT-02: an unknown/immutable field (quote_version_id) ⇒ VALIDATION_FAILED (not part of the input shape)", async (testCtx) => {
    if (skipUnlessStack(testCtx, stackUp)) return;
    const jobId = await seedJob(fx.tenantA, clientA, "556100-0003");
    const result = await runCommand(updateJob, {
      client: clientA as never,
      clock: fixedClock,
      correlationId: crypto.randomUUID(),
      input: { id: jobId, quote_version_id: crypto.randomUUID() } as never,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("VALIDATION_FAILED");
  });

  it("[P1] 7.3-INT-02: an accepted-price / customer_id smuggle attempt ⇒ VALIDATION_FAILED (commitment data is not editable)", async (testCtx) => {
    if (skipUnlessStack(testCtx, stackUp)) return;
    const jobId = await seedJob(fx.tenantA, clientA, "556100-0004");
    const result = await runCommand(updateJob, {
      client: clientA as never,
      clock: fixedClock,
      correlationId: crypto.randomUUID(),
      input: {
        id: jobId,
        accepted_price_ore: 1,
        customer_id: crypto.randomUUID(),
      } as never,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("VALIDATION_FAILED");
  });

  it("[P1] 7.3-INT-02: a status outside the closed created|in_progress|done|cancelled set ⇒ VALIDATION_FAILED", async (testCtx) => {
    if (skipUnlessStack(testCtx, stackUp)) return;
    const jobId = await seedJob(fx.tenantA, clientA, "556100-0005");
    const result = await runCommand(updateJob, {
      client: clientA as never,
      clock: fixedClock,
      correlationId: crypto.randomUUID(),
      // "scheduled"/"dispatched" are field-worker states — NOT part of the Phase-A order lifecycle.
      input: { id: jobId, status: "dispatched" as never },
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("VALIDATION_FAILED");
  });

  // ── AC4: allowed edits persist, are audited once, and append a job_events row on status change ──

  it("[P1] 7.3-INT-02: a title-only edit persists and writes EXACTLY ONE audit row with { targetId } on the target_id column + empty metadata (no status change ⇒ NO job_events row)", async (testCtx) => {
    if (skipUnlessStack(testCtx, stackUp)) return;
    const jobId = await seedJob(fx.tenantA, clientA, "556100-0006");
    const eventsBefore = await adminSelectJobEventsForJob(jobId);
    const correlationId = crypto.randomUUID();

    const result = await runCommand(updateJob, {
      client: clientA as never,
      clock: fixedClock,
      correlationId,
      input: { id: jobId, title: "Uppdaterad jobbtitel" },
    });
    expect(result.ok).toBe(true);

    const row = await adminSelectJobRow(jobId);
    expect(row?.title).toBe("Uppdaterad jobbtitel");

    // EXACTLY ONE audit row for this update — target on the target_id COLUMN, empty allow-listed
    // metadata (no PII/price/customer/title).
    const audits = await adminSelectAuditEvents({ correlationId });
    const updateAudits = audits.filter((a) => a.event_type === "job.updated");
    expect(updateAudits.length).toBe(1);
    expect(updateAudits[0]?.target_id).toBe(jobId);
    expect(updateAudits[0]?.metadata).toEqual({});
    expect(JSON.stringify(updateAudits[0]?.metadata)).not.toMatch(
      /Uppdaterad|125000|customer/i,
    );
    // A non-status edit must NOT append a lifecycle event.
    const eventsAfter = await adminSelectJobEventsForJob(jobId);
    expect(eventsAfter.length).toBe(eventsBefore.length);
  });

  it("[P0][11.2] Projektledare can mutate a Phase A job only through the checked command", async (testCtx) => {
    if (skipUnlessStack(testCtx, stackUp)) return;
    const jobId = await seedJob(fx.tenantA, clientA, "556100-0006");
    const correlationId = crypto.randomUUID();
    const result = await runCommand(updateJob, {
      client: projectManager as never,
      clock: fixedClock,
      correlationId,
      input: { id: jobId, title: "Projektledarens ändring" },
    });
    expect(result.ok).toBe(true);
    expect((await adminSelectJobRow(jobId))?.title).toBe("Projektledarens ändring");
    expect(await adminSelectAuditEvents({ correlationId })).toHaveLength(1);
  });

  it("[P1] 7.3-INT-02: a status change persists, is audited, AND appends ONE database-timestamped job_events lifecycle row", async (testCtx) => {
    if (skipUnlessStack(testCtx, stackUp)) return;
    const jobId = await seedJob(fx.tenantA, clientA, "556100-0007");
    const eventsBefore = await adminSelectJobEventsForJob(jobId);

    const databaseBefore = await readDatabaseNow();
    const result = await runCommand(updateJob, {
      client: clientA as never,
      clock: fixedClock,
      correlationId: crypto.randomUUID(),
      input: { id: jobId, status: "in_progress" },
    });
    const databaseAfter = await readDatabaseNow();
    expect(result.ok).toBe(true);

    const row = await adminSelectJobRow(jobId);
    expect(row?.status).toBe("in_progress");

    // The checked RPC owns the event timestamp; the caller-controlled clock cannot backdate it.
    const eventsAfter = await adminSelectJobEventsForJob(jobId);
    expect(eventsAfter.length).toBe(eventsBefore.length + 1);
    const newest = eventsAfter[eventsAfter.length - 1];
    expect(newest?.event_type).toBe("in_progress");
    expectDatabaseOwnedTimestamp(newest!.occurred_at, databaseBefore, databaseAfter, fixedClock.now().toISOString());
  });

  it("[P1][11.2] checked job updates preserve explicit JSON null clears", async (testCtx) => {
    if (skipUnlessStack(testCtx, stackUp)) return;
    const jobId = await seedJob(fx.tenantA, clientA, "556100-0010");
    const result = await runCommand(updateJob, {
      client: clientA as never,
      clock: fixedClock,
      correlationId: crypto.randomUUID(),
      input: { id: jobId, title: null, planned_start_date: null, planned_end_date: null },
    });
    expect(result.ok).toBe(true);
    const row = await adminSelectJobRow(jobId);
    expect(row?.title).toBeNull();
    expect(row?.planned_start_date).toBeNull();
    expect(row?.planned_end_date).toBeNull();
  });

  it("[P1] 7.3-INT-02: an empty patch (id only, no editable fields) short-circuits — no false TENANT_ACCESS_DENIED, no audit row", async (testCtx) => {
    if (skipUnlessStack(testCtx, stackUp)) return;
    const jobId = await seedJob(fx.tenantA, clientA, "556100-0008");
    const correlationId = crypto.randomUUID();
    // The epic-3/epic-5 empty-patch guard: no editable field supplied ⇒ return target id unchanged.
    const result = await runCommand(updateJob, {
      client: clientA as never,
      clock: fixedClock,
      correlationId,
      input: { id: jobId },
    });
    expect(result.ok).toBe(true);
    // No mutation ⇒ no audit row written for the no-op (this command self-audits ONLY on a change).
    const audits = await adminSelectAuditEvents({ correlationId });
    expect(audits.filter((a) => a.event_type === "job.updated").length).toBe(0);
  });
});
