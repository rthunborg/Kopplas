/** Only for the two Aktiva jobb RLS cases on an exclusive, disposable local stack.
 * Auth creates are sequential. Application rows commit together or roll back.
 * No indirect delete is permitted to stand in for an owned child receipt.
 */
import { adminQuery, adminSession } from "../factories/admin-sql";
import { admin, deleteAuthUser, type FixtureUser } from "../factories/tenants/core";
import { assertLocalStack, LOCAL_SUPABASE_URL, LOCAL_SUPABASE_DB_URL } from "./test-env";

type Query = typeof adminQuery;
type Row = { id: string; [column: string]: string | null };
const tables = ["tenants", "tenant_memberships", "membership_roles", "person_profiles",
  "customers", "jobs", "job_members"] as const;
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

// At this schema the sole incoming job_members FK uses the unique triple, not id.
// Check the ordered mapping before using it. Any other FK shape needs review.
async function rejectWorkOrderAssignees(query: Query, ids: string[]) {
  const refs = await query<{ expected_child: boolean; child_keys: string[]; parent_keys: string[] }>(
    `select fk.conrelid='public.work_order_assignees'::regclass as expected_child,
            array_agg(c.attname::text order by k.pos) as child_keys,
            array_agg(p.attname::text order by k.pos) as parent_keys
       from pg_catalog.pg_constraint fk
       left join lateral unnest(fk.conkey, fk.confkey) with ordinality as k(child_num, parent_num, pos) on true
       left join pg_catalog.pg_attribute c on c.attrelid=fk.conrelid and c.attnum=k.child_num
       left join pg_catalog.pg_attribute p on p.attrelid=fk.confrelid and p.attnum=k.parent_num
      where fk.contype='f' and fk.confrelid='public.job_members'::regclass
      group by fk.oid, fk.conrelid`);
  const keys = ["tenant_id", "job_id", "person_profile_id"];
  const matches = (fields: string[]) =>
    Array.isArray(fields) && fields.length === keys.length && keys.every((key, i) => fields[i] === key);
  if (refs.length !== 1 || refs[0].expected_child !== true ||
      !matches(refs[0].child_keys) || !matches(refs[0].parent_keys)) throw unverified();

  // removeRows already locked these IDs and verified all three bindings.
  const result = await query(
    `select exists(select 1 from public.work_order_assignees a
                     join public.job_members m on m.tenant_id=a.tenant_id
                       and m.job_id=a.job_id and m.person_profile_id=a.person_profile_id
                    where m.id=any($1::uuid[])) as occupied`, [ids]);
  if (result.length !== 1 || result[0].occupied !== false) throw unverified();
}

// Check incoming FKs before deleting a parent. This also covers other tables
// with CASCADE or SET NULL. Only Auth itself owns its internal dependent rows.
async function rejectDependents(query: Query, table: Table | "users", ids: string[]) {
  if (table === "job_members") return rejectWorkOrderAssignees(query, ids);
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
  const checks = tables.map(table => {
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
const customer = (tenant_id: string) => ({ id: id(), tenant_id, customer_type: "company", display_name: "Synthetic company" });
const membership = (tenant_id: string, user: FixtureUser, role: string, invited_email: string | null = null) =>
  ({ id: id(), tenant_id, user_id: user.id, role, status: "active", invited_email });
const job = (parent: ReturnType<typeof customer>, title: string) => ({
  id: id(), tenant_id: parent.tenant_id, customer_id: parent.id, title, status: "created",
  updated_at: "2100-01-01T00:00:00Z", planned_start_date: null as string | null,
  planned_end_date: null as string | null, archived_at: null as string | null,
});

export async function withOrderedJobs(run: (data: {
  tenantB: { id: string }; adminA: FixtureUser; ids: string[];
}) => Promise<void>) {
  const tenantA = tenant(), tenantB = tenant(), adminA = person();
  const a = customer(tenantA.id), b = customer(tenantB.id);
  const terminal = Array.from({ length: 1001 }, (_, i) =>
    ({ ...job(a, "Synthetic terminal job"), status: i % 2 ? "done" : "cancelled" }));
  const active = Array.from({ length: 6 }, () => job(a, "Synthetic active job"))
    .sort((x, y) => x.id < y.id ? -1 : x.id > y.id ? 1 : 0);
  active.forEach((row, i) => {
    row.status = i % 2 ? "in_progress" : "created";
    row.updated_at = "2099-12-01T00:00:00Z";
    if (i === 1 || i === 3) row.planned_start_date = "2099-12-02";
    if (i === 2 || i === 3) row.planned_end_date = "2099-12-03";
  });
  const foreign = job(b, "Synthetic foreign job");
  const archived = { ...job(a, "Synthetic archived active"), status: "in_progress", archived_at: "2100-01-02T00:00:00Z" };
  await withRows({
    tenants: [tenantA, tenantB], customers: [a, b], tenant_memberships: [membership(tenantA.id, adminA, "tenant_admin")],
    membership_roles: [], person_profiles: [], jobs: [...terminal, ...active, archived, foreign], job_members: [],
  }, [adminA], async () => {
    const rows = await adminQuery<{ id: string }>(
      `select j.id from public.jobs j join public.customers c on c.id=j.customer_id and c.tenant_id=j.tenant_id
       where j.id=$1 and j.tenant_id=$2 and c.id=$3 and j.archived_at is null and j.status='created'`,
      [foreign.id, tenantB.id, b.id]);
    sameIds([foreign.id], rows);
    await run({ tenantB: { id: tenantB.id }, adminA, ids: active.map(row => row.id) });
  });
}

export async function withMemberJob(run: (data: {
  tenantId: string; memberOrder: { id: string }; profileId: string; roleUnionUser: FixtureUser;
  users: Record<"montor" | "saljare" | "ekonomi" | "projektledare", FixtureUser>;
}) => Promise<void>) {
  const a = tenant(), c = customer(a.id);
  const users = { montor: person(), saljare: person(), ekonomi: person(), projektledare: person() };
  const roles = Object.entries(users).map(([role, user]) => membership(a.id, user, role));
  const roleUnionUser = person();
  const union = membership(a.id, roleUnionUser, "tenant_admin", roleUnionUser.email);
  const profile = { id: id(), tenant_id: a.id, membership_id: roles.find(m => m.role === "montor")!.id };
  const order = job(c, "Synthetic member order");
  await withRows({
    tenants: [a], customers: [c], tenant_memberships: [...roles, union],
    membership_roles: ["projektledare", "saljare"].map(role => ({ id: id(), tenant_id: a.id, membership_id: union.id, role })),
    person_profiles: [profile], jobs: [order],
    job_members: [{ id: id(), tenant_id: a.id, job_id: order.id, person_profile_id: profile.id }],
  }, [...Object.values(users), roleUnionUser], () => run({
    tenantId: a.id, memberOrder: { id: order.id }, profileId: profile.id, users, roleUnionUser,
  }));
}
