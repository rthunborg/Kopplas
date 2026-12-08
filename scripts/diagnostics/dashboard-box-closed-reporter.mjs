import { resolve } from 'node:path';

export const TITLE = '[P1] 19.1-E2E-010 mobile live full-width row fits [AC9]';
export const SPEC = 'tests/e2e/dashboard/dashboard-pipeline.e2e.spec.ts';
export const PROJECT = 'chromium';
export const REGISTRATION_LINE = 475;
export const REGISTRATION_COLUMN = 9;
export const NULL_GUARD_LINE = 524;
export const MARKER = 'DASHBOARD_BOX_CLOSED_V2 ';
export const CAP = 4096;
const ANNOTATION = 'dashboard-mobile-box-closed-v2';
const CONTINUITY = new Set(['first', 'previous', 'seen', 'new']);
const STATUSES = new Set(['passed', 'failed', 'timedOut', 'skipped', 'interrupted']);
const SUITE_STATUSES = new Set(['passed', 'failed', 'timedout', 'interrupted']);
const COUNTS = new Set(['0', '1', '2+']);
const count = n => n > 1 ? '2+' : String(n);

function exact(value, keys) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

export function readAnnotation(value) {
  if (!exact(value, ['version', 'truncated', 'samples']) || value.version !== 2
      || typeof value.truncated !== 'boolean' || !Array.isArray(value.samples)
      || value.samples.length < 2 || value.samples.length > 24
      || value.truncated !== (value.samples.length === 24)) return null;
  const samples = [];
  let sawSingleton = false;
  for (const [index, row] of value.samples.entries()) {
    const phase = index === 0 ? 'start' : 'mutation';
    if (!Array.isArray(row) || row[0] !== phase) return null;
    if (row.length === 2 && (row[1] === '0' || row[1] === '2+')) {
      samples.push([phase, row[1]]);
      continue;
    }
    if (row.length !== 7 || row[1] !== '1' || !CONTINUITY.has(row[2])
        || (row[2] === 'first') === sawSingleton
        || [row[3], row[4], row[5], row[6]].some(flag => typeof flag !== 'boolean')) return null;
    sawSingleton = true;
    samples.push([phase, '1', row[2], row[3], row[4], row[5], row[6]]);
  }
  return { version: 2, truncated: value.truncated, samples };
}

function json(text) {
  if (typeof text !== 'string' || Buffer.byteLength(text) > CAP) return null;
  try {
    const value = JSON.parse(text);
    return JSON.stringify(value) === text ? value : null;
  } catch { return null; }
}

export function readClosed(text, mode) {
  const value = json(text);
  if (mode === 'list') {
    return exact(value, ['version', 'phase', 'status']) && value.version === 2
      && value.phase === 'LIST' && ['EXACT_ONE', 'UNAVAILABLE'].includes(value.status) ? value : null;
  }
  if (mode !== 'run' || !exact(value, ['version', 'phase', 'status', 'native', 'suite', 'failureSite', 'sample', 'globalError', 'started', 'ended'])
      || value.version !== 2 || value.phase !== 'RUN' || typeof value.globalError !== 'boolean'
      || !COUNTS.has(value.started) || !COUNTS.has(value.ended)
      || (value.suite !== null && !SUITE_STATUSES.has(value.suite))
      || (value.started === '0' && value.ended !== '0')
      || (value.started === '1' && value.ended === '2+')) return null;
  if (value.status === 'UNAVAILABLE') {
    return [value.native, value.failureSite, value.sample].every(item => item === null) ? value : null;
  }
  if (value.status !== 'EXACT_ONE' || !STATUSES.has(value.native) || !SUITE_STATUSES.has(value.suite)
      || value.started !== '1' || value.ended !== '1'
      || !['NONE', 'NULL_GUARD_SITE', 'OTHER_OR_UNAVAILABLE'].includes(value.failureSite)
      || ((value.native === 'passed') !== (value.failureSite === 'NONE'))
      || (value.failureSite === 'NULL_GUARD_SITE' && value.native !== 'failed')) return null;
  const sample = value.sample === null ? null : readAnnotation(value.sample);
  return value.sample === null || sample !== null ? { ...value, sample } : null;
}

