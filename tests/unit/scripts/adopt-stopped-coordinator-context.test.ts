import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { test } from "node:test";

const tool = resolve("scripts/maintenance/adopt_stopped_coordinator_context.py");
const python = process.platform === "win32" ? "python" : "python3";

test("the completed handoff cannot be executed or resumed", () => {
  for (const command of ["validate", "prepare", "apply", "recover"]) {
    const result = spawnSync(python, ["-B", tool, command, "--request", "must-never-be-read"], {
      encoding: "utf8", timeout: 10000,
    });
    assert.equal(result.status, 2, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), {
      status: "refused", reason: "ADOPTION_RETIRED", admitted: false,
    });
  }
});

function checkAudit(code: string) {
  const load = `import copy,importlib.util,sqlite3,sys
spec=importlib.util.spec_from_file_location('audit',sys.argv[1])
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
`;
  const result = spawnSync(python, ["-B", "-c", load + code, tool], { encoding: "utf8", timeout: 10000 });
  assert.equal(result.status, 0, result.stderr);
}

test("committed custody requires the exact append-only audit schema", () => {
  checkAudit(`
db=sqlite3.connect(':memory:')
assert not m.audit_schema(db)
for sql in m.DDL: db.execute(sql)
assert m.audit_schema(db)
db.execute("INSERT INTO coordinator_successions VALUES('first','r','hash','{}','{}','{}','{}','{}',1)")
for sql in ["UPDATE coordinator_successions SET run='other'", "DELETE FROM coordinator_successions"]:
    try: db.execute(sql)
    except sqlite3.IntegrityError: pass
    else: raise AssertionError('mutable audit')
db.execute("CREATE TRIGGER unexpected AFTER INSERT ON coordinator_successions BEGIN SELECT 1; END")
try: m.audit_schema(db)
except m.Refusal as exc: assert str(exc)=='AUDIT_SCHEMA_CONFLICT'
else: raise AssertionError('accepted altered audit')
`);
});

test("the recorded successor conserved scope, owner, checkpoint, generation and outstanding work", () => {
  checkAudit(`
story=dict(id=m.STORY,write_paths=['file-'+str(i) for i in range(11)])
plan=dict(coordinator=m.OLD,base_sha='base',workflow_version=m.BEFORE_PIN,stories=[story])
run=dict(run=m.RUN,owner=m.OLD,state='active',final_sha=None,plan=m.canonical(plan),plan_hash=m.digest(plan))
claim=dict(run=m.RUN,story=m.STORY,worker=m.WORKER,generation=1,state='blocked',heartbeat=1,
           base_sha='base',block_reason='held',evidence=None,result_sha=None,integration_sha=None)
before=dict(tables=dict(runs=[run],claims=[claim],journal=[],verifications=[],story_pr_publications=[]))
new=dict(plan,coordinator=m.NEW,base_sha='main',workflow_version=m.AFTER_PIN)
ctx=dict(after_plan=new,proposal=dict(old_base='base',main='main',after_plan_hash=m.digest(new)))
after=m.expected_after(before,ctx)
assert m.verify_transition(before,after,ctx)[2]==new
def refused(start,end,context):
    try: m.verify_transition(start,end,context)
    except m.Refusal: return
    raise AssertionError('accepted a changed handoff')
for key,value in [('worker','other'),('generation',2),('state','claimed'),('result_sha','new'),('base_sha','elsewhere')]:
    changed=copy.deepcopy(before)
    changed['tables']['claims'][0][key]=value
    refused(changed,m.expected_after(changed,ctx),ctx)
for table,state in [('journal','prepared'),('story_pr_publications','merge-prepared'),('verifications','done')]:
    changed=copy.deepcopy(before)
    changed['tables'][table].append(dict(run=m.RUN,state=state))
    refused(changed,m.expected_after(changed,ctx),ctx)
for key,value in [('owner','different'),('plan_hash','wrong')]:
    changed=copy.deepcopy(before)
    changed['tables']['runs'][0][key]=value
    refused(changed,m.expected_after(changed,ctx),ctx)
# Even self-consistent digests cannot authorize a different allocation.
changed=copy.deepcopy(ctx)
changed['after_plan']['stories'][0]['write_paths'][0]='other'
changed['proposal']['after_plan_hash']=m.digest(changed['after_plan'])
refused(before,m.expected_after(before,changed),changed)
`);
});
