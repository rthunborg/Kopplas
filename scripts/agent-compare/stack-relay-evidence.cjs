'use strict';

const KIND = 'AGENT_COMPARE_RELAY_EVENT_V1';
const DB_KIND = 'AGENT_COMPARE_FIRST_DB_PRECONNECT_V1';
const ENDPOINT_KIND = 'AGENT_COMPARE_FIRST_DB_ENDPOINT_V1';
const GATEWAY_KIND = 'AGENT_COMPARE_FIRST_GATEWAY_PRECONNECT_V1';
const operations = Object.freeze(['CONTAINER_METADATA','IMAGE_METADATA','NETWORK_METADATA','TARGET_VALIDATION','UNOBSERVED']);
const classes = Object.freeze(['COMMAND_NONZERO','COMMAND_DEADLINE','COMMAND_OUTPUT_CAP','JSON_INVALID','IDENTITY_REFUSED','UNEXPECTED_PUBLISHING','UNOBSERVED']);
const settlements = Object.freeze(['ALL_METADATA_SETTLED','METADATA_PENDING','UNOBSERVED']);
const rounds = Object.freeze(['FIRST','LATER','UNOBSERVED']);
const unknownEndpoint = () => ({operation:'UNOBSERVED',classification:'UNOBSERVED',settlement:'UNOBSERVED',round:'UNOBSERVED'});
function failureClass(error) {
  try {
    const commandClass = error?.fixedDiagnostic;
    if (['COMMAND_NONZERO','COMMAND_DEADLINE','COMMAND_OUTPUT_CAP'].includes(commandClass)) return commandClass;
    if (error instanceof SyntaxError) return 'JSON_INVALID';
    if (error?.message === 'FIXED_STACK_IDENTITY_REFUSED') return 'IDENTITY_REFUSED';
    if (error?.message === 'FIXED_UNEXPECTED_PUBLISHING') return 'UNEXPECTED_PUBLISHING';
  } catch { /* No diagnostic may change the original failure path. */ }
  return 'UNOBSERVED';
}
const outcomes = Object.freeze(['TARGET_VALIDATED','IDENTITY_REFUSED','UNEXPECTED_PUBLISHING','STOPPING','CLIENT_CLOSED','OWNER_WINDOW_ENDED','LOOKUP_WINDOW_ENDED','UNCLASSIFIED']);
const phases = ['CONNECTION_SEEN', 'TARGET_VALIDATED', 'SOCKET_CONNECTED'];
const empty = () => ({ db: [false, false, false], api: [false, false, false] });
const roleKnown = role => role === 'db' || role === 'api';
const unknownGateway = () => ({outcome:'UNOBSERVED', ...unknownEndpoint()});
function gatewayEndpoint(value) {
  if (!operations.includes(value.operation) || !classes.includes(value.classification) ||
      !settlements.includes(value.settlement) || !rounds.includes(value.round)) return false;
  if (value.round === 'UNOBSERVED') return value.operation === 'UNOBSERVED' && value.classification === 'UNOBSERVED' && value.settlement === 'UNOBSERVED';
  if (value.settlement === 'UNOBSERVED') return false;
  if (value.operation === 'UNOBSERVED') return value.classification === 'UNOBSERVED';
  if (value.operation === 'TARGET_VALIDATION') return value.settlement === 'ALL_METADATA_SETTLED' &&
    ['IDENTITY_REFUSED','UNEXPECTED_PUBLISHING','UNOBSERVED'].includes(value.classification);
  if (value.operation === 'NETWORK_METADATA' && value.classification === 'IDENTITY_REFUSED') return true;
  return ['COMMAND_NONZERO','COMMAND_DEADLINE','COMMAND_OUTPUT_CAP','JSON_INVALID','UNOBSERVED'].includes(value.classification);
}

// Monotonic first-event observations only. Never captures a connection, address,
// payload, identity, token or error text. At most six progress messages, one first-DB endpoint summary, one DB outcome and one first-gateway summary per relay (at most nine messages).
function emitter(send) {
  const rows = empty();
  let firstDbClaimed = false;
  let firstGatewayClaimed = false;
  return Object.freeze({
    beginDb() {
      const claimed = !firstDbClaimed; firstDbClaimed = true;
      let finished = false, current = null, began = false;
      const finish = outcome => {
        if (!claimed || finished || !outcomes.includes(outcome)) return;
        finished = true;
        const endpoint = current ? {
          operation:current.operation, classification:current.classification,
          settlement:current.settled === 3 ? 'ALL_METADATA_SETTLED' : 'METADATA_PENDING', round:current.round
        } : unknownEndpoint();
        try { send({kind:ENDPOINT_KIND, ...endpoint}); } catch { /* Unobserved. */ }
        try { send({kind: DB_KIND, outcome}); } catch { /* Unobserved, never absence proof. */ }
      };
      finish.endpointRound = () => {
        if (!claimed || finished) return undefined;
        const row = {operation:'UNOBSERVED',classification:'UNOBSERVED',settled:0,round:began ? 'LATER' : 'FIRST',failed:false};
        began = true; current = row;
        return Object.freeze({
          failure(operation, error) {
            if (row.failed || !operations.includes(operation) || operation === 'UNOBSERVED') return;
            row.failed = true; row.operation = operation; row.classification = failureClass(error);
          },
          settled() { if (row.settled < 3) row.settled++; }
        });
      };
      return finish;
    },
    beginGateway() {
      const claimed = !firstGatewayClaimed; firstGatewayClaimed = true;
      let finished = false, current = null, began = false;
      const finish = outcome => {
        if (!claimed || finished || !outcomes.includes(outcome)) return;
        finished = true;
        const endpoint = current ? {
          operation:current.operation, classification:current.classification,
          settlement:current.settled === 3 ? 'ALL_METADATA_SETTLED' : 'METADATA_PENDING', round:current.round
        } : unknownEndpoint();
        try { send({kind:GATEWAY_KIND, outcome, ...endpoint}); } catch { /* Missing delivery is unobserved. */ }
      };
      finish.endpointRound = () => {
        if (!claimed || finished) return undefined;
        const row = {operation:'UNOBSERVED',classification:'UNOBSERVED',settled:0,round:began ? 'LATER' : 'FIRST',failed:false};
        began = true; current = row;
        return Object.freeze({
          failure(operation, error) {
            if (row.failed || !operations.includes(operation) || operation === 'UNOBSERVED') return;
            row.failed = true; row.operation = operation; row.classification = failureClass(error);
          },
          settled() { if (row.settled < 3) row.settled++; }
        });
      };
      return finish;
    },
    seen(role, phase) {
      const index = phases.indexOf(phase);
      if (!roleKnown(role) || index < 0 || rows[role][index] ||
        (index > 0 && !rows[role][index - 1])) return;
      rows[role][index] = true;
      try { send({ kind: KIND, role, phase }); }
      catch { /* Missing delivery is unobserved, never an acceptance condition. */ }
    }
  });
}

