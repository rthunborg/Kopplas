/** Story 15.5 actual command/JWT/SQL/HTTP adapters. No resource launches.
 * Test observation shapes below normalize real results, never produce expected
 * outcomes. Dedicated ephemeral key and actual Next host are supplied by the
 * separately owned isolated CI runtime. Required missing infrastructure fails.
 */
import { randomUUID } from "node:crypto";
import { AsyncLocalStorage } from "node:async_hooks";
import { readFile } from "node:fs/promises";
import { expect as vitestExpect } from "vitest";
import { adminQuery, adminSession, adminRetiredSession, AdminRetiredSessionError } from "../factories/admin-sql";
import { seedRoleAwarePhaseAUsers, makeAuthedServerClient, makeAnonServerClient, deleteAuthUser, createRoleAwarePhaseAFixture, cleanupRoleAwarePhaseAFixture, type FixtureUser, type TestServerClient } from "../factories/tenants";
import { bookingCommand, bookingInput, type BookingFixture } from "./bookings-atdd";
import { realSeriesInput, reviewRealSeries } from "./booking-series-atdd";
import { createBookingSeries } from "@/server/commands/bookings/create-booking-series";
import { updateBookingSeries } from "@/server/commands/bookings/update-booking-series";
import { runCommand } from "@/server/commands/envelope";
import { manageCalendarFeed } from "@/server/commands/calendar-feed/manage-calendar-feed";
import { captureCalendarFeedTrace, type CalendarFeedTraceEvent } from "@/server/commands/calendar-feed/calendar-feed-db";
import { readCalendarFeedStatus } from "@/server/read-models/calendar-feed";
import { publicCalendarFeed } from "@/server/calendar-feed/public-feed";
import { feedKeyFromEnv, issueCalendarFeedToken, hashFeedToken, FEED_SCHEMA, FETCH_DOMAIN, MANAGE_DOMAIN, signFeedProof } from "@/server/calendar-feed/attestation";
import { hashFeedIp } from "@/server/calendar-feed/trusted-ip";

/**
 * A failing ordinary matcher prints actual/expected values. These tests inspect
 * capabilities and hashes, so matcher errors are replaced by fixed text without
 * a cause. Never use expect.soft, snapshots, console output or raw adapter errors.
 * P5 adapters must similarly sanitize HTTP/RPC/SQL transport errors at source.
 */
function redactMatchers<T extends object>(assertion: T): T {
  return new Proxy(assertion, { get(target, key, receiver) {
    const value: unknown = Reflect.get(target, key, receiver);
    if (key === "not" && value && typeof value === "object") return redactMatchers(value);
    if (typeof value !== "function") return value;
    return (...args: unknown[]) => {
      try { return Reflect.apply(value, target, args); }
      catch { throw calendarFixtureOrigin("scenario-assertion"); }
    };
  } });
}
export const expectCalendar: typeof vitestExpect = new Proxy(vitestExpect, {
  apply(target, thisArg, args) {
    return redactMatchers(Reflect.apply(target, thisArg, args));
  },
});

export type SubjectName = "own" | "peer" | "admin" | "planner" | "mixed" | "seller" |
  "economy" | "foreign" | "invited" | "disabled" | "platformOnly" | "noProfile";
export type Subject = { tenantId: string; userId: string; membershipId: string; profileId: string | null };
export type LifecycleIntent = {
  action: "create" | "rotate" | "revoke"; expectedRevision: number; attemptId: string; correlationId: string;
};
export function lifecycle(action: LifecycleIntent["action"], expectedRevision: number): LifecycleIntent {
  return { action, expectedRevision, attemptId: randomUUID(), correlationId: randomUUID() };
}
export type ManagementObservation = {
  outcome: "committed" | "replayed" | "conflict" | "denied" | "unavailable";
  issuedUrl: string | null; revision: number | null;
};
export type StatusObservation = {
  active: boolean; revision: number; lastUsedAt: string | null; usageCount: number;
  attemptOutcome: "committed" | "not-found" | null; publicDto: Record<string, unknown>;
};
export type BookingSeed = {
  id: string; subject: SubjectName; additionalAssignees: SubjectName[];
  startsAt: string; endsAt: string; updatedAt: string; allDay: boolean;
  status: "planned" | "cancelled"; description: string;
  workRoleLabel: string | null; jobLabel: string | null; customerLabel: string | null;
  facilityAddress: string | null;
};
export function bookingSeed(patch: Partial<BookingSeed> = {}): BookingSeed {
  return { id: randomUUID(), subject: "own", additionalAssignees: [],
    startsAt: "2026-10-21T06:00:00Z", endsAt: "2026-10-21T14:00:00Z",
    updatedAt: "2026-10-20T12:00:00Z", allDay: false, status: "planned",
    description: "PRIVATE-NOTE: ring Anna på 0700001122", workRoleLabel: "Installation",
    jobLabel: "Belysning verkstad", customerLabel: "Testkund Väster AB",
    facilityAddress: "Testgatan 15, Uppsala", ...patch };
}
export type TokenRow = {
  id: string; tenantId: string; membershipId: string; hash: string;
  revokedAt: string | null; createdAt: string; lastUsedAt: string | null;
  usageCount: number; revision: number; attemptId: string;
};
export type AuditRow = { action: string; actorId: string; tenantId: string; attemptId: string; metadata: unknown };
export type PhysicalState = {
  tokens: TokenRow[]; audits: AuditRow[]; persistedRows: unknown[];
  /** Actual row-scoped bookings/series/exceptions/conflicts/resolutions/reports/jobs readbacks. */
  schedulingIntegrity: Record<string, unknown[]>;
};
export type FeedResponse = { status: number; headers: Record<string, string>; body: string };
export type ParsedEvent = {
  uid: string; start: string; end: string; summary: string; location: string | null;
  properties: Record<string, string[]>;
};
export type ProofAttack = "missing" | "wrong-key" | "wrong-domain" | "expired" | "future" |
  "over-60-seconds" | "tampered-token-hash" | "tampered-ip-hash" | "tampered-request-id" |
  "tampered-actor" | "tampered-tenant" | "tampered-membership" | "tampered-action" |
  "tampered-revision" | "tampered-attempt" | "weak-chosen-new-hash" | "changed-new-hash";
export type RpcObservation = { denied: boolean; rows: unknown[]; sanitizedResult: unknown };
export type AuthorityPatch = {
  primary?: "tenant_admin" | "projektledare" | "montor" | "saljare" | "ekonomi";
  additional?: string[]; status?: "active" | "invited" | "disabled";
  membershipPresent?: boolean; tenantPresent?: boolean; profileArchived?: boolean;
};
export type AclFacts = {
  tables: Array<{ name: string; rlsEnabled: boolean; anonSelect: boolean; authenticatedDml: boolean;
    anonDml: boolean; publicInheritedDml: boolean; authenticatedSensitiveColumns: boolean }>;
  functions: Array<{ purpose: "fetch" | "manage" | "status" | "abuse"; owner: string; securityDefiner: boolean; emptySearchPath: boolean;
    volatility: string; rawAclExact: boolean; ownerExecute: boolean; serviceRoleExecute: boolean; anonExecute: boolean; authenticatedExecute: boolean; publicExecute: boolean }>;
  owner: { name: string; login: boolean; inherit: boolean; superuser: boolean; bypassRls: boolean; publicSchemaCreate: boolean;
    assumableByJwtRoles: boolean; unrelatedTableRead: boolean; generalVaultRead: boolean;
    effectiveReadOutsideAllowedColumns: boolean; filteredHelperOnly: boolean };
  helpers: Array<{ purpose: "canonical" | "verifier" | "filtered-secret" | "actor" | "subject" | "clock"; volatility: string; rawAclExact: boolean; ownerExecute: boolean; serviceRoleExecute: boolean; owner: string; securityDefiner: boolean; emptySearchPath: boolean; sqlStable: boolean; preparsed: boolean; canonicalUidDependency: boolean; jwtExecute: boolean; publicExecute: boolean; feedOwnerExecute: boolean;
    otherRoleInheritedExecute: boolean; exactConfiguredKeyFilter: boolean }>;
  ipColumns: string[];
};
export type CalendarFixture = {
  subjects: Record<SubjectName, Subject>;
  /** Unique fixture-owned canonical IPv6 address; never the global unknown bucket. */
  isolatedTrustedIp: string;
  /** Invokes real request-bound server action/command, not a hand-built signed oracle. */
  manage(subject: SubjectName, intent: LifecycleIntent): Promise<ManagementObservation>;
  status(subject: SubjectName, attemptId?: string): Promise<StatusObservation>;
  /** Bypasses envelope via actual ordinary JWT RPC; overrides are attack input. */
  rawManage(subject: SubjectName | "anon", intent: LifecycleIntent,
    overrides?: Partial<Subject>, attack?: ProofAttack): Promise<RpcObservation>;
  rawFetch(url: string, attack: ProofAttack | "valid" | "replay",
    options?: { callerWindow?: number; callerLimit?: number; changedIpHash?: string }): Promise<RpcObservation>;
  seedBookings(rows: BookingSeed[]): Promise<void>;
  /** Real existing 15.2 commands/materialization; returns seeded surviving IDs, never expected output. */
  seedSeries(subject: SubjectName): Promise<{ unchangedId: string; movedExceptionId: string; cancelledId: string;
    splitSurvivingId: string; newOccurrenceIds: string[] }>;
  changeSeries(kind: "edit" | "exception" | "cancel" | "split", id: string): Promise<void>;
  setBooking(id: string, patch: Partial<BookingSeed>): Promise<void>;
  editProjectedSource(id: string, source: "work_roles" | "jobs" | "customers" | "facilities", label: string, updatedAt: string): Promise<void>;
  setAssignments(id: string, subjects: SubjectName[]): Promise<void>;
  setAuthority(subject: SubjectName, patch: AuthorityPatch): Promise<void>;
  setProvisioningState(subject: SubjectName, state: string | null): Promise<void>;
  replaceMembership(subject: SubjectName): Promise<void>;
  /** Real HTTP, redirect following and automatic retries disabled; never accepts trusted-IP input. */
  http(url: string, options?: { headers?: Record<string, string>; query?: Record<string, string> }): Promise<FeedResponse>;
  /** Real server orchestrator+SQL with private trusted-IP dependency seam; NOT an HTTP header. */
  trustedFetch(url: string, canonicalIp: string): Promise<FeedResponse>;
  physical(): Promise<PhysicalState>;
  readAbuse(subject: SubjectName, query?: Record<string, string>): Promise<{ denied: boolean; rows: Record<string, unknown>[] }>;
  directTable(subject: SubjectName | "anon", table: "calendar_feed_tokens" | "calendar_feed_ip_windows",
    operation: "select" | "insert" | "update" | "delete", options?: Record<string, unknown>): Promise<RpcObservation>;
  /** Read-only pg_catalog/has_*_privilege inspection, INCLUDING inherited PUBLIC/role ACLs. */
  acl(): Promise<AclFacts>;
  /** Actual captured server log/error/audit telemetry only; never print sensitive test values. */
  telemetry(): Promise<string>;
  /** In-memory TEST-only values for negative leak assertions; never logs/returns them to product. */
  sensitiveTestValues(): Promise<string[]>;
  /** Seed real existing booking/series/resolver/report/job records and return physical baseline. */
  seedSchedulingRegressionState(): Promise<Record<string, unknown[]>>;
};
export type SerialControls = {
  /** Unique allocated TEST key only; restore exact owned state, never borrowed key material. */
  withKeyState<T>(state: "missing" | "wrong-runtime-key" | "wrong-vault-key" | "unrelated-vault-key-only",
    run: () => Promise<T>): Promise<T>;
  /** DB-clock fixture, not caller-signed windows/limits. Binding must prove real SQL time source. */
  withDatabaseTime<T>(iso: string, run: () => Promise<T>): Promise<T>;
  counters(url: string, canonicalIp: string | null): Promise<{ token: number; ip: number; windowStart: string;
    databaseNow: string; spikeCount: number; storedIpIsKeyedHash: boolean }>;
  /** One SQL snapshot of both actual counter axes, their buckets and the verified DB clock. */
  counterSnapshot(url: string, canonicalIp: string | null): Promise<{
    token: { count: number; windowStart: string | null }; ip: { count: number; windowStart: string | null };
    databaseNow: string }>;
  withFault<T>(scope: { tenantId: string; attemptId: string; correlationId: string;
    stage: "create-audit" | "rotate-audit" | "revoke-audit" | "projection-after-first-page" | "projection-query-canceled" | "counter-write" },
    run: () => Promise<T>): Promise<{ result: T; stageObserved: boolean; sqlstate: string; ownedObjectsRemaining: number }>;
  loseCommittedResponse(subject: SubjectName, intent: LifecycleIntent): Promise<void>;
  barrier(scope: { tenantId: string; membershipId: string; attemptId: string;
    stage: "fetch-authority-admitted" | "revoke-before-commit" | "rotate-before-commit" |
      "management-before-authority" | "fetch-before-authority" }): Promise<{
    waitUntilEntered(timeoutMs: number): Promise<void>; release(): Promise<void>; assertOwnedObjectsAbsent(): Promise<void>;
  }>;
  /** One shared conservative unknown-IP bucket, confined to these two serial files. */
  resetOwnedUnknownIpWindow(): Promise<void>;
  boundedInfrastructureCounts(): Promise<{ liveWindows: number; expiredWindows: number; documentedBound: number }>;
};
export type Lane = "row-isolated" | "serial-commands" | "serial-public";
export type FixtureByLane<L extends Lane> = CalendarFixture &
  (L extends "row-isolated" ? Record<never, never> : { serial: SerialControls });

