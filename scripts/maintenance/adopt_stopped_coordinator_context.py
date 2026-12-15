#!/usr/bin/env python3
"""Read-only proof checks for the completed Story 35.6 coordinator handoff.

The one-time adoption is closed. No request, historical checkout, executable
or recovery journal can authorize another transition. The runtime adapter can
still validate the append-only audit using its own current reviewed code.
"""
import copy
import hashlib
import json
import re
import sys

RUN = 'e35-6-20261102'
STORY = 'spec-design-35-6-35-6'
OLD = '01a1160d-b5b1-7623-a8e8-54ef3dc537ed'
WORKER = '01a19c88-3c36-76f1-918b-88a00e4d222f'
PRODUCER = '01a19bf5-183b-7ae1-ab86-8bd5804dcb6f'
NEW = PRODUCER
RETIRED_SUCCESSOR = '01a1afde-34b5-7bb2-976e-de71b7f6a94c'
# These values identify evidence inside the completed audit only.
SOURCE_SHA256 = '24d517e87a8a4d213c65fd4774a12f6c7bed459dad1c0d07ac4ab89ec68e4d7b'
BEFORE_PIN = 'f2463d540f4c2d0829224eb48d619e772a8916334c9f80fa8704b1309e14b612'
AFTER_PIN = '5becc80779ea11da28a00af4471e73461013a6b9bdf4c79a271725e5d0680998'
AUDIT = 'coordinator_successions'
DDL = [
    'CREATE TABLE coordinator_successions(request_id TEXT PRIMARY KEY, run TEXT NOT NULL UNIQUE, request_hash TEXT NOT NULL, before_snapshot TEXT NOT NULL, after_snapshot TEXT NOT NULL, request TEXT NOT NULL, context TEXT NOT NULL, response TEXT NOT NULL, created REAL NOT NULL)',
    "CREATE TRIGGER immutable_coordinator_successions_update BEFORE UPDATE ON coordinator_successions BEGIN SELECT RAISE(ABORT, 'Coordinator succession audit is append-only'); END",
    "CREATE TRIGGER immutable_coordinator_successions_delete BEFORE DELETE ON coordinator_successions BEGIN SELECT RAISE(ABORT, 'Coordinator succession audit is append-only'); END",
]


class Refusal(Exception):
    pass


def need(value, code):
    if not value:
        raise Refusal(code)


def exact(value, fields):
    need(type(value) is dict and set(value) == set(fields.split()), 'REQUEST_SHAPE')


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(',', ':'), allow_nan=False)


def digest(value):
    return hashlib.sha256(canonical(value).encode()).hexdigest()


def unique(pairs):
    result = {}
    for key, value in pairs:
        need(key not in result, 'DUPLICATE_KEY')
        result[key] = value
    return result


def decode(data):
    return json.loads(data.decode('utf-8-sig'), object_pairs_hook=unique,
                      parse_constant=lambda _: (_ for _ in ()).throw(Refusal('NONFINITE_JSON')))


def audit_schema(db):
    found = {r[0]: r[1] for r in db.execute("SELECT name,sql FROM sqlite_master WHERE tbl_name=? COLLATE NOCASE AND name NOT GLOB 'sqlite_*'", (AUDIT,))}
    expected = {AUDIT: DDL[0], 'immutable_coordinator_successions_update': DDL[1],
                'immutable_coordinator_successions_delete': DDL[2]}
    need(not found or found == expected, 'AUDIT_SCHEMA_CONFLICT')
    return bool(found)


