'use strict';

const KIND = 'AGENT_COMPARE_RELAY_EVENT_V1';
const DB_KIND = 'AGENT_COMPARE_FIRST_DB_PRECONNECT_V1';
const outcomes = Object.freeze(['TARGET_VALIDATED','IDENTITY_REFUSED','UNEXPECTED_PUBLISHING','STOPPING','CLIENT_CLOSED','OWNER_WINDOW_ENDED','LOOKUP_WINDOW_ENDED','UNCLASSIFIED']);
const phases = ['CONNECTION_SEEN', 'TARGET_VALIDATED', 'SOCKET_CONNECTED'];
const empty = () => ({ db: [false, false, false], api: [false, false, false] });
const roleKnown = role => role === 'db' || role === 'api';

// Monotonic first-event observations only. Never captures a connection, address,
// payload, identity, token or error text. At most six progress messages plus one first-DB outcome per relay.
function emitter(send) {
  const rows = empty();
  let firstDbClaimed = false;
  return Object.freeze({
    beginDb() {
      const claimed = !firstDbClaimed; firstDbClaimed = true;
      let finished = false;
      return outcome => {
        if (!claimed || finished || !outcomes.includes(outcome)) return;
        finished = true;
        try { send({kind: DB_KIND, outcome}); } catch { /* Unobserved, never absence proof. */ }
      };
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
  let invalid = false, finished = false, firstDbOutcome = null;
  return Object.freeze({
    observe(value) {
      if (finished) return;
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
        db: view(rows.db), gateway: view(rows.api), firstDbPreconnect: firstDbOutcome ?? 'UNOBSERVED', completeness: 'NOT_ASSERTED'
      });
    }
  });
}

module.exports = { KIND, DB_KIND, outcomes, emitter, collector };
