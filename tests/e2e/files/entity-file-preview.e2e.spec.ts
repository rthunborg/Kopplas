/**
 * Story 8.3 — ATDD RED-PHASE scaffold: the per-file preview/download affordance + the
 * expiry→refresh reauthorization UX + the no-raw-path DOM guarantee (AC1/AC2/AC3, P1 —
 * 8.3-E2E-01/02/03, R-806/R-810/R-811).
 *
 * Against the REAL app + local Supabase stack + the two-tenant CRM fixture. The
 * `EntityFilePanel` client island (extended in Task 3) gains, for EACH listed own-tenant file, a
 * preview/download affordance (a per-row form → `previewEntityFileAction` → the 8.1
 * `createSignedFileAccess` funnel). On success it renders a time-limited
 * `<a … target="_blank" rel="noopener noreferrer">` ("Öppna fil (tidsbegränsad länk)"); on a
 * denied/wrong-lifecycle file a generic `role="alert"` preview error with NO raw path; while
 * pending a disabled "Öppnar…" button. When the link's `expiresAt` has passed, a
 * "Länken har gått ut — öppna igen" re-open control RE-SUBMITS the form (a fresh full auth) —
 * the stale URL is NEVER reused (AC2). The signed URL is the ONLY storage handle the client
 * ever sees — NO raw `object_path` / `bucket_id` text appears anywhere in the panel DOM (R-810).
 *
 * STATES + STRUCTURE + no-raw-path ONLY here — the signing AUTHORIZATION matrix + the
 * refresh REAUTHORIZATION teeth (a lifecycle-changed file is NOT re-signed) are INT territory
 * (file-signed-access.int.test.ts + file-signed-access-refresh.int.test.ts); do NOT re-prove the
 * server gate in E2E. The signed-URL CONTENT / bytes are never asserted.
 *
 * ── RED until Story 8.3 dev extends the panel (Task 3) + its preview data-testids ─────────
 * Requires: `previewEntityFileAction` in `src/features/files/actions.ts` (Task 2); the panel's
 * per-file preview affordance + its data-testids (see the checklist "Required data-testid
 * Attributes"); and at least ONE seeded own-tenant file in the panel's list so a preview button
 * renders. The seeded-file precondition depends on the 8.2 upload path (green) OR a factory seed
 * — if the customer panel has no listed file in the E2E fixture yet, mark the preview-success
 * test `test.fixme` and keep the no-raw-path DOM assertion (which holds for an empty list too)
 * rather than making it flaky.
 *
 * Use `crypto.randomUUID()` for unique fixture names (NOT `Date.now()` — the epic-3 flake lesson).
 * Keep the existing 8.2 upload E2E green (do NOT break the canonical `entity-file-panel` testids).
 *
 * Runner: Playwright (`pnpm run test:e2e`), CI-gated (SUPABASE_TEST_REQUIRED=1).
 *
 * [Source: test-design-epic-8.md §P1 rows "(8.3) Preview/download + expiry→refresh" (R-806) and
 *  "(8.3) Metadata-first / storage-second ordering + no raw bucket/path in UI" (R-810); story 8.3
 *  Task 3 + Task 5.2; tests/e2e/files/entity-file-panel.e2e.spec.ts (the 8.2 panel E2E this sits
 *  beside, same signIn/waitForHydrated + fixture contract); epics.md 8.3 AC1/AC2/AC3]
 */
import type { Page, Locator } from "@playwright/test";
import { test, expect } from "../dashboard/guarded-test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { adminInsertFile, adminInsertFileLink, adminUploadStorageObject, adminRemoveStorageObject } from "../../factories/tenants";
import { adminQuery, adminExec, closeAdminPool } from "../../factories/admin-sql";

interface CrmFixture {
  readonly tenantA: { readonly id: string };
  readonly adminA: { readonly email: string; readonly password: string };
  readonly crm: {
    readonly company: { readonly id: string; readonly displayName: string };
  };
}

test.afterAll(async () => { await closeAdminPool(); });

