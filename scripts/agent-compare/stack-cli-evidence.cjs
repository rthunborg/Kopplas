'use strict';

// Observations only. This module cannot accept a CLI result, stop a group or retain
// raw child output. Unknown native values remain fixed UNKNOWN/OTHER categories.
function begin(operation, clock = () => performance.now()) {
  if (!['START', 'STOP'].includes(operation))
    throw Error('FIXED_CLI_EVIDENCE_REFUSAL');
  const started = clock();
  const state = {
    kind: 'AGENT_COMPARE_CLI_OUTCOME_V1', operation,
    spawned: false, timer: false, childError: 'NONE',
    stdoutSeen: false, stderrSeen: false,
    stdoutClosed: false, stderrClosed: false, childClosed: false,
    exit: 'NOT_OBSERVED', signal: 'NOT_OBSERVED', group: 'NOT_OBSERVED'
  };
  let emitted = false;
  return Object.freeze({
    spawned() { state.spawned = true; },
    timer() { state.timer = true; },
    data(stream) {
      if (stream === 'stdout') state.stdoutSeen = true;
      if (stream === 'stderr') state.stderrSeen = true;
    },
    pipeClosed(stream) {
      if (stream === 'stdout') state.stdoutClosed = true;
      if (stream === 'stderr') state.stderrClosed = true;
    },
    error(code) {
      state.childError = ['ENOENT', 'EACCES', 'EAGAIN', 'ENOMEM', 'EMFILE', 'ENFILE'].includes(code) ? code : 'OTHER';
    },
    closed(code, signal) {
      state.childClosed = true;
      state.exit = code === 0 ? 'ZERO' : code === 1 ? 'ONE' :
        Number.isSafeInteger(code) && code > 1 && code <= 255 ? 'OTHER_NONZERO' :
          code === null ? 'NO_CODE' : 'UNKNOWN';
      state.signal = signal === null ? 'NONE' :
        ['SIGTERM', 'SIGKILL', 'SIGABRT', 'SIGSEGV', 'SIGINT'].includes(signal) ? signal : 'OTHER';
    },
    group(result) { state.group = result === true ? 'CLOSED' : result === false ? 'NOT_CLOSED' : 'UNKNOWN'; },
    finish(reason) {
      if (!['TOOL_PIN_REFUSED', 'SPAWN_THROW', 'SPAWN_ERROR', 'GROUP_NOT_CLOSED', 'GROUP_UNKNOWN',
        'DEADLINE', 'CHILD_ERROR', 'NONZERO_EXIT', 'NO_EXIT_CODE', 'PASSED'].includes(reason))
        throw Error('FIXED_CLI_EVIDENCE_REFUSAL');
      if (emitted) return null;
      emitted = true;
      const elapsed = clock() - started;
      const duration = !Number.isFinite(elapsed) || elapsed < 0 ? 'UNKNOWN' :
        elapsed < 2000 ? 'UNDER_2S' : elapsed < 30000 ? 'UNDER_30S' :
          elapsed < 120000 ? 'UNDER_120S' : elapsed < 600000 ? 'UNDER_600S' : 'AT_LEAST_600S';
      return JSON.stringify({ ...state, reason, duration });
    }
  });
}

module.exports = { begin };
