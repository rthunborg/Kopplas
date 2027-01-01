/**
 * Server-side pricing reads for the UI (Story 3.4, Task 4.1) — the RLS-scoped read path
 * the `/settings/pricing` page calls. SERVER-ONLY (no `"use server"` action surface):
 * plain async functions invoked from the server component. Mirrors
 * `src/features/settings/read.ts`.
 *
 * EVERY read runs on the per-request, cookie-bound RLS client (anon key — NEVER a
 * service-role key). RLS scopes every row to the caller's tenant with NO tenant id
 * passed (architecture §6); a cross-tenant id simply returns zero rows. NO direct write,
 * NO service-role client — reads only here; all writes go through the 3.4 envelope
 * commands (`src/features/pricing/actions.ts`).
 *
 * A tenant with NO pricing rows yet reads as an EMPTY list — the page renders the empty
 * editors (the first save INSERTs a row via the upsert command).
 *
 * Money is read as INTEGER ÖRE and converted to a kronor display string at the boundary
 * (the stored value is never a float). Only ACTIVE rows are listed (archived rows are
 * hidden from the editor; the row still exists in the DB — soft archive).
 */
import { createSupabaseServerClient } from "@/server/db/supabase-server-client";
const GENERIC_READ_ERROR = "Ett tillfälligt fel inträffade. Försök igen om en stund.";

/** Collect one bounded catalogue without publishing a capped or failed prefix.
 * These separate count-checked reads do not promise an atomic snapshot. */
async function readCatalogueRows<T extends { readonly id: string }>(
    load: (from: number | null) => PromiseLike<{ data: unknown; error: unknown; count: number | null }>,
): Promise<T[] | null> {
    const pageSize = 500;
    const maxRows = 100_000;
    const addIds = (data: readonly unknown[], seen: Set<string>): boolean => {
        for (const row of data) {
            if (typeof row !== "object" || row === null || !("id" in row)
                || typeof row.id !== "string" || row.id.trim().length === 0 || seen.has(row.id)) return false;
            seen.add(row.id);
        }
        return true;
    };
    const initial = await load(null);
    if (initial.error || !Array.isArray(initial.data) || typeof initial.count !== "number"
        || !Number.isSafeInteger(initial.count) || initial.count < 0 || initial.count > maxRows
        || initial.data.length > initial.count) return null;
    const count = initial.count;
    const initialIds = new Set<string>();
    if (!addIds(initial.data, initialIds)) return null;
    if (initial.data.length === count) return initial.data as T[];
    if (initial.data.length === 0) return null;

    const rows: T[] = [];
    const seen = new Set<string>();
    for (let from = 0; from < count; from += pageSize) {
        const page = await load(from);
        if (page.error || !Array.isArray(page.data) || page.count !== count
            || page.data.length !== Math.min(pageSize, count - from)
            || !addIds(page.data, seen)) return null;
        rows.push(...(page.data as T[]));
    }
    if (rows.length !== count || [...initialIds].some(id => !seen.has(id))) return null;
    return rows;
}
/** A work_roles row as the UI needs it (money in INTEGER ÖRE). */
export interface WorkRoleRow {
    readonly id: string;
    readonly display_name: string;
    readonly cost_rate_ore: number;
    readonly sell_rate_ore: number;
    readonly is_active: boolean;
}
const WORK_ROLE_COLUMNS = "id, write_revision, display_name, cost_rate_ore, sell_rate_ore, is_active";
export interface RevisionedWorkRoleRow extends WorkRoleRow {
    readonly write_revision: string;
}
export interface WorkRolesReadResult {
    readonly workRoles: readonly RevisionedWorkRoleRow[];
    readonly error: string | null;
}
/**
 * Read the tenant's ACTIVE work roles (MANY rows per tenant; RLS-scoped, ordered by
 * name). Returns an empty list when the tenant has none yet. A query error returns the
 * generic FAILED message (never a leaked stack/SQL).
 */
