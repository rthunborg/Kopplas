import { expect, test } from "vitest";
import { readDashboardActiveJobs } from "@/server/read-models/dashboard-active-jobs";
import { adminQuery } from "../../factories/admin-sql";
import { makeAuthedServerClient } from "../../factories/tenants";
import { withMemberJob, withOrderedJobs } from "../../support/dashboard-active-jobs-fixture";
import { skipUnlessStack } from "../../support/stack-gate";
import { isLocalStackReachable } from "../../support/test-env";

test("Aktiva jobb reads only the current tenant and eligible jobs before the PostgREST row bound", async ctx => {
  if (skipUnlessStack(ctx, await isLocalStackReachable())) return;
  await withOrderedJobs(async ({ tenantB, adminA, ids }) => {
    const client = await makeAuthedServerClient(adminA);
    const result = await readDashboardActiveJobs({ client });
    expect(result?.ok).toBe(true);
    if (!result?.ok) throw new Error("Expected authorized Aktiva jobb data");
    expect(result.data.hasMore).toBe(true);
    expect(result.data.rows.map(row => row.id)).toEqual(ids.slice(0, 5));
    expect(result.data.rows.map(row => [row.status, row.plannedStartDate, row.plannedEndDate])).toEqual([
      ["created", null, null], ["in_progress", "2099-12-02", null], ["created", null, "2099-12-03"],
      ["in_progress", "2099-12-02", "2099-12-03"], ["created", null, null],
    ]);
    const foreign = await client.from("jobs").select("id").eq("tenant_id", tenantB.id).limit(1);
    expect(foreign.error).toBeNull();
    expect(foreign.data).toEqual([]);
  });
});

test("Aktiva jobb honors the current role union and revocation without granting access to job leads", async ctx => {
  if (skipUnlessStack(ctx, await isLocalStackReachable())) return;
  await withMemberJob(async ({ tenantId, memberOrder, profileId, users, roleUnionUser }) => {
    const promoted = await adminQuery(
      `update public.job_members set designation='arbetsledare'
       where tenant_id=$1 and job_id=$2 and person_profile_id=$3 and designation='member' returning job_id`,
      [tenantId, memberOrder.id, profileId],
    );
    expect(promoted).toEqual([{ job_id: memberOrder.id }]);
    const montorClient = await makeAuthedServerClient(users.montor);
    const jobLead = await montorClient.from("jobs").select("id").eq("id", memberOrder.id);
    expect(jobLead.error).toBeNull();
    expect(jobLead.data).toEqual([{ id: memberOrder.id }]);

    expect(await readDashboardActiveJobs({ client: montorClient })).toBeNull();
    for (const role of ["saljare", "ekonomi"] as const) {
      expect(await readDashboardActiveJobs({ client: await makeAuthedServerClient(users[role]) })).toBeNull();
    }
    const manager = await makeAuthedServerClient(users.projektledare);
    const union = await makeAuthedServerClient(roleUnionUser);
    expect((await readDashboardActiveJobs({ client: manager }))?.ok).toBe(true);
    expect((await readDashboardActiveJobs({ client: union }))?.ok).toBe(true);
    const revoked = await adminQuery(
      "update public.tenant_memberships set status='disabled' where tenant_id=$1 and user_id=$2 and status='active' returning user_id",
      [tenantId, roleUnionUser.id],
    );
    expect(revoked).toEqual([{ user_id: roleUnionUser.id }]);
    expect(await readDashboardActiveJobs({ client: union })).toBeNull();
  });
});