// Pure fixture diagnostics: no DB/client imports or native error text are read.
import { types as calendarNativeTypes } from "node:util";
export const calendarInt009MetaKey="calendarInt009SetupV1";
export function createCalendarInt009Capture(readMeta?:()=>unknown) {
  const publications=["UNREACHED","STATE_PRECHECK","CANONICAL_SOURCE","CAPTURE","BODY_BUILD","REPLACE","STATE_PUBLISH","UNKNOWN"];
  const operations=["UNREACHED","BEGIN","TIMEOUTS","PRE_CATALOG","CREATE_GRANT","SET_ROLE","VERIFY_ROLE","DEFINITION","REPLACE_DDL","RESET_ROLE","CREATE_REVOKE","POST_CATALOG","COMMIT_ATTEMPT","WRAPPER_OUTCOME_UNKNOWN","ROLLBACK","REQUALIFY","HOLDER_RELEASE","SETUP_CLEANUP","UNKNOWN"];
  const guards=["UNKNOWN","STATE","ROW_COUNT","ROW_ENTRY","ROW_FIELDS","ROW_QUALIFICATION","METADATA_SHAPE","MISSING_METADATA","DEFAULT_LANGUAGE","OID_METADATA","SCHEMA_AUTHORITY","ROLE_SWITCH","OMITTED"];
  const fields=["proname","prokind","proretset","provariadic","proallargtypes","proargmodes","pronargs","proargtypes","proargnames","prorettype","pronargdefaults","prosecdef","provolatile","proconfig","proisstrict","proleakproof","proparallel","prosupport","procost","prorows","protrftypes","prosqlbody"];
  type RecordValue=Readonly<{kind:string;publication:string;operation:string;guard:string;nativeClass:string;sqlstate:string}>;
  let publication="UNREACHED",operation="UNREACHED",closed=false,published=false,primary:RecordValue|undefined;
  const cleanup:RecordValue[]=[];
  const native=(error:unknown)=>{let nativeClass="UNKNOWN",sqlstate="UNKNOWN";
    try{if(error!==null&&(typeof error==="object"||typeof error==="function")&&!calendarNativeTypes.isProxy(error)){
      const name=Object.getOwnPropertyDescriptor(error,"name"),code=Object.getOwnPropertyDescriptor(error,"code");
      if(name&&"value" in name&&["Error","TypeError","RangeError","AssertionError","DatabaseError","error"].includes(name.value))nativeClass=name.value;
      if(code&&"value" in code&&["42501","42P01","42703","42883","23502","23503","23505","23514","22P02","25P02","57014","40001","40P01","08006","42601","42P13"].includes(code.value))sqlstate=code.value;
    }}catch{/* capture is unknown, never a fallback property access */}
    return {nativeClass,sqlstate};
  };
  const record=(kind:"PRIMARY"|"CLEANUP",guard:string,error?:unknown,at=operation)=>{
    if(closed||(kind==="PRIMARY"&&primary))return;
    const valid=typeof guard==="string"&&(guards.includes(guard)||guard.startsWith("FIELD:")&&fields.includes(guard.slice(6)));
    const value=Object.freeze({kind,publication,operation:operations.includes(at)?at:"UNKNOWN",guard:valid?guard:"UNKNOWN",...native(error)});
    if(kind==="PRIMARY")primary=value;
    else if(cleanup.length<3)cleanup.push(value);
    else cleanup[2]=Object.freeze({kind:"CLEANUP",publication:"UNKNOWN",operation:"UNKNOWN",guard:"OMITTED",nativeClass:"UNKNOWN",sqlstate:"UNKNOWN"});
  };
  return {
    phase(nextPublication:string,nextOperation="UNREACHED"){if(!closed){publication=publications.includes(nextPublication)?nextPublication:"UNKNOWN";operation=operations.includes(nextOperation)?nextOperation:"UNKNOWN";}},
    at(next:string){if(!closed)operation=operations.includes(next)?next:"UNKNOWN";},
    fail(guard="UNKNOWN",error?:unknown){record("PRIMARY",guard,error);},
    cleanup(at:string,error?:unknown){record("CLEANUP","UNKNOWN",error,at);},
    close(){closed=true;},
    publish(meta?:unknown){
      if(closed||published)return;published=true;closed=true;if(!primary)return;
      try{
        if(meta===undefined&&readMeta){if(calendarNativeTypes.isProxy(readMeta)||calendarNativeTypes.isAsyncFunction(readMeta))return;meta=readMeta();}
        if(meta===null||typeof meta!=="object"||calendarNativeTypes.isProxy(meta))return;
        if(Object.getPrototypeOf(meta)!==Object.prototype&&Object.getPrototypeOf(meta)!==null)return;
        if(Object.getOwnPropertyDescriptor(meta,calendarInt009MetaKey)||!Object.isExtensible(meta))return;
        const snapshot=Object.freeze([primary,...cleanup]);
        if(JSON.stringify(snapshot,null,10).length>3500)return; // conservative reporter indentation/escaping headroom
        Object.defineProperty(meta,calendarInt009MetaKey,{value:snapshot,enumerable:true,writable:false,configurable:false});
      }catch{/* never mask original failure, including a readonly/hostile sink */}
    }
  };
}
export type CalendarInt009Capture=ReturnType<typeof createCalendarInt009Capture>;
export const calendarTelemetryPrivacyOrigins = {
  "build": {
    "known-credential": "scenario-telemetry-privacy-refused-build-known-credential",
    "feed-path-or-security-field": "scenario-telemetry-privacy-refused-build-feed-path-or-security-field",
    "hex64": "scenario-telemetry-privacy-refused-build-hex64",
    "canonical32": "scenario-telemetry-privacy-refused-build-canonical32",
    "ip-literal": "scenario-telemetry-privacy-refused-build-ip-literal",
    "unexpected-response-shape": "scenario-telemetry-privacy-refused-build-unexpected-response-shape",
    "unknown": "scenario-telemetry-privacy-refused-build-unknown"
  },
  "production-server": {
    "known-credential": "scenario-telemetry-privacy-refused-production-server-known-credential",
    "feed-path-or-security-field": "scenario-telemetry-privacy-refused-production-server-feed-path-or-security-field",
    "hex64": "scenario-telemetry-privacy-refused-production-server-hex64",
    "canonical32": "scenario-telemetry-privacy-refused-production-server-canonical32",
    "ip-literal": "scenario-telemetry-privacy-refused-production-server-ip-literal",
    "unexpected-response-shape": "scenario-telemetry-privacy-refused-production-server-unexpected-response-shape",
    "unknown": "scenario-telemetry-privacy-refused-production-server-unknown"
  },
  "integration": {
    "known-credential": "scenario-telemetry-privacy-refused-integration-known-credential",
    "feed-path-or-security-field": "scenario-telemetry-privacy-refused-integration-feed-path-or-security-field",
    "hex64": "scenario-telemetry-privacy-refused-integration-hex64",
    "canonical32": "scenario-telemetry-privacy-refused-integration-canonical32",
    "ip-literal": "scenario-telemetry-privacy-refused-integration-ip-literal",
    "unexpected-response-shape": "scenario-telemetry-privacy-refused-integration-unexpected-response-shape",
    "unknown": "scenario-telemetry-privacy-refused-integration-unknown"
  },
  "unknown": {
    "known-credential": "scenario-telemetry-privacy-refused-unknown-known-credential",
    "feed-path-or-security-field": "scenario-telemetry-privacy-refused-unknown-feed-path-or-security-field",
    "hex64": "scenario-telemetry-privacy-refused-unknown-hex64",
    "canonical32": "scenario-telemetry-privacy-refused-unknown-canonical32",
    "ip-literal": "scenario-telemetry-privacy-refused-unknown-ip-literal",
    "unexpected-response-shape": "scenario-telemetry-privacy-refused-unknown-unexpected-response-shape",
    "unknown": "scenario-telemetry-privacy-refused-unknown-unknown"
  }
} as const;
export const calendarTelemetryIntegrationIpOrigins = {
  STDOUT: { VITEST_CONSOLE_HEADER_FORM: "scenario-telemetry-privacy-refused-integration-ip-stdout-header", OTHER_OR_UNKNOWN: "scenario-telemetry-privacy-refused-integration-ip-stdout-other" },
  STDERR: { VITEST_CONSOLE_HEADER_FORM: "scenario-telemetry-privacy-refused-integration-ip-stderr-header", OTHER_OR_UNKNOWN: "scenario-telemetry-privacy-refused-integration-ip-stderr-other" }
} as const;
export const calendarFixtureOwnedOrigins = ["scenario-assertion", "scenario-issued-denied", "scenario-issued-unavailable", "scenario-issued-conflict", "scenario-issued-replayed", "scenario-issued-unknown-noncommitted", "scenario-issued-committed-missing-url", "scenario-canonical-token-route", "scenario-http-transport", "scenario-telemetry-observation-timeout", "scenario-telemetry-privacy-refused", "scenario-telemetry-parse-refused", "scenario-rls001-own", "scenario-rls001-admin", "scenario-rls001-planner", "scenario-rls001-mixed", ...Object.values(calendarTelemetryPrivacyOrigins).flatMap(row => Object.values(row)), ...Object.values(calendarTelemetryIntegrationIpOrigins).flatMap(row => Object.values(row))] as const;
export type CalendarFixtureOwnedOrigin = typeof calendarFixtureOwnedOrigins[number];
export const calendarFixtureDiagnosticStages = ["booking-fixture-before-callback", "canonical-fixture-cleanup", "additional-users", "bind-membership", "bind-profile", "bind-client", "owned-row-cleanup", "additional-auth-cleanup", "cleanup-absence-check", "serial-window-setup", "serial-window-restore", "scenario", "unknown", ...calendarFixtureOwnedOrigins] as const;
export type CalendarFixtureDiagnosticStage = typeof calendarFixtureDiagnosticStages[number];
const calendarFixtureSqlstates = { "42501": "insufficient-privilege", "42P01": "undefined-table", "42703": "undefined-column", "42883": "undefined-function", "23502": "not-null", "23503": "foreign-key", "23505": "unique-conflict", "23514": "check-constraint", "22P02": "invalid-text", "25P02": "transaction-aborted", "57014": "query-cancelled", "40001": "serialization", "40P01": "deadlock", "08006": "connection-failure" } as const;
type CalendarFixtureSafeFailure = { stage: CalendarFixtureDiagnosticStage; children?: readonly Error[] };
const calendarFixtureSafeFailures = new WeakMap<object, CalendarFixtureSafeFailure>();
/** Closed owned origin only: never inspect a native error or matcher arguments. */
export function calendarFixtureOrigin(origin: CalendarFixtureOwnedOrigin): Error {
  const stage = calendarFixtureOwnedOrigins.includes(origin) ? origin : "scenario-assertion";
  const safe = new Error(`Calendar fixture failure [stage=${stage};category=unknown;sqlstate=unavailable]`);
  calendarFixtureSafeFailures.set(safe, { stage }); return safe;
}
export function calendarFixtureAssertionAt<T>(site: "scenario-rls001-own" | "scenario-rls001-admin" | "scenario-rls001-planner" | "scenario-rls001-mixed", run: () => T): T {
  try { return run(); } catch { throw calendarFixtureOrigin(site); }
}
function fixtureOwnData(value: object, key: string): { found: boolean; value?: unknown } {
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  return descriptor && "value" in descriptor ? { found: true, value: descriptor.value } : { found: false };
}
export function calendarFixtureDiagnostic(stage: string, error: unknown): Error {
  const fixedStage = calendarFixtureDiagnosticStages.includes(stage as CalendarFixtureDiagnosticStage) ? stage as CalendarFixtureDiagnosticStage : "unknown";
  const objectLike = (value: unknown): value is object => (typeof value === "object" && value !== null) || typeof value === "function";
  // Only this module's own safe objects may bypass native descriptor inspection.
  if (objectLike(error) && calendarFixtureSafeFailures.has(error)) return error as Error;
  let nodes = 0, exhausted = false;
  const seen = new Set<object>();
  const leaf = (at: CalendarFixtureDiagnosticStage, category: string, code = "unavailable") => {
    const safe = new Error(`Calendar fixture failure [stage=${at};category=${category};sqlstate=${code}]`);
    calendarFixtureSafeFailures.set(safe, { stage: at }); return safe;
  };
  function walk(value: unknown, at: CalendarFixtureDiagnosticStage, depth: number): Error {
    // The final node is reserved for an explicit truncation marker.
    if (++nodes >= 16) { exhausted = true; return leaf(at, "truncated"); }
    if (depth > 4) return leaf(at, "truncated");
    if (!objectLike(value)) return leaf(at, "unknown");
    if (seen.has(value)) return leaf(at, "cycle");
    seen.add(value);
    const known = calendarFixtureSafeFailures.get(value);
    if (known) at = known.stage;
    try {
      const members = known?.children ? { found: true, value: known.children } : fixtureOwnData(value, "errors");
      if (members.found && Array.isArray(members.value)) {
        const size = fixtureOwnData(members.value, "length");
        if (!size.found || typeof size.value !== "number" || !Number.isSafeInteger(size.value) || size.value < 1) return leaf(at, "unknown");
        const children: Error[] = [];
        for (let index = 0; index < size.value && !exhausted; index++) {
          const member = fixtureOwnData(members.value, String(index));
          const child = walk(member.found ? member.value : undefined, at, depth + 1);
          // Vitest unwraps one AggregateError level before JSON selects only
          // stack/message. Flatten only our already-sanitized, bounded groups;
          // raw native children still pass through the guarded walk above.
          children.push(...(calendarFixtureSafeFailures.get(child)?.children ?? [child]));
        }
        const safe = new AggregateError(children, `Calendar fixture failure group [stage=${at}]`);
        calendarFixtureSafeFailures.set(safe, { stage: at, children }); return safe;
      }
      // An accessor/malformed aggregate is unknown; never invoke it or native text.
      if (Object.getOwnPropertyDescriptor(value, "errors")) return leaf(at, "unknown");
      if (known) return value as Error;
      const code = fixtureOwnData(value, "code");
      if (code.found && typeof code.value === "string" && Object.hasOwn(calendarFixtureSqlstates, code.value)) {
        return leaf(at, calendarFixtureSqlstates[code.value as keyof typeof calendarFixtureSqlstates], code.value);
      }
    } catch { /* Proxy/descriptor failure has no safe native information. */ }
    return leaf(at, "unknown");
  }
  return walk(error, fixedStage, 0);
}
export async function calendarFixtureStep<T>(stage: CalendarFixtureDiagnosticStage, run: () => T | Promise<T>): Promise<T> {
  try { return await run(); }
  catch (error) { throw calendarFixtureDiagnostic(stage, error); }
}
// End pure fixture diagnostics.

/** Row-isolated fixtures never mutate keys, global counters or fault DDL.
 * The two allocated serial files alone receive these controls. All assertions
 * and transport failures discard sensitive values and retain cleanup outcomes.
 */
/** Same exported canonical setup/cleanup and seed inputs as bookings-atdd.
 * allSettled joins siblings before cleanup; no alternate authority/client factory. */
async function calendarSeedBookingFixture(roleFixture: Awaited<ReturnType<typeof createRoleAwarePhaseAFixture>>): Promise<BookingFixture> {
  const {base,users}=roleFixture;
  const profile=async(tenantId:string,user:FixtureUser)=>{const [membership]=await adminQuery<{id:string}>("select id from public.tenant_memberships where tenant_id=$1 and user_id=$2",[tenantId,user.id]);const id=randomUUID();await adminQuery("insert into public.person_profiles(id,tenant_id,membership_id) values($1,$2,$3)",[id,tenantId,membership.id]);return{id,membershipId:membership.id};};
  const [adminProfile,ownProfile,coworkerProfile,foreignProfile]=await calendarJoined([profile(base.tenantA.id,base.adminA),profile(base.tenantA.id,users.montor),profile(base.tenantA.id,users.projektledare),profile(base.tenantB.id,base.adminB)] as const);
  const [adminClient,plannerClient,montorClient,foreignClient]=await calendarJoined([makeAuthedServerClient(base.adminA),makeAuthedServerClient(users.projektledare),makeAuthedServerClient(users.montor),makeAuthedServerClient(base.adminB)] as const);
  return {...roleFixture,adminProfile,ownProfile,coworkerProfile,foreignProfile,adminClient,plannerClient,montorClient,foreignClient,tenantIds:[base.tenantA.id,base.tenantB.id]};
}
async function calendarJoined<T extends readonly unknown[]>(promises:T):Promise<{[K in keyof T]:Awaited<T[K]>}> {
  const results=await Promise.allSettled(promises),errors=results.filter(result=>result.status==="rejected").map(result=>redactFailure(result.reason));
  if(errors.length)throw new AggregateError(errors,"Calendar sibling work failed after actual settlement");return results.map(result=>(result as PromiseFulfilledResult<unknown>).value) as {[K in keyof T]:Awaited<T[K]>};
}
const calendarFixtureCustody=new Set<Awaited<ReturnType<typeof createRoleAwarePhaseAFixture>>>();
export async function withCalendarFeedFixture<L extends Lane>(lane:L,run:(fixture:FixtureByLane<L>)=>Promise<void>,int009?:CalendarInt009Capture):Promise<void> {
  let canonical:Awaited<ReturnType<typeof createRoleAwarePhaseAFixture>>|undefined,fixture:BoundFixture|undefined;
  let additionalUsers:readonly FixtureUser[]=[],phase:CalendarFixtureDiagnosticStage="booking-fixture-before-callback";
  const errors:Error[]=[];let base:BookingFixture|undefined;
  try {
    if(calendarOwnedStates.size&&!calendarSharedCustody)calendarSharedCustody={purpose:[...calendarOwnedStates.keys()][0],phase:"prior-fixture-owner-state-unverified"};
    if(calendarSharedCustody)throw calendarOwnerRefused();feedKeyFromEnv();
    canonical=await createRoleAwarePhaseAFixture();base=await calendarSeedBookingFixture(canonical);
    phase="additional-users";const extra=await calendarFixtureStep(phase,()=>seedRoleAwarePhaseAUsers(base!.base));additionalUsers=extra.extraUsers;
    phase="bind-membership";fixture=await bindCalendarFixture(base,extra);
    const serial=lane==="row-isolated"?{}:{serial:await calendarSerialControls(fixture)};phase="scenario";
    const scenario=()=>calendarFixtureStep("scenario",()=>run(Object.assign(fixture!,serial) as FixtureByLane<L>));
    await calendarWorkScope(fixture,()=>lane==="row-isolated"?scenario():withOwnedUnknownWindow(fixture!,scenario),int009);
  }catch(error){errors.push(calendarFixtureDiagnostic(phase,error));}
  // Close first; actual pending work, owner restoration, and same-session proof
  // precede EVERY destructive row/Auth/canonical cleanup, including failure.
  if(fixture){fixture.workClosed=true;
    for(const finalize of fixture.finalizers)try{await finalize();}catch(error){errors.push(redactFailure(error));}
    try{await calendarSettle(fixture);}catch(error){errors.push(redactFailure(error));}
  }
  if(calendarOwnedStates.size&&!calendarSharedCustody)calendarSharedCustody={purpose:[...calendarOwnedStates.keys()][0],phase:"unrestored-owner-state"};
  if(calendarSharedCustody){if(canonical)calendarFixtureCustody.add(canonical);errors.push(calendarOwnerRefused());}
  else {
    if(base)try{await cleanupCalendarOwnedRows(base.tenantIds);}catch(error){errors.push(calendarFixtureDiagnostic("owned-row-cleanup",error));}
    if(canonical)try{await cleanupRoleAwarePhaseAFixture(canonical);}catch(error){errors.push(calendarFixtureDiagnostic("canonical-fixture-cleanup",error));}
    const cleanup=await Promise.allSettled(additionalUsers.map(user=>calendarFixtureStep("additional-auth-cleanup",()=>deleteAuthUser(user.id))));
    for(const result of cleanup)if(result.status==="rejected")errors.push(redactFailure(result.reason));
    if(canonical)try {
      const tenants=[canonical.base.tenantA.id,canonical.base.tenantB.id],users=[canonical.base.adminA.id,canonical.base.adminB.id,canonical.base.orphanUser.id,...canonical.extraUsers.map(user=>user.id),...additionalUsers.map(user=>user.id)];
      if((await adminQuery("select 1 from public.tenants where id=any($1::uuid[]) limit 1",[tenants])).length)errors.push(calendarFixtureDiagnostic("cleanup-absence-check",new Error()));
      if((await adminQuery("select 1 from auth.users where id=any($1::uuid[]) limit 1",[users])).length)errors.push(calendarFixtureDiagnostic("cleanup-absence-check",new Error()));
    }catch(error){errors.push(calendarFixtureDiagnostic("cleanup-absence-check",error));}
  }
  if(errors.length){int009?.publish();throw calendarFixtureDiagnostic("scenario",new AggregateError(errors,"Calendar fixture primary and ALL reached cleanup failures retained"));}
  int009?.close();
}
function redactFailure(error: unknown): Error {
  return calendarFixtureDiagnostic("scenario", error);
}

type BoundFixture = CalendarFixture & { base: BookingFixture; clients: Record<SubjectName, TestServerClient>;
  tenantIds: string[]; keyId: string; secret: string; pendingRequests: Set<Promise<unknown>>; finalizers:Set<()=>Promise<void>>; workClosed:boolean; currentRawFetch: Record<string, unknown> | null };
