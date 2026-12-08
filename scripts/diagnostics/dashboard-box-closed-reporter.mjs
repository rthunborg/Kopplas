import { resolve } from 'node:path';

export const TITLE = '[P0] E15-DESKTOP-STALE wrapped error clears footer and preserves explicit reviewed retry';
export const SPEC = 'tests/e2e/booking-series.e2e.spec.ts';
export const PROJECT = 'chromium';
export const REGISTRATION_LINE = 462;
export const REGISTRATION_COLUMN = 5;
export const NULL_GUARD_LINE = 490;
export const MARKER = 'BOOKING_DESKTOP_CLOSED_V1 ';
export const CAP = 4096;
const ANNOTATION = 'booking-desktop-clearance-v1';
const FAILURE_SITES = new Map([[63,"SLOT_SELECTION"],[69,"SIGN_IN"],[70,"SIGN_IN"],[71,"SIGN_IN"],[72,"SIGN_IN"],[73,"SIGN_IN"],[76,"SCHEDULING_OPEN"],[77,"SCHEDULING_OPEN"],[78,"SCHEDULING_OPEN"],[79,"SCHEDULING_OPEN"],[80,"SCHEDULING_OPEN"],[81,"SCHEDULING_OPEN"],[98,"PREVIEW_READY"],[99,"PREVIEW_READY"],[100,"PREVIEW_READY"],[103,"SAVE_HELPER"],[104,"SAVE_HELPER"],[105,"SAVE_HELPER"],[106,"SAVE_HELPER"],[107,"SAVE_HELPER"],[108,"SAVE_HELPER"],[111,"OPEN_OCCURRENCE"],[112,"OPEN_OCCURRENCE"],[114,"OPEN_OCCURRENCE"],[115,"OPEN_OCCURRENCE"],[116,"OPEN_OCCURRENCE"],[117,"OPEN_OCCURRENCE"],[463,"VIEWPORT"],[464,"SEED_LOGIN_SNAPSHOT"],[465,"OPEN_READY"],[466,"INVALIDATE_SERIES"],[467,"FIRST_DRAFT_READY"],[468,"INVALIDATE_REVIEW"],[469,"SECOND_DRAFT_READY"],[470,"REVIEW_SELECTION"],[471,"REVIEW_SELECTION"],[472,"REVIEW_SELECTION"],[473,"SECOND_INVALIDATION_AND_OBSERVER"],[474,"STALE_SAVE_AND_NO_WRITE"],[476,"STALE_ERROR_TEXT"],[477,"ALERT_SCROLL"],[478,"SAMPLE_READ"],[479,"SAMPLE_READ"],[480,"SAMPLE_READ"],[481,"SAMPLE_READ"],[482,"SAMPLE_READ"],[483,"SAMPLE_READ"],[484,"SAMPLE_READ"],[485,"SAMPLE_READ"],[486,"SAMPLE_READ"],[487,"SAMPLE_READ"],[488,"SAMPLE_VALIDITY"],[490,"WRAP_OR_CLEARANCE_SITE"],[491,"ALERT_TOP_ASSERTION"],[492,"FOOTER_CLEARANCE_ASSERTION"],[493,"CONTROLS_VIEWPORT_ASSERTION"],[495,"RETRY_HIT_TEST"],[497,"DRAFT_REVIEW_RESET_ASSERTIONS"],[498,"DRAFT_REVIEW_RESET_ASSERTIONS"],[499,"DRAFT_REVIEW_RESET_ASSERTIONS"],[500,"NO_REPLAY_ASSERTION"],[501,"EXPLICIT_NEW_REVIEW"],[502,"FINAL_PERSISTENCE_ASSERTIONS"],[503,"FINAL_PERSISTENCE_ASSERTIONS"]]);
export const FAILURE_SITE_LABELS = Object.freeze(["SLOT_SELECTION","SIGN_IN","SCHEDULING_OPEN","PREVIEW_READY","SAVE_HELPER","OPEN_OCCURRENCE","VIEWPORT","SEED_LOGIN_SNAPSHOT","OPEN_READY","INVALIDATE_SERIES","FIRST_DRAFT_READY","INVALIDATE_REVIEW","SECOND_DRAFT_READY","REVIEW_SELECTION","SECOND_INVALIDATION_AND_OBSERVER","STALE_SAVE_AND_NO_WRITE","STALE_ERROR_TEXT","ALERT_SCROLL","SAMPLE_READ","SAMPLE_VALIDITY","WRAP_OR_CLEARANCE_SITE","ALERT_TOP_ASSERTION","FOOTER_CLEARANCE_ASSERTION","CONTROLS_VIEWPORT_ASSERTION","RETRY_HIT_TEST","DRAFT_REVIEW_RESET_ASSERTIONS","NO_REPLAY_ASSERTION","EXPLICIT_NEW_REVIEW","FINAL_PERSISTENCE_ASSERTIONS"]);
const FAILURE_SITE_VALUES = new Set(['NONE', 'OTHER_OR_UNAVAILABLE', ...FAILURE_SITE_LABELS]);
const CONTINUITY = new Set(['first', 'previous', 'seen', 'new']);
const STATUSES = new Set(['passed', 'failed', 'timedOut', 'skipped', 'interrupted']);
const SUITE_STATUSES = new Set(['passed', 'failed', 'timedout', 'interrupted']);
const COUNTS = new Set(['0', '1', '2+']);
const count = n => n > 1 ? '2+' : String(n);