export async function readWorkRoles(): Promise<WorkRolesReadResult> {
    try {
        const client = await createSupabaseServerClient();
        const workRoles = await readCatalogueRows<RevisionedWorkRoleRow>(from => {
            const query = client
                .from("work_roles")
                .select(WORK_ROLE_COLUMNS, { count: "exact" })
                .eq("is_active", true)
                .order("display_name", { ascending: true })
                .order("id", { ascending: true });
            return from === null ? query : query.range(from, from + 499);
        });
        if (workRoles === null)
            return { workRoles: [], error: GENERIC_READ_ERROR };
        return { workRoles, error: null };
    }
    catch {
        return { workRoles: [], error: GENERIC_READ_ERROR };
    }
}
/**
 * Read the tenant's ARCHIVED work roles (is_active = false) — the rows hidden from the active
 * list, surfaced behind the "Visa arkiverade" affordance so an admin can REACTIVATE them
 * (Story 3.4 AC2). Same RLS-scoped read as `readWorkRoles`, only the lifecycle filter differs;
 * archive is therefore a reversible door, not a one-way trap.
 */
export async function readArchivedWorkRoles(): Promise<WorkRolesReadResult> {
    try {
        const client = await createSupabaseServerClient();
        const workRoles = await readCatalogueRows<RevisionedWorkRoleRow>(from => {
            const query = client
                .from("work_roles")
                .select(WORK_ROLE_COLUMNS, { count: "exact" })
                .eq("is_active", false)
                .order("display_name", { ascending: true })
                .order("id", { ascending: true });
            return from === null ? query : query.range(from, from + 499);
        });
        if (workRoles === null)
            return { workRoles: [], error: GENERIC_READ_ERROR };
        return { workRoles, error: null };
    }
    catch {
        return { workRoles: [], error: GENERIC_READ_ERROR };
    }
}
/** An articles row as the UI needs it (money in INTEGER ÖRE). */
export interface ArticleRow {
    readonly id: string;
    readonly name: string;
    readonly sku: string | null;
    readonly unit: string | null;
    readonly unit_price_ore: number;
    readonly is_active: boolean;
}
const ARTICLE_COLUMNS = "id, write_revision, name, sku, unit, unit_price_ore, is_active";
export interface RevisionedArticleRow extends ArticleRow {
    readonly write_revision: string;
}
export interface ArticlesReadResult {
    readonly articles: readonly RevisionedArticleRow[];
    readonly error: string | null;
}
/**
 * Read the tenant's ACTIVE articles (MANY rows per tenant; RLS-scoped, ordered by name).
 * Returns an empty list when the tenant has none yet. A query error returns the generic
 * FAILED message.
 */
export async function readArticles(): Promise<ArticlesReadResult> {
    try {
        const client = await createSupabaseServerClient();
        const articles = await readCatalogueRows<RevisionedArticleRow>(from => {
            const query = client
                .from("articles")
                .select(ARTICLE_COLUMNS, { count: "exact" })
                .eq("is_active", true)
                .order("name", { ascending: true })
                .order("id", { ascending: true });
            return from === null ? query : query.range(from, from + 499);
        });
        if (articles === null)
            return { articles: [], error: GENERIC_READ_ERROR };
        return { articles, error: null };
    }
    catch {
        return { articles: [], error: GENERIC_READ_ERROR };
    }
}
/**
 * Read the tenant's ARCHIVED articles (is_active = false) — the rows hidden from the active
 * list, surfaced behind the "Visa arkiverade" affordance so an admin can REACTIVATE them
 * (Story 3.4 AC3). Same RLS-scoped read as `readArticles`, only the lifecycle filter differs.
 */
export async function readArchivedArticles(): Promise<ArticlesReadResult> {
    try {
        const client = await createSupabaseServerClient();
        const articles = await readCatalogueRows<RevisionedArticleRow>(from => {
            const query = client
                .from("articles")
                .select(ARTICLE_COLUMNS, { count: "exact" })
                .eq("is_active", false)
                .order("name", { ascending: true })
                .order("id", { ascending: true });
            return from === null ? query : query.range(from, from + 499);
        });
        if (articles === null)
            return { articles: [], error: GENERIC_READ_ERROR };
        return { articles, error: null };
    }
    catch {
        return { articles: [], error: GENERIC_READ_ERROR };
    }
}