const iso = (value: unknown) => value === null ? null : new Date(String(value)).toISOString();
function normalizedRpc(result: { data: unknown; error: unknown }): RpcObservation {
  return { denied: !!result.error, rows: result.error ? [] : [result.data], sanitizedResult: result.error ? { denied: true } : { admitted: true } };
}
async function bindCalendarFixture(base: BookingFixture, extra: Awaited<ReturnType<typeof seedRoleAwarePhaseAUsers>>): Promise<BoundFixture> {
  const key = feedKeyFromEnv(), subjects = {} as Record<SubjectName, Subject>, clients = {} as Record<SubjectName, TestServerClient>;
  const users: Record<SubjectName, FixtureUser> = { own: base.users.montor, peer: extra.users.montor, admin: base.base.adminA,
    planner: base.users.projektledare, mixed: base.roleUnionUser, seller: base.users.saljare, economy: base.users.ekonomi,
    foreign: base.base.adminB, invited: base.invitedUser, disabled: base.disabledUser, platformOnly: base.base.orphanUser, noProfile: extra.users.projektledare };
  for (const name of Object.keys(users) as SubjectName[]) {
    const tenantId = name === "foreign" ? base.base.tenantB.id : base.base.tenantA.id;
    const [member] = await calendarFixtureStep("bind-membership", () => adminQuery<{ id: string }>("select id from public.tenant_memberships where tenant_id=$1 and user_id=$2", [tenantId, users[name].id]));
    let profile: string | null = null;
    if (member && name !== "noProfile") {
      const rows = await calendarFixtureStep("bind-profile", () => adminQuery<{ id: string }>("select id from public.person_profiles where tenant_id=$1 and membership_id=$2", [tenantId, member.id]));
      profile = rows[0]?.id ?? (await calendarFixtureStep("bind-profile", () => adminQuery<{id:string}>("insert into public.person_profiles(tenant_id,membership_id) values($1,$2) returning id", [tenantId,member.id])))[0].id;
    }
    subjects[name] = { tenantId, userId: users[name].id, membershipId: member?.id ?? randomUUID(), profileId: profile };
    clients[name] = await calendarFixtureStep("bind-client", () => makeAuthedServerClient(users[name]));
  }
  // A mixed allowed role is deliberately not an Admin.
  await calendarFixtureStep("bind-membership", () => adminQuery("update public.tenant_memberships set role='saljare' where id=$1", [subjects.mixed.membershipId]));
  await calendarFixtureStep("bind-membership", () => adminQuery("delete from public.membership_roles where membership_id=$1", [subjects.mixed.membershipId]));
  await calendarFixtureStep("bind-membership", () => adminQuery("insert into public.membership_roles(tenant_id,membership_id,role) values($1,$2,'montor')", [subjects.mixed.tenantId,subjects.mixed.membershipId]));
  const anon = await calendarFixtureStep("bind-client", () => makeAnonServerClient()), trackedRaw: string[] = [], trackedProof: string[] = [], seedFacts = new Map<string, BookingSeed>();
  const randomPart = randomUUID().replaceAll("-", "").slice(0, 16).match(/.{4}/g)!.join(":");
  const isolatedTrustedIp = `2001:db8:${randomPart}`;
  const readRows = async (table: string) => (await adminQuery<{ row: Record<string, unknown> }>(`select to_jsonb(t) row from public.${table} t where tenant_id=any($1::uuid[]) order by tenant_id,id`, [base.tenantIds])).map(row => row.row);
  const pendingRequests = new Set<Promise<unknown>>();
  function track<T>(request: Promise<T>): Promise<T> {
    pendingRequests.add(request);
    void request.then(() => pendingRequests.delete(request), () => pendingRequests.delete(request));
    return request;
  }
  const fixture: BoundFixture = {
    base, clients, subjects, pendingRequests, finalizers:new Set(), workClosed:false, tenantIds: base.tenantIds, keyId:key.keyId,secret:key.secret,currentRawFetch:null,isolatedTrustedIp,
    manage: async (subject,intent) => {
      const result = await manageCalendarFeed(clients[subject] as never,{action:intent.action,revision:intent.expectedRevision,attemptId:intent.attemptId},intent.correlationId);
      if (result.issuedPath) trackedRaw.push(result.issuedPath.split("/").at(-1)!);
      return {outcome:result.outcome,revision:result.revision,issuedUrl:result.issuedPath?`${testOrigin()}${result.issuedPath}`:null};
    },
    status: async (subject,attemptId) => {
      // Inspect the directly callable ordinary JWT RPC before the mapper can
      // drop an accidentally added field. Errors never serialize raw payloads.
      const { data, error } = await clients[subject].rpc("read_calendar_feed_status", { p_tenant_id: subjects[subject].tenantId, p_attempt_id: attemptId ?? null });
      const allowed = ["membershipId", "active", "revision", "lastUsedAt", "usageCount", "attemptOutcome", "attemptAction", "attemptRevision"].sort();
      if (error || !data || JSON.stringify(Object.keys(data).sort()) !== JSON.stringify(allowed)) throw new Error("Raw calendar status RPC field allowlist failed");
      const serialized = JSON.stringify(data);
      const physical = await adminQuery<{ token_hash: string }>("select token_hash from public.calendar_feed_tokens where tenant_id=any($1::uuid[]) and token_hash is not null", [base.tenantIds]);
      if ([...trackedRaw, ...trackedProof, key.secret, isolatedTrustedIp, ...physical.map(row => row.token_hash)].some(value => value && serialized.includes(value)) || /calendar\/feed\//.test(serialized)) throw new Error("Raw calendar status RPC privacy failed");
      const status = await readCalendarFeedStatus(clients[subject] as never,subjects[subject].tenantId,attemptId);
      return {...status,lastUsedAt:iso(status.lastUsedAt),publicDto:data};
    },
    rawManage: async (name,intent,overrides={},attack) => {
      const subject = subjects[name === "anon" ? "own" : name], now = new Date();
      const token = intent.action === "revoke" ? null : issueCalendarFeedToken();
      const claims = {schema:FEED_SCHEMA,domain:MANAGE_DOMAIN,operation:intent.action,tenantId:subject.tenantId,actorId:subject.userId,membershipId:subject.membershipId,
        revision:String(intent.expectedRevision),attemptId:intent.attemptId,newHash:token?.hash??"",correlationId:intent.correlationId,keyId:key.keyId,issuedAt:now.toISOString(),expiresAt:new Date(now.getTime()+60000).toISOString()};
      attackClaims(claims,attack);
      const proof = signFeedProof(claims,attack === "wrong-key" ? Buffer.alloc(32,9).toString("base64url") : key.secret); trackedProof.push(proof);
      const args: Record<string,unknown> = {p_tenant_id:overrides.tenantId??subject.tenantId,p_actor_id:overrides.userId??subject.userId,p_membership_id:overrides.membershipId??subject.membershipId,
        p_action:intent.action,p_expected_revision:intent.expectedRevision,p_attempt_id:intent.attemptId,p_new_hash:token?.hash??null,p_correlation_id:intent.correlationId,p_claims:attack === "missing" ? null : claims,p_signature:proof};
      const fields: Partial<Record<ProofAttack,string>> = {"tampered-actor":"p_actor_id","tampered-tenant":"p_tenant_id","tampered-membership":"p_membership_id","tampered-attempt":"p_attempt_id"};
      if(attack&&fields[attack])args[fields[attack]!]=randomUUID();
      if(attack==="tampered-action")args.p_action="revoke";
      if(attack==="tampered-revision")args.p_expected_revision=intent.expectedRevision+1;
      if(attack==="weak-chosen-new-hash")args.p_new_hash="0".repeat(64);
      return normalizedRpc(await (name==="anon"?anon:clients[name]).rpc("manage_calendar_feed",args));
    },
    rawFetch: async (url,attack,options={}) => {
      let args = fixture.currentRawFetch;
      if(attack!=="replay" || !args) {
        const now=new Date(),tokenHash=hashFeedToken(tokenFromUrl(url)),ipHash=hashFeedIp(isolatedTrustedIp,key.secret);
        const claims: Record<string,string>={schema:FEED_SCHEMA,domain:FETCH_DOMAIN,operation:"fetch",tokenHash,ipHash,requestId:randomUUID(),keyId:key.keyId,issuedAt:now.toISOString(),expiresAt:new Date(now.getTime()+60000).toISOString()};
        attackClaims(claims,attack === "valid" ? undefined : attack as ProofAttack);
        const proof=signFeedProof(claims,attack==="wrong-key"?Buffer.alloc(32,9).toString("base64url"):key.secret);trackedProof.push(proof);
        args={p_token_hash:tokenHash,p_ip_hash:ipHash,p_claims:attack==="missing"?null:claims,p_signature:proof};
        if(attack==="tampered-token-hash")args.p_token_hash="0".repeat(64);
        if(attack==="tampered-ip-hash")args.p_ip_hash=options.changedIpHash??"f".repeat(64);
        if(attack==="tampered-request-id")(args.p_claims as Record<string,string>).requestId=randomUUID();
        if(options.callerWindow!==undefined)args.p_window=options.callerWindow;
        if(options.callerLimit!==undefined)args.p_limit=options.callerLimit;
        if(attack==="valid")fixture.currentRawFetch=args;
      }
      return normalizedRpc(await anon.rpc("fetch_calendar_feed",args));
    },
    seedBookings: async rows => {
      for(const row of rows) {
        const subject=subjects[row.subject], tenant=subject.tenantId;
        const customer=row.customerLabel===null?null:(await adminQuery<{id:string}>("insert into public.customers(tenant_id,customer_type,display_name) values($1,'company',$2) returning id",[tenant,row.customerLabel]))[0].id;
        const facility=row.facilityAddress===null||!customer?null:(await adminQuery<{id:string}>("insert into public.facilities(tenant_id,customer_id,name,address_line1) values($1,$2,'Fixture',$3) returning id",[tenant,customer,row.facilityAddress]))[0].id;
        const role=row.workRoleLabel===null?null:(await adminQuery<{id:string}>("insert into public.work_roles(tenant_id,display_name,cost_rate_ore,sell_rate_ore) values($1,$2,100,200) returning id",[tenant,row.workRoleLabel]))[0].id;
        const job=row.jobLabel===null||!customer?null:(await adminQuery<{id:string}>("insert into public.jobs(tenant_id,customer_id,facility_id,title) values($1,$2,$3,$4) returning id",[tenant,customer,facility,row.jobLabel]))[0].id;
        await adminQuery("insert into public.bookings(id,tenant_id,starts_at,ends_at,updated_at,all_day,status,description,work_role_id,job_id,customer_id,facility_id,create_command_id,create_payload_digest,create_result) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,repeat('a',64),'{}')",[row.id,tenant,row.startsAt,row.endsAt,row.updatedAt,row.allDay,row.status,row.description,role,job,customer,facility,randomUUID()]);
        await fixture.setAssignments(row.id,[row.subject,...row.additionalAssignees]);seedFacts.set(row.id,row);
      }
    },
    seedSeries: async subject => {
      const selected={...base,ownProfile:{id:subjects[subject].profileId!,membershipId:subjects[subject].membershipId}};
      const input=realSeriesInput(selected,{rule:{...realSeriesInput(selected).rule,count:5}}),reviewed=await reviewRealSeries(selected,input);
      const result=await runCommand(createBookingSeries,{client:base.adminClient as never,input:reviewed.input});
      if(!result.ok||result.data.occurrenceIds.length!==5)throw new Error("Real series fixture failed");
      return {unchangedId:result.data.occurrenceIds[0],movedExceptionId:result.data.occurrenceIds[1],cancelledId:result.data.occurrenceIds[2],splitSurvivingId:result.data.occurrenceIds[3],newOccurrenceIds:[]};
    },
    changeSeries: async (kind,id) => {
      const [row]=await adminQuery<Record<string,unknown>>("select * from public.bookings where id=$1 and tenant_id=$2",[id,base.base.tenantA.id]);
      if(!row)throw new Error("Real occurrence missing");
      if(kind==="split") {
        const [series]=await adminQuery<Record<string,unknown>>("select * from public.booking_series where id=$1",[row.series_id]);
        const input={...realSeriesInput(base),sourceSeriesId:String(row.series_id),seriesId:randomUUID(),expectedVersion:Number(series.version),pivotOccurrenceId:id};
        const reviewed=await reviewRealSeries(base,input),result=await runCommand(updateBookingSeries,{client:base.adminClient as never,input:reviewed.input});
        if(!result.ok)throw new Error("Real split failed");
      } else {
        const input=bookingInput([subjects.own.profileId!],{bookingId:id,status:kind==="cancel"?"cancelled":"planned",startsAt:kind==="exception"?"2026-11-01T07:00:00Z":String(row.starts_at),endsAt:kind==="exception"?"2026-11-01T08:00:00Z":String(row.ends_at),description:"Edited series occurrence"});
        input.startsAt=new Date(input.startsAt).toISOString();input.endsAt=new Date(input.endsAt).toISOString();
        const result=await bookingCommand("update",base.adminClient,input);if(!result.ok)throw new Error("Real occurrence update failed");
      }
    },
    setBooking: async (id,patch) => {
      const current=seedFacts.get(id);if(!current)throw new Error("Owned booking absent");
      const row={...current,...patch};
      await adminQuery("update public.bookings set starts_at=$2,ends_at=$3,status=$4,all_day=$5,updated_at=$6 where id=$1 and tenant_id=$7",[id,row.startsAt,row.endsAt,row.status,row.allDay,row.updatedAt,subjects[row.subject].tenantId]);seedFacts.set(id,row);
    },
    editProjectedSource: async (id,source,label,updatedAt) => {
      const current=seedFacts.get(id); if(!current)throw new Error("Owned booking absent");
      const refs={work_roles:"work_role_id",jobs:"job_id",customers:"customer_id",facilities:"facility_id"} as const;
      const labels={work_roles:"display_name",jobs:"title",customers:"display_name",facilities:"address_line1"} as const;
      if(!refs[source] || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(updatedAt))throw new Error("Invalid owned projection edit");
      await adminSession(async({query})=>{
        await query("begin");try {
          // Explicit source revisions are independent oracles, isolated to this
          // fixture's rows; connection-local trigger suppression is rolled back.
          await query("set local session_replication_role=replica");
          const changed=await query(`update public.${source} s set ${labels[source]}=$3,updated_at=$4 from public.bookings b where b.id=$1 and b.tenant_id=$2 and s.tenant_id=b.tenant_id and s.id=b.${refs[source]} returning s.id`,[id,subjects[current.subject].tenantId,label,updatedAt]);
          if(changed.length!==1)throw new Error("Owned projected source absent");
          await query("commit");
        }catch(error){await query("rollback");throw error;}
      });
    },
    setAssignments: async (id,names) => {
      const [row]=await adminQuery<{tenant_id:string}>("select tenant_id from public.bookings where id=$1 and tenant_id=any($2::uuid[])",[id,base.tenantIds]);if(!row)throw new Error("Owned booking absent");
      await adminQuery("delete from public.booking_assignees where booking_id=$1 and tenant_id=$2",[id,row.tenant_id]);
      for(const name of new Set(names))await adminQuery("insert into public.booking_assignees(tenant_id,booking_id,person_profile_id) values($1,$2,$3)",[row.tenant_id,id,subjects[name].profileId]);
    },
    setAuthority: async (name,patch) => {
      const subject=subjects[name];
      if(patch.tenantPresent===false) { await removeOwnedTenant(subject.tenantId);return; }
      if(patch.membershipPresent===false) {await adminQuery("delete from public.booking_assignees where person_profile_id=$1 and tenant_id=$2",[subject.profileId,subject.tenantId]);await adminQuery("delete from public.person_profiles where membership_id=$1 and tenant_id=$2",[subject.membershipId,subject.tenantId]);await adminQuery("delete from public.tenant_memberships where id=$1 and tenant_id=$2",[subject.membershipId,subject.tenantId]);return;}
      if(patch.primary)await adminQuery("update public.tenant_memberships set role=$2 where id=$1",[subject.membershipId,patch.primary]);
      if(patch.status)await adminQuery("update public.tenant_memberships set status=$2 where id=$1",[subject.membershipId,patch.status]);
      if(patch.additional) {await adminQuery("delete from public.membership_roles where membership_id=$1",[subject.membershipId]);for(const role of patch.additional)await adminQuery("insert into public.membership_roles(tenant_id,membership_id,role) values($1,$2,$3)",[subject.tenantId,subject.membershipId,role]);}
      if(patch.profileArchived!==undefined)await adminQuery("update public.person_profiles set archived_at=case when $2 then clock_timestamp() else null end where id=$1",[subject.profileId,patch.profileArchived]);
    },
    setProvisioningState: async (name,state) => {await adminQuery("update public.tenants set provisioning_state=$2 where id=$1",[subjects[name].tenantId,state]);},
    replaceMembership: async name => {
      const subject=subjects[name];await fixture.setAuthority(name,{membershipPresent:false});
      const [member]=await adminQuery<{id:string}>("insert into public.tenant_memberships(tenant_id,user_id,status,role) values($1,$2,'active','montor') returning id",[subject.tenantId,subject.userId]);subject.membershipId=member.id;subject.profileId=null;
    },
    http: (url,options={}) => track((async () => {
      const target=new URL(url);if(target.origin!==testOrigin())throw new Error("Non-owned calendar HTTP target rejected");
      for(const [name,value] of Object.entries(options.query??{}))target.searchParams.set(name,value);
      return await calendarOrdinaryResponse(()=>fetch(target,{headers:options.headers,redirect:"manual",cache:"no-store"}));
    })()),
    trustedFetch: (url,ip) => track(calendarOrdinaryResponse(()=>publicCalendarFeed(new URL(url).pathname.split("/").at(-1)!,new Headers(),{client:calendarFetchPort(anon),trustedIp:ip}))),
    physical: async () => {
      const raw=await readRows("calendar_feed_tokens"),audits=(await readRows("audit_events")).filter(row=>String(row.command).startsWith("calendar_feed."));
      audits.sort((a,b)=>Date.parse(String(a.created_at))-Date.parse(String(b.created_at)));
      const schedulingIntegrity:Record<string,unknown[]>={};for(const table of ["bookings","booking_assignees","booking_series","booking_conflicts","booking_conflict_resolutions","time_reports","jobs"])schedulingIntegrity[table]=await readRows(table);
      return {tokens:raw.filter(row=>row.token_hash!==null).map(row=>({id:String(row.id),tenantId:String(row.tenant_id),membershipId:String(row.membership_id),hash:String(row.token_hash),revokedAt:iso(row.revoked_at),createdAt:iso(row.created_at)!,lastUsedAt:iso(row.last_used_at),usageCount:Number(row.usage_count),revision:Number(row.revision),attemptId:String(row.attempt_id)})),
        audits:audits.map(row=>({action:String(row.command),actorId:String(row.actor_user_id),tenantId:String(row.tenant_id),attemptId:String((row.metadata as Record<string,unknown>).attemptId),metadata:row.metadata})),persistedRows:raw,schedulingIntegrity};
    },
    readAbuse: async (name,query={}) => {
      const result=await clients[name].rpc("read_calendar_feed_abuse",{p_tenant_id:query.tenantId??subjects[name].tenantId});
      return {denied:!!result.error,rows:result.error?[]:[{requestCount:result.data.requests,limitedCount:result.data.limited,lastSpikeAt:result.data.lastSpikeAt}]};
    },
    directTable: async (name,table,operation) => {
      const client=name==="anon"?anon:clients[name];let result;
      if(operation==="select")result=await client.from(table).select("*");
      else if(operation==="insert")result=await client.from(table).insert(table==="calendar_feed_tokens"?{tenant_id:subjects.own.tenantId,membership_id:subjects.own.membershipId,token_hash:"a".repeat(64),revision:99,attempt_id:randomUUID(),action:"create",expected_revision:0}:{ip_hash:hashFeedIp(isolatedTrustedIp,key.secret),window_start:new Date().toISOString(),request_count:1});
      else if(operation==="update")result=await client.from(table).update(table==="calendar_feed_tokens"?{revoked_at:new Date().toISOString()}:{request_count:99}).eq(table==="calendar_feed_tokens"?"tenant_id":"ip_hash",table==="calendar_feed_tokens"?subjects.own.tenantId:hashFeedIp(isolatedTrustedIp,key.secret));
      else result=await client.from(table).delete().eq(table==="calendar_feed_tokens"?"tenant_id":"ip_hash",table==="calendar_feed_tokens"?subjects.own.tenantId:hashFeedIp(isolatedTrustedIp,key.secret));
      return normalizedRpc(result);
    },
    acl: calendarAcl,
    telemetry: async () => {
      const path=process.env.CALENDAR_FEED_TEST_LOG_FILE;if(!path)throw new Error("Actual sanitized server telemetry fixture absent");
      const deadline=Date.now()+3000;
      while(Date.now()<deadline) {
        const value=await readFile(path,"utf8");
        let records:Record<string,unknown>[];
        try { records=value.trim().split("\n").filter(Boolean).map(line=>JSON.parse(line) as Record<string,unknown>); }
        catch { throw calendarFixtureOrigin("scenario-telemetry-parse-refused"); }
        const observed=records.filter(row=>row.event==="calendar_feed.runtime_observation").at(-1);
        if(records.some(row=>row.event==="calendar_feed.response") && observed && Number(observed.responseCount)>0) {
          if(observed.sensitiveOutputDetected!==false||observed.sensitiveOutputCount!==0) {
            let origin:CalendarFixtureOwnedOrigin="scenario-telemetry-privacy-refused";
            const first=observed.firstPrivacy;
            if(first!==null&&typeof first==="object"&&!Array.isArray(first)) {
              const fact=first as Record<string,unknown>,keys=Object.keys(first).sort().join(",");
              const legacy=keys==="child,predicate";
              const closed=keys==="child,predicate,renderedForm,stream"&&typeof fact.stream==="string"&&["STDOUT","STDERR","UNKNOWN"].includes(fact.stream)
                &&typeof fact.renderedForm==="string"&&["VITEST_CONSOLE_HEADER_FORM","OTHER_OR_UNKNOWN"].includes(fact.renderedForm);
              if((legacy||closed)&&typeof fact.child==="string"&&typeof fact.predicate==="string"&&Object.hasOwn(calendarTelemetryPrivacyOrigins,fact.child)) {
                const row=calendarTelemetryPrivacyOrigins[fact.child as keyof typeof calendarTelemetryPrivacyOrigins];
                if(Object.hasOwn(row,fact.predicate)) {
                  origin=row[fact.predicate as keyof typeof row];
                  if(closed&&fact.child==="integration"&&fact.predicate==="ip-literal"&&(fact.stream==="STDOUT"||fact.stream==="STDERR")) {
                    origin=calendarTelemetryIntegrationIpOrigins[fact.stream][fact.renderedForm as "VITEST_CONSOLE_HEADER_FORM"|"OTHER_OR_UNKNOWN"];
                  }
                }
              }
            }
            throw calendarFixtureOrigin(origin);
          }
          return value;
        }
        await new Promise(resolve=>setTimeout(resolve,20));
      }
      throw calendarFixtureOrigin("scenario-telemetry-observation-timeout");
    },
    sensitiveTestValues: async () => [key.secret,...trackedProof],
    seedSchedulingRegressionState: async () => {
      await fixture.seedBookings([bookingSeed(),bookingSeed({subject:"peer"})]);await fixture.seedSeries("own");
      const [booking]=await adminQuery<{id:string}>("select id from public.bookings where tenant_id=$1 order by id limit 1",[subjects.own.tenantId]);
      await adminQuery("insert into public.time_reports(tenant_id,user_id,report_date,duration_minutes,filing_attempt_id,filing_digest) values($1,$2,'2026-10-12',60,$3,repeat('a',64))",[subjects.own.tenantId,subjects.own.userId,randomUUID()]);
      await adminQuery("insert into public.booking_conflict_resolutions(tenant_id,actor_id,command_id,booking_id,request_digest,action,outcome,target_keys,affected_booking_ids,result) values($1,$2,$3,$4,repeat('a',64),'accept','accepted','[]',array[$4::uuid],'{}')",[subjects.own.tenantId,subjects.admin.userId,randomUUID(),booking.id]);
      return (await fixture.physical()).schedulingIntegrity;
    },
  };
  // Explicit fixture operations only: already-created native Promises, no RPC
  // builder/.then observer and no extra ordinary calls or changed result values.
  const operations=["manage","status","rawManage","rawFetch","seedBookings","seedSeries","changeSeries","setBooking","editProjectedSource","setAssignments","setAuthority","setProvisioningState","replaceMembership","http","trustedFetch","physical","readAbuse","directTable","acl","telemetry","sensitiveTestValues","seedSchedulingRegressionState"] as const;
  for(const name of operations){const original=fixture[name] as (...args:unknown[])=>Promise<unknown>;
    (fixture as unknown as Record<string,unknown>)[name]=(...args:unknown[])=>{
      if(fixture.workClosed||calendarWorkContext.getStore()?.some(scope=>!scope.open)||calendarSharedCustody){const refused=Promise.reject(calendarOwnerRefused());void refused.catch(()=>{});return refused;}
      const actual=Reflect.apply(original,fixture,args);pendingRequests.add(actual);void actual.then(()=>pendingRequests.delete(actual),()=>pendingRequests.delete(actual));return actual;
    };
  }
  return fixture;
}
function testOrigin(): string {
  const url=new URL(process.env.CALENDAR_FEED_TEST_BASE_URL??`http://127.0.0.1:${process.env.E2E_PORT??3100}`);
  if(!["127.0.0.1","localhost","[::1]"].includes(url.hostname))throw new Error("Calendar test host must be owned loopback");return url.origin;
}
function attackClaims(claims: Record<string,string>,attack?: ProofAttack) {
  if(attack==="wrong-domain")claims.domain="booking-conflicts";
  if(attack==="expired") {claims.issuedAt=new Date(Date.now()-120000).toISOString();claims.expiresAt=new Date(Date.now()-60000).toISOString();}
  if(attack==="future") {claims.issuedAt=new Date(Date.now()+60000).toISOString();claims.expiresAt=new Date(Date.now()+90000).toISOString();}
  if(attack==="over-60-seconds")claims.expiresAt=new Date(Date.parse(claims.issuedAt)+61000).toISOString();
}
async function removeOwnedTenant(tenantId:string) {
  // Ordinary cascades are retained; remove only owned restrictive booking edges first.
  await cleanupCalendarOwnedRows([tenantId]);
  await adminQuery("delete from public.tenants where id=$1",[tenantId]);
}
async function cleanupCalendarOwnedRows(tenantIds: readonly string[]) {
  if(!tenantIds.length||tenantIds.some(id=>!/^[a-f0-9-]{36}$/i.test(id)))throw new Error("Owned tenant UUIDs required");
  // Connection-local trigger mode follows the established immutable-report
  // fixture cleanup. It never alters a trigger or another session. Every delete
  // remains explicitly confined to the independently allocated tenant UUIDs.
  const tables=["calendar_feed_tokens","audit_events","time_reports","booking_conflict_resolutions","booking_conflicts","booking_assignees","bookings","booking_series","job_members","job_required_work_roles","job_access_windows","job_dependencies","jobs","facilities","contacts","customers","person_work_hours","person_profiles","work_roles"];
  await adminSession(async({query})=>{
    await query("begin");
    try {await query("set local session_replication_role=replica");for(const table of tables)await query(`delete from public.${table} where tenant_id=any($1::uuid[])`,[tenantIds]);await query("commit");}
    catch(error){await query("rollback");throw error;}
  });
  for(const table of tables)if((await adminQuery(`select 1 from public.${table} where tenant_id=any($1::uuid[]) limit 1`,[tenantIds])).length)throw new Error("Owned calendar row cleanup incomplete");
}

async function calendarAcl(): Promise<AclFacts> {
  const tables=await adminQuery<AclFacts["tables"][number]>(`select c.relname name,c.relrowsecurity "rlsEnabled",
   has_table_privilege('anon',c.oid,'SELECT') "anonSelect",
   has_table_privilege('authenticated',c.oid,'INSERT,UPDATE,DELETE') "authenticatedDml",
   has_table_privilege('anon',c.oid,'INSERT,UPDATE,DELETE') "anonDml",
   exists(select 1 from aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a where a.grantee=0 and a.privilege_type in ('SELECT','INSERT','UPDATE','DELETE')) "publicInheritedDml",
   exists(select 1 from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped and has_column_privilege('authenticated',c.oid,a.attname,'SELECT')) "authenticatedSensitiveColumns"
   from pg_class c where c.oid in ('public.calendar_feed_tokens'::regclass,'public.calendar_feed_ip_windows'::regclass) order by c.relname`);
  const [owner]=await adminQuery<AclFacts["owner"]>(`select rolname name,rolcanlogin login,rolinherit inherit,rolsuper superuser,rolbypassrls "bypassRls",
   has_schema_privilege(oid,'public','CREATE') "publicSchemaCreate",
   (pg_has_role('anon',oid,'MEMBER') or pg_has_role('authenticated',oid,'MEMBER') or pg_has_role('service_role',oid,'MEMBER')) "assumableByJwtRoles",
   has_table_privilege(oid,'public.contacts','SELECT') "unrelatedTableRead",has_table_privilege(oid,'vault.decrypted_secrets','SELECT') "generalVaultRead"
   from pg_roles where rolname='calendar_feed_owner'`);
  const allowed:Record<string,string[]>={tenants:["id"],tenant_memberships:["id","tenant_id","user_id","status","role"],membership_roles:["tenant_id","membership_id","role"],person_profiles:["id","tenant_id","membership_id","archived_at"],booking_assignees:["tenant_id","booking_id","person_profile_id"],bookings:["id","tenant_id","starts_at","ends_at","all_day","updated_at","status","work_role_id","job_id","customer_id","facility_id"],jobs:["id","tenant_id","title","customer_id","facility_id","updated_at"],customers:["id","tenant_id","display_name","updated_at"],work_roles:["id","tenant_id","display_name","updated_at"],facilities:["id","tenant_id","address_line1","address_line2","postal_code","city","updated_at"],calendar_feed_tokens:["*"],calendar_feed_ip_windows:["*"]};
  const effective=await adminQuery<{table:string;column:string}>(`select c.relname "table",a.attname "column" from pg_class c join pg_namespace n on n.oid=c.relnamespace join pg_attribute a on a.attrelid=c.oid where n.nspname='public' and c.relkind in ('r','p') and a.attnum>0 and not a.attisdropped and has_column_privilege('calendar_feed_owner',c.oid,a.attname,'SELECT')`);
  owner.effectiveReadOutsideAllowedColumns=effective.some(row=>!allowed[row.table]?.some(column=>column==='*'||column===row.column));
  owner.filteredHelperOnly=!owner.generalVaultRead;
  const definitions:Record<string,AclFacts["functions"][number]["purpose"]>={fetch_calendar_feed:"fetch",manage_calendar_feed:"manage",read_calendar_feed_status:"status",read_calendar_feed_abuse:"abuse"};
  const functions=await adminQuery<Omit<AclFacts["functions"][number],"purpose"> & {name:string}>(`select p.proname name,r.rolname owner,p.prosecdef "securityDefiner",(select count(*)=count(distinct a.grantee) and count(*)=case when p.proname=any(array['calendar_feed_attestation_payload','calendar_feed_verify_attestation_internal','calendar_feed_subject_internal','calendar_feed_now_internal']) then 1 else 2 end
     and count(*) filter(where a.grantee=p.proowner)=1 and coalesce(bool_and(a.grantor=p.proowner and a.privilege_type='EXECUTE' and not a.is_grantable and
      (a.grantee=p.proowner or a.grantee=case when p.proname='fetch_calendar_feed' then 'anon'::regrole::oid when p.proname=any(array['calendar_feed_secret_internal','calendar_feed_actor_internal']) then 'calendar_feed_owner'::regrole::oid else 'authenticated'::regrole::oid end)),false)
     from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a) "rawAclExact",
    has_function_privilege(p.proowner,p.oid,'EXECUTE') "ownerExecute",has_function_privilege('service_role',p.oid,'EXECUTE') "serviceRoleExecute",p.provolatile::text volatility,coalesce('search_path=""'=any(p.proconfig),false) "emptySearchPath",has_function_privilege('anon',p.oid,'EXECUTE') "anonExecute",has_function_privilege('authenticated',p.oid,'EXECUTE') "authenticatedExecute",exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where grantee=0 and privilege_type='EXECUTE') "publicExecute" from pg_proc p join pg_roles r on r.oid=p.proowner where p.pronamespace='public'::regnamespace and p.proname=any($1::text[])`,[Object.keys(definitions)]);
  const helperNames:Record<string,AclFacts["helpers"][number]["purpose"]>={calendar_feed_attestation_payload:"canonical",calendar_feed_verify_attestation_internal:"verifier",calendar_feed_secret_internal:"filtered-secret",calendar_feed_actor_internal:"actor",calendar_feed_subject_internal:"subject",calendar_feed_now_internal:"clock"};
  const helpers=await adminQuery<AclFacts["helpers"][number] & {name:string;source:string}>(`select p.proname name,pg_catalog.pg_get_userbyid(p.proowner) owner,p.prosecdef "securityDefiner",(select count(*)=count(distinct a.grantee) and count(*)=case when p.proname=any(array['calendar_feed_attestation_payload','calendar_feed_verify_attestation_internal','calendar_feed_subject_internal','calendar_feed_now_internal']) then 1 else 2 end
     and count(*) filter(where a.grantee=p.proowner)=1 and coalesce(bool_and(a.grantor=p.proowner and a.privilege_type='EXECUTE' and not a.is_grantable and
      (a.grantee=p.proowner or a.grantee=case when p.proname='fetch_calendar_feed' then 'anon'::regrole::oid when p.proname=any(array['calendar_feed_secret_internal','calendar_feed_actor_internal']) then 'calendar_feed_owner'::regrole::oid else 'authenticated'::regrole::oid end)),false)
     from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a) "rawAclExact",
    has_function_privilege(p.proowner,p.oid,'EXECUTE') "ownerExecute",has_function_privilege('service_role',p.oid,'EXECUTE') "serviceRoleExecute",p.provolatile::text volatility,
   coalesce('search_path=""'=any(p.proconfig),false) "emptySearchPath",
   (p.prolang=(select oid from pg_catalog.pg_language where lanname='sql') and p.provolatile='s') "sqlStable",
   (p.prosqlbody is not null) preparsed,
   exists(select 1 from pg_catalog.pg_depend d where d.classid='pg_catalog.pg_proc'::regclass and d.objid=p.oid
    and d.refclassid='pg_catalog.pg_proc'::regclass and d.refobjid='auth.uid()'::regprocedure::oid and d.deptype='n') "canonicalUidDependency",
   (has_function_privilege('anon',p.oid,'EXECUTE') or has_function_privilege('authenticated',p.oid,'EXECUTE')) "jwtExecute",exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where grantee=0 and privilege_type='EXECUTE') "publicExecute",has_function_privilege('calendar_feed_owner',p.oid,'EXECUTE') "feedOwnerExecute",has_function_privilege('service_role',p.oid,'EXECUTE') "otherRoleInheritedExecute",p.prosrc source from pg_proc p where p.pronamespace='public'::regnamespace and p.proname=any($1::text[])`,[Object.keys(helperNames)]);
  return {tables,owner,functions:functions.map(fn=>({...fn,purpose:definitions[fn.name]})),helpers:helpers.map(helper=>({...helper,purpose:helperNames[helper.name],exactConfiguredKeyFilter:helper.name!=="calendar_feed_secret_internal"||helper.source.includes("name='calendar_feed_attestation_' || p_key_id")})),ipColumns:(await adminQuery<{column_name:string}>("select column_name from information_schema.columns where table_schema='public' and table_name='calendar_feed_ip_windows'")).map(row=>row.column_name)};
}

/** Both allocated files are serial. Never expose the shared unknown bucket to
 * a row-isolated fixture; restore its exact prior state after requests settle. */
async function withOwnedUnknownWindow<T>(fx: BoundFixture, run: () => Promise<T>): Promise<T> {
  const ipHash=hashFeedIp(null,fx.secret);
  const [before]=await calendarFixtureStep("serial-window-setup", () => adminQuery<{window_start:string;request_count:string}>("select window_start::text,request_count::text from public.calendar_feed_ip_windows where ip_hash=$1",[ipHash]));
  let result:T|undefined;const errors:Error[]=[];
  try {
    await calendarFixtureStep("serial-window-setup", () => adminQuery("delete from public.calendar_feed_ip_windows where ip_hash=$1",[ipHash]));
    result=await calendarWorkScope(fx,run);
  }catch(error){errors.push(redactFailure(error));}
  try{await calendarSettle(fx);}catch(error){errors.push(redactFailure(error));}
  if(calendarSharedCustody)throw new AggregateError([...errors,calendarOwnerRefused()],"Unknown-IP custody retained; no destructive restore");
  try {
    await adminSession(async({query})=>{
      await query("begin");try {
        await query("delete from public.calendar_feed_ip_windows where ip_hash=$1",[ipHash]);
        if(before)await query("insert into public.calendar_feed_ip_windows(ip_hash,window_start,request_count) values($1,$2,$3)",[ipHash,before.window_start,before.request_count]);
        await query("commit");
      }catch(error){await query("rollback");throw error;}
    });
  }catch(error){errors.push(calendarFixtureDiagnostic("serial-window-restore", error));}
  if(errors.length)throw new AggregateError(errors,"Unknown-IP scenario and cleanup outcomes retained; values redacted");
  return result as T;
}

const calendarCanonicalSourceUrl=new URL("../../supabase/migrations/20261020220000_personal_calendar_feed.sql",import.meta.url);

// Owner-scoped serial operations. No production privilege or pool-mode change.
/** Ordinary transport loss never establishes backend completion, even when its
 * JS promise rejects/removes itself or the scenario catches that rejection. */
function calendarRetainTransportCustody():void {
  const purpose=calendarOwnedStates.keys().next().value??"fetch";
  calendarSharedCustody??={purpose,row:calendarOwnedStates.get(purpose)?.canonical,phase:"ordinary-transport-unverified"};
}
async function calendarOrdinaryResponse(request:()=>Promise<Response>):Promise<FeedResponse> {
  try {
    const result=await request(),status=result.status;
    if(!Number.isInteger(status)||status<100||status>599)throw calendarOwnerRefused();
    return{status,headers:Object.fromEntries(result.headers.entries()),body:await result.text()};
  }catch{calendarRetainTransportCustody();throw calendarFixtureOrigin("scenario-http-transport");}
}
/** Closed existing dependency port, not a client/thenable observer. Same anon,
 * receiver/arguments, one RPC/await, identical fulfillment/rejection objects. */
function calendarFetchPort(anon:Pick<TestServerClient,"rpc">) {
  return {rpc:async(name:string,args:Record<string,unknown>)=>{
    if(name!=="fetch_calendar_feed"){calendarRetainTransportCustody();throw calendarOwnerRefused();}
    try {
      const result=await anon.rpc(name,args);
      try {
        const status=result&&typeof result==="object"?Object.getOwnPropertyDescriptor(result,"status"):undefined;
        if(!status||!("value" in status)||typeof status.value!=="number"||!Number.isInteger(status.value)||status.value<100||status.value>599)calendarRetainTransportCustody();
      }catch{calendarRetainTransportCustody();}
      return result;
    }catch(error){calendarRetainTransportCustody();throw error;}
  }};
}
const calendarWorkContext=new AsyncLocalStorage<{open:boolean;int009?:CalendarInt009Capture}[]>();
export async function calendarSettle(fx:Pick<BoundFixture,"pendingRequests">,timeoutMs=20_000):Promise<void> {
  let timer:ReturnType<typeof setTimeout>|undefined;
  const drain=(async()=>{while(fx.pendingRequests.size)await Promise.allSettled([...fx.pendingRequests]);})();void drain.catch(()=>{});
  let settled=false;try{settled=await Promise.race([drain.then(()=>true),new Promise<false>(resolve=>{timer=setTimeout(()=>resolve(false),timeoutMs);})]);}finally{if(timer)clearTimeout(timer);}
  if(!settled)calendarSharedCustody??={purpose:"clock",phase:"ordinary-work-unsettled"};
  if(!settled||calendarSharedCustody)throw calendarOwnerRefused();
}
export async function calendarWorkScope<T>(fx:Pick<BoundFixture,"pendingRequests">,run:()=>Promise<T>,int009?:CalendarInt009Capture):Promise<T> {
  const scope={open:true,int009},ancestors=calendarWorkContext.getStore()??[];let result:T|undefined;const errors:Error[]=[];
  try{result=await calendarWorkContext.run([...ancestors,scope],run);}catch(error){errors.push(redactFailure(error));}
  finally{scope.open=false;try{await calendarSettle(fx);}catch(error){errors.push(redactFailure(error));}}
  if(errors.length)throw new AggregateError(errors,"Calendar ordinary callback and ALL settlement failures retained");return result as T;
}
function calendarInt009Subject(purpose:string){return purpose==="subject"?calendarWorkContext.getStore()?.find(scope=>scope.int009)?.int009:undefined;}
function calendarInt009Guard(purpose:string,guard:string){calendarInt009Subject(purpose)?.fail(guard);}
export type CalendarOwnerPurpose = "clock" | "subject" | "fetch";
type CalendarOwnerRow = {oid:string;metadata:Record<string,unknown>;definition:string;body:string;language:string;default_expr:string|null;identityQualified:boolean;ownerQualified:boolean;setQualified:boolean;notInherited:boolean;schemaQualified:boolean;noCreate:boolean;aclQualified:boolean};
const calendarOwnerTargets={clock:"public.calendar_feed_now_internal()",subject:"public.calendar_feed_subject_internal(uuid,uuid,uuid,boolean)",fetch:"public.fetch_calendar_feed(text,text,jsonb,text)"} as const;
let calendarSharedCustody: {purpose:CalendarOwnerPurpose;row?:CalendarOwnerRow;phase:string}|null=null;
const calendarOwnedStates=new Map<CalendarOwnerPurpose,{canonical:CalendarOwnerRow;current:CalendarOwnerRow}>();
const calendarOwnerRefused=()=>new Error("Calendar serial owner prerequisite or cleanup unverified; values redacted");
function calendarOwnerMetadata(row:CalendarOwnerRow,bodyOnly=false){const result={...row.metadata};delete result.prosrc;if(bodyOnly){delete result.prolang;delete result.provolatile;}return JSON.stringify(result);}
function calendarOwnerData(value:unknown,depth=0):unknown {
  if(value===null||typeof value==="string"||typeof value==="boolean"||typeof value==="number"&&Number.isFinite(value))return value;
  if(!value||typeof value!=="object"||depth>4)throw calendarOwnerRefused();
  const descriptors=Object.getOwnPropertyDescriptors(value),keys=Reflect.ownKeys(descriptors);
  if(keys.some(key=>typeof key!=="string"||!("value" in descriptors[key])))throw calendarOwnerRefused();
  if(Array.isArray(value)){const length=descriptors.length.value;if(typeof length!=="number"||length>256||keys.length!==length+1)throw calendarOwnerRefused();return Array.from({length},(_,i)=>{if(!Object.hasOwn(descriptors,String(i)))throw calendarOwnerRefused();return calendarOwnerData(descriptors[String(i)].value,depth+1);});}
  return Object.fromEntries(keys.map(key=>[key,calendarOwnerData(descriptors[key as string].value,depth+1)]));
}
function calendarOwnerFacts(rows:unknown,purpose:CalendarOwnerPurpose,expectedBody:string,expected?:CalendarOwnerRow,subjectFault=false):CalendarOwnerRow {
  if(!Array.isArray(rows)||rows.length!==1){calendarInt009Guard(purpose,"ROW_COUNT");throw calendarOwnerRefused();}
  const entry=Object.getOwnPropertyDescriptor(rows,"0");if(!entry||!("value" in entry)||!entry.value||typeof entry.value!=="object"){calendarInt009Guard(purpose,"ROW_ENTRY");throw calendarOwnerRefused();}
  const fields=Object.getOwnPropertyDescriptors(entry.value),names=["oid","metadata","definition","body","language","default_expr","identityQualified","ownerQualified","setQualified","notInherited","schemaQualified","noCreate","aclQualified"];
  if(Reflect.ownKeys(fields).length!==names.length||!names.every(name=>Object.hasOwn(fields,name)&&"value" in fields[name])){calendarInt009Guard(purpose,"ROW_FIELDS");throw calendarOwnerRefused();}
  const row=Object.fromEntries(names.map(name=>[name,fields[name].value])) as CalendarOwnerRow;
  if(!["identityQualified","ownerQualified","setQualified","notInherited","noCreate","aclQualified"].every(name=>(row as unknown as Record<string,unknown>)[name]===true)||typeof row.schemaQualified!=="boolean"||typeof row.oid!=="string"||!/^\d+$/.test(row.oid)||typeof row.definition!=="string"||row.body!==expectedBody||!row.metadata||typeof row.metadata!=="object"||Array.isArray(row.metadata)){calendarInt009Guard(purpose,"ROW_QUALIFICATION");throw calendarOwnerRefused();}
  row.metadata=calendarOwnerData(row.metadata) as Record<string,unknown>;
  const m=Object.getOwnPropertyDescriptors(row.metadata);
  if(Reflect.ownKeys(m).some(name=>typeof name!=="string"||!("value" in m[name]))){calendarInt009Guard(purpose,"METADATA_SHAPE");throw calendarOwnerRefused();}
  const value=(name:string)=>{if(!Object.hasOwn(m,name)){calendarInt009Guard(purpose,"MISSING_METADATA");throw calendarOwnerRefused();}return m[name].value;};
  const namesExpected=purpose==="clock"?null:purpose==="subject"?["p_tenant","p_membership","p_actor","p_admin"]:["p_token_hash","p_ip_hash","p_claims","p_signature"];
  const fixed:Record<string,unknown>={proname:purpose==="clock"?"calendar_feed_now_internal":purpose==="subject"?"calendar_feed_subject_internal":"fetch_calendar_feed",prokind:"f",proretset:false,provariadic:0,proallargtypes:null,proargmodes:null,pronargs:purpose==="clock"?0:4,proargtypes:purpose==="clock"?"":purpose==="subject"?"2950 2950 2950 16":"25 25 3802 25",proargnames:namesExpected,prorettype:purpose==="clock"?1184:purpose==="subject"?16:3802,pronargdefaults:purpose==="subject"?2:0,prosecdef:purpose==="fetch",provolatile:purpose==="subject"&&!subjectFault?"s":"v",proconfig:['search_path=""'],proisstrict:false,proleakproof:false,proparallel:"u",prosupport:0,procost:100,prorows:0,protrftypes:null,prosqlbody:null};
  for(const [name,want]of Object.entries(fixed))if(JSON.stringify(value(name))!==JSON.stringify(want)){calendarInt009Guard(purpose,"FIELD:"+name);throw calendarOwnerRefused();}
  if(row.default_expr!==(purpose==="subject"?"NULL::uuid, false":null)||row.language!==(purpose==="fetch"||subjectFault?"plpgsql":"sql")){calendarInt009Guard(purpose,"DEFAULT_LANGUAGE");throw calendarOwnerRefused();}
  if(expected&&(row.oid!==expected.oid||calendarOwnerMetadata(row,purpose==="subject"&&(subjectFault||expected.language==="plpgsql"))!==calendarOwnerMetadata(expected,purpose==="subject"&&(subjectFault||expected.language==="plpgsql")))){calendarInt009Guard(purpose,"OID_METADATA");throw calendarOwnerRefused();}
  return row;
}
const calendarOwnerCatalogSql=`select p.oid::text oid,(to_jsonb(p)||jsonb_build_object('provariadic',p.provariadic::bigint,'prorettype',p.prorettype::bigint,'prosupport',p.prosupport::oid::bigint,'proargtypes',p.proargtypes::text)) metadata,pg_get_functiondef(p.oid) definition,p.prosrc body,l.lanname language,pg_get_expr(p.proargdefaults,0) default_expr,
 (session_user='postgres' and current_user='postgres' and e.rolcanlogin and not e.rolsuper) "identityQualified",
 (p.proowner=o.oid and p.pronamespace='public'::regnamespace and not(o.rolcanlogin or o.rolinherit or o.rolsuper or o.rolcreatedb or o.rolcreaterole or o.rolreplication or o.rolbypassrls)) "ownerQualified",
 (pg_has_role(current_user,o.oid,'SET') and exists(select 1 from pg_auth_members where roleid=o.oid and member=e.oid and set_option and not inherit_option)) "setQualified",
 (not pg_has_role(current_user,o.oid,'USAGE') and not exists(select 1 from pg_auth_members where member=o.oid or roleid=o.oid and (member<>e.oid or inherit_option))) "notInherited",
 (pg_has_role(current_user,n.nspowner,'USAGE') or has_schema_privilege(current_user,n.oid,'CREATE WITH GRANT OPTION')) "schemaQualified",
 not has_schema_privilege(o.oid,n.oid,'CREATE') "noCreate",
 ((select count(*)=case when $2='fetch' then 2 else 1 end and count(*)=count(distinct a.grantee) and count(*) filter(where a.grantee=o.oid)=1 and coalesce(bool_and(a.grantor=o.oid and a.privilege_type='EXECUTE' and not a.is_grantable and (a.grantee=o.oid or $2='fetch' and a.grantee='anon'::regrole)),false) from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a)
  and has_function_privilege(o.oid,p.oid,'EXECUTE') and has_function_privilege('anon',p.oid,'EXECUTE')=($2='fetch') and not has_function_privilege('authenticated',p.oid,'EXECUTE') and not has_function_privilege('service_role',p.oid,'EXECUTE')) "aclQualified"
 from pg_proc p join pg_language l on l.oid=p.prolang join pg_roles o on o.rolname='calendar_feed_owner' join pg_roles e on e.rolname=current_user join pg_namespace n on n.oid='public'::regnamespace where p.oid=to_regprocedure($1)
 and (select count(*) from pg_proc x where x.pronamespace=n.oid and x.proname=p.proname)=1`;
export async function calendarOwnerAtomic(purpose:CalendarOwnerPurpose,canonicalBody:string,operation:{kind:"capture"}|{kind:"replace";body:string;expected:CalendarOwnerRow;subjectFault?:boolean}|{kind:"read";expected?:CalendarOwnerRow;counterKeys?:{tokenHash:string;ipHash:string}},retired=adminRetiredSession) {
  const trace=calendarInt009Subject(purpose);trace?.at("UNREACHED");
  if(calendarSharedCustody){trace?.fail("STATE");throw calendarOwnerRefused();}
  let captured:CalendarOwnerRow|undefined,phase="preflight",commitAttempted=false,rollbackVerified=false;const failures:Error[]=[];
  try{return await retired(async({query})=>{
    try {
      trace?.at("BEGIN");await query("begin");trace?.at("TIMEOUTS");await query("set local statement_timeout='5s'; set local lock_timeout='1s'; set local idle_in_transaction_session_timeout='5s'");
      const expected=operation.kind==="capture"?undefined:operation.expected;
      const expectedFault=purpose==="subject"&&expected?.language==="plpgsql";
      trace?.at("PRE_CATALOG");captured=calendarOwnerFacts(await query(calendarOwnerCatalogSql,[calendarOwnerTargets[purpose],purpose]),purpose,expected?.body??canonicalBody,expected,expectedFault);
      let row=captured,now:unknown,counterRows:Array<{token_count:string|null;token_window_start:string|null;ip_count:string|null;ip_window_start:string|null;database_now:string}>|undefined;
      if(operation.kind!=="capture"){
        if(operation.kind==="replace"&&!row.schemaQualified){trace?.fail("SCHEMA_AUTHORITY");throw calendarOwnerRefused();}
        if(operation.kind==="replace"){trace?.at("CREATE_GRANT");await query("grant create on schema public to calendar_feed_owner");}
        trace?.at("SET_ROLE");await query("set local role calendar_feed_owner");
        trace?.at("VERIFY_ROLE");const switched=await query("select session_user='postgres' and current_user='calendar_feed_owner' as qualified");
        if(switched.length!==1||switched[0].qualified!==true){trace?.fail("ROLE_SWITCH");throw calendarOwnerRefused();}
        phase="owner-operation";
        if(operation.kind==="read"){
          if(purpose!=="clock")throw calendarOwnerRefused();
          if(operation.counterKeys){
            const keys=operation.counterKeys;if(!/^[0-9a-f]{64}$/.test(keys.tokenHash)||!/^[0-9a-f]{64}$/.test(keys.ipHash))throw calendarOwnerRefused();
            const permissions=await query(`select has_table_privilege(current_user,'public.calendar_feed_tokens','SELECT')
              and has_table_privilege(current_user,'public.calendar_feed_ip_windows','SELECT')
              and row_security_active('public.calendar_feed_tokens'::regclass) and row_security_active('public.calendar_feed_ip_windows'::regclass)
              and (select count(*)=2 and bool_and(c.relkind='r' and c.relrowsecurity and c.relforcerowsecurity)
                from pg_class c where c.oid in ('public.calendar_feed_tokens'::regclass,'public.calendar_feed_ip_windows'::regclass)) as qualified`);
            if(permissions.length!==1||permissions[0].qualified!==true)throw calendarOwnerRefused();
            counterRows=await query<{token_count:string|null;token_window_start:string|null;ip_count:string|null;ip_window_start:string|null;database_now:string}>(
              `select t.request_count::text as token_count,t.window_start as token_window_start,
                i.request_count::text as ip_count,i.window_start as ip_window_start,
                public.calendar_feed_now_internal() as database_now
              from (values (1)) as sample(n)
              left join public.calendar_feed_tokens t on t.token_hash=$1
              left join public.calendar_feed_ip_windows i on i.ip_hash=$2`,[keys.tokenHash,keys.ipHash]);
            if(counterRows.length!==1)throw calendarOwnerRefused();now=counterRows[0].database_now;
          } else {const clocks=await query("select public.calendar_feed_now_internal() now");if(clocks.length!==1)throw calendarOwnerRefused();now=clocks[0].now;}
        } else {
          trace?.at("DEFINITION");const definition=calendarOwnerDefinition(captured,operation.body,!!operation.subjectFault);
          trace?.at("REPLACE_DDL");await query(definition);
        }
        trace?.at("RESET_ROLE");await query("reset role");
        if(operation.kind==="replace"){trace?.at("CREATE_REVOKE");await query("revoke create on schema public from calendar_feed_owner");}
        trace?.at("POST_CATALOG");row=calendarOwnerFacts(await query(calendarOwnerCatalogSql,[calendarOwnerTargets[purpose],purpose]),purpose,operation.kind==="replace"?operation.body:captured.body,captured,operation.kind==="replace"?!!operation.subjectFault:expectedFault);
      }
      phase="commit";commitAttempted=true;trace?.at("COMMIT_ATTEMPT");await query("commit");trace?.at("WRAPPER_OUTCOME_UNKNOWN");return counterRows?{row,now,counterRows}:{row,now};
    } catch (error) {
      trace?.fail("UNKNOWN",error);
      const cleanup:Error[]=[];
      try{await query("rollback");}catch(error){trace?.cleanup("ROLLBACK",error);cleanup.push(calendarOwnerRefused());}
      try{await query("reset role");}catch(error){trace?.cleanup("RESET_ROLE",error);cleanup.push(calendarOwnerRefused());}
      try{const expected=operation.kind==="capture"?undefined:operation.expected;calendarOwnerFacts(await query(calendarOwnerCatalogSql,[calendarOwnerTargets[purpose],purpose]),purpose,captured?.body??expected?.body??canonicalBody,captured??expected,purpose==="subject"&&(captured??expected)?.language==="plpgsql");}catch(error){trace?.cleanup("REQUALIFY",error);cleanup.push(calendarOwnerRefused());}
      rollbackVerified=cleanup.length===0;
      failures.push(calendarOwnerRefused(),...cleanup);throw new AggregateError(failures,"Calendar owner operation and ALL cleanup failures retained");
    }
  });}catch(error){
    trace?.fail("UNKNOWN");trace?.cleanup("WRAPPER_OUTCOME_UNKNOWN"); // wrapper rejection alone is not failed retirement
    if(commitAttempted||!rollbackVerified||!(error instanceof AdminRetiredSessionError)||!error.retirementVerified)calendarSharedCustody={purpose,row:captured,phase};
    throw new AggregateError([...failures,calendarOwnerRefused()],"Calendar owner operation and ALL transaction/retirement failures retained");
  }
}
export function calendarOwnerDefinition(row:CalendarOwnerRow,body:string,subjectFault=false) {
  if(typeof body!=="string"||!body||row.definition.split(row.body).length!==2)throw calendarOwnerRefused();
  let header=row.definition.slice(0,row.definition.indexOf(row.body));const tail=row.definition.slice(row.definition.indexOf(row.body)+row.body.length);
  if(subjectFault){if(!/^ LANGUAGE sql$/m.test(header)||!/^ STABLE$/m.test(header))throw calendarOwnerRefused();header=header.replace(/^ LANGUAGE sql$/m," LANGUAGE plpgsql").replace(/^ STABLE$/m," VOLATILE");}
  else if(row.language==="plpgsql"&&row.metadata.proname==="calendar_feed_subject_internal"){
    // pg_get_functiondef omits default VOLATILE; catalog qualification remains authoritative.
    const volatility=header.match(/^ (?:IMMUTABLE|STABLE|VOLATILE).*$/gm)??[];
    if(row.metadata.provolatile!=="v"||(header.match(/^ LANGUAGE /gm)??[]).length!==1||!/^ LANGUAGE plpgsql$/m.test(header)||volatility.length>1||volatility.some(line=>line!==" VOLATILE"))throw calendarOwnerRefused();
    header=header.replace(/^ LANGUAGE plpgsql$/m," LANGUAGE sql");
    header=volatility.length?header.replace(/^ VOLATILE$/m," STABLE"):header.replace(/^ LANGUAGE sql$/m," LANGUAGE sql\n STABLE");
  }
  return header+body+tail;
}
async function calendarCanonicalBody(purpose:CalendarOwnerPurpose) {
  const source=(await readFile(calendarCanonicalSourceUrl,"utf8")).replaceAll("\r\n","\n");
  const name=calendarOwnerTargets[purpose].split("(")[0],at=source.indexOf("create function "+name+"("),start=source.indexOf("as $$",at)+5,end=source.indexOf("$$;",start);
  if(at<0||start<at||end<start)throw calendarOwnerRefused();return source.slice(start,end);
}
async function calendarPublish(purpose:CalendarOwnerPurpose,body:(canonical:string)=>string,subjectFault=false) {
  const trace=calendarInt009Subject(purpose);trace?.phase("STATE_PRECHECK");
  try {
  if(calendarSharedCustody||calendarOwnedStates.has(purpose)){trace?.fail("STATE");throw calendarOwnerRefused();}
  trace?.phase("CANONICAL_SOURCE");const canonicalBody=await calendarCanonicalBody(purpose);
  trace?.phase("CAPTURE");const canonical=(await calendarOwnerAtomic(purpose,canonicalBody,{kind:"capture"})).row;
  trace?.phase("BODY_BUILD");const replacement=body(canonicalBody);
  trace?.phase("REPLACE");const current=(await calendarOwnerAtomic(purpose,canonicalBody,{kind:"replace",body:replacement,expected:canonical,subjectFault})).row;
  trace?.phase("STATE_PUBLISH");const state={canonical,current};calendarOwnedStates.set(purpose,state);return state;
  }catch(error){trace?.fail("UNKNOWN",error);throw error;}
}
async function calendarRestore(purpose:CalendarOwnerPurpose) {
  if(calendarSharedCustody)throw calendarOwnerRefused();const state=calendarOwnedStates.get(purpose);if(!state)throw calendarOwnerRefused();
  try {const restored=(await calendarOwnerAtomic(purpose,state.canonical.body,{kind:"replace",body:state.canonical.body,expected:state.current})).row;
    if(restored.oid!==state.canonical.oid||JSON.stringify(restored.metadata)!==JSON.stringify(state.canonical.metadata)||restored.definition!==state.canonical.definition)throw calendarOwnerRefused();calendarOwnedStates.delete(purpose);
  }catch{calendarSharedCustody={purpose,row:state.canonical,phase:"restore"};throw calendarOwnerRefused();}
}
async function calendarReadClock(){const state=calendarOwnedStates.get("clock"),body=state?.canonical.body??await calendarCanonicalBody("clock");return(await calendarOwnerAtomic("clock",body,{kind:"read",expected:state?.current})).now;}
// End owner-scoped serial operations.

async function calendarSerialControls(fx: BoundFixture): Promise<SerialControls> {
  const keyHash=(url:string)=>hashFeedToken(tokenFromUrl(url));
  const controls:SerialControls={
    withKeyState: async (state,run) => {
      const name=`calendar_feed_attestation_${fx.keyId}`;
      const [row]=await adminQuery<{id:string}>("select id from vault.secrets where name=$1",[name]);if(!row)throw new Error("Owned test key absent");
      let primary:unknown;let result:unknown;
      try {
        if(state==="missing"||state==="unrelated-vault-key-only")await adminQuery("select vault.update_secret($1::uuid,null,$2::text)",[row.id,`calendar_feed_unrelated_${randomUUID()}`]);
        else await adminQuery("select vault.update_secret($1::uuid,$2::text)",[row.id,Buffer.alloc(32,19).toString("base64url")]);
        result=await run();
      } catch(error) {primary=error;}
      let cleanup:unknown;try{await adminQuery("select vault.update_secret($1::uuid,$2::text,$3::text)",[row.id,fx.secret,name]);}catch(error){cleanup=error;}
      if(primary||cleanup)throw new AggregateError([...(primary?[new Error("Owned key fault/assertion failed")]:[]),...(cleanup?[new Error("Owned key restore failed")]:[])],"Calendar key fault failed; values redacted");
      return result as never;
    },
    withDatabaseTime: async (value,run) => {
      if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(value))throw new Error("Invalid test clock");
      let result:unknown;const errors:Error[]=[];
      try{await calendarPublish("clock",()=>` select '${value}'::timestamptz `);result=await calendarWorkScope(fx,run);}catch(error){errors.push(redactFailure(error));}
      if(calendarOwnedStates.has("clock")&&!calendarSharedCustody)try{await calendarRestore("clock");}catch(error){errors.push(redactFailure(error));}
      if(errors.length)throw new AggregateError(errors,"Clock primary and ALL cleanup failures retained");return result as never;
    },
    counters: async (url,ip) => {
      const [token]=await adminQuery<{request_count:string;window_start:string;spike_count:string}>("select request_count,window_start,spike_count from public.calendar_feed_tokens where token_hash=$1",[keyHash(url)]);
      const [axis]=await adminQuery<{request_count:string;ip_hash:string}>("select request_count,ip_hash from public.calendar_feed_ip_windows where ip_hash=$1",[hashFeedIp(ip,fx.secret)]);
      const clock={now:await calendarReadClock()};
      return {token:Number(token?.request_count??0),ip:Number(axis?.request_count??0),windowStart:iso(token?.window_start)!,databaseNow:iso(clock.now)!,spikeCount:Number(token?.spike_count??0),storedIpIsKeyedHash:!!axis&&/^[0-9a-f]{64}$/.test(axis.ip_hash)&&axis.ip_hash!==ip};
    },
    counterSnapshot: async (url,ip) => {
      const state=calendarOwnedStates.get("clock"),body=state?.canonical.body??await calendarCanonicalBody("clock");
      const observation=await calendarOwnerAtomic("clock",body,{kind:"read",expected:state?.current,
        counterKeys:{tokenHash:keyHash(url),ipHash:hashFeedIp(ip,fx.secret)}});
      const rows=observation.counterRows;if(!rows||rows.length!==1)throw calendarOwnerRefused();
      const row=rows[0];
      const count=(value:string|null,missingAllowed:boolean)=>{
        if(value===null&&missingAllowed)return 0;
        if(typeof value!=="string"||!/^(0|[1-9]\d*)$/.test(value))throw calendarOwnerRefused();
        const parsed=Number(value);if(!Number.isSafeInteger(parsed)||parsed<0)throw calendarOwnerRefused();return parsed;
      };
      const tokenCount=count(row.token_count,false),ipCount=count(row.ip_count,true);
      const tokenWindow=iso(row.token_window_start),ipWindow=iso(row.ip_window_start),databaseNow=iso(row.database_now);
      if(!databaseNow||(tokenWindow===null&&tokenCount!==0)||(row.ip_count===null)!==(ipWindow===null))throw calendarOwnerRefused();
      for(const window of [tokenWindow,ipWindow])if(window!==null&&Date.parse(window)%900_000!==0)throw calendarOwnerRefused();
      return {token:{count:tokenCount,windowStart:tokenWindow},ip:{count:ipCount,windowStart:ipWindow},databaseNow};
    },
    withFault: async (scope,run) => calendarFault(scope,run,fx),
    loseCommittedResponse: async (subject,intent) => {const result=await fx.manage(subject,intent);if(result.outcome!=="committed")throw new Error("No committed response to lose");},
    barrier: scope => calendarBarrier(scope,fx),
    resetOwnedUnknownIpWindow: async () => {await adminQuery("delete from public.calendar_feed_ip_windows where ip_hash=$1",[hashFeedIp(null,fx.secret)]);},
    boundedInfrastructureCounts: async () => {
      const now=await calendarReadClock();
      const [row]=await adminQuery<{live:string;expired:string}>("select count(*) filter(where window_start>=to_timestamp(floor(extract(epoch from $1::timestamptz)/900)*900)) live,count(*) filter(where window_start<to_timestamp(floor(extract(epoch from $1::timestamptz)/900)*900)) expired from public.calendar_feed_ip_windows",[now]);
      return {liveWindows:Number(row.live),expiredWindows:Number(row.expired),documentedBound:4096};
    },
  };
  for(const name of ["counters","counterSnapshot","boundedInfrastructureCounts","resetOwnedUnknownIpWindow","loseCommittedResponse"] as const){const original=controls[name] as (...args:unknown[])=>Promise<unknown>;
    (controls as unknown as Record<string,unknown>)[name]=(...args:unknown[])=>{
      if(fx.workClosed||calendarSharedCustody||calendarWorkContext.getStore()?.some(scope=>!scope.open)){const refused=Promise.reject(calendarOwnerRefused());void refused.catch(()=>{});return refused;}
      const actual=Reflect.apply(original,controls,args);fx.pendingRequests.add(actual);void actual.then(()=>fx.pendingRequests.delete(actual),()=>fx.pendingRequests.delete(actual));return actual;
    };
  }
  return controls;
}