export const ERROR_COUNTS = Object.freeze(['UNAVAILABLE', '0', '1', '2+']);
export const ERROR_LOCATIONS = Object.freeze(['NOT_SINGLE', 'MISSING', 'INVALID', 'FOREIGN', 'EXACT_MAPPED', 'EXACT_UNMAPPED']);
export const STACK_STATES = Object.freeze(['NOT_SINGLE', 'MISSING', 'CAPPED_OR_INVALID', 'NO_EXACT_SPEC_FRAME', 'MULTIPLE_EXACT_SPEC_FRAMES', 'EXACT_UNMAPPED']);
const STACK_VALUES = new Set([...STACK_STATES, ...FAILURE_SITE_LABELS]);
const ownValue = (value, key) => value !== null && typeof value === 'object'
  ? Object.getOwnPropertyDescriptor(value, key)?.value : undefined;
const noSingleError = (count = 'UNAVAILABLE') => ({ count, location: 'NOT_SINGLE', specStack: 'NOT_SINGLE' });

export function readErrorEvidence(value) {
  if (!exact(value, ['count', 'location', 'specStack']) || !ERROR_COUNTS.includes(value.count)
      || !ERROR_LOCATIONS.includes(value.location) || !STACK_VALUES.has(value.specStack)) return null;
  if ((value.count !== '1') !== (value.location === 'NOT_SINGLE')
      || (value.count !== '1') !== (value.specStack === 'NOT_SINGLE')) return null;
  return { count: value.count, location: value.location, specStack: value.specStack };
}

/** Fixed transient observation only. It never changes the original failureSite or native verdict. */
export function observeErrorEvidence(result) {
  try {
    const errors = ownValue(result, 'errors');
    if (!Array.isArray(errors)) return noSingleError();
    const bucket = count(errors.length);
    if (errors.length !== 1) return noSingleError(bucket);
    const error = ownValue(errors, '0'), location = ownValue(error, 'location'), spec = resolve(SPEC);
    let locationState;
    if (location === undefined || location === null) locationState = 'MISSING';
    else if (!location || typeof location !== 'object' || Array.isArray(location)
        || typeof ownValue(location, 'file') !== 'string' || !Number.isInteger(ownValue(location, 'line'))
        || ownValue(location, 'line') < 1 || !Number.isInteger(ownValue(location, 'column'))
        || ownValue(location, 'column') < 1) locationState = 'INVALID';
    else if (ownValue(location, 'file') !== spec) locationState = 'FOREIGN';
    else locationState = FAILURE_SITES.has(ownValue(location, 'line')) ? 'EXACT_MAPPED' : 'EXACT_UNMAPPED';
    const stack = ownValue(error, 'stack');
    let specStack;
    if (stack === undefined || stack === null) specStack = 'MISSING';
    else if (typeof stack !== 'string' || Buffer.byteLength(stack) > 16384) specStack = 'CAPPED_OR_INVALID';
    else {
      const lines = stack.split('\n');
      if (lines.length > 64 || lines.some(line => Buffer.byteLength(line) > 2048)) specStack = 'CAPPED_OR_INVALID';
      else {
        const escaped = [...spec].map(char => [92,94,36,46,42,43,63,40,41,91,93,123,125,124].includes(char.charCodeAt(0)) ? String.fromCharCode(92) + char : char).join('');
        const frame = new RegExp('^    at (?:[^\\r\\n()]+ \\(' + escaped + ':([1-9][0-9]{0,6}):([1-9][0-9]{0,6})\\)|' + escaped + ':([1-9][0-9]{0,6}):([1-9][0-9]{0,6}))$', 'u');
        const matches = lines.slice(1).map(line => frame.exec(line)).filter(Boolean);
        if (matches.length === 0) specStack = 'NO_EXACT_SPEC_FRAME';
        else if (matches.length !== 1) specStack = 'MULTIPLE_EXACT_SPEC_FRAMES';
        else specStack = FAILURE_SITES.get(Number(matches[0][1] ?? matches[0][3])) ?? 'EXACT_UNMAPPED';
      }
    }
    return { count: '1', location: locationState, specStack };
  } catch { return noSingleError(); }
}