def target(s):
    runs = [r for r in s['tables']['runs'] if r['run'] == RUN]
    claims = [r for r in s['tables']['claims'] if r['run'] == RUN]
    need(len(runs) == len(claims) == 1, 'TARGET_CARDINALITY')
    r, c = runs[0], claims[0]
    need(r['state'] == 'active' and r['final_sha'] is None, 'RUN_STATE')
    need(c['story'] == STORY and c['worker'] == WORKER and type(c['generation']) is int and
         c['generation'] == 1 and c['state'] == 'blocked' and
         all(c[k] is None for k in ['evidence', 'result_sha', 'integration_sha']), 'CLAIM_STATE')
    need(type(c['block_reason']) is str and c['block_reason'] and type(c['heartbeat']) in {float, int}, 'CLAIM_STATE')
    for table in ['journal', 'verifications', 'story_pr_publications']:
        need(not any(x['run'] == RUN for x in s['tables'][table]), 'TARGET_PENDING_OPERATION')
    need(not any(x.get('state') == 'prepared' for x in s['tables']['journal']), 'REPOSITORY_PENDING_OPERATION')
    need(not any(x.get('state') in {'merge-prepared', 'merged'} for x in s['tables']['story_pr_publications']),
         'REPOSITORY_PENDING_OPERATION')
    p = decode(r['plan'].encode())
    need(digest(p) == r['plan_hash'], 'PLAN_INTEGRITY')
    need(len(p['stories']) == 1 and p['stories'][0]['id'] == STORY and len(p['stories'][0]['write_paths']) == 11,
         'ALLOCATION_CHANGED')
    return r, c, p


def publication(data, base):
    text = data.decode('utf-8-sig')
    matches = list(re.finditer(r'^publication_identity_json:[ \t]*(.+?)[ \t]*\r?$', text, re.M))
    need(len(matches) == 1, 'PUBLICATION_STATE_SHAPE')
    raw = matches[0].group(1)
    # State writer uses a JSON-encoded string scalar. No YAML parser or rewriting.
    scalar = json.loads(raw)
    need(type(scalar) is str, 'PUBLICATION_STATE_SHAPE')
    identity = decode(scalar.encode())
    exact(identity, 'base_branch base_revision branch repository run_id story_key worktree')
    need(identity['base_revision'] == base and identity['run_id'] == RUN and identity['story_key'] == STORY and
         re.search(r'^pr_number:[ \t]*127[ \t]*\r?$', text, re.M) and
         re.search(r'^pr_url:[ \t]*"https://github.com/rthunborg/Kopplas/pull/127"[ \t]*\r?$', text, re.M),
         'PUBLICATION_IDENTITY')
    return identity, matches[0]


def reassessed(data, old, new):
    identity, match = publication(data, old)
    text = data.decode('utf-8-sig')
    need(match.group(1).count(old) == 1, 'PUBLICATION_STATE_SHAPE')
    changed = text[:match.start(1)] + match.group(1).replace(old, new) + text[match.end(1):]
    return (b'\xef\xbb\xbf' if data.startswith(b'\xef\xbb\xbf') else b'') + changed.encode('utf-8')


def expected_after(before, ctx):
    result = copy.deepcopy(before)
    r = next(x for x in result['tables']['runs'] if x['run'] == RUN)
    r.update(owner=NEW, plan=canonical(ctx['after_plan']), plan_hash=digest(ctx['after_plan']))
    c = next(x for x in result['tables']['claims'] if x['run'] == RUN)
    c['base_sha'] = ctx['proposal']['main']
    return result


def verify_transition(before, after, context):
    """Only the fixed successor and publication base could change in this audit."""
    old_run, old_claim, old_plan = target(before)
    need(after == expected_after(before, context), 'AUDIT_CONSERVATION')
    new_run, new_claim, new_plan = target(after)
    proposal = context['proposal']
    need(old_run['owner'] == old_plan['coordinator'] == OLD and
         new_run['owner'] == new_plan['coordinator'] == NEW and
         old_claim['base_sha'] == old_plan['base_sha'] == proposal['old_base'] and
         old_plan['workflow_version'] == BEFORE_PIN and
         new_plan == dict(old_plan, coordinator=NEW, base_sha=proposal['main'], workflow_version=AFTER_PIN) and
         new_run['plan_hash'] == proposal['after_plan_hash'], 'AUDIT_PLAN_BINDING')
    return old_plan, new_claim, new_plan


if __name__ == '__main__':
    print(canonical(dict(status='refused', reason='ADOPTION_RETIRED', admitted=False)))
    sys.exit(2)