async function calendarFault<T>(scope: Parameters<SerialControls["withFault"]>[0],run:()=>Promise<T>,fx:BoundFixture): Promise<{result:T;stageObserved:boolean;sqlstate:string;ownedObjectsRemaining:number}> {
  const suffix=randomUUID().replaceAll("-",""),fn=`cf_fault_${suffix}`,seq=`cf_seen_${suffix}`,trigger=`cf_trigger_${suffix}`;
  const projection=scope.stage==="projection-after-first-page"||scope.stage==="projection-query-canceled";
  const sqlstate=scope.stage==="projection-query-canceled"?"57014":"PT555";
  const table=scope.stage.endsWith("audit")?"audit_events":"calendar_feed_tokens";
  let installed=false,result:T|undefined,observed=false;const failures:Error[]=[];
  try {
    await adminSession(async({query})=>{
      await query("begin");try{
        await query(`create sequence public.${seq}`);
        await query(`create function public.${fn}() returns ${projection?"text":"trigger"} language plpgsql security definer set search_path='' as $$ begin ${projection?"":`if new.tenant_id<>'${scope.tenantId}'::uuid ${table==="audit_events"?`or new.correlation_id<>'${scope.correlationId}'::uuid or new.metadata->>'attemptId'<>'${scope.attemptId}'`:""} then return new; end if;`} perform nextval('public.${seq}'); raise exception 'owned calendar fault' using errcode='${sqlstate}'; end $$`);
        await query(`revoke all on function public.${fn}() from public,anon,authenticated,service_role`);
        await query(`grant execute on function public.${fn}() to calendar_feed_owner`);await query("commit");
      }catch(error){await query("rollback");throw error;}
    });
    if(projection) {
      await calendarPublish("fetch",body=>{const needle="coalesce(nullif(w.display_name,''),'Bokning')";if(body.split(needle).length!==2)throw calendarOwnerRefused();return body.replace(needle,`case when b.tenant_id='${scope.tenantId}'::uuid then public.${fn}() else ${needle} end`);});installed=true;
    } else await adminQuery(`create trigger ${trigger} before ${table==="audit_events"?"insert":"update"} on public.${table} for each row execute function public.${fn}()`);
    result=await calendarWorkScope(fx,run);const [seen]=await adminQuery<{is_called:boolean}>(`select is_called from public.${seq}`);observed=seen.is_called;
  } catch(error) {failures.push(redactFailure(error));}
  try{await calendarSettle(fx);}catch(error){failures.push(redactFailure(error));}
  if(calendarSharedCustody)throw new AggregateError([...failures,calendarOwnerRefused()],"Fault custody retained; shared definition/owned refs untouched");
  for(const action of [async()=>{if(installed)await calendarRestore("fetch");else if(!projection)await adminQuery(`drop trigger if exists ${trigger} on public.${table}`);},async()=>{await adminQuery(`drop function if exists public.${fn}()`);},async()=>{await adminQuery(`drop sequence if exists public.${seq}`);},async()=>{const rows=await adminQuery("select 1 from pg_proc where proname=$1 union all select 1 from pg_class where relname=$2 union all select 1 from pg_trigger where tgname=$3",[fn,seq,trigger]);if(rows.length)throw new Error("Owned catalog objects remain");}])try{if(calendarSharedCustody)throw calendarOwnerRefused();await action();}catch{failures.push(new Error("Owned fault cleanup failed; object values redacted"));}
  if(failures.length)throw new AggregateError(failures,"Fault primary and cleanup outcomes retained");
  return {result:result as T,stageObserved:observed,sqlstate:observed?sqlstate:"",ownedObjectsRemaining:0};
}

