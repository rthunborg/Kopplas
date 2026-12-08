/* Test-only bounded native readback plus closed identity receipt. No image pull, resource start, or remote request. */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { constants, existsSync, openSync, writeFileSync, fsyncSync, closeSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { appLocations, requireSingleDependencyGraph } from "./native-recipient-exact-app.mjs";
import { assertHosted, runtimeRoot, ORIGIN } from "./native-recipient-runtime-metadata.mjs";
import { loadOnboardingBuildPolicy } from "./onboarding-build-policy.mjs";
import { requireRuntimeAuthSource } from "./renewal-closed-proof.mjs";

const PROJECT = "era_native_recipient_20261204";
const IMAGE_ID = "sha256:7a35ead3d6be1049c2bb37f28420a05d20550e128c2144c3a27b81ea40842873";
const REPO_DIGEST = "supabase/gotrue@sha256:362659ca70eaa75ba05bbaf963caa84c1c5afe5e8fbf0777e17b830dd5f0f60a";
const CHAIN_SHA256 = "bb5e4791d974fa8ab171310ae25e8557c601e046c4cb3be63cbd6961b11a5f6a";
const SOURCE_PACKET_SHA256 = "8e2a13cefc80e201ecc1a8898290e9cc5b8c065f0fae6b80f3f914cef031d8fc";
const sourceRevision = "0522e7bcf7135a476d258b1603134b97846179fc";
const verifyBlob = "212d7388eb65362feb311c9b1e3fa9440fd2c9f6";
const sha = value => createHash("sha256").update(value).digest("hex");
const need = (condition, code) => { if (!condition) throw new Error(code); };
const record = (file, cap = 16384) => {
  const raw = readFileSync(file);
  need(raw.length > 0 && raw.length <= cap, "RENEWAL_RUNTIME_RECORD_CAP");
  return { raw, body: JSON.parse(raw.toString("utf8")) };
};
const inspect = (kind, id) => {
  const args = kind === "image" ? ["image", "inspect", id] : ["inspect", id];
  const raw = execFileSync("docker", args, { timeout: 5000, maxBuffer: 131072,
    stdio: ["ignore", "pipe", "pipe"], encoding: "utf8" });
  const result = JSON.parse(raw);
  need(Array.isArray(result) && result.length === 1, "RENEWAL_RUNTIME_INSPECT_REFUSED");
  return result[0];
};

/** Image lineage is admitted only after the fixed public chain receives source review.
 * Runtime ownership is derived from the exact controller's prepare/start/capture records
 * and live IDs/network. It is not inferred from a matching tag or caller-supplied booleans.
 * No raw Docker/env body leaves this function. Returned digest is stable for the run.
 */
export async function requireRenewalRuntimeSource() {
  assertHosted();
  const source = requireSingleDependencyGraph(), { tooling } = appLocations();
  loadOnboardingBuildPolicy();
  const chain = record(join(tooling, "tests/e2e/auth/renewal-auth-source-chain.json"));
  need(sha(chain.raw) === CHAIN_SHA256 && chain.body.sourceRevision === sourceRevision
    && chain.body.verifyGoBlob === verifyBlob && chain.body.configImageDigest === IMAGE_ID
    && chain.body.indexDigest === REPO_DIGEST.split("@")[1], "RENEWAL_SOURCE_CHAIN_PIN_REFUSED");
  const root = runtimeRoot(), owner = `${source.runId}:1:recipient`;
  const prepared = record(join(root, "prepare-intent.json"));
  const start = record(join(root, "substrate-start-diagnostic.json"));
  const owned = record(join(root, "mailpit-owned.json"));
  const profile = record(join(root, "profile-provenance.json"));
  need(prepared.body.owner === owner && prepared.body.head === source.carrierHead
    && JSON.stringify(prepared.body.source) === JSON.stringify(source)
    && start.body.source?.owner === owner && start.body.source?.head === source.carrierHead
    && start.body.operation === "start" && start.body.nativeExit === 0 && start.body.settled === true
    && start.body.downstreamAllowed === true && start.body.decision === "NATIVE_ZERO_COMPLETE_NO_FAILURE_SIGNATURE"
    && owned.body.owner === owner && /^[a-f0-9]{64}$/.test(owned.body.id)
    && /^[a-f0-9]{64}$/.test(owned.body.networkId)
    && profile.body.owner === owner && profile.body.OTPSeconds === 3600,
  "RENEWAL_RUNTIME_OWNER_REFUSED");
  const network = `supabase_network_${PROJECT}`;
  const auth = inspect("container", `supabase_auth_${PROJECT}`);
  const kong = inspect("container", `supabase_kong_${PROJECT}`);
  const capture = inspect("container", owned.body.id);
  need(auth.Name === `/supabase_auth_${PROJECT}` && /^[a-f0-9]{64}$/.test(auth.Id)
    && auth.State?.Running === true && auth.Image === IMAGE_ID
    && kong.Name === `/supabase_kong_${PROJECT}` && kong.State?.Running === true
    && capture.Id === owned.body.id && capture.State?.Running === true
    && capture.Config?.Labels?.["kopplas.era-native-owner"] === owner,
  "RENEWAL_RUNTIME_CONTAINER_REFUSED");
  for (const container of [auth,kong,capture]) need(
    container.NetworkSettings?.Networks?.[network]?.NetworkID === owned.body.networkId,
  "RENEWAL_RUNTIME_NETWORK_REFUSED");
  const values = new Map((auth.Config?.Env ?? []).map(item => {
    const equals = item.indexOf("="); return [item.slice(0,equals),item.slice(equals+1)];
  }));
  need(values.get("GOTRUE_MAILER_OTP_EXP") === "3600"
    && values.get("GOTRUE_SITE_URL") === `${ORIGIN}/`
    && values.get("GOTRUE_SMTP_HOST") === "era-native-mailpit"
    && values.get("GOTRUE_MAILER_AUTOCONFIRM") === "false", "RENEWAL_EFFECTIVE_AUTH_REFUSED");
  const image = inspect("image", IMAGE_ID);
  need(image.Id === IMAGE_ID && image.Os === "linux" && image.Architecture === "amd64"
    && Array.isArray(image.RepoDigests) && image.RepoDigests.includes(REPO_DIGEST),
  "RENEWAL_OWNED_IMAGE_SOURCE_UNBOUND");
  const ownerProofSHA256 = sha(Buffer.concat([prepared.raw,start.raw,owned.raw]));
  const expected = { ownerProofSHA256,containerId:auth.Id,imageId:IMAGE_ID,repoDigest:REPO_DIGEST,
    version:"v2.195.0",sourceRevision,buildSourceReceiptSHA256:CHAIN_SHA256,verifyBlob,otpSeconds:3600 };
  const observed = { ...expected, containerId:auth.Id,imageId:auth.Image,
    otpSeconds:Number(values.get("GOTRUE_MAILER_OTP_EXP")) };
  const proof = requireRuntimeAuthSource(observed,expected);
  const bindingSHA256=sha(JSON.stringify(expected));
  const closed=JSON.stringify({kind:"RENEWAL_OWNED_AUTH_RUNTIME_BINDING",owner,
    carrierHead:source.carrierHead,appHead:source.appHead,appTree:source.appTree,
    imageId:IMAGE_ID,repoDigest:REPO_DIGEST,containerId:auth.Id,networkId:owned.body.networkId,
    sourceRevision,verifyBlob,otpSeconds:3600,ownerProofSHA256,bindingSHA256,
    sourcePacketSHA256:SOURCE_PACKET_SHA256,rawInspectionRetained:false,journeyPassed:false});
  need(Buffer.byteLength(closed)<=4096,"RENEWAL_CLOSED_RUNTIME_CAP");
  const target=join(root,"renewal-runtime-binding.json");
  if(existsSync(target)) need(readFileSync(target,"utf8")===closed,"RENEWAL_RUNTIME_BINDING_DRIFT");
  else {const fd=openSync(target,constants.O_CREAT|constants.O_EXCL|constants.O_WRONLY,0o600);
    try {writeFileSync(fd,closed);fsyncSync(fd);} finally {closeSync(fd);}}
  return Object.freeze({ ...proof,bindingSHA256,
    sourcePacketSHA256:SOURCE_PACKET_SHA256,appTree:source.appTree });
}