/** Reads only the reserved marker from a bounded local subprocess stdout buffer. */
export function readStagedReport(bytes, mode) {
  if (!Buffer.isBuffer(bytes) || bytes.length > 1048576) return null;
  let report = null;
  let count = 0;
  const marker = Buffer.from(MARKER);
  for (let begin = 0; begin < bytes.length;) {
    const newline = bytes.indexOf(10, begin);
    const end = newline < 0 ? bytes.length : newline;
    if (end - begin >= marker.length && bytes.subarray(begin, begin + marker.length).equals(marker)) {
      count++;
      if (count !== 1 || newline < 0 || end - begin > marker.length + CAP) return null;
      report = readClosed(bytes.toString('utf8', begin + marker.length, end), mode);
    }
    begin = end + 1;
  }
  return count === 1 ? report : null;
}

function exactCase(test) {
  return test?.title === TITLE && test.parent?.project()?.name === PROJECT
    && test.location?.file === resolve(SPEC) && test.location?.line === REGISTRATION_LINE
    && test.location?.column === REGISTRATION_COLUMN && test.expectedStatus === 'passed'
    && test.repeatEachIndex === 0;
}

function caseResult(result) {
  if (!STATUSES.has(result.status) || result.retry !== 0 || !Array.isArray(result.annotations)) return null;
  let failureSite = result.status === 'passed' ? 'NONE' : 'OTHER_OR_UNAVAILABLE';
  if (result.status === 'failed' && result.errors?.length === 1) {
    const location = result.errors[0].location;
    if (location?.file === resolve(SPEC) && location.line === NULL_GUARD_LINE
        && Number.isInteger(location.column) && location.column > 0) failureSite = 'NULL_GUARD_SITE';
  }
  const annotations = result.annotations.filter(item => item.type === ANNOTATION);
  const sample = annotations.length === 1 ? readAnnotation(json(annotations[0].description)) : null;
  return { native: result.status, failureSite, sample };
}

/** Local staging reporter. It never writes a file or serializes a native Playwright object. */
export default class DashboardClosedReporter {
  #mode = process.env.KOPPLAS_DASHBOARD_BOX_REPORT_MODE;
  #phaseValid = false;
  #case;
  #starts = 0;
  #ends = 0;
  #globalError = false;
  #result;

  printsToStdio() { return true; }

  onBegin(config, suite) {
    const tests = suite.allTests();
    this.#phaseValid = config.workers === 1 && tests.length === 1 && exactCase(tests[0]);
    this.#case = this.#phaseValid ? tests[0] : undefined;
  }

  onTestBegin(test, result) {
    this.#starts++;
    if (test !== this.#case || result.retry !== 0) this.#phaseValid = false;
  }

  onTestEnd(test, result) {
    this.#ends++;
    if (test !== this.#case || !this.#phaseValid || this.#ends !== 1) this.#phaseValid = false;
    else this.#result = caseResult(result);
  }

  onError() { this.#globalError = true; }

  onEnd(result) {
    const usable = this.#phaseValid && !this.#globalError;
    if (this.#mode === 'list') {
      const exactOne = usable && this.#starts === 0 && this.#ends === 0 && result.status === 'passed';
      process.stdout.write(MARKER + JSON.stringify({
        version: 2, phase: 'LIST', status: exactOne ? 'EXACT_ONE' : 'UNAVAILABLE',
      }) + '\n');
    }
    if (this.#mode === 'run') {
      const progress = { started: count(this.#starts), ended: count(this.#ends) };
      const suite = SUITE_STATUSES.has(result.status) ? result.status : null;
      const complete = this.#phaseValid && this.#starts === 1 && this.#ends === 1 && this.#result
        && suite !== null;
      const closed = complete
        ? { version: 2, phase: 'RUN', status: 'EXACT_ONE', suite, ...this.#result, globalError: this.#globalError, ...progress }
        : { version: 2, phase: 'RUN', status: 'UNAVAILABLE', native: null, suite, failureSite: null, sample: null, globalError: this.#globalError, ...progress };
      process.stdout.write(MARKER + JSON.stringify(closed) + '\n');
    }
  }
}