async function calendarBarrier(scope: Parameters<SerialControls["barrier"]>[0],fx:BoundFixture): ReturnType<SerialControls["barrier"]> {
  const suffix=randomUUID().replaceAll("-",""),fn=`cf_barrier_${suffix}`,trigger=`cf_barrier_t_${suffix}`,lock=Number.parseInt(suffix.slice(0,7),16);
  let releaseGate!:()=>void,entered!:()=>void;const gate=new Promise<void>(resolve=>{releaseGate=resolve;}),ready=new Promise<void>(resolve=>{entered=resolve;});
  const holder=adminSession(async({query})=>{await query("set statement_timeout='10s'");await query("select pg_advisory_lock(27155,$1)",[lock]);entered();try{await gate;}finally{await query("select pg_advisory_unlock(27155,$1)",[lock]);}});
  await Promise.race([ready,holder.then(()=>{throw new Error("Barrier holder exited before readiness");})]);
  let installed=false;const authority=scope.stage.endsWith("before-authority");
  const table=scope.stage==="fetch-authority-admitted"?"calendar_feed_tokens":"audit_events";
  try {if(authority) {
    await calendarPublish("subject",body=>{const expression=body.trim().replace(/^select\s+/i,"");return ` begin if p_tenant='${scope.tenantId}'::uuid and p_membership='${scope.membershipId}'::uuid then perform pg_advisory_xact_lock(27155,${lock}); end if; return (${expression}); end `;},true);installed=true;
  } else {
    const condition=table==="audit_events"?`new.tenant_id='${scope.tenantId}'::uuid and new.metadata->>'attemptId'='${scope.attemptId}'`:`new.tenant_id='${scope.tenantId}'::uuid and new.membership_id='${scope.membershipId}'::uuid`;
    await adminQuery(`create function public.${fn}() returns trigger language plpgsql security definer set search_path='' as $$ begin if ${condition} then perform pg_advisory_xact_lock(27155,${lock}); end if; return new; end $$; revoke all on function public.${fn}() from public,anon,authenticated,service_role;`);
    await adminQuery(`create trigger ${trigger} before ${table==="audit_events"?"insert":"update"} on public.${table} for each row execute function public.${fn}()`);
  }} catch(error) {
    releaseGate();const failures=[redactFailure(error)];try{await holder;}catch(error){calendarInt009Subject("subject")?.cleanup("HOLDER_RELEASE",error);failures.push(new Error("Owned holder release failed"));}
    try {if(calendarSharedCustody)throw calendarOwnerRefused();await calendarSettle(fx);if(installed)await calendarRestore("subject");else if(!authority){await adminQuery(`drop trigger if exists ${trigger} on public.${table}`);await adminQuery(`drop function if exists public.${fn}()`);}}catch(error){calendarInt009Subject("subject")?.cleanup("SETUP_CLEANUP",error);failures.push(new Error("Owned barrier setup cleanup failed"));}
    throw new AggregateError(failures,"Barrier setup and cleanup outcomes retained");
  }
  let released=false,releasePromise:Promise<void>|undefined,cleanupPromise:Promise<void>|undefined;
  const release=()=>{if(!releasePromise){released=true;releaseGate();releasePromise=holder;}return releasePromise;};
  const cleanup=()=>{if(!cleanupPromise){cleanupPromise=(async()=>{
    const errors:Error[]=[];try{await release();}catch(error){errors.push(redactFailure(error));calendarSharedCustody={purpose:"subject",phase:"barrier-holder-unverified"};}
    try{await calendarSettle(fx);}catch(error){errors.push(redactFailure(error));}
    if(!calendarSharedCustody)try{
      if(installed)await calendarRestore("subject");else {await adminQuery(`drop trigger if exists ${trigger} on public.${table}`);await adminQuery(`drop function if exists public.${fn}()`);}
      const rows=await adminQuery("select 1 from pg_proc where proname=$1 union all select 1 from pg_trigger where tgname=$2",[fn,trigger]);if(rows.length)throw calendarOwnerRefused();
    }catch(error){errors.push(redactFailure(error));calendarSharedCustody={purpose:"subject",phase:"barrier-restore-unverified"};}
    if(calendarSharedCustody)errors.push(calendarOwnerRefused());else fx.finalizers.delete(cleanup);
    if(errors.length)throw new AggregateError(errors,"Barrier primary and ALL reached cleanup failures retained");
  })();void cleanupPromise.catch(()=>{});}return cleanupPromise;};
  fx.finalizers.add(cleanup);
  if(authority)calendarInt009Subject("subject")?.close(); // entire setup returned successfully; later cleanup is not setup
  return {
    waitUntilEntered:async(timeoutMs)=>{if(released)throw calendarOwnerRefused();const deadline=Date.now()+timeoutMs;while(Date.now()<deadline){const rows=await adminQuery("select 1 from pg_locks where locktype='advisory' and classid=27155 and objid=$1 and not granted",[lock]);if(rows.length)return;await new Promise(resolve=>setTimeout(resolve,20));}throw new Error("Owned calendar barrier was not reached");},
    release,assertOwnedObjectsAbsent:cleanup,
  };
}

