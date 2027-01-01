/** Private dashboard browser fixture. Two tenants, two administrators and an orphan.
 * Use only on a fresh isolated local stack. Keep the RLS fixture unchanged.
 * The two signed-in cases own their rows through both seed phases.
 */
import { adminQuery, adminSession } from "../factories/admin-sql";
import { admin, deleteAuthUser, type FixtureUser } from "../factories/tenants/core";
import { assertLocalStack, LOCAL_SUPABASE_URL, LOCAL_SUPABASE_DB_URL } from "./test-env";

type Query = typeof adminQuery;
type Row = { id: string; [column: string]: string | null };
const tables = ["tenants", "tenant_memberships", "customers", "jobs"] as const;
type Table = typeof tables[number];
type Plan = Record<Table, Row[]>;
const id = () => crypto.randomUUID();
const person = (): FixtureUser => ({
  id: id(), email: `aj-${id()}@example.test`, password: `Aj1-${id()}!`,
});
const unverified = () => new Error("Aktiva jobb fixture ownership unverified");

function sameIds(planned: readonly string[], received: readonly { id: string }[]) {
  const remaining = new Set(planned);
  if (!Array.isArray(received) || remaining.size !== planned.length || received.length !== planned.length ||
      received.some(row => !remaining.delete(row.id)) || remaining.size) throw unverified();
}

async function transaction(work: (query: Query) => Promise<void>) {
  await adminSession(async ({ query }) => {
    await query("begin");
    try {
      await work(query);
      await query("commit");
    } catch (error) {
      await query("rollback");
      throw error;
    }
  });
}

// Use only the columns in each homogeneous batch. Omitted columns keep their DB defaults.
async function insert(query: Query, table: Table, rows: Row[]) {
  if (!rows.length) return;
  const columns = Object.keys(rows[0]);
  if (columns.some(key => !/^[a-z_]+$/.test(key)) ||
      rows.some(row => Object.keys(row).join() !== columns.join())) throw unverified();
  const names = columns.join(",");
  const created = await query<{ id: string }>(
    `insert into public.${table} (${names})
     select ${names} from jsonb_populate_recordset(null::public.${table},$1::jsonb) returning id`,
    [JSON.stringify(rows)]);
  sameIds(rows.map(row => row.id), created);
}

// Check incoming FKs before deleting a parent. This also covers other tables
// with CASCADE or SET NULL. Only Auth itself owns its internal dependent rows.
async function rejectDependents(query: Query, table: Table | "users", ids: string[]) {
  const parent = table === "users" ? "auth.users" : `public.${table}`;
  const refs = await query<{ relation: string; field: string | null }>(
    `select distinct rel.relname as relation, col.attname as field
       from pg_catalog.pg_constraint fk
       join pg_catalog.pg_class rel on rel.oid=fk.conrelid
       join pg_catalog.pg_namespace ns on ns.oid=rel.relnamespace
       join pg_catalog.pg_attribute pk on pk.attrelid=fk.confrelid and pk.attname='id'
       left join pg_catalog.pg_attribute col on col.attrelid=fk.conrelid
         and col.attnum=fk.conkey[array_position(fk.confkey,pk.attnum)]
      where fk.contype='f' and fk.confrelid=$1::regclass and ns.nspname='public'`, [parent]);
  if (!refs.length) {
    // At this pinned schema, both roots have mandatory incoming public FKs.
    if (table === "tenants" || table === "users") throw unverified();
    return;
  }
  const checks = refs.map(({ relation, field }) => {
    if (!field || !/^[a-z_][a-z0-9_]*$/.test(relation) || !/^[a-z_][a-z0-9_]*$/.test(field)) throw unverified();
    return `exists(select 1 from public."${relation}" where "${field}"=any($1::uuid[]))`;
  });
  const result = await query(`select (${checks.join(" or ")}) as occupied`, [ids]);
  if (result.length !== 1 || result[0].occupied !== false) throw unverified();
}

async function removeRows(plan: Plan) {
  await transaction(async query => {
    for (const table of [...tables].reverse()) {
      const owned = plan[table];
      if (!owned.length) continue;
      const ids = owned.map(row => row.id);
      // Verify each row still belongs to the exact original parent(s).
      const bindings = Object.keys(owned[0]).filter(k => k === "name" || k.endsWith("_id"));
      const actual = await query<{ id: string }>(
        `select id,${bindings.join(",")} from public.${table} where id=any($1::uuid[]) for update`, [ids]);
      sameIds(ids, actual);
      const byId = new Map<string, Row>(owned.map(row => [row.id, row]));
      for (const row of actual as Row[]) {
        if (bindings.some(k => row[k] !== byId.get(row.id)?.[k])) throw unverified();
      }
      await rejectDependents(query, table, ids);
      sameIds(ids, await query(`delete from public.${table} where id=any($1::uuid[]) returning id`, [ids]));
    }
  });
}