function fixture(): CrmFixture {
  return JSON.parse(readFileSync(path.join(process.cwd(), "tests", "e2e", ".auth", "fixture.json"), "utf8"));
}

async function waitForHydrated(locator: Locator): Promise<void> {
  await locator.waitFor({ state: "visible" });
  await locator.evaluate(
    (el) =>
      new Promise<void>((resolve) => {
        const ready = () => Object.keys(el).some((k) => k.startsWith("__react"));
        const tick = () => (ready() ? resolve() : requestAnimationFrame(tick));
        tick();
      }),
  );
}

async function signIn(page: Page, email: string, password: string): Promise<void> {
  await page.goto("/login");
  const submit = page.getByRole("button", { name: "Logga in" });
  await waitForHydrated(submit);
  await page.getByLabel("E-post").fill(email);
  await page.getByLabel("Lösenord").fill(password);
  await submit.click();
  await expect(page).toHaveURL(/\/dashboard/);
}

/** Navigate to the customer detail page whose EntityFilePanel (with the preview affordance) is under test. */
async function gotoCustomerPanel(page: Page): Promise<void> {
  await signIn(page, fixture().adminA.email, fixture().adminA.password);
  await page.goto(`/customers/${fixture().crm.company.id}`);
  await expect(page.getByTestId("entity-file-panel")).toBeVisible();
}