/** Independent small RFC5545 inspection; never calls production serializer/parser. */
export function calendarEvents(body: string): ParsedEvent[] {
  const unfolded = body.replace(/\r\n[ \t]/g, "");
  return [...unfolded.matchAll(/BEGIN:VEVENT\r\n([\s\S]*?)END:VEVENT\r\n/g)].map(match => {
    const properties: Record<string, string[]> = {};
    for (const line of match[1].split("\r\n").filter(Boolean)) {
      const colon = line.indexOf(":");
      if (colon < 1) throw new Error("Invalid RFC5545 property");
      const name = line.slice(0, colon);
      (properties[name] ??= []).push(line.slice(colon + 1));
    }
    const one = (name: string) => {
      const values = properties[name];
      if (values?.length !== 1) throw new Error(`Expected one ${name}`);
      return values[0];
    };
    return { uid: one("UID"), start: properties["DTSTART;VALUE=DATE"]?.[0] ?? one("DTSTART"),
      end: properties["DTEND;VALUE=DATE"]?.[0] ?? one("DTEND"), summary: one("SUMMARY"),
      location: properties.LOCATION?.[0] ?? null, properties };
  });
}
export function inactiveContract(response: FeedResponse) {
  // All security/cache/content headers, not volatile Date/request tracing IDs.
  const names = ["content-type", "cache-control", "pragma", "expires", "retry-after", "x-content-type-options",
    "content-security-policy", "referrer-policy", "set-cookie", "location", "etag", "last-modified"];
  return { status: response.status, body: response.body,
    headers: Object.fromEntries(names.map(name => [name, response.headers[name] ?? null])) };
}
export function tokenFromUrl(url: string): string {
  const path = new URL(url).pathname;
  const match = /^\/calendar\/feed\/([A-Za-z0-9_-]{43})$/.exec(path);
  if (!match) throw calendarFixtureOrigin("scenario-canonical-token-route");
  return match[1];
}
export function issuedUrl(result: ManagementObservation): string {
  const outcome = result.outcome;
  if (outcome !== "committed") {
    throw calendarFixtureOrigin(outcome === "denied" ? "scenario-issued-denied" : outcome === "unavailable" ? "scenario-issued-unavailable" : outcome === "conflict" ? "scenario-issued-conflict" : outcome === "replayed" ? "scenario-issued-replayed" : "scenario-issued-unknown-noncommitted");
  }
  if (!result.issuedUrl) throw calendarFixtureOrigin("scenario-issued-committed-missing-url");
  return result.issuedUrl;
}