function exact(value, keys) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

export function readAnnotation(value) {
  const keys=['version','lineCount','alertTop','alertBottom','paneTop','paneBottom','controlsTop','controlsBottom','viewportHeight'];
  if(!exact(value,keys)||value.version!==1||!Number.isInteger(value.lineCount)||value.lineCount<1||value.lineCount>8
      ||keys.slice(2).some(k=>typeof value[k]!=='number'||!Number.isFinite(value[k])||Math.abs(value[k])>10000)
      ||value.alertTop>value.alertBottom||value.paneTop>value.paneBottom||value.controlsTop>value.controlsBottom
      ||value.viewportHeight!==800)return null;
  return Object.fromEntries(keys.map(k=>[k,value[k]]));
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
  if (mode !== 'run' || !exact(value, ['version', 'phase', 'status', 'native', 'suite', 'failureSite', 'sample', 'errorEvidence', 'globalError', 'started', 'ended'])
      || value.version !== 3 || value.phase !== 'RUN' || typeof value.globalError !== 'boolean'
      || !COUNTS.has(value.started) || !COUNTS.has(value.ended)
      || (value.suite !== null && !SUITE_STATUSES.has(value.suite))
      || (value.started === '0' && value.ended !== '0')
      || (value.started === '1' && value.ended === '2+')) return null;
  if (value.status === 'UNAVAILABLE') {
    return [value.native, value.failureSite, value.sample, value.errorEvidence].every(item => item === null) ? value : null;
  }
  if (value.status !== 'EXACT_ONE' || !STATUSES.has(value.native) || !SUITE_STATUSES.has(value.suite)
      || value.started !== '1' || value.ended !== '1'
      || !FAILURE_SITE_VALUES.has(value.failureSite)
      || ((value.native === 'passed') !== (value.failureSite === 'NONE'))
      || (FAILURE_SITE_LABELS.includes(value.failureSite) && value.native !== 'failed')) return null;
  const errorEvidence = readErrorEvidence(value.errorEvidence);
  if (!errorEvidence || (value.native === 'failed'
      && (FAILURE_SITE_LABELS.includes(value.failureSite) !== (errorEvidence.count === '1' && errorEvidence.location === 'EXACT_MAPPED')))) return null;
  const sample = value.sample === null ? null : readAnnotation(value.sample);
  if(value.native==='passed' && (!sample || sample.lineCount<2 || sample.alertTop<sample.paneTop
      ||sample.alertBottom>sample.controlsTop||sample.controlsBottom>Math.min(sample.paneBottom,sample.viewportHeight)))return null;
  return value.sample === null || sample !== null ? { ...value, sample, errorEvidence } : null;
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
    if (location?.file === resolve(SPEC) && Number.isInteger(location.line)
        && Number.isInteger(location.column) && location.column > 0) failureSite = FAILURE_SITES.get(location.line) ?? 'OTHER_OR_UNAVAILABLE';
  }
  const annotations = result.annotations.filter(item => item.type === ANNOTATION);
  const sample = annotations.length === 1 ? readAnnotation(json(annotations[0].description)) : null;
  if(result.status==='passed' && !sample)return null;
  return { native: result.status, failureSite, sample, errorEvidence: observeErrorEvidence(result) };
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
        ? { version: 3, phase: 'RUN', status: 'EXACT_ONE', suite, ...this.#result, globalError: this.#globalError, ...progress }
        : { version: 3, phase: 'RUN', status: 'UNAVAILABLE', native: null, suite, failureSite: null, sample: null, errorEvidence: null, globalError: this.#globalError, ...progress };
      process.stdout.write(MARKER + JSON.stringify(closed) + '\n');
    }
  }
}