test.describe("Entity file preview/download UX (Story 8.3 E2E)", () => {
  test("[8.3-E2E-01][P1/AC1/R-810] NO raw object_path / bucket_id text ever appears in the panel DOM", async ({
    page,
  }) => {
    await gotoCustomerPanel(page);
    // The signed URL is the ONLY storage handle the client sees. The panel (list rows +
    // preview affordance) must NEVER render a raw storage path or bucket. This holds whether the
    // list is empty or populated. Assert no path/bucket segment leaks into the panel text/DOM.
    const panel = page.getByTestId("entity-file-panel");
    const panelText = (await panel.innerText()) + " " + (await panel.innerHTML());
    expect(panelText).not.toContain("object_path");
    expect(panelText).not.toContain("bucket_id");
    // The private bucket name must not surface as a client-visible storage path segment
    // (a signed URL may legitimately contain it in its href, but no raw "tenant-files/…{tenant}"
    // path field is rendered as panel content). No raw-path input control either.
    await expect(panel.getByTestId("file-object-path-input")).toHaveCount(0);
    await expect(panel.getByTestId("file-bucket-input")).toHaveCount(0);
  });

  test("[8.3-E2E-02][P1/AC1] clicking a listed file's preview mints a time-limited signed link", async ({
    page,
  }) => {
    // Precondition: at least one own-tenant file is listed (from the 8.2 upload path or a seed).
    // If the E2E fixture panel has no listed file yet, the dev should seed one for this test OR
    // mark it test.fixme rather than making it flaky — see the file header.
    await gotoCustomerPanel(page);

    const firstPreview = page.getByTestId("file-preview-button").first();
    // If no file is listed in this environment, there is no preview button to click — keep the
    // assertion honest (fail as "no listed file to preview" rather than a false green).
    await expect(firstPreview).toBeVisible();
    await waitForHydrated(firstPreview);
    await firstPreview.click();

    // On success a time-limited link appears (the signed-link element), opening in a new tab with
    // the safe rel. The signed-URL CONTENT is NOT asserted — only that the affordance appears.
    const link = page.getByTestId("file-preview-link").first();
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", /noopener/);
    await expect(link).toContainText("tidsbegränsad");
  });

  test("[8.3-E2E-03][P1/AC3/R-811] a denied/wrong-lifecycle preview surfaces a generic role=alert error with NO raw path", async ({
    page,
  }) => {
    const fx = fixture();
    const name = `denied-preview-${crypto.randomUUID()}.pdf`;
    const fileId = await adminInsertFile({ tenant_id: fx.tenantA.id, display_name: name, mime_type: "application/pdf", lifecycle_state: "linked" });
    let objectPath: string | undefined;
    try {
      await adminInsertFileLink({ tenant_id: fx.tenantA.id, file_id: fileId, owner_type: "customer", owner_id: fx.crm.company.id, purpose: "crm_document" });
      const [file] = await adminQuery<{ object_path: string }>("select object_path from public.files where id=$1", [fileId]);
      objectPath = file.object_path;
      await adminUploadStorageObject({ bucket: "tenant-files", objectPath, body: new TextEncoder().encode("denied-preview-bytes") });
      await gotoCustomerPanel(page);
      const row = page.getByTestId("file-panel-file-item").filter({ hasText: name });
      await expect(row).toHaveCount(1);
      const preview = row.getByTestId("file-preview-button");
      await waitForHydrated(preview);
      // This inherited panel uses generic File signing (Option A): archive the
      // selected file after listing to drive its actual lifecycle denial gate.
      await adminExec("update public.files set lifecycle_state='archived',archived_at=now() where id=$1", [fileId]);
      await preview.click();
      const previewError = row.getByTestId("file-preview-error");
      await expect(previewError).toBeVisible();
      await expect(previewError).toHaveAttribute("role", "alert");
      await expect(previewError).toHaveText("Filen kan inte kommas åt just nu.");
      await expect(row.getByTestId("file-preview-link")).toHaveCount(0);
      const errText = await previewError.innerText();
      const errDom = await previewError.innerHTML();
      expect(errText + errDom).not.toContain(objectPath);
      expect(errText + errDom).not.toContain("tenant-files");
      expect(errText).not.toContain("object_path");
      expect(errText).not.toContain("bucket_id");
      // Generic — no "finns inte" / "hittades inte" existence leak (R-809).
      expect(errText.toLowerCase()).not.toContain("finns inte");
      expect(errText.toLowerCase()).not.toContain("hittades inte");
    } finally {
      if (objectPath) await adminRemoveStorageObject({ bucket: "tenant-files", objectPath });
      await adminExec("delete from public.file_links where file_id=$1", [fileId]);
      await adminExec("delete from public.files where id=$1", [fileId]);
    }
  });

  test("[8.3-E2E-04][P1/AC2/R-806] an expired link offers a re-open control that re-authorizes (never reuses the stale URL)", async ({
    page,
  }) => {
    await gotoCustomerPanel(page);
    await page.clock.install({ time: new Date() });
    const row = page.getByTestId("file-panel-file-item").first();
    const preview = row.getByTestId("file-preview-button");
    await waitForHydrated(preview);
    await preview.click();
    const link = row.getByTestId("file-preview-link");
    await expect(link).toBeVisible();
    const firstHref = await link.getAttribute("href");
    expect(firstHref).toMatch(/^https?:\/\//);
    const firstIssuanceObservedAt = Date.now();
    // Drive only browser expiry; signing and refresh remain real server actions.
    await page.clock.fastForward(86_401_000);
    await expect(row.getByTestId("file-preview-expired")).toContainText("Länken har gått ut");
    await expect(link).toHaveCount(0);
    const reopen = row.getByTestId("file-preview-reopen");
    await expect(reopen).toBeVisible();
    // Cross an actual server issuance second so the new expiry schedules its timer.
    await expect.poll(() => Date.now()).toBeGreaterThan(firstIssuanceObservedAt + 1_100);
    // Restore the browser clock to real issuance time before re-authorizing.
    // Both issuance calls remain real; no signer response or expiry is substituted.
    await page.clock.setFixedTime(new Date());
    const refreshed = page.waitForResponse(response =>
      new URL(response.url()).pathname === `/customers/${fixture().crm.company.id}`
      && response.request().method() === "POST"
      && !!response.request().headers()["next-action"]);
    await reopen.click();
    expect((await refreshed).ok()).toBe(true);
    // The new result must become usable without advancing the browser clock again.
    // Fresh full authorization issues a usable link; stale URLs stayed hidden.
    await expect(link).toBeVisible();
    await expect(row.getByTestId("file-preview-expired")).toHaveCount(0);
    await expect(reopen).toHaveCount(0);
    await expect(row.getByTestId("file-preview-error")).toHaveCount(0);
    const refreshedHref = await row.getByTestId("file-preview-link").getAttribute("href");
    expect(refreshedHref).toMatch(/^https?:\/\//);
    expect(refreshedHref).not.toBe(firstHref);
    expect((await page.request.get(refreshedHref!)).ok()).toBe(true);
  });
});


// One direct Jobb/Filer archive journey. Existing #306 cases above remain unchanged.
// This ordinary local-CI fixture is not strict all-store retirement or hosted proof.
test.describe("Direct job file archive (Story 8.4)", () => {
  test.describe.configure({ retries: 0 });
  test.use({ trace: "off", screenshot: "off", video: "off" });

  test("[8.4-E2E-JOB-ARCHIVE] keyboard archive persists without deleting the file, link or object", async ({ page }) => {
    let stage = "fixture-validation";
    let failed = false;
    let cleanupFailed = false;
    let setupAttempted = false;
    let storageAttempted = false;
    let tenantId = "";
    let actorId = "";
    let jobId = "";
    let linkId = "";
    const fileId = crypto.randomUUID();
    const name = `job-archive-${crypto.randomUUID()}.txt`;
    const body = new TextEncoder().encode("Synthetic direct job archive fixture.");
    let objectPath = "";
    let archivePosts = 0;
    const onRequest = (request: import("@playwright/test").Request) => {
      if (request.method() === "POST" && request.headers()["next-action"]
        && new URL(request.url()).pathname === `/jobs/${jobId}`) archivePosts++;
    };
    const requireControl = (condition: boolean): void => {
      if (!condition) throw new Error("Direct job archive control failed");
    };
    const record = (value: unknown): Record<string, unknown> | null =>
      value !== null && typeof value === "object" && !Array.isArray(value)
        ? value as Record<string, unknown> : null;
    const uuid = (value: unknown): value is string => typeof value === "string"
      && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
    async function openFiles(): Promise<Locator> {
      const views = page.getByRole("tablist", { name: "Jobbets vyer", exact: true });
      await waitForHydrated(views);
      const files = views.getByRole("tab", { name: "Filer", exact: true });
      if (!await files.isVisible()) {
        const more = views.getByRole("button", { name: "Mer", exact: true });
        await waitForHydrated(more); await more.click();
      }
      await waitForHydrated(files);
      if (await files.getAttribute("aria-selected") !== "true") await files.click();
      await expect(files).toHaveAttribute("aria-selected", "true");
      const panel = page.locator("#job-panel-files").getByTestId("entity-file-panel");
      await expect(panel).toBeVisible();
      return panel;
    }
    try {
      // Validate the existing file without echoing credentials, identifiers or raw data.
      const fx = record(fixture());
      const tenant = record(fx?.tenantA), otherTenant = record(fx?.tenantB);
      const actor = record(fx?.adminA), accepted = record(fx?.acceptedJob);
      requireControl(uuid(tenant?.id) && uuid(otherTenant?.id) && tenant?.id !== otherTenant?.id
        && uuid(actor?.id) && uuid(accepted?.jobId)
        && typeof actor?.email === "string" && actor.email.length > 0
        && typeof actor.password === "string" && actor.password.length > 0);
      tenantId = tenant!.id as string; actorId = actor!.id as string; jobId = accepted!.jobId as string;
      objectPath = `${tenantId}/${fileId}/${name}`;
      stage = "owned-fixture-preflight";
      const [preflight] = await adminQuery<{ job_ok: boolean; actor_ok: boolean; target_unused: boolean }>(
        `select exists(select 1 from public.jobs where id=$1 and tenant_id=$2 and archived_at is null) as job_ok,
          exists(select 1 from public.tenant_memberships m join auth.users u on u.id=m.user_id
            where m.tenant_id=$2 and m.user_id=$3 and m.status='active' and m.role='tenant_admin'
              and lower(u.email)=lower($4)) as actor_ok,
          not exists(select 1 from public.files where id=$5)
            and not exists(select 1 from storage.objects where bucket_id='tenant-files' and name=$6) as target_unused`,
        [jobId, tenantId, actorId, actor!.email, fileId, objectPath],
      );
      requireControl(preflight?.job_ok === true && preflight.actor_ok === true && preflight.target_unused === true);
      // Known ID/path and finally coverage precede the first setup effect, including lost replies.
      setupAttempted = true;
      stage = "file-seed";
      const seededId = await adminInsertFile({ id: fileId, tenant_id: tenantId, display_name: name,
        object_path: objectPath, mime_type: "text/plain", size_bytes: body.byteLength,
        uploaded_by: actorId, lifecycle_state: "linked" });
      requireControl(seededId === fileId);
      stage = "link-seed";
      linkId = await adminInsertFileLink({ tenant_id: tenantId, file_id: fileId,
        owner_type: "job", owner_id: jobId, purpose: "job_evidence" });
      requireControl(uuid(linkId));
      stage = "object-seed";
      storageAttempted = true;
      await adminUploadStorageObject({ bucket: "tenant-files", objectPath, body });
      stage = "pre-archive-state";
      const [initial] = await adminQuery<{ linked: boolean; object_present: boolean; audit_absent: boolean }>(
        `select exists(select 1 from public.file_links where id=$1 and tenant_id=$2 and file_id=$3
            and owner_type='job' and owner_id=$4 and purpose='job_evidence'
            and not is_locked and locked_at is null and archived_at is null) as linked,
          exists(select 1 from storage.objects where bucket_id='tenant-files' and name=$5) as object_present,
          not exists(select 1 from public.audit_events where target_type='file' and target_id=$3
            and event_type='file.archived') as audit_absent`,
        [linkId, tenantId, fileId, jobId, objectPath],
      );
      requireControl(initial?.linked === true && initial.object_present === true && initial.audit_absent === true);
      stage = "normal-sign-in";
      await signIn(page, actor!.email as string, actor!.password as string);
      await page.goto(`/jobs/${jobId}`);
      const panel = await openFiles();
      stage = "real-row-controls";
      const row = panel.locator('[data-testid^="file-panel-file-item"]').filter({ hasText: name });
      await expect(row).toHaveCount(1);
      const archive = row.getByRole("button", { name: "Arkivera fil", exact: true });
      const form = row.locator("form").filter({ has: page.getByRole("button", { name: "Arkivera fil", exact: true }) });
      await expect(form).toHaveCount(1);
      requireControl(await form.locator('input[name="file_id"]').inputValue() === fileId
        && await form.locator('input[name="owner_type"]').inputValue() === "job"
        && await form.locator('input[name="owner_id"]').inputValue() === jobId);
      requireControl(await form.locator('[name="revalidate_path"],[name="object_path"],[name="bucket_id"]').count() === 0);
      await expect(row.locator('[data-testid^="delete-file"]')).toHaveCount(0);
      await waitForHydrated(archive); await expect(archive).toBeEnabled();
      stage = "single-keyboard-archive";
      page.on("request", onRequest);
      await archive.focus(); await archive.press("Enter");
      stage = "archive-persistence";
      await expect.poll(async () => {
        const [result] = await adminQuery<{ file_ok: boolean; link_ok: boolean; object_present: boolean; audit_ok: boolean }>(
          `select exists(select 1 from public.files where id=$1 and tenant_id=$2 and bucket_id='tenant-files'
              and object_path=$3 and display_name=$4 and uploaded_by=$5 and lifecycle_state='archived'
              and archived_at is not null) as file_ok,
            (select count(*)=1 from public.file_links where file_id=$1) and exists(
              select 1 from public.file_links where id=$6 and file_id=$1 and tenant_id=$2
                and owner_type='job' and owner_id=$7 and purpose='job_evidence'
                and not is_locked and locked_at is null and archived_at is null) as link_ok,
            exists(select 1 from storage.objects where bucket_id='tenant-files' and name=$3) as object_present,
            (select count(*)=1 and bool_and(tenant_id=$2 and actor_user_id=$5 and command='file.archive'
                and target_type='file' and jsonb_typeof(metadata)='object'
                and not metadata ? 'reason' and (not metadata ? 'targetId' or metadata->>'targetId'=$1::text)
                and not exists(select 1 from jsonb_object_keys(metadata) as keys(key) where key not in ('targetId','reason')))
              from public.audit_events where target_id=$1 and event_type='file.archived') as audit_ok`,
          [fileId, tenantId, objectPath, name, actorId, linkId, jobId],
        );
        return result?.file_ok === true && result.link_ok === true && result.object_present === true && result.audit_ok === true;
      }, { timeout: 20_000, message: "Direct job archive persistence controls" }).toBe(true);
      requireControl(archivePosts === 1);
      stage = "revalidated-row-and-reload";
      await expect(row).toHaveCount(0);
      await expect(panel.getByTestId("file-panel-existing-list")).toBeVisible();
      await expect(panel.getByTestId("file-panel-list-error")).toHaveCount(0);
      await page.reload();
      const restoredPanel = await openFiles();
      await expect(restoredPanel.locator('[data-testid^="file-panel-file-item"]').filter({ hasText: name })).toHaveCount(0);
      await expect(restoredPanel.getByTestId("file-panel-existing-list")).toBeVisible();
      await expect(restoredPanel.getByTestId("file-panel-list-error")).toHaveCount(0);
      const [audit] = await adminQuery<{ n: string }>(
        "select count(*)::text as n from public.audit_events where target_id=$1 and event_type='file.archived'", [fileId],
      );
      requireControl(audit?.n === "1" && archivePosts === 1);
    } catch {
      // Errors from factories/Playwright may contain paths or credentials. Never forward them.
      failed = true;
    } finally {
      page.off("request", onRequest);
      if (setupAttempted) {
        let owned = false;
        try {
          const [ownership] = await adminQuery<{ safe: boolean }>(
            `select not exists(select 1 from public.files where id=$1 and
                (tenant_id<>$2 or bucket_id<>'tenant-files' or object_path<>$3 or display_name<>$4
                  or uploaded_by is distinct from $5::uuid or artifact_kind is not null))
              and not exists(select 1 from public.file_links where file_id=$1 and
                (tenant_id<>$2 or owner_type<>'job' or owner_id<>$6 or purpose<>'job_evidence' or is_locked)) as safe`,
            [fileId, tenantId, objectPath, name, actorId, jobId],
          );
          owned = ownership?.safe === true;
        } catch { cleanupFailed = true; }
        if (!owned) cleanupFailed = true;
        else {
          if (storageAttempted) {
            try { await adminRemoveStorageObject({ bucket: "tenant-files", objectPath }); }
            catch { cleanupFailed = true; }
          }
          let linksCleared = false;
          try {
            await adminExec("delete from public.file_links where tenant_id=$1 and file_id=$2 and owner_type='job' and owner_id=$3 and purpose='job_evidence' and not is_locked", [tenantId, fileId, jobId]);
            const [links] = await adminQuery<{ n: string }>("select count(*)::text as n from public.file_links where file_id=$1", [fileId]);
            linksCleared = links?.n === "0";
            if (!linksCleared) cleanupFailed = true;
          } catch { cleanupFailed = true; }
          if (linksCleared) {
            try {
              await adminExec("delete from public.files where id=$1 and tenant_id=$2 and bucket_id='tenant-files' and object_path=$3 and uploaded_by=$4 and artifact_kind is null", [fileId, tenantId, objectPath, actorId]);
            } catch { cleanupFailed = true; }
          }
          try {
            const [residue] = await adminQuery<{ clear: boolean }>(
              `select not exists(select 1 from public.files where id=$1)
                and not exists(select 1 from public.file_links where file_id=$1)
                and not exists(select 1 from storage.objects where bucket_id='tenant-files' and name=$2) as clear`,
              [fileId, objectPath],
            );
            if (residue?.clear !== true) cleanupFailed = true;
          } catch { cleanupFailed = true; }
        }
      }
    }
    // Audit history belongs to unchanged ordinary global teardown, not this case's cleanup.
    if (failed || cleanupFailed) {
      throw new Error(`Direct job archive: ${stage}; scenario=${failed ? "failed" : "passed"}; cleanup=${cleanupFailed ? "unverified" : "clear"}`);
    }
  });
});