async function removeUsers(users: readonly FixtureUser[]) {
  if (!users.length) return;
  const ids = users.map(user => user.id);
  const current = await adminQuery<{ id: string; email: string }>(
    "select id,email from auth.users where id=any($1::uuid[])", [ids]);
  sameIds(ids, current);
  if (users.some(u => !current.some(row => row.id === u.id && row.email === u.email))) throw unverified();
  await rejectDependents(adminQuery, "users", ids);
  let failed = false;
  for (const user of users) {
    try { await deleteAuthUser(user.id, "redacted"); }
    catch { failed = true; }
  }
  if (failed) throw unverified();
}

async function verifyAbsent(plan: Plan, users: readonly FixtureUser[]) {
  const tenants = plan.tenants.map(row => row.id);
  const ids = users.map(user => user.id);
  const checks = [...tables, "membership_roles", "person_profiles", "job_members"].map(table => {
    const field = table === "tenants" ? "id" : "tenant_id";
    return `exists(select 1 from public.${table} where ${field}=any($1::uuid[]))`;
  });
  // No delivery or storage operations belong to this scenario. Detect residue, never purge it.
  checks.push(
    "exists(select 1 from public.email_outbox where tenant_id=any($1::uuid[]))",
    "exists(select 1 from storage.objects where split_part(name,'/',1)=any(($1::uuid[])::text[]))",
    "exists(select 1 from public.tenant_memberships where user_id=any($2::uuid[]))",
    "exists(select 1 from auth.users where id=any($2::uuid[]) or email=any($3::text[]))",
    "exists(select 1 from auth.identities where user_id=any($2::uuid[]))",
    "exists(select 1 from auth.sessions where user_id=any($2::uuid[]))",
    "exists(select 1 from auth.refresh_tokens where user_id::text=any(($2::uuid[])::text[]))",
  );
  const result = await adminQuery(`select (${checks.join(" or ")}) as residual`,
    [tenants, ids, users.map(user => user.email)]);
  if (result.length !== 1 || result[0].residual !== false) throw unverified();
}

async function withRows(plan: Plan, users: FixtureUser[], run: () => Promise<void>) {
  assertLocalStack();
  for (const url of [LOCAL_SUPABASE_URL, LOCAL_SUPABASE_DB_URL]) {
    if (!["127.0.0.1", "localhost", "[::1]"].includes(new URL(url).hostname)) throw unverified();
  }
  const created: FixtureUser[] = [];
  let committed = false;
  let uncertain = false;
  let scenario = false;
  let failed = false;
  let primary: unknown;
  await verifyAbsent(plan, users);
  try {
    for (const user of users) {
      uncertain = true;
      const reply = await admin().auth.admin.createUser({ ...user, email_confirm: true });
      if (reply.error !== null || reply.data.user?.id !== user.id || reply.data.user.email !== user.email) {
        throw unverified();
      }
      created.push({ ...user });
      uncertain = false;
    }
    await transaction(async query => {
      for (const table of tables) await insert(query, table, plan[table]);
    });
    committed = true;
    scenario = true;
    await run();
  } catch (error) {
    failed = true;
    primary = scenario ? error : new Error("Aktiva jobb fixture setup failed");
  }
  let cleanupFailed = uncertain;
  try {
    if (committed) await removeRows(plan);
    await removeUsers(created);
  } catch { cleanupFailed = true; }
  try { await verifyAbsent(plan, users); }
  catch { cleanupFailed = true; }
  if (cleanupFailed) throw new Error(`Aktiva jobb ${failed ? (scenario ? "scenario and " : "setup and ") : ""}cleanup unverified`);
  if (failed) throw primary;
}

const tenant = () => ({ id: id(), name: `AJ ${id()}` });
const membership = (tenant_id: string, user: FixtureUser) =>
  ({ id: id(), tenant_id, user_id: user.id, role: "tenant_admin", status: "active" });

export type BrowserFixture = {
  adminA: FixtureUser;
  deniedViewer?: FixtureUser;
  revokeOwnAdminMembership?: () => Promise<void>;
  seedJobs: () => Promise<{ id: string; title: string }[]>;
};

type BrowserFixtureMode = "default" | "ready-checklist" | "denied-seller" | "revocable-admin";