function collector() {
  const rows = empty();
  let invalid = false, finished = false, firstDbOutcome = null, firstDbEndpoint = null;
  let firstGateway = null;
  return Object.freeze({
    observe(value) {
      if (finished) return;
      if (value?.kind === GATEWAY_KIND) {
        if (typeof value !== 'object' || Array.isArray(value) ||
            Object.keys(value).sort().join(',') !== 'classification,kind,operation,outcome,round,settlement' ||
            !outcomes.includes(value.outcome) || !rows.api[0] || firstGateway !== null || !gatewayEndpoint(value) ||
            (value.outcome === 'TARGET_VALIDATED' && (!rows.api[1] || value.round === 'UNOBSERVED' || value.operation !== 'UNOBSERVED' || value.settlement !== 'ALL_METADATA_SETTLED'))) invalid = true;
        else firstGateway = {outcome:value.outcome,operation:value.operation,classification:value.classification,settlement:value.settlement,round:value.round};
        return;
      }
      if (value?.kind === ENDPOINT_KIND) {
        if (typeof value !== 'object' || Array.isArray(value) ||
            Object.keys(value).sort().join(',') !== 'classification,kind,operation,round,settlement' ||
            !operations.includes(value.operation) || !classes.includes(value.classification) ||
            !settlements.includes(value.settlement) || !rounds.includes(value.round) ||
            !rows.db[0] || firstDbEndpoint !== null || firstDbOutcome !== null ||
            (value.round === 'UNOBSERVED' && (value.operation !== 'UNOBSERVED' || value.classification !== 'UNOBSERVED' || value.settlement !== 'UNOBSERVED')) ||
            (value.operation === 'UNOBSERVED' && value.classification !== 'UNOBSERVED')) invalid = true;
        else firstDbEndpoint = {operation:value.operation,classification:value.classification,settlement:value.settlement,round:value.round};
        return;
      }
      if (value?.kind === DB_KIND) {
        if (typeof value !== 'object' || Array.isArray(value) ||
            Object.keys(value).sort().join(',') !== 'kind,outcome' ||
            !outcomes.includes(value.outcome) || !rows.db[0] || firstDbOutcome !== null ||
            (value.outcome === 'TARGET_VALIDATED' && !rows.db[1])) invalid = true;
        else firstDbOutcome = value.outcome;
        return;
      }
      if (!value || typeof value !== 'object' || Array.isArray(value) ||
        Object.keys(value).sort().join(',') !== 'kind,phase,role' || value.kind !== KIND ||
        !roleKnown(value.role) || !phases.includes(value.phase)) {
        invalid = true;
        return;
      }
      const index = phases.indexOf(value.phase);
      if (rows[value.role][index] || (index > 0 && !rows[value.role][index - 1])) {
        invalid = true;
        return;
      }
      rows[value.role][index] = true;
    },
    finish() {
      if (finished) return null;
      finished = true;
      const view = row => ({ connectionSeen: row[0], targetValidated: row[1], socketConnected: row[2] });
      return JSON.stringify({
        kind: 'AGENT_COMPARE_RELAY_OBSERVED_V1', window: 'BEFORE_CLI_START_SNAPSHOT',
        protocol: invalid ? 'INVALID_EVENT_OBSERVED' : 'FIXED_EVENTS_ONLY',
        db: view(rows.db), gateway: view(rows.api), firstDbPreconnect: firstDbOutcome ?? 'UNOBSERVED', firstDbEndpoint: firstDbEndpoint ?? unknownEndpoint(), firstGatewayPreconnect: firstGateway ?? unknownGateway(), completeness: 'NOT_ASSERTED'
      });
    }
  });
}

module.exports = { KIND, DB_KIND, ENDPOINT_KIND, GATEWAY_KIND, outcomes, emitter, collector, failureClass };