// Cause-proof decision seam: no native error text or inferred SQL engine phase.
export function calendarCauseProofSelection(events: readonly CalendarFeedTraceEvent[]): "status" | "manage" | "not-selected" {
  if (!events.includes("context-match") || events.includes("context-mismatch") || events.includes("membership-mismatch") || events.includes("truncated")) return "not-selected";
  if (events.includes("status-rpc42501")) return "status";
  if (events.includes("manage-rpc42501") && events.includes("membership-match")) return "manage";
  return "not-selected";
}
export async function calendarCauseProofIdle(client: { readyForQuery?: boolean }, now = Date.now, sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))) {
  const deadline = now() + 10_000;
  // Installed pg8.22 only sets readyForQuery after the server protocol boundary.
  // A query_timeout rejection alone is NOT proof that its server query ended.
  while (client.readyForQuery !== true && now() < deadline) await sleep(20);
  return client.readyForQuery === true;
}
export const calendarStatusPermissionNames = ["caller_public_usage", "caller_status_execute", "owner_public_usage", "owner_actor_execute", "owner_uid_execute", "owner_subject_execute", "owner_lock_execute", "owner_hash_execute", "owner_tenant_id_select", "owner_member_id_select", "owner_member_tenant_select", "owner_member_user_select", "owner_member_status_select", "owner_member_role_select", "owner_union_tenant_select", "owner_union_member_select", "owner_union_role_select", "owner_tokens_select"] as const;
export type CalendarStatusDiscriminator = { schema: "status-origin-v2"; origin: "PLPGSQL_RAISE" | "ACL_ENGINE" | "UNKNOWN"; permissions: Record<typeof calendarStatusPermissionNames[number], boolean> };
export function calendarStatusErrorOrigin(error: unknown): CalendarStatusDiscriminator["origin"] {
  try {
    const code = Object.getOwnPropertyDescriptor(error, "code"), routine = Object.getOwnPropertyDescriptor(error, "routine");
    if (!code || !("value" in code) || code.value !== "42501" || !routine || !("value" in routine)) return "UNKNOWN";
    return routine.value === "exec_stmt_raise" ? "PLPGSQL_RAISE" : routine.value === "aclcheck_error" || routine.value === "aclcheck_error_col" ? "ACL_ENGINE" : "UNKNOWN";
  } catch { return "UNKNOWN"; }
}
export async function calendarCauseProofRestricted(connection: { query(sql: string, params: unknown[]): Promise<{ rows: unknown }> }, baseline: string, userId: string) {
  const original = "select session_user=current_user and current_user='authenticated' and not a.rolsuper and not a.rolbypassrls and not b.rolsuper and not b.rolbypassrls and auth.uid()=$1::uuid and current_setting('request.jwt.claims')::jsonb->>'role'='authenticated' and current_setting('log_statement')='none' and current_setting('log_min_error_statement')='panic' and current_setting('log_parameter_max_length')='0' and current_setting('log_parameter_max_length_on_error')='0' as qualified from pg_roles a join pg_roles b on b.rolname=current_user where a.rolname=session_user";
  const facts = baseline === "status" ? `, pg_catalog.has_schema_privilege(current_user,'public','USAGE') as caller_public_usage, pg_catalog.has_function_privilege(current_user,'public.read_calendar_feed_status(uuid,uuid)','EXECUTE') as caller_status_execute, pg_catalog.has_schema_privilege('calendar_feed_owner','public','USAGE') as owner_public_usage, pg_catalog.has_function_privilege('calendar_feed_owner','public.calendar_feed_actor_internal()','EXECUTE') as owner_actor_execute, pg_catalog.has_function_privilege('calendar_feed_owner','auth.uid()','EXECUTE') as owner_uid_execute, pg_catalog.has_function_privilege('calendar_feed_owner','public.calendar_feed_subject_internal(uuid,uuid,uuid,boolean)','EXECUTE') as owner_subject_execute, pg_catalog.has_function_privilege('calendar_feed_owner','pg_catalog.pg_advisory_xact_lock(bigint)','EXECUTE') as owner_lock_execute, pg_catalog.has_function_privilege('calendar_feed_owner','pg_catalog.hashtextextended(text,bigint)','EXECUTE') as owner_hash_execute, pg_catalog.has_column_privilege('calendar_feed_owner','public.tenants','id','SELECT') as owner_tenant_id_select, pg_catalog.has_column_privilege('calendar_feed_owner','public.tenant_memberships','id','SELECT') as owner_member_id_select, pg_catalog.has_column_privilege('calendar_feed_owner','public.tenant_memberships','tenant_id','SELECT') as owner_member_tenant_select, pg_catalog.has_column_privilege('calendar_feed_owner','public.tenant_memberships','user_id','SELECT') as owner_member_user_select, pg_catalog.has_column_privilege('calendar_feed_owner','public.tenant_memberships','status','SELECT') as owner_member_status_select, pg_catalog.has_column_privilege('calendar_feed_owner','public.tenant_memberships','role','SELECT') as owner_member_role_select, pg_catalog.has_column_privilege('calendar_feed_owner','public.membership_roles','tenant_id','SELECT') as owner_union_tenant_select, pg_catalog.has_column_privilege('calendar_feed_owner','public.membership_roles','membership_id','SELECT') as owner_union_member_select, pg_catalog.has_column_privilege('calendar_feed_owner','public.membership_roles','role','SELECT') as owner_union_role_select, pg_catalog.has_table_privilege('calendar_feed_owner','public.calendar_feed_tokens','SELECT') as owner_tokens_select` : "";
  const result = await connection.query(original.replace(" as qualified from", " as qualified" + facts + " from"), [userId]);
  const rows = result.rows;
  const length = Object.getOwnPropertyDescriptor(rows, "length"), element = Object.getOwnPropertyDescriptor(rows, "0");
  if (!Array.isArray(rows) || !length || !("value" in length) || length.value !== 1 || !element || !("value" in element)) throw Error("Restricted identity refused");
  const fields = Object.getOwnPropertyDescriptors(element.value), names = baseline === "status" ? ["qualified", ...calendarStatusPermissionNames] : ["qualified"];
  if (Reflect.ownKeys(fields).length !== names.length || !names.every(name => Object.hasOwn(fields,name) && "value" in fields[name] && typeof fields[name].value === "boolean") || fields.qualified.value !== true) throw Error("Restricted identity refused");
  if (baseline !== "status") return null;
  return Object.fromEntries(calendarStatusPermissionNames.map(name => [name,fields[name].value])) as CalendarStatusDiscriminator["permissions"];
}
export function calendarCauseProofExpectedBody(migration: string, name: string) {
  const calls: Record<string, number> = { read_calendar_feed_status: 3, manage_calendar_feed: 2, read_calendar_feed_abuse: 3 };
  if (!Object.hasOwn(calls,name)) throw Error("Original function source refused");
  const start = migration.indexOf("create function public."+name+"("), body = migration.indexOf("as $$",start), end = migration.indexOf("$$;",body+5);
  if (start < 0 || body < start || end < body) throw Error("Original function source refused");
  const original = migration.slice(body+5,end);
  if (original.split("auth.uid()").length-1 !== calls[name]) throw Error("Original actor call count refused");
  return original.replaceAll("auth.uid()","public.calendar_feed_actor_internal()");
}
export function calendarCauseProofSourceMatches(row: { proname: string; owner: string; prosecdef: boolean; proconfig?: string[]; prosrc: string }, migration: string) {
  return row.owner === "calendar_feed_owner" && row.prosecdef === true && row.proconfig?.includes('search_path=""') === true
    && row.prosrc.trim() === calendarCauseProofExpectedBody(migration,row.proname).trim();
}
export async function calendarCauseProofBaseline(connection: { query(sql: string, params: unknown[] | undefined): Promise<unknown> }, baseline: string, values: unknown[], permissions: CalendarStatusDiscriminator["permissions"] | null) {
  let sqlState: string | null = null, outcome = "NONREPRODUCED", origin: CalendarStatusDiscriminator["origin"] = "UNKNOWN";
  try {
    if (baseline === "status") await connection.query("select public.read_calendar_feed_status($1::uuid,$2::uuid)",values);
    else await connection.query("select public.manage_calendar_feed($1::uuid,$2::uuid,$3::uuid,$4::text,$5::integer,$6::uuid,$7::text,$8::uuid,$9::jsonb,$10::text)",values);
  } catch (error) {
    let code: unknown; try { code = Object.getOwnPropertyDescriptor(error,"code")?.value; } catch { /* UNKNOWN */ }
    const allowed = ["42501","CF409","57014","08006","25P02","42P01","42883","42703","3F000","23505"];
    sqlState = typeof code === "string" && allowed.includes(code) ? code : null;
    outcome = code === "42501" ? "AMBIGUOUS_SQL42501" : code === "CF409" ? "NONREPRODUCED" : "UNKNOWN_ENGINE_ERROR";
    if (baseline === "status") origin = calendarStatusErrorOrigin(error);
  }
  return { outcome, sqlState, statusDiscriminator: baseline === "status" && permissions ? { schema: "status-origin-v2" as const, origin, permissions } : null };
}
// End cause-proof decision seam.

/** Explicit-mode-only fixture composition. Canonical cleanup is conditional on
 * actual command/protocol settlement; withBookingFixture's unconditional finally
 * is deliberately not used for this diagnostic path. Normal95 cases are intact. */
export async function runCalendarFeedCauseProof() {
  const report = { kind: "calendar_feed.cause_proof", mode: "cause-proof", outcome: "CAPTURE_UNAVAILABLE",
    events: [] as CalendarFeedTraceEvent[], baseline: "not-selected", sqlState: null as string | null,
    cleanupVerified: true, ordinarySettled: true, queriesSettled: true, failures: [] as string[], statusDiscriminator: null as CalendarStatusDiscriminator | null };
  let fixture: Awaited<ReturnType<typeof createRoleAwarePhaseAFixture>> | undefined;
  const fail = (stage: string) => { report.failures.push(stage); report.cleanupVerified = false; };
  try {
    if (process.env.CALENDAR_FEED_CAUSE_PROOF_MODE !== "1") throw Error("Diagnostic mode refused");
    fixture = await createRoleAwarePhaseAFixture();
    const tenantId = fixture.base.tenantA.id, userId = fixture.users.montor.id;
    const [member] = await adminQuery<{id:string}>("select id from public.tenant_memberships where tenant_id=$1 and user_id=$2", [tenantId,userId]);
    if (!member) throw Error("Controlled subject unavailable");
    const client = await makeAuthedServerClient(fixture.users.montor), intent = lifecycle("create",0);
    // Await the ACTUAL command, not a raced timeout or public-fetch pending set.
    report.ordinarySettled = false;
    const observed = await captureCalendarFeedTrace({ tenantId,userId,membershipId:member.id,attemptId:intent.attemptId,action:"create",revision:0 },
      () => manageCalendarFeed(client as never,{action:"create",revision:0,attemptId:intent.attemptId},intent.correlationId));
    report.ordinarySettled = true; report.events = observed.events;
    report.baseline = calendarCauseProofSelection(observed.events);
    report.outcome = !observed.ok ? "PRE_SQL_STOP" : observed.value.outcome === "committed" ? "ORDINARY_SUCCESS"
      : observed.events.includes("context-mismatch") || observed.events.includes("membership-mismatch") || observed.events.includes("truncated") ? "INCOMPARABLE" : "PRE_SQL_STOP";
    if (report.baseline !== "not-selected") {
      const runtime = await import("../../scripts/ci/with-calendar-feed-runtime.mjs");
      const { readFile } = await import("node:fs/promises");
      type Connection = ReturnType<typeof runtime.createCalendarFeedDatabaseClient>;
      let db: Connection | undefined, fresh: Connection | undefined, stack: Awaited<ReturnType<typeof runtime.qualifyCalendarFeedCauseProof>> | undefined;
      let beforeState: string | undefined, beforeCatalog: string | undefined, transaction = false;
      const ready = async (connection: Connection) => {
        const idle = await calendarCauseProofIdle(connection as unknown as {readyForQuery?:boolean});
        if (!idle) { report.queriesSettled = false; fail("protocol-unsettled"); }
        return idle;
      };
      const qualify = async (connection: Connection, qualification: Awaited<ReturnType<typeof runtime.qualifyCalendarFeedCauseProof>>) => {
        await connection.connect(); await runtime.readCalendarFeedSetupAuthority(connection);
        const privacy = await runtime.readCalendarFeedPrivacyPreflight(connection);
        if (!privacy.controls.every(control => control.matchesRequired)) throw Error("Privacy refused");
        const ledger = await connection.query("select version,name from supabase_migrations.schema_migrations order by version");
        if (JSON.stringify(ledger.rows.map(row=>({version:String(row.version),name:row.name}))) !== JSON.stringify(qualification.migrations)) throw Error("Ledger refused");
      };
      const identity = report.baseline === "status" ? "public.read_calendar_feed_status(uuid,uuid)"
        : "public.manage_calendar_feed(uuid,uuid,uuid,text,integer,uuid,text,uuid,jsonb,text)";
      const catalog = async (connection: Connection) => {
        const result = await connection.query("select p.oid::text, p.proname, p.prosrc, pg_get_userbyid(p.proowner) owner, p.prosecdef, p.proconfig, p.proacl::text from pg_proc p where p.oid=to_regprocedure($1)",[identity]);
        if (result.rows.length !== 1) throw Error("Function identity refused");
        const row = result.rows[0], migration = (await readFile(calendarCanonicalSourceUrl,"utf8")).replaceAll("\r\n","\n");
        if (!calendarCauseProofSourceMatches(row,migration)) throw Error("Original function source refused");
        return JSON.stringify(result.rows);
      };
      const state = async (connection: Connection) => JSON.stringify((await connection.query(
        "select coalesce((select jsonb_agg(to_jsonb(t) order by t.id) from public.calendar_feed_tokens t where tenant_id=$1),'[]'::jsonb) tokens, coalesce((select jsonb_agg(to_jsonb(a) order by a.id) from public.audit_events a where tenant_id=$1),'[]'::jsonb) audit",[tenantId])).rows);
      try {
        stack = await runtime.qualifyCalendarFeedCauseProof(); db = runtime.createCalendarFeedDatabaseClient(stack.stack,"proof");
        db.on("error",()=>{ report.queriesSettled=false; fail("protocol-unsettled"); });
        await qualify(db,stack);
        beforeCatalog = await catalog(db); beforeState = await state(db);
        await db.query("begin isolation level repeatable read"); transaction=true;
        await db.query("set local statement_timeout='5s'; set local lock_timeout='2s'");
        if(await state(db)!==beforeState) throw Error("Controlled snapshot changed");
        await db.query("savepoint controlled_baseline");
        const claims = JSON.stringify({sub:userId,role:"authenticated"});
        await db.query("select set_config('request.jwt.claims',$1,true)",[claims]);
        await db.query("set local session authorization authenticated");
        const at=new Date(); let managementValues: unknown[] | undefined;
        if(report.baseline==="manage") {
          const key=feedKeyFromEnv(), issued=issueCalendarFeedToken(), attemptId=randomUUID(), correlationId=randomUUID();
          const proof={schema:FEED_SCHEMA,domain:MANAGE_DOMAIN,operation:"create",tenantId,actorId:userId,membershipId:member.id,revision:"0",attemptId,newHash:issued.hash,correlationId,keyId:key.keyId,issuedAt:at.toISOString(),expiresAt:new Date(at.getTime()+60000).toISOString()};
          managementValues=[tenantId,userId,member.id,"create",0,attemptId,issued.hash,correlationId,proof,signFeedProof(proof,key.secret)];
        }
        const permissions = await calendarCauseProofRestricted(db,report.baseline,userId);
        if (Date.now()-at.getTime()>5000) throw Error("Restricted identity or clock refused");
        // A NEW controlled original call, never historical JWT first-cause proof.
        Object.assign(report, await calendarCauseProofBaseline(db,report.baseline,
          report.baseline === "status" ? [tenantId,intent.attemptId] : managementValues!,permissions));
        if (!await ready(db)) throw Error("Query protocol unverified");
        await db.query("rollback to savepoint controlled_baseline");
        if(Date.now()-at.getTime()>10000) report.outcome="INCOMPARABLE";
      } catch { report.outcome="INCOMPARABLE"; report.failures.push("baseline-qualification-or-call"); }
      finally {
        if(db && await ready(db)) {
          try { if(transaction) { await db.query("rollback"); transaction=false; } } catch { fail("baseline-rollback"); }
          if(!transaction) {
            try { await db.query("reset session authorization; reset role"); await runtime.readCalendarFeedSetupAuthority(db); } catch { fail("baseline-reset"); }
            try { if(beforeCatalog!==undefined && await catalog(db)!==beforeCatalog || beforeState!==undefined && await state(db)!==beforeState) fail("baseline-state"); } catch { fail("baseline-state"); }
          }
        }
        if(db) { try { await db.end(); } catch { fail("baseline-close"); } }
        if(stack && report.queriesSettled && !transaction) {
          try {
            const again=await runtime.qualifyCalendarFeedCauseProof();
            if(again.stack.db.Id!==stack.stack.db.Id || again.stack.gateway.Id!==stack.stack.gateway.Id) throw Error("Fresh stack identity refused");
            fresh=runtime.createCalendarFeedDatabaseClient(again.stack,"absence");
            fresh.on("error",()=>{ report.queriesSettled=false; fail("fresh-protocol"); });
            await qualify(fresh,again);
            if(beforeCatalog!==undefined && await catalog(fresh)!==beforeCatalog || beforeState!==undefined && await state(fresh)!==beforeState) fail("fresh-state");
          } catch { fail("fresh-qualification-or-state"); }
          finally { if(fresh) { if(!await ready(fresh)) fail("fresh-protocol"); try { await fresh.end(); } catch { fail("fresh-close"); } } }
        }
      }
    }
  } catch { fail("fixture-or-ordinary"); report.outcome="CAPTURE_UNAVAILABLE"; }
  // No raced timeout counts as command or query completion. If unverified, keep
  // canonical fixture custody rather than deleting rows/Auth against live refs.
  if(fixture && report.ordinarySettled && report.queriesSettled && report.cleanupVerified) {
    const tenantIds = [fixture.base.tenantA.id, fixture.base.tenantB.id];
    const authIds = [fixture.base.adminA.id, fixture.base.adminB.id, fixture.base.orphanUser.id, ...fixture.extraUsers.map(user => user.id)];
    const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
    if (tenantIds.length !== 2 || authIds.length !== 10 || new Set(tenantIds).size !== 2 || new Set(authIds).size !== 10
      || ![...tenantIds, ...authIds].every(id => typeof id === "string" && uuid.test(id))) {
      fail("fixture-absence"); report.outcome = "CLEANUP_UNVERIFIED"; return report;
    }
    try { await cleanupCalendarOwnedRows([fixture.base.tenantA.id,fixture.base.tenantB.id]); } catch { fail("fixture-rows"); }
    try { await cleanupRoleAwarePhaseAFixture(fixture); } catch { fail("fixture-canonical"); }
    try {
      // Same executing role and statement: hidden RLS rows cannot prove absence.
      // BYPASSRLS does not grant Auth SELECT; a denied query remains unverified.
      const rows = await adminQuery(`select
        (select r.rolsuper or r.rolbypassrls from pg_catalog.pg_roles r where r.rolname=current_user) as "visibilityQualified",
        not exists(select 1 from public.tenants where id=any($1::uuid[])) as "tenantsAbsent",
        not exists(select 1 from auth.users where id=any($2::uuid[])) as "authUsersAbsent"`, [tenantIds, authIds]);
      const element = Array.isArray(rows) ? Object.getOwnPropertyDescriptor(rows, "0") : undefined;
      const fields = element && "value" in element ? Object.getOwnPropertyDescriptors(element.value) : {};
      const names = ["visibilityQualified", "tenantsAbsent", "authUsersAbsent"];
      if (!Array.isArray(rows) || rows.length !== 1 || Reflect.ownKeys(fields).length !== 3
        || !names.every(name => Object.hasOwn(fields, name) && "value" in fields[name] && fields[name].value === true)) fail("fixture-absence");
    } catch { fail("fixture-absence"); }
  } else if(fixture) fail("fixture-custody-retained");
  if(!report.cleanupVerified || !report.ordinarySettled || !report.queriesSettled) report.outcome="CLEANUP_UNVERIFIED";
  return report;
}

