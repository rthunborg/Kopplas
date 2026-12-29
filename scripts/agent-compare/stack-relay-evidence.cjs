'use strict';

const KIND = 'AGENT_COMPARE_RELAY_EVENT_V1';
const phases = ['CONNECTION_SEEN', 'TARGET_VALIDATED', 'SOCKET_CONNECTED'];
const empty = () => ({ db: [false, false, false], api: [false, false, false] });
const roleKnown = role => role === 'db' || role === 'api';

// Monotonic first-event observations only. Never captures a connection, address,
// payload, identity, token or error text. At most six IPC messages per relay.
function emitter(send) {
  const rows = empty();
  return Object.freeze({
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
  let invalid = false, finished = false;
  return Object.freeze({
    observe(value) {
      if (finished) return;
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
        db: view(rows.db), gateway: view(rows.api), completeness: 'NOT_ASSERTED'
      });
    }
  });
}

module.exports = { KIND, emitter, collector };