export async function withBrowserFixture(
  run: (fixture: BrowserFixture) => Promise<void>,
  mode: BrowserFixtureMode = "default",
) {
  if (mode !== "default" && mode !== "ready-checklist" && mode !== "denied-seller" && mode !== "revocable-admin") throw unverified();
  const a = tenant(), b = tenant(), adminA = person(), adminB = person(), orphan = person();
  const plan: Plan = {
    tenants: [a, b],
    tenant_memberships: [membership(a.id, adminA), membership(b.id, adminB)],
    customers: [], jobs: [],
  };
  if (mode === "ready-checklist") {
    // Same columns in both rows; no company/terms/work-role or presentation mutation.
    plan.tenants = [{ ...a, provisioning_state: "ready" }, { ...b, provisioning_state: null }];
  }
  if (mode === "denied-seller") {
    // Initial owned fixture row only; never promote, revoke or update a real membership.
    plan.tenant_memberships.push({ ...membership(a.id, orphan), role: "saljare" });
  }
  await withRows(plan, [adminA, adminB, orphan], async () => {
    let seeded = false;
    let callbackOpen = true;
    let revocationUsed = false;
    let revocation: Promise<boolean> | undefined;
    const expected = Object.freeze({ ...plan.tenant_memberships[0] });
    const matchesMembership = (rows: Row[], status: "active" | "disabled") =>
      Array.isArray(rows) && rows.length === 1 && rows[0].id === expected.id &&
      rows[0].tenant_id === a.id && rows[0].user_id === adminA.id &&
      rows[0].role === "tenant_admin" && rows[0].status === status;
    const revokeOwnAdminMembership = async () => {
      if (mode !== "revocable-admin" || !callbackOpen || revocationUsed ||
          !seeded || plan.jobs.length !== 6 || expected.tenant_id !== a.id ||
          expected.user_id !== adminA.id || expected.role !== "tenant_admin" || expected.status !== "active") {
        throw unverified();
      }
      // Consume before any await: neither replay nor concurrent invocation may reach SQL.
      revocationUsed = true;
      revocation = (async () => {
        try {
          await transaction(async query => {
            // Across all tenants, this synthetic user must have exactly the original membership.
            const before = await query<Row>(
              "select id,tenant_id,user_id,role,status from public.tenant_memberships where user_id=$1 order by id for update",
              [adminA.id]);
            if (!matchesMembership(before, "active")) throw unverified();
            const changed = await query<Row>(
              `update public.tenant_memberships set status='disabled'
               where id=$1 and tenant_id=$2 and user_id=$3 and role='tenant_admin' and status='active'
               returning id,tenant_id,user_id,role,status`, [expected.id, a.id, adminA.id]);
            if (!matchesMembership(changed, "disabled")) throw unverified();
            const after = await query<Row>(
              "select id,tenant_id,user_id,role,status from public.tenant_memberships where user_id=$1 order by id",
              [adminA.id]);
            if (!matchesMembership(after, "disabled")) throw unverified();
          });
          return true;
        } catch {
          // No native query/error payload may escape to the browser report.
          return false;
        }
      })();
      if (!await revocation) throw unverified();
    };
    let primary: { error: unknown } | undefined;
    try {
      await run({ adminA, ...(mode === "denied-seller" ? { deniedViewer: orphan } : {}),
        ...(mode === "revocable-admin" ? { revokeOwnAdminMembership } : {}), async seedJobs() {
      if (seeded) throw unverified();
      seeded = true;
      const customer = { id: id(), tenant_id: a.id, customer_type: "company", display_name: "Dashboard synthetic fixture" };
      const jobs = Array.from({ length: 6 }, (_, index) => {
        const n = index + 1;
        return {
          id: id(), tenant_id: a.id, customer_id: customer.id, title: 'Syntetiskt jobb ' + n,
          status: n % 2 === 0 ? "in_progress" : "created",
          updated_at: new Date(Date.UTC(2026, 11, 11, 12, 15 - n)).toISOString(),
          planned_start_date: n === 2 || n === 4 ? "2026-12-14" : null,
          planned_end_date: n === 3 || n === 4 ? "2026-12-15" : null,
        };
      });
      // Register only after both exact returned ID sets commit together.
      await transaction(async query => {
        await insert(query, "customers", [customer]);
        await insert(query, "jobs", jobs);
      });
      plan.customers = [customer];
      plan.jobs = jobs;
      return jobs.map(({ id, title }) => ({ id, title }));
      } });
    } catch (error) {
      primary = { error };
    } finally {
      // Seal the no-argument capability before the owning callback returns to teardown.
      callbackOpen = false;
      const settled = revocation === undefined ? mode !== "revocable-admin" : await revocation;
      if (!settled) {
        if (primary) throw new AggregateError([primary.error, unverified()], "Aktiva jobb scenario and membership outcome unverified");
        throw unverified();
      }
    }
    if (primary) throw primary.error;
  });
}