/** Future native RLS010 regression: UUID-only, rollback-only catalog objects.
 * No production function/role/ACL is changed, even while other suites run.
 * Source controls are not native evidence; only the admitted isolated CI may call.
 */
const calendarOwnerAclCustody = new Map<string,{migrator:string;owner:string;schema:string;fn:string}>();
export async function calendarOwnerAclRegression(): Promise<void> {
  const runtime = await import("../../scripts/ci/with-calendar-feed-runtime.mjs");
  const { execFile } = await import("node:child_process");
  const { promisify } = await import("node:util");
  const { realpath, stat, readdir } = await import("node:fs/promises");
  const { fileURLToPath } = await import("node:url");
  const { join } = await import("node:path");
  const { assertLocalStack, LOCAL_SUPABASE_DB_URL } = await import("./test-env");
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const suffix = randomUUID().replaceAll("-", "");
  const migrator = `cf_acl_m_${suffix}`, owner = `cf_acl_o_${suffix}`, schema = `cf_acl_s_${suffix}`, fn = `cf_acl_f_${suffix}`;
  const failures: Error[] = [], pending = new Set<Promise<unknown>>();
  let stack: Parameters<typeof runtime.createCalendarFeedDatabaseClient>[0] | undefined;
  let main: ReturnType<typeof runtime.createCalendarFeedDatabaseClient> | undefined;
  let connected = false, transportFailed = false, cleaning = false, settled = false;
  let mainAbsent = false, freshAbsent = false, mainClosed = false, freshClosed = false;
  const deadline = Date.now() + 80_000;
  const fail = (stage: string) => failures.push(new Error(`Calendar owner ACL proof ${stage}; values redacted`));
  const requireFact = (fact: boolean) => { if (!fact) throw new Error("Calendar owner ACL proof prerequisite refused"); };
  async function qualify(connection: ReturnType<typeof runtime.createCalendarFeedDatabaseClient>) {
    await runtime.readCalendarFeedSetupAuthority(connection);
    const controls = await runtime.readCalendarFeedPrivacyPreflight(connection);
    requireFact(controls.controls.length === 4 && controls.controls.every(control => control.matchesRequired));
    const { rows } = await connection.query("select current_setting('server_version_num') version");
    requireFact(rows.length === 1 && /^17[0-9]{4}$/.test(rows[0].version));
  }
  // Return the actual pg promise; no unobserved async adopting wrapper. A client
  // query timeout is not ReadyForQuery: protocol idle is separately required.
  function sql(text: string, values: unknown[] = []) {
    if (!main || (!cleaning && Date.now() > deadline)) throw new Error("Calendar owner ACL query admission closed");
    const query = main.query(text, values); pending.add(query);
    void query.then(() => { pending.delete(query); }, () => { pending.delete(query); });
    return query;
  }
  async function absence(connection: ReturnType<typeof runtime.createCalendarFeedDatabaseClient>) {
    const { rows } = await connection.query("select not exists(select 1 from pg_roles where rolname=any($1::text[])) roles,not exists(select 1 from pg_namespace where nspname=$2) schema,not exists(select 1 from pg_proc where proname=$3) function", [[migrator,owner],schema,fn]);
    requireFact(rows.length === 1 && rows[0].roles === true && rows[0].schema === true && rows[0].function === true);
  }
  try {
    assertLocalStack(); runtime.validateAdmission("db", process.env, process.platform);
    requireFact(process.env.SUPABASE_TEST_REQUIRED === "1" && await realpath(root) === await realpath(process.env.GITHUB_WORKSPACE ?? ""));
    const git = await stat(join(root,".git")); requireFact(git.isDirectory());
    const capture = promisify(execFile);
    // The only two metadata commands; captured credentials/errors stay in RAM.
    const containers = JSON.parse((await capture("docker",["inspect","supabase_db_kopplas","supabase_kong_kopplas"],{cwd:root,shell:false,timeout:15_000,maxBuffer:2_000_000})).stdout);
    const status = JSON.parse((await capture("supabase",["status","--output","json"],{cwd:root,shell:false,timeout:15_000,maxBuffer:2_000_000})).stdout);
    stack = {db:containers[0],gateway:containers[1],checkoutTime:git.birthtimeMs,now:Date.now(),status};
    runtime.validateStackIdentity(stack); requireFact(status.DB_URL === LOCAL_SUPABASE_DB_URL);
    const source = await readFile(join(root,"supabase/migrations/20261020220000_personal_calendar_feed.sql"),"utf8");
    const adapter = await readFile(join(root,"supabase/migrations/20261021102723_calendar_feed_preparsed_actor_identity.sql"),"utf8");
    const prepared = calendarOwnerAclSource(source,adapter,owner,migrator,schema,fn);
    main = runtime.createCalendarFeedDatabaseClient(stack,"proof"); main.on("error",() => {transportFailed = true;});
    await main.connect(); connected = true; await qualify(main); await absence(main);
    const migrations = (await readdir(join(root,"supabase/migrations"))).filter(name => /^\d{14}_.+\.sql$/.test(name)).sort().map(name => ({version:name.slice(0,14),name:name.slice(15,-4)}));
    const ledger = (await sql("select version,name from supabase_migrations.schema_migrations order by version")).rows;
    requireFact(JSON.stringify(ledger.map(row => ({version:String(row.version),name:row.name}))) === JSON.stringify(migrations));
    const functions = (await sql("select pg_get_userbyid(p.proowner) owner,p.prosecdef definer from pg_proc p where p.oid=any(array["+runtime.FEED_FUNCTIONS.map((_:string,i:number)=>`to_regprocedure($${i+1})`).join(",")+"])",[...runtime.FEED_FUNCTIONS])).rows;
    requireFact(functions.length === runtime.FEED_FUNCTIONS.length && functions.every(row => row.owner === "calendar_feed_owner" && row.definer === true));
    calendarOwnerAclCustody.set(suffix,{migrator,owner,schema,fn});
    await calendarOwnerAclExercise(sql,{migrator,owner,schema,fn,prepared});
  } catch { fail("primary failed"); }
  cleaning = true; // close primary admission before actual query/protocol drain
  const outcomes = await Promise.allSettled([...pending]);
  for (const result of outcomes) if (result.status === "rejected") fail("pending query failed");
  if (connected && main) {
    try { settled = await calendarCauseProofIdle(main as unknown as {readyForQuery?:boolean}); } catch { fail("protocol settlement failed"); }
    if (!settled) fail("unverified protocol settlement; UUID custody retained");
    if (settled) {
      let rolledBack = false;
      try { await sql("rollback"); rolledBack = true; } catch { fail("full rollback failed; UUID custody retained"); }
      if (rolledBack) {
        let restored = false;
        try { await sql("reset session authorization; reset role"); await qualify(main); restored = true; } catch { fail("original identity reset unverified"); }
        if (restored) try { await absence(main); mainAbsent = true; } catch { fail("same-connection absence unverified"); }
      }
    }
  }
  if (main) try { await main.end(); mainClosed = true; } catch { fail("main connection close failed"); }
  if (transportFailed) fail("main transport failed");
  if (connected && stack) {
    let fresh: ReturnType<typeof runtime.createCalendarFeedDatabaseClient> | undefined, freshTransport = false;
    try {
      fresh = runtime.createCalendarFeedDatabaseClient(stack,"absence"); fresh.on("error",() => {freshTransport = true;});
      await fresh.connect(); await qualify(fresh); await absence(fresh); freshAbsent = true;
    } catch { fail("fresh qualified absence unverified; UUID custody retained"); }
    if (fresh) {
      try { if (!(await calendarCauseProofIdle(fresh as unknown as {readyForQuery?:boolean}))) {freshAbsent = false; fail("fresh protocol settlement unverified");} } catch {freshAbsent = false; fail("fresh protocol settlement failed"); }
      try { await fresh.end(); freshClosed = true; } catch { fail("fresh connection close failed"); }
    }
    if (freshTransport) { freshAbsent = false; fail("fresh transport failed"); }
  }
  if (settled && mainAbsent && freshAbsent && mainClosed && freshClosed && !transportFailed) calendarOwnerAclCustody.delete(suffix);
  if (failures.length) throw new AggregateError(failures,calendarOwnerAclCustody.has(suffix) ? "Calendar owner ACL proof and ALL cleanup failures retained; UUID custody requires job disposal" : "Calendar owner ACL proof and ALL cleanup failures retained; owned catalog absence verified");
}

/** Name-only bootstrap adaptation and fixed-target ACL fragment extraction.
 * Offline controls execute this exact construction; PostgreSQL remains separate.
 */
export function calendarOwnerAclSource(source: string, adapter: string, owner: string, migrator: string, schema: string, fn: string) {
  if (![owner,migrator,schema,fn].every(name => /^cf_acl_[mosf]_[0-9a-f]{32}$/.test(name)) || new Set([owner,migrator,schema,fn]).size !== 4) throw new Error("Owner ACL UUID identifiers refused");
  const leading = /^-- Story[^\n]*\r?\n(do \$\$[\s\S]*?\r?\n\$\$;)/.exec(source)?.[1];
  if (!leading || source.split(leading).length !== 2) throw new Error("Owner ACL source bootstrap refused");
  const bootstrap = leading.replace(/\bcalendar_feed_owner\b/g,owner).replace(/\bpostgres\b/g,migrator);
  if (bootstrap.replaceAll(owner,"calendar_feed_owner").replaceAll(migrator,"postgres") !== leading) throw new Error("Owner ACL bootstrap inversion refused");
  const identity = `${schema}.${fn}(uuid,uuid)`;
  const commands = source.split(/\r?\n/);
  const revoke = commands.filter(line => line.startsWith("revoke all on function ") && line.includes("public.read_calendar_feed_status(uuid,uuid)"));
  const grant = commands.filter(line => line.startsWith("grant execute on function ") && line.includes("public.read_calendar_feed_status(uuid,uuid)"));
  if (revoke.length !== 1 || grant.length !== 1) throw new Error("Owner ACL predecessor commands refused");
  const sourceRevoke = "revoke all on function public.calendar_feed_attestation_payload(jsonb),public.calendar_feed_verify_attestation_internal(jsonb,text,text),public.calendar_feed_subject_internal(uuid,uuid,uuid,boolean),public.read_calendar_feed_status(uuid,uuid),public.manage_calendar_feed(uuid,uuid,uuid,text,integer,uuid,text,uuid,jsonb,text),public.fetch_calendar_feed(text,text,jsonb,text),public.read_calendar_feed_abuse(uuid) from public,anon,authenticated,service_role;";
  const sourceGrant = "grant execute on function public.read_calendar_feed_status(uuid,uuid),public.manage_calendar_feed(uuid,uuid,uuid,text,integer,uuid,text,uuid,jsonb,text),public.read_calendar_feed_abuse(uuid) to authenticated;";
  if (revoke[0] !== sourceRevoke || grant[0] !== sourceGrant) throw new Error("Owner ACL exact predecessor target set refused");
  const replaceTargets = (line: string, prefix: string, suffix: string) => {
    if (!line.startsWith(prefix) || !line.endsWith(suffix)) throw new Error("Owner ACL command shape refused");
    const targets = line.slice(prefix.length,-suffix.length);
    const adapted = prefix+identity+suffix;
    if (adapted.replace(identity,targets) !== line) throw new Error("Owner ACL target inversion refused");
    return adapted;
  };
  const start = " -- Begin exact owner ACL reconciliation fragment.\n", end = " -- End exact owner ACL reconciliation fragment.";
  const normalized = adapter.replaceAll("\r\n","\n");
  if (normalized.split(start).length !== 2 || normalized.split(end).length !== 2) throw new Error("Owner ACL reconciliation fragment refused");
  const fragment = normalized.split(start)[1].split(end)[0];
  if (!fragment.startsWith(" for i in 1..cardinality(canonical_oids) loop\n") || !fragment.endsWith(" end loop;\n")) throw new Error("Owner ACL reconciliation loop refused");
  return {bootstrap,identity,
    create:`create function ${schema}.${fn}(p_tenant_id uuid,p_attempt_id uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$ begin return '{}'::jsonb; end $$`,
    revoke:replaceTargets(revoke[0],"revoke all on function "," from public,anon,authenticated,service_role;"),
    grant:replaceTargets(grant[0],"grant execute on function "," to authenticated;"),
    reconcile:`do $owned$ declare canonical_oids oid[]:=array['${identity}'::regprocedure::oid]; desired_roles text[]:=array['authenticated']; i integer; begin\n${fragment}end $owned$;`};
}

/** Actual restricted operation sequence, injected only for offline source controls.
 * The live RLS helper calls it after admission/stack/identity/privacy qualification.
 */
export async function calendarOwnerAclExercise(sql: (text: string, values?: unknown[]) => Promise<{rows: Record<string, unknown>[]}>, input: {migrator:string;owner:string;schema:string;fn:string;prepared:ReturnType<typeof calendarOwnerAclSource>}) {
  const {migrator,owner,schema,prepared} = input;
  const requireFact = (fact: boolean) => { if (!fact) throw new Error("Calendar owner ACL proof prerequisite refused"); };
  async function ordinary() {
    const { rows } = await sql("select session_user::text session,current_user::text current,r.rolcanlogin,r.rolinherit,r.rolsuper,r.rolcreatedb,r.rolcreaterole,r.rolreplication,r.rolbypassrls,current_setting('createrole_self_grant') self_grant from pg_roles r where r.rolname=current_user");
    const row = rows[0];
    requireFact(rows.length === 1 && row.session === migrator && row.current === migrator && row.rolcanlogin === false && row.rolinherit === false && row.rolsuper === false && row.rolcreatedb === false && row.rolcreaterole === true && row.rolreplication === false && row.rolbypassrls === false && row.self_grant === "");
  }
  async function ownedIdentity() {
    const { rows } = await sql("select session_user::text session,current_user::text current,r.rolcanlogin,r.rolinherit,r.rolsuper,r.rolcreatedb,r.rolcreaterole,r.rolreplication,r.rolbypassrls from pg_roles r where r.rolname=current_user");
    const row = rows[0];
    requireFact(rows.length === 1 && row.session === migrator && row.current === owner && [row.rolcanlogin,row.rolinherit,row.rolsuper,row.rolcreatedb,row.rolcreaterole,row.rolreplication,row.rolbypassrls].every(value => value === false));
  }
    await sql("begin"); await sql("set local statement_timeout='5s'; set local lock_timeout='2s'; set local idle_in_transaction_session_timeout='30s'");
    // Snapshot only production targets/authority, not mutable rows or other
    // suites' unrelated UUID catalogs. This proof never locks shared functions.
    const protectedSql = "select jsonb_build_object('functions',(select jsonb_agg(to_jsonb(p) order by p.oid) from pg_proc p where p.pronamespace='public'::regnamespace and p.proname=any($1::text[])),'roles',(select jsonb_agg(to_jsonb(r) order by r.oid) from pg_roles r where rolname=any(array['postgres','calendar_feed_owner'])),'memberships',(select jsonb_agg(to_jsonb(m) order by m.roleid,m.member,m.grantor) from pg_auth_members m where roleid='calendar_feed_owner'::regrole or member='calendar_feed_owner'::regrole),'schema',(select to_jsonb(n) from pg_namespace n where oid='public'::regnamespace)) snapshot";
    const targets = ["calendar_feed_attestation_payload","calendar_feed_verify_attestation_internal","calendar_feed_subject_internal","calendar_feed_now_internal","fetch_calendar_feed","read_calendar_feed_status","manage_calendar_feed","read_calendar_feed_abuse"];
    const before = (await sql(protectedSql,[targets])).rows;
    await sql(`create role ${migrator} nologin noinherit nosuperuser nocreatedb createrole noreplication nobypassrls`);
    await sql(`create schema ${schema} authorization ${migrator}`);
    await sql(`set local session authorization ${migrator}`);
    await ordinary(); await sql(prepared.bootstrap);
    const authority = (await sql("select pg_has_role(current_user,$1,'SET') can_set,pg_has_role(current_user,$1,'USAGE') can_use,exists(select 1 from pg_auth_members where roleid=$1::regrole and member=current_user::regrole and inherit_option) inherited",[owner])).rows;
    requireFact(authority.length === 1 && authority[0].can_set === true && authority[0].can_use === false && authority[0].inherited === false);
    await ordinary(); await sql(`grant usage,create on schema ${schema} to ${owner}`);
    await ordinary(); await sql(prepared.create);
    await ordinary(); await sql(`alter function ${prepared.identity} owner to ${owner}`);
    const facts = async () => (await sql("select p.oid::text oid,to_jsonb(p)-'proacl' metadata,p.proacl::text acl,has_function_privilege('anon',p.oid,'EXECUTE') anon,has_function_privilege('authenticated',p.oid,'EXECUTE') authenticated,has_function_privilege('service_role',p.oid,'EXECUTE') service,has_function_privilege(current_user,p.oid,'EXECUTE WITH GRANT OPTION') independent_grant,(select count(*)=2 and count(distinct a.grantee)=2 and bool_and(a.grantor=p.proowner and a.privilege_type='EXECUTE' and not a.is_grantable and a.grantee in (p.proowner,'authenticated'::regrole)) from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a) intended from pg_proc p where oid=$1::regprocedure",[prepared.identity])).rows[0];
    const initial = await facts(); requireFact(initial.independent_grant === false);
    await ordinary(); await sql(prepared.revoke); await ordinary(); await sql(prepared.grant);
    const unsafe = await facts();
    requireFact(initial.oid === unsafe.oid && JSON.stringify(initial.metadata) === JSON.stringify(unsafe.metadata) && unsafe.anon === true && unsafe.service === true && unsafe.intended === false);
    await sql("savepoint owner_acl_failure");
    let expectedFailure = false;
    try {
      await ordinary(); await sql(`set local role ${owner}`); await ownedIdentity(); await sql(prepared.reconcile);
      await sql("do $$ begin raise exception 'calendar owned ACL forced rollback'; end $$");
    } catch (error) {
      // Only this explicitly forced fixed error is expected; other errors retain
      // failure after mandatory savepoint recovery, without raw error output.
      const code = Object.getOwnPropertyDescriptor(error as object,"code");
      const message = Object.getOwnPropertyDescriptor(error as object,"message");
      expectedFailure = !!code && "value" in code && code.value === "P0001" && !!message && "value" in message && message.value === "calendar owned ACL forced rollback";
    }
    await sql("rollback to savepoint owner_acl_failure"); await sql("release savepoint owner_acl_failure"); await ordinary();
    requireFact(expectedFailure && JSON.stringify(await facts()) === JSON.stringify(unsafe));
    await ordinary(); await sql(`set local role ${owner}`); await ownedIdentity(); await sql(prepared.reconcile);
    await sql("reset role"); await ordinary();
    const fixed = await facts();
    requireFact(fixed.intended === true && fixed.anon === false && fixed.authenticated === true && fixed.service === false && fixed.oid === unsafe.oid && JSON.stringify(fixed.metadata) === JSON.stringify(unsafe.metadata));
    requireFact(JSON.stringify((await sql(protectedSql,[targets])).rows) === JSON.stringify(before));
}
