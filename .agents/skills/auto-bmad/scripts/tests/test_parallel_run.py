"""Behavioral synthetic Git pilot. No live repository, services or worker launch."""
from contextlib import closing
import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import patch

SCRIPT = Path(__file__).resolve().parents[1]/'parallel_run.py'
spec = importlib.util.spec_from_file_location('parallel_run',SCRIPT)
engine = importlib.util.module_from_spec(spec)
spec.loader.exec_module(engine)

class PathTokens(unittest.TestCase):
    def test_nextjs_route_paths_are_literal_exact_tokens(self):
        for token in ['src/app/(app)/customers/[customerId]/page.tsx',
                      'src/app/(app)/calculations/[calculationId]/page.tsx',
                      'src/app/(app)/jobs/[jobId]/page.tsx',
                      'src/app/docs/[...slug]/page.tsx']:
            with self.subTest(token=token):
                self.assertEqual(engine.path_token(token),token)
                self.assertTrue(engine.covers(token,token))
                self.assertFalse(engine.covers(token,token.replace('[','').replace(']','')))
                self.assertFalse(engine.overlap(token,token.replace('[','').replace(']','')))
        token='src/[ab]/page.tsx'
        self.assertFalse(engine.covers(token,'src/a/page.tsx'))
        self.assertFalse(engine.overlap(token,'src/b/page.tsx'))
        self.assertTrue(engine.overlap('src/[ab]/',token))

    def test_unsafe_and_noncanonical_tokens_remain_rejected(self):
        for token in ['', '/src/[id]/page.tsx', 'C:/src/[id]/page.tsx',
                      '../src/[id]/page.tsx', 'src/[id]/../page.tsx',
                      'src/./[id]/page.tsx', 'src//[id]/page.tsx',
                      'src\\[id]\\page.tsx', '.git/[id]',
                      'src/[id]/*.tsx', 'src/[id]/page?.tsx',
                      'src/[id]/page.tsx\n', 'src/[id]/page.tsx\r',
                      'src/[id]/page.tsx\x00']:
            with self.subTest(token=token),self.assertRaises(engine.Refusal):
                engine.path_token(token)

class PilotFixture:
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory(prefix='parallel-bmad-')
        self.root=Path(self.temp.name).resolve()
        self.controller=self.root/'controller'
        # In-process contracts isolate the operation logic. Real subprocess
        # qualification is exercised by both CLI schemas and finalization.
        self.controller_patch=patch.object(engine,'current_controller',return_value=self.controller)
        self.controller_patch.start()
        self.repo=self.root/'integration'; self.repo.mkdir()
        self.git(self.repo,'init','-b','codex/integration')
        self.git(self.repo,'config','user.name','Synthetic Pilot')
        self.git(self.repo,'config','user.email','pilot@example.invalid')
        self.git(self.repo,'config','core.autocrlf','false')
        self.write(self.repo,'spec/a.md','Approved A\n')
        self.write(self.repo,'spec/b.md','Approved B\n')
        self.write(self.repo,'.agents/skills/auto-bmad/SKILL.md','Synthetic frozen workflow\n')
        if getattr(self,'install_controller',False):
            for name in ['parallel_run.py','story_plan.py','pr_strategy.py']:
                self.write(self.repo,'.agents/skills/auto-bmad/scripts/'+name,SCRIPT.with_name(name).read_text(encoding='utf-8'))
        self.commit(self.repo,'approved fixture')
        self.base=engine.sha(self.repo,'HEAD')
        if getattr(self,'install_controller',False):
            self.git(self.repo,'worktree','add','--detach',str(self.controller),self.base)
        self.a=self.root/'a'; self.b=self.root/'b'; self.c=self.root/'c'
        for path,name in [(self.a,'a'),(self.b,'b'),(self.c,'c')]:
            self.git(self.repo,'worktree','add','-b','codex/worker-'+name,str(path),self.base)
        self.plan={'schema_version':1,'story_source':'sprint','run_id':'pilot','epic':'99','coordinator':'coordinator-session','integration_branch':'codex/integration','integration_worktree':str(self.repo),'base_sha':self.base,'workflow_version':engine.workflow_version(self.repo),'max_workers':2,'stories':[self.story('a'),self.story('b')],'integrated_prerequisites':[],'legacy_reservations':[],'shared_paths':[],'final_required_checks':['epic-gates','retrospective','deferred-reconciliation','completion-report']}
        self.planfile=self.root/'plan.json'; self.save_plan()

    def tearDown(self):
        # Only tempfile-owned synthetic repositories are removed by TemporaryDirectory.
        if hasattr(self,'stale'): self.stale.close()
        self.controller_patch.stop()
        self.temp.cleanup()

    def git(self,repo,*args):
        proc=subprocess.run(['git','-C',str(repo),*args],capture_output=True,text=True,timeout=30)
        self.assertEqual(proc.returncode,0,proc.stderr)
        return proc.stdout.strip()

    def write(self,repo,path,data):
        target=repo/path; target.parent.mkdir(parents=True,exist_ok=True); target.write_text(data,encoding='utf-8')

    def commit(self,repo,message):
        self.git(repo,'add','--all'); self.git(repo,'commit','-m',message)
        return engine.sha(repo,'HEAD')

    def story(self,id):
        return {'id':id,'approved':True,'spec_path':'spec/'+id+'.md','spec_revision':hashlib.sha256(('Approved '+id.upper()+'\n').encode()).hexdigest(),'prerequisites':[],'write_paths':['src/'+id+'/','spec/'+id+'.md'],'conflict_domains':['module:fixture-'+id],'contracts':['contract-'+id],'requires_contracts':[],'risk_domains':['ordinary'],'required_checks':['unit']}

    def save_plan(self): self.planfile.write_text(json.dumps(self.plan),encoding='utf-8')

    def args(self,command,**kwargs):
        argv=['--repo',str(self.repo),command]
        if command not in {'plan','version'}: argv+=['--owner',kwargs.pop('owner','coordinator-session')]
        if command not in {'plan','version','init'}: argv+=['--run',kwargs.pop('run','pilot')]
        if command in {'plan','init'}: argv+=['--plan',str(kwargs.pop('plan',self.planfile))]
        for key,value in kwargs.items(): argv+=['--'+key.replace('_','-'),str(value)]
        return argv

    def call(self,command,**kwargs): return engine.execute(engine.parser().parse_args(self.args(command,**kwargs)))

    def init(self): self.save_plan(); return self.call('init')

    def claim(self,id,path=None,worker=None):
        return self.call('claim',story=id,worker=worker or 'worker-'+id,branch='codex/worker-'+(path.name if path else id),worktree=path or getattr(self,id))

    def check(self,commit,name='unit'):
        return {'name':name,'argv':['python','-m','unittest'],'result':'passed','executed':3,'skipped':0,'commit':commit}

    def review(self,commit,effort='low'):
        return {'approved':True,'reviewer':'independent-reviewer','commit':commit,'effort':effort,'unresolved':[]}

    def evidence(self,id,extra=None):
        path=getattr(self,id); self.write(path,'src/'+id+'/result.txt',id+' complete\n')
        if extra: self.write(path,extra,'unauthorized\n')
        result=self.commit(path,'worker '+id)
        return {'schema_version':1,'run_id':'pilot','story_id':id,'worker':'worker-'+id,'generation':1,'base_sha':self.base,'result_sha':result,'spec_revision':self.story(id)['spec_revision'],'changed_paths':engine.changed(self.repo,self.base,result),'checks':[self.check(result)],'review':self.review(result),'routes':[{'phase':'build','effort':'low','risk_domains':['ordinary'],'reason':'Ordinary fixture change'}]}

    def file(self,name,data):
        path=self.root/(name+'.json'); path.write_text(json.dumps(data),encoding='utf-8'); return path

    def submit(self,id,e): return self.call('submit',story=id,worker='worker-'+id,evidence=self.file('evidence-'+id,e))

    def merge(self,id): return self.call('integrate',story=id,expected_head=engine.sha(self.repo,'HEAD'))

    def combined(self,head,final=False):
        names=['unit']+(self.plan['final_required_checks'] if final else [])
        return {'schema_version':1,'run_id':'pilot','integration_sha':head,'checks':[self.check(head,x) for x in names],'review':self.review(head),'unresolved':[]}

    def verify(self,id):
        head=engine.sha(self.repo,'HEAD'); return self.call('verify',story=id,evidence=self.file('combined-'+id,self.combined(head)))

    def assert_worker_limit_plan_bounds(self):
        for limit in (1, 20):
            with self.subTest(limit=limit):
                self.plan['max_workers'] = limit
                self.assertEqual(engine.validate_plan(self.repo, self.plan)['max_workers'], limit)
        for limit in (0, 21, True):
            with self.subTest(limit=limit), self.assertRaisesRegex(engine.Refusal, 'max_workers'):
                self.plan['max_workers'] = limit
                engine.validate_plan(self.repo, self.plan)

    def assert_repository_worker_boundary(self):
        self.init()
        # Seed prior claims only in this test's disposable store. The claims under
        # test still pass through the normal dispatcher and admission transaction.
        prior = copy.deepcopy(self.plan)
        prior.update(schema_version=1, run_id='prior-pilot', epic='100', max_workers=1)
        prior['stories'] = [self.story(f'prior-{number}') for number in range(20)]
        for item in prior['stories']: item['conflict_domains']=[]
        states = ('claimed', 'running', 'blocked', 'ready-for-integration', 'awaiting-verification')
        rows = [
            (prior['run_id'], item['id'], item['id'], 1, 'codex/' + item['id'],
             str(self.root / item['id']), self.base, 0,
             states[number % len(states)] if number < 19 else 'integrated')
            for number, item in enumerate(prior['stories'])
        ]
        with engine.database(self.repo) as db:
            db.execute('INSERT INTO runs VALUES(?,?,?,?,?,?,NULL)',
                       (prior['run_id'], prior['epic'], prior['coordinator'],
                        engine.canonical(prior), engine.digest(prior), 'active'))
            db.executemany('INSERT INTO claims VALUES(?,?,?,?,?,?,?,?,?,NULL,NULL,NULL,NULL)', rows)
        self.assertEqual(self.claim('a')['state'], 'claimed')
        with self.assertRaisesRegex(engine.Refusal, 'capacity'):
            self.claim('b')
        with engine.database(self.repo) as db:
            active = db.execute("SELECT COUNT(*) FROM claims WHERE state!='integrated'").fetchone()[0]
            kept = [tuple(row) for row in db.execute(
                'SELECT run,story,worker,generation,branch,worktree,base_sha,heartbeat,state '
                'FROM claims WHERE run=? ORDER BY rowid', (prior['run_id'],))]
        self.assertEqual(active, 20)
        self.assertEqual(kept, rows)

    def assert_blocked_claim_retains_plan_slot(self):
        self.plan['max_workers'] = 1
        self.init()
        claimed = self.claim('a')
        self.call('block', story=claimed['story']['id'], worker='worker-a',
                  generation=1, reason='Stopped pending approved input')
        with self.assertRaisesRegex(engine.Refusal, 'capacity'):
            self.claim('b')
        claims = self.call('status')['claims']
        self.assertEqual([(claim['worker'], claim['state']) for claim in claims],
                         [('worker-a', 'blocked')])

class Pilot(PilotFixture,unittest.TestCase):

    def test_worker_limit_plan_bounds(self):
        self.assert_worker_limit_plan_bounds()

    def test_repository_allows_twentieth_claim_and_refuses_twenty_first(self):
        self.assert_repository_worker_boundary()

    def test_blocked_claim_retains_smaller_plan_limit(self):
        self.assert_blocked_claim_retains_plan_slot()

    def test_plan_read_only_ready_pair_and_version(self):
        before=self.git(self.repo,'status','--porcelain')
        result=self.call('plan')
        self.assertEqual(result['ready_pairs'],[['a','b']])
        self.assertFalse((engine.common(self.repo)/'auto-bmad-parallel.sqlite3').exists())
        self.assertEqual(before,self.git(self.repo,'status','--porcelain'))
        self.assertEqual(self.call('version')['workflow_version'],self.plan['workflow_version'])

    def test_two_workers_pilot_block_and_serial_verification(self):
        started=time.monotonic(); self.init(); aa=self.claim('a'); bb=self.claim('b')
        self.assertEqual(aa['base_sha'],bb['base_sha'])
        self.call('block',story='a',worker='worker-a',reason='Waiting for resource')
        eb=self.evidence('b'); self.submit('b',eb)
        merged_b=self.merge('b'); self.assertEqual(merged_b['state'],'awaiting-verification')
        status=self.call('status'); self.assertEqual({x['story']['id']:x['state'] for x in status['claims']},{'a':'blocked','b':'awaiting-verification'})
        with self.assertRaisesRegex(engine.Refusal,'unintegrated'): self.call('finalize',evidence=self.file('premature',self.combined(merged_b['integration_sha'],True)))
        self.verify('b'); ea=self.evidence('a'); self.submit('a',ea); self.merge('a'); self.verify('a')
        head=engine.sha(self.repo,'HEAD'); final=self.call('finalize',evidence=self.file('final',self.combined(head,True)))
        self.assertEqual(final['state'],'finalized')
        self.assertTrue(engine.ancestor(self.repo,ea['result_sha'],head)); self.assertTrue(engine.ancestor(self.repo,eb['result_sha'],head))
        with self.assertRaisesRegex(engine.Refusal,'already finalized'): self.call('finalize',evidence=self.file('repeat',self.combined(head,True)))
        self.assertLess(time.monotonic()-started,120)

    def test_real_concurrent_claims_one_winner_shared_worktrees(self):
        self.init()
        # Distinct processes contend on the actual common-dir SQLite store.
        self.git(self.repo,'worktree','add','--detach',str(self.controller),self.base)
        relative='.agents/skills/auto-bmad/scripts/parallel_run.py'
        self.write(self.controller,relative,SCRIPT.read_text(encoding='utf-8'))
        self.git(self.repo,'update-ref','refs/remotes/origin/main',self.commit(self.controller,'approved controller'))
        commands=[self.args('claim',story='a',worker='one',branch='codex/worker-a',worktree=self.a),self.args('claim',story='a',worker='two',branch='codex/worker-c',worktree=self.c)]
        processes=[subprocess.Popen([sys.executable,'-I','-B',str(self.controller/relative),*cmd],stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True) for cmd in commands]
        outputs=[p.communicate(timeout=60) for p in processes]
        self.assertEqual(sorted(p.returncode for p in processes),[0,1],outputs)
        self.assertEqual(len(self.call('status')['claims']),1)
        a=engine.parser().parse_args(self.args('status')); a.repo=str(self.b)
        self.assertEqual(len(engine.execute(a)['claims']),1)

    def test_crash_after_git_commit_before_state_update_recovers_once(self):
        self.init(); self.claim('a'); self.submit('a',self.evidence('a'))
        with patch.object(engine,'integration_checkpoint',side_effect=RuntimeError('synthetic process death')):
            with self.assertRaises(RuntimeError): self.merge('a')
        head=engine.sha(self.repo,'HEAD')
        self.assertEqual(self.call('status')['claims'][0]['state'],'integrating')
        recovered=self.merge('a'); self.assertTrue(recovered['recovered']); self.assertEqual(recovered['integration_sha'],head)
        self.assertEqual(self.merge('a')['integration_sha'],head)
        self.verify('a'); self.assertEqual(self.call('status')['claims'][0]['state'],'integrated')

    def test_dependencies_require_verified_ancestor_and_contract(self):
        self.plan['stories'][1]['prerequisites']=['a']; self.plan['stories'][1]['requires_contracts']=[{'story':'a','contract':'contract-a'}]
        self.init(); self.assertEqual(self.call('status')['admission']['ready'],['a'])
        self.claim('a'); self.submit('a',self.evidence('a')); self.merge('a')
        with self.assertRaisesRegex(engine.Refusal,'not ready'): self.claim('b')
        self.verify('a')
        self.assertEqual(self.call('status')['admission']['ready'],['b'])
        with self.assertRaisesRegex(engine.Refusal,'exact current'): self.claim('b')
        self.git(self.b,'merge','--ff-only',engine.sha(self.repo,'HEAD'))
        self.assertEqual(self.claim('b')['base_sha'],engine.sha(self.repo,'HEAD'))

    def test_cycles_unknown_prerequisites_and_contract_fail_closed(self):
        for mode in ['cycle','unknown','contract']:
            p=copy.deepcopy(self.plan)
            p['stories'][1]['prerequisites']=['a']
            if mode=='cycle': p['stories'][0]['prerequisites']=['b']
            if mode=='unknown': p['stories'][1]['prerequisites']=['missing']
            if mode=='contract': p['stories'][1]['requires_contracts']=[{'story':'a','contract':'missing'}]
            with self.subTest(mode=mode), self.assertRaises(engine.Refusal): engine.validate_plan(self.repo,p)

    def test_external_prerequisite_must_be_ancestor(self):
        self.write(self.c,'external.txt','prerequisite\n'); external=self.commit(self.c,'external')
        self.plan['stories'][0]['prerequisites']=['external']; self.plan['integrated_prerequisites']=[{'id':'external','commit':external,'checks_passed':True,'contracts':[]}]
        self.save_plan(); self.assertNotIn('a',self.call('plan')['ready'])
        self.assertEqual(self.call('plan')['ready'],['b'])

    def test_shared_source_can_be_edited_in_separate_checkouts(self):
        path='src/shared/registry.ts'
        self.plan['shared_paths']=['src/shared/']
        for item in self.plan['stories']:
            item['write_paths'].append(path)
            item['conflict_domains']+=['registry:scope-manifest','tests:shared-file-fixtures']
        self.assertEqual(engine.report(self.repo,engine.validate_plan(self.repo,self.plan))['ready_pairs'],[['a','b']])
        self.init(); self.claim('a')
        with self.assertRaisesRegex(engine.Refusal,'checkout already in use'): self.claim('b',path=self.a)
        self.claim('b')
        for label in ('a','b'):
            self.write(getattr(self,label),path,label+' candidate\n')
            self.submit(label,self.evidence(label))
        self.merge('a'); self.verify('a')
        with self.assertRaisesRegex(engine.Refusal,'Integration merge failed'): self.merge('b')
        self.assertTrue(self.git(self.repo,'ls-files','--unmerged','--',path))
        self.assertEqual((self.a/path).read_text(),'a candidate\n')
        self.assertEqual((self.b/path).read_text(),'b candidate\n')

    def test_redundant_change_refused_before_journal_and_no_automatic_credit(self):
        path='src/shared.ts'
        for item in self.plan['stories']: item['write_paths'].append(path)
        self.init(); self.claim('a'); self.claim('b')
        for label in ('a','b'):
            self.write(getattr(self,label),path,'same content\n')
            with patch.object(self,'write'):
                evidence=self.evidence(label)
            self.submit(label,evidence)
        self.merge('a'); self.verify('a')
        with self.assertRaisesRegex(engine.Refusal,'already represented'): self.merge('b')
        with engine.database(self.repo) as db:
            self.assertFalse(db.execute("SELECT 1 FROM journal WHERE story='b'").fetchone())
            self.assertEqual(engine.rows(db,'pilot')['b']['state'],'ready-for-integration')

    def test_actual_resource_and_numbering_collisions_are_exclusive(self):
        for first,second in [('resource:db','RESOURCE:DB'),('schema:migrations','migrations'),
                             ('shared fixtures','tests:shared-fixtures-resources')]:
            with self.subTest(first=first):
                self.assertTrue(engine.resource_conflict({'conflict_domains':[first]},{'conflict_domains':[second]}))
        for item in self.plan['stories']: item['conflict_domains'].append('runtime:shared-db')
        self.init(); self.claim('a')
        with self.assertRaisesRegex(engine.Refusal,'Shared resource'): self.claim('b')

    def test_retained_general_browser_aliases_are_exclusive_but_isolated_ci_is_separate(self):
        held={'conflict_domains':['test:general-browser-runtime']}
        for token in ('test:general-browser-runtime','runtime:general-browser-runtime',
                      'resource:general-browser-runtime','BROWSER:GENERAL','resource:general-browser'):
            with self.subTest(token=token):
                self.assertTrue(engine.resource_conflict(held,{'conflict_domains':[token]}))
        self.assertFalse(engine.resource_conflict(held,{'conflict_domains':['resource:ci-run-123-browser']}))
        self.plan['stories'][0]['conflict_domains']+=held['conflict_domains']
        self.plan['stories'][1]['conflict_domains'].append('runtime:general-browser-runtime')
        self.init(); self.claim('a')
        with self.assertRaisesRegex(engine.Refusal,'Shared resource'): self.claim('b')

    def test_new_team_requires_module_and_recognizes_legacy_crm(self):
        self.plan['stories'][0]['conflict_domains']=[]
        with self.assertRaisesRegex(engine.Refusal,'declare module'): self.init()
        old=copy.deepcopy(self.plan); old['epic']='spec-design-35-6'
        active=[{'run':'legacy','story':'a','plan':engine.canonical(old),'worktree':str(self.c)}]
        with engine.database(self.repo) as db:
            with self.assertRaisesRegex(engine.Refusal,'already has a team'):
                engine.admit_team(db,self.plan,{'conflict_domains':['module:CRM']},active,self.a)

    def test_six_teams_and_one_run_per_module_include_blocked_legacy_candidates(self):
        self.init()
        active=[]
        for number in range(5):
            old=copy.deepcopy(self.plan)
            old['epic']=str(number)
            old['stories'][0]['conflict_domains']=[]
            active.append({'run':'old-'+str(number),'story':'a','plan':engine.canonical(old),
                           'worktree':str(self.root/str(number)),'state':'blocked'})
        item=self.plan['stories'][0]
        with engine.database(self.repo) as db:
            item['conflict_domains']=['module:2']
            with self.assertRaisesRegex(engine.Refusal,'already has a team'):
                engine.admit_team(db,self.plan,item,active,self.a)
            item['conflict_domains']=['module:panels']
            engine.admit_team(db,self.plan,item,active,self.a)
            active.append({'run':'pilot','story':'a','plan':engine.canonical(self.plan),'worktree':str(self.a)})
            engine.admit_team(db,self.plan,{'conflict_domains':['MODULE:PANELS']},active,self.b)
            with self.assertRaisesRegex(engine.Refusal,'team capacity'):
                engine.admit_team(db,self.plan,{'conflict_domains':['module:rentals']},active,self.b)

    def test_old_store_retains_plan_and_journal_and_refuses_already_connected_writer(self):
        path=engine.common(self.repo)/'auto-bmad-parallel.sqlite3'
        # Start with work facts only. Keep an unqualified connection open and
        # prepare its statement before a current operation installs the fence.
        stale=sqlite3.connect(path,isolation_level=None)
        self.stale=stale
        stale.executescript(engine.SCHEMA.split('CREATE TABLE IF NOT EXISTS verifications')[0])
        stale.execute('INSERT INTO runs VALUES(?,?,?,?,?,?,NULL)',
                      ('pilot','99',self.plan['coordinator'],engine.canonical(self.plan),engine.digest(self.plan),'active'))
        stale.execute('INSERT INTO claims VALUES(?,?,?,?,?,?,?,?,?,NULL,NULL,NULL,?)',
                      ('pilot','a','worker-a',3,'codex/worker-a',str(self.a),self.base,0,'blocked','preserve checkpoint'))
        stale.execute('INSERT INTO journal VALUES(?,?,?,?,?,?)',('other','other',self.base,self.base,None,'prepared'))
        update="UPDATE claims SET heartbeat=? WHERE run='pilot' AND story='a'"
        stale.execute(update,(1,))
        before=stale.execute('SELECT * FROM runs').fetchone()
        journal=stale.execute('SELECT * FROM journal').fetchall()
        packet=self.call('status')['claims'][0]
        self.assertEqual((packet['state'],packet['generation'],packet['block_reason']),('blocked',3,'preserve checkpoint'))
        self.assertEqual(before,stale.execute('SELECT run,epic,owner,plan,plan_hash,state,final_sha FROM runs').fetchone())
        # Older binaries run their CREATE IF NOT EXISTS script again and take
        # BEGIN IMMEDIATE. Neither action lets them mutate the store or recover
        # an already prepared Git integration.
        stale.executescript(engine.SCHEMA)
        stale.execute('BEGIN IMMEDIATE')
        for sql,params in [(update,(2,)),('SELECT * FROM runs WHERE run=?',('pilot',)),
                           ('DELETE FROM runs',()),('DELETE FROM verifications',()),
                           ('DELETE FROM claim_amendments',()),('DELETE FROM finalization_adoptions',()),
                           ('DELETE FROM story_pr_publications',())]:
            with self.subTest(sql=sql),self.assertRaisesRegex(sqlite3.OperationalError,'current_parallel_controller'):
                stale.execute(sql,params)
        stale.rollback()
        self.assertEqual(stale.execute('SELECT heartbeat FROM claims').fetchone()[0],1)
        self.assertEqual(self.call('heartbeat',story='a',worker='worker-a',generation=3)['state'],'blocked')
        with engine.database(self.repo) as db:
            self.assertEqual([tuple(row) for row in db.execute('SELECT * FROM journal')],journal)
            db.execute("UPDATE runs SET plan_hash='corrupt'")
        with self.assertRaisesRegex(engine.Refusal,'plan integrity'):
            self.call('status')

    def test_committed_workflow_on_integration_must_come_from_qualified_main(self):
        self.plan['workflow_version']='unrelated historical metadata'
        self.init()
        self.write(self.repo,'.codex/config.toml','model = "local"\n')
        updated=self.commit(self.repo,'unapproved local change')
        self.git(self.repo,'update-ref','refs/remotes/origin/main',self.base)
        self.git(self.a,'merge','--ff-only',updated)
        with self.assertRaisesRegex(engine.Refusal,'outside qualified main'):
            self.claim('a')
        self.git(self.repo,'update-ref','refs/remotes/origin/main',updated)
        self.assertEqual(self.claim('a')['base_sha'],updated)

    def test_assignment_keeps_work_without_launch_settings(self):
        self.init()
        fresh = self.claim('a')
        heartbeat = self.call('heartbeat',story='a',worker='worker-a',generation=1)
        e=self.evidence('a')
        e['review']['model']='arbitrary-old-id'
        e['routes'][0]['model']={'unrelated':'metadata'}
        submitted = self.submit('a',e)
        with engine.database(self.repo) as db:
            self.assertNotIn('"model"',db.execute('SELECT evidence FROM claims').fetchone()[0])
            self.assertIsNone(db.execute("SELECT 1 FROM sqlite_master WHERE name='claim_models'").fetchone())
        for packet in (fresh, heartbeat, submitted, self.call('status')['claims'][0]):
            self.assertEqual('low',packet['required_effort'])
            self.assertTrue({'model','model_seed','workflow_version'}.isdisjoint(packet))

    def test_invalid_evidence_cannot_land(self):
        self.init(); self.claim('a'); e=self.evidence('a')
        mutations=[('generation',2),('changed_paths',[]),('result_sha',self.base),('spec_revision','0'*64)]
        for field,value in mutations:
            bad=copy.deepcopy(e); bad[field]=value
            with self.subTest(field=field),self.assertRaises(engine.Refusal): self.submit('a',bad)
        for skip in [1,-1]:
            bad=copy.deepcopy(e); bad['checks'][0]['skipped']=skip
            with self.assertRaises(engine.Refusal): self.submit('a',bad)
        bad=copy.deepcopy(e); bad['review']['reviewer']='worker-a'
        with self.assertRaises(engine.Refusal): self.submit('a',bad)
        self.assertEqual(self.call('status')['claims'][0]['state'],'claimed')

    def test_sensitive_effort_policy(self):
        self.plan['stories'][0]['risk_domains']=['rls']; self.init(); self.assertEqual(self.claim('a')['required_effort'],'high')
        e=self.evidence('a')
        with self.assertRaisesRegex(engine.Refusal,'high effort'): self.submit('a',e)
        e['review']['effort']='high'; e['routes'][0]['risk_domains']=['rls']
        with self.assertRaisesRegex(engine.Refusal,'high effort'): self.submit('a',e)
        e['routes'][0]['effort']='high'; self.submit('a',e)

    def test_out_of_scope_and_aggregate_changes_rejected(self):
        self.init(); self.claim('a')
        e=self.evidence('a',extra='_bmad-output/implementation-artifacts/sprint-status.yaml')
        with self.assertRaisesRegex(engine.Refusal,'outside assigned'): self.submit('a',e)
        for path in ['_bmad-output/implementation-artifacts/deferred-work.md','_bmad-output/auto-bmad/state/epic/epic-99.yaml','.agents/skills/auto-bmad/SKILL.md']:
            p=copy.deepcopy(self.plan); p['stories'][0]['write_paths'].append(path)
            with self.assertRaisesRegex(engine.Refusal,'aggregate/shared'): engine.validate_plan(self.repo,p)

    def test_literal_route_ownership_admits_only_declared_file(self):
        route='src/app/(app)/customers/[customerId]/page.tsx'
        self.plan['stories'][0]['write_paths'].append(route)
        self.init(); self.claim('a')
        self.write(self.a,route,'Authorized route\n')
        e=self.evidence('a')
        self.submit('a',e)
        unauthorized=route.replace('[customerId]','customerId')
        self.assertFalse(any(engine.covers(x,unauthorized) for x in self.plan['stories'][0]['write_paths']))

    def test_literal_route_ownership_rejects_glob_like_sibling(self):
        self.plan['stories'][0]['write_paths'].append('src/[cd]/page.tsx')
        self.init(); self.claim('a')
        e=self.evidence('a',extra='src/c/page.tsx')
        with self.assertRaisesRegex(engine.Refusal,'outside assigned'): self.submit('a',e)

    def test_dirty_worktrees_and_wrong_owner_fail(self):
        self.init()
        with self.assertRaisesRegex(engine.Refusal,'coordinator owner'): self.call('status',owner='impostor')
        self.write(self.a,'dirty.txt','dirty')
        with self.assertRaisesRegex(engine.Refusal,'clean'): self.claim('a')
        (self.a/'dirty.txt').unlink(); self.claim('a')
        self.write(self.a,'dirty.txt','dirty')
        with self.assertRaisesRegex(engine.Refusal,'clean'): engine.clean(self.a)

    def test_scoped_coordinator_repair_and_reverification(self):
        self.init(); self.claim('a'); self.submit('a',self.evidence('a')); original=self.merge('a')['integration_sha']
        self.write(self.repo,'src/a/repair.txt','Targeted reviewed repair\n'); head=self.commit(self.repo,'repair combined check')
        e=self.combined(head)
        with self.assertRaisesRegex(engine.Refusal,'HEAD changed'): self.call('verify',story='a',evidence=self.file('repair-verify',e))
        result=self.call('repair',story='a',expected_head=original,evidence=self.file('repair',e))
        self.assertEqual(result['integration_sha'],head); self.verify('a')
        self.assertEqual(self.call('status')['claims'][0]['state'],'integrated')

    def test_coordinator_repair_rejects_unassigned_paths(self):
        self.init(); self.claim('a'); self.submit('a',self.evidence('a')); original=self.merge('a')['integration_sha']
        self.write(self.repo,'src/b/unassigned.txt','unassigned\n'); head=self.commit(self.repo,'unassigned repair')
        with self.assertRaisesRegex(engine.Refusal,'outside assigned'):
            self.call('repair',story='a',expected_head=original,evidence=self.file('bad-repair',self.combined(head)))

    def test_recovered_two_parent_merge_rejects_extra_paths(self):
        self.init(); self.claim('a'); e=self.evidence('a'); self.submit('a',e)
        with patch.object(engine,'integration_checkpoint',side_effect=RuntimeError('synthetic death')):
            with self.assertRaises(RuntimeError): self.merge('a')
        # Amend only this temporary synthetic merge to emulate unsafe manual resolution.
        self.write(self.repo,'src/b/unassigned.txt','unassigned\n'); self.git(self.repo,'add','--all'); self.git(self.repo,'commit','--amend','--no-edit')
        with self.assertRaisesRegex(engine.Refusal,'outside assigned'): self.merge('a')
        self.assertEqual(self.call('status')['claims'][0]['state'],'integrating')

    def test_worker_coordinator_cross_run_ownership(self):
        self.init(); self.claim('a')
        p=copy.deepcopy(self.plan); p.update(run_id='other',epic='100',coordinator='other-owner',integration_branch='codex/worker-a',integration_worktree=str(self.a))
        with self.assertRaisesRegex(engine.Refusal,'owned by worker'):
            self.call('init',plan=self.file('worker-coordinator',p),owner='other-owner')
        p.update(integration_branch='codex/worker-c',integration_worktree=str(self.c))
        self.call('init',plan=self.file('other-run',p),owner='other-owner')
        with self.assertRaisesRegex(engine.Refusal,'coordinator'):
            self.call('claim',story='b',worker='worker-b',branch='codex/worker-c',worktree=self.c)

    def test_spoofed_parallel_marker_does_not_hide_legacy_owner(self):
        self.write(self.c,'_bmad-output/auto-bmad/state/epic/epic-99.yaml','status: running\nepic_num: 99\nparallel_run_id: pilot\n')
        self.assertFalse(self.call('plan')['ready'])
        self.init(); self.assertFalse(self.call('status')['admission']['ready'])

    def test_coordinator_anchor_inherited_by_clean_worker_is_not_legacy_owner(self):
        self.init()
        self.write(self.repo,'_bmad-output/auto-bmad/state/epic/epic-99.yaml','status: running\nepic_num: 99\nparallel_run_id: pilot\n')
        head=self.commit(self.repo,'coordinator anchor')
        self.git(self.a,'merge','--ff-only',head)
        result=self.claim('a'); self.assertEqual(result['base_sha'],head)
        self.call('heartbeat',story='a',worker='worker-a')
        self.assertEqual(self.call('status')['claims'][0]['state'],'running')

    def test_state_bearing_worker_results_do_not_block_sibling_integration(self):
        for s in self.plan['stories']:
            s['write_paths'].append('_bmad-output/auto-bmad/state/'+s['id']+'.yaml')
        self.init(); self.claim('a'); self.claim('b')
        evidence={}
        for id in ['a','b']:
            self.write(getattr(self,id),'_bmad-output/auto-bmad/state/'+id+'.yaml','status: review\nepic_num: 99\nstory_id: '+id+'\nparallel_run_id: pilot\n')
            evidence[id]=self.evidence(id); self.submit(id,evidence[id])
        self.merge('a'); self.verify('a')
        self.assertFalse(self.call('status')['admission']['legacy_conflicts'])
        self.merge('b'); self.verify('b')
        head=engine.sha(self.repo,'HEAD')
        self.assertEqual(self.call('finalize',evidence=self.file('state-final',self.combined(head,True)))['state'],'finalized')

    def test_required_database_check_needs_required_environment(self):
        self.init(); self.claim('a'); e=self.evidence('a'); e['checks'].append(self.check(e['result_sha'],'integration'))
        with self.assertRaisesRegex(engine.Refusal,'SUPABASE_TEST_REQUIRED'): self.submit('a',e)
        e['checks'][-1]['environment']={'SUPABASE_TEST_REQUIRED':'1'}; self.submit('a',e)

    def test_stale_heartbeat_does_not_steal_and_capacity(self):
        self.init(); self.claim('a'); self.claim('b')
        with engine.database(self.repo) as db: db.execute('UPDATE claims SET heartbeat=0 WHERE story=?',('a',))
        self.assertTrue(self.call('status')['claims'][0]['stale'])
        with self.assertRaisesRegex(engine.Refusal,'not ready'): self.claim('a',self.c,'replacement')
        with self.assertRaisesRegex(engine.Refusal,'generation'): self.call('heartbeat',story='a',worker='worker-a',generation=2)
        self.call('block',story='a',worker='worker-a',reason='Still owned')
        self.assertEqual(len(self.call('status')['claims']),2)

    def test_duplicate_coordinator_and_worktree_admission(self):
        self.init()
        p=copy.deepcopy(self.plan); p['run_id']='another'; p['coordinator']='another-owner'
        with self.assertRaisesRegex(engine.Refusal,'already owned'): self.call('init',plan=self.file('another',p),owner='another-owner')
        with self.assertRaisesRegex(engine.Refusal,'coordinator'): self.call('claim',story='a',worker='worker-a',branch='codex/integration',worktree=self.repo)

    def test_combined_checks_exact_merge_sha_and_previous_verification(self):
        self.init(); self.claim('a'); self.claim('b'); ea=self.evidence('a'); self.submit('a',ea); self.submit('b',self.evidence('b')); self.merge('a')
        with self.assertRaisesRegex(engine.Refusal,'previous integration'): self.merge('b')
        with self.assertRaisesRegex(engine.Refusal,'mismatch'): self.call('verify',story='a',evidence=self.file('stale-combined',self.combined(ea['result_sha'])))
        self.verify('a'); self.merge('b'); self.verify('b')

    def test_legacy_anchor_and_manual_maintenance_reservation(self):
        self.write(self.c,'_bmad-output/auto-bmad/state/epic/epic-99.yaml','status: running\nepic_num: 99\nactive_story: a\n')
        self.assertFalse(self.call('plan')['ready'])
        self.init()
        with self.assertRaisesRegex(engine.Refusal,'not ready'): self.claim('a')
        anchor=self.c/'_bmad-output/auto-bmad/state/epic/epic-99.yaml'; anchor.unlink()
        p=copy.deepcopy(self.plan); p['legacy_reservations']=[{'epic':'13','stories':[],'reason':'Maintenance current session','worktree':str(self.c),'write_paths':['src/a/'],'conflict_domains':[]}]
        result=self.call('plan',plan=self.file('reserved',p)); self.assertEqual(result['ready'],['a','b'])
        p['legacy_reservations'][0]['conflict_domains']=['resource:shared-db']
        p['stories'][0]['conflict_domains']=['resource:shared-db']
        result=self.call('plan',plan=self.file('resource',p)); self.assertEqual(result['ready'],['b'])

    def test_unauthorized_worker_workflow_edit_rejected(self):
        self.init(); self.claim('a')
        self.write(self.a,'.agents/skills/auto-bmad/SKILL.md','Changed workflow\n')
        with self.assertRaisesRegex(engine.Refusal,'workflow changed'): self.call('heartbeat',story='a',worker='worker-a')

    def test_migration_reservations_and_unsupported_mode(self):
        p=copy.deepcopy(self.plan); p['stories'][0]['write_paths'].append('supabase/migrations/')
        with self.assertRaisesRegex(engine.Refusal,'schema:migrations'): engine.validate_plan(self.repo,p)
        p['stories'][0]['conflict_domains']=['schema:migrations']; engine.validate_plan(self.repo,p)
        p['story_source']='stories'
        with self.assertRaisesRegex(engine.Refusal,'Only explicit sprint'): engine.validate_plan(self.repo,p)

    def test_evidence_argv_is_data_never_executed(self):
        self.init(); self.claim('a'); e=self.evidence('a'); target=self.root/'must-not-exist'
        e['checks'][0]['argv']=[sys.executable,'-c','open('+repr(str(target))+', "w").write("bad")']
        self.submit('a',e); self.assertFalse(target.exists())

    def test_json_duplicate_keys_rejected(self):
        path=self.root/'duplicate.json'; path.write_text('{"schema_version":1,"schema_version":2}',encoding='utf-8')
        with self.assertRaisesRegex(engine.Refusal,'Duplicate JSON'): engine.read_json(path)

    def test_custom_bmad_output_configuration_refused(self):
        self.write(self.repo,'_bmad/bmm/config.yaml','output_folder: "{project-root}/custom-output"\n')
        with self.assertRaisesRegex(engine.Refusal,'Custom output_folder'): self.call('plan')
        self.write(self.repo,'_bmad/bmm/config.yaml','output_folder: "{project-root}/_bmad-output"\nimplementation_artifacts: custom-impl\n')
        with self.assertRaisesRegex(engine.Refusal,'Custom implementation_artifacts'): self.call('plan')

    def test_mirrored_engine_and_test(self):
        root=SCRIPT.parents[4]
        mirror=root/'.claude/skills/auto-bmad/scripts/parallel_run.py'
        self.assertEqual(SCRIPT.read_bytes(),mirror.read_bytes())
        mirror_test=mirror.parent/'tests/test_parallel_run.py'
        self.assertEqual(Path(__file__).read_bytes(),mirror_test.read_bytes())

class Amendments(PilotFixture,unittest.TestCase):
    def prepare(self,submit_first=False):
        self.init(); self.claim('a')
        self.old_evidence=self.evidence('a')
        if submit_first: self.submit('a',self.old_evidence)
        self.call('block',story='a',worker='worker-a',reason='Necessary exact paths not declared')
        self.checkpoint=self.old_evidence['result_sha']
        return self.request()

    def request(self):
        receipt={'schema_version':1,'run_id':'pilot','story_id':'a','worker':'worker-a','generation':1,'branch':'codex/worker-a','worktree':str(self.a),'checkpoint_sha':self.checkpoint,'writers':[{'identity':'worker-a','role':'worker','state':'stopped','evidence_ref':'synthetic-chat/completed-worker-checkpoint'},{'identity':'author-a','role':'author','state':'stopped','evidence_ref':'synthetic-agent/completed-author'}]}
        receipt_path=self.file('stopped-writers',receipt)
        return {'schema_version':1,'request_id':'amendment-one','run_id':'pilot','story_id':'a','owner':'coordinator-session','worker':'worker-a','expected_generation':1,'expected_plan_hash':engine.digest(self.plan),'expected_integration_sha':engine.sha(self.repo,'HEAD'),'checkpoint_sha':self.checkpoint,'add_write_paths':['src/shared/required.txt'],'add_conflict_domains':['contract:shared-required'],'reason':'Missing path required by frozen approved fixture scope','scope_approval_ref':'synthetic-independent-scope-assessment','recovery_tool_sha256':engine.recovery_tool_sha256(),'quiescence':{'coordinator':'coordinator-session','attested':True,'complete_writer_inventory':True,'evidence_path':str(receipt_path.resolve()),'evidence_sha256':hashlib.sha256(receipt_path.read_bytes()).hexdigest()}}

    def amend(self,request,**overrides):
        options={'story':'a','worker':'worker-a','generation':1,'request':self.file('amendment-request',request)}
        options.update(overrides)
        return self.call('amend-blocked',**options)

    def store(self):
        with engine.database(self.repo) as db:
            return {table:[dict(row) for row in db.execute('SELECT * FROM '+table)] for table in ['runs','claims','journal','verifications','claim_amendments']}

    def test_additive_amendment_preserves_pins_original_artifact_and_audit(self):
        r=self.prepare(submit_first=True); before=self.store(); artifact=self.planfile.read_bytes()
        aa=self.amend(r); after=self.store()
        self.assertNotIn('model_seed',aa)
        self.assertEqual(aa['generation'],2); self.assertEqual(aa['state'],'claimed')
        self.assertNotIn('workflow_version',aa); self.assertEqual(aa['base_sha'],self.checkpoint)
        self.assertEqual(aa['previous_base_sha'],self.base)
        expected=copy.deepcopy(self.plan)
        expected['stories'][0]['write_paths']+=r['add_write_paths']; expected['stories'][0]['conflict_domains']+=r['add_conflict_domains']
        self.assertEqual(json.loads(after['runs'][0]['plan']),expected)
        self.assertEqual(self.planfile.read_bytes(),artifact)
        self.assertEqual(json.loads(after['claim_amendments'][0]['before_plan']),self.plan)
        self.assertEqual(json.loads(after['claim_amendments'][0]['before_claim']),before['claims'][0])
        for field in ['worker','branch','worktree','integration_sha']:
            self.assertEqual(after['claims'][0][field],before['claims'][0][field])
        self.assertIsNone(after['claims'][0]['evidence']); self.assertIsNone(after['claims'][0]['result_sha'])
        self.assertEqual(after['claims'][0]['base_sha'],self.checkpoint)
        for repo in [self.repo,self.a]:
            self.assertEqual(engine.workflow_version(repo),self.plan['workflow_version'])
            engine.clean(repo)
        self.assertEqual(engine.sha(self.a,'HEAD'),self.checkpoint)
        self.assertEqual(after['journal'],before['journal']); self.assertEqual(after['verifications'],before['verifications'])

    def test_old_generation_cannot_heartbeat_block_or_submit(self):
        r=self.prepare(); self.amend(r)
        for command,extra in [('heartbeat',{}),('block',{'reason':'obsolete writer'}),('submit',{'evidence':self.file('old-evidence',self.old_evidence)})]:
            with self.subTest(command=command),self.assertRaisesRegex(engine.Refusal,'Stale generation'):
                self.call(command,story='a',worker='worker-a',generation=1,**extra)
        self.assertEqual(self.call('heartbeat',story='a',worker='worker-a',generation=2)['generation'],2)

    def test_exact_retry_is_idempotent_and_changed_payload_is_refused(self):
        r=self.prepare(); aa=self.amend(r); before=self.store()
        with patch.object(engine,'recovery_tool_sha256',return_value='new-reviewed-controller'):
            retried=self.amend(r)
        self.assertTrue(retried['replayed']); self.assertEqual(retried['generation'],aa['generation']); self.assertEqual(self.store(),before)
        r['reason']='Changed logical request'
        with self.assertRaisesRegex(engine.Refusal,'different inputs'): self.amend(r)
        self.assertEqual(self.store(),before)

    def test_transactional_failure_rolls_back_plan_claim_and_audit(self):
        r=self.prepare(); before=self.store()
        with patch.object(engine,'amendment_checkpoint',side_effect=RuntimeError('synthetic interrupted transaction')):
            with self.assertRaisesRegex(RuntimeError,'synthetic'): self.amend(r)
        self.assertEqual(self.store(),before)
        self.assertEqual(self.amend(r)['generation'],2)

    def test_nonblocked_claim_and_identity_generation_hash_heads_fail_closed(self):
        r=self.prepare(); before=self.store()
        changes=[('owner','impostor'),('worker','impostor'),('expected_generation',2),('expected_plan_hash','0'*64),('expected_integration_sha',self.checkpoint),('checkpoint_sha',self.base),('recovery_tool_sha256','0'*64)]
        for field,value in changes:
            bad=copy.deepcopy(r); bad[field]=value
            with self.subTest(field=field),self.assertRaises(engine.Refusal): self.amend(bad)
            self.assertEqual(self.store(),before)
        with engine.database(self.repo) as db: db.execute("UPDATE claims SET state='running' WHERE story='a'")
        with self.assertRaisesRegex(engine.Refusal,'deliberately blocked'): self.amend(r)

    def test_additions_cannot_widen_prefixes_aggregate_or_existing_ownership(self):
        r=self.prepare(); before=self.store()
        for additions in [[],['src/shared/'],['src/sharedepic-'],['src/shared/*.txt'],['../outside'],['src/a/already-owned.txt'],['_bmad-output/implementation-artifacts/sprint-status.yaml'],['.agents/skills/auto-bmad/SKILL.md'],['src/shared/Required.txt','src/shared/required.txt']]:
            bad=copy.deepcopy(r); bad['add_write_paths']=additions
            with self.subTest(additions=additions),self.assertRaises(engine.Refusal): self.amend(bad)
            self.assertEqual(self.store(),before)
        bad=copy.deepcopy(r); bad['required_checks']=[]
        with self.assertRaisesRegex(engine.Refusal,'Unknown fields'): self.amend(bad)

    def test_dirty_checkpoint_and_undeclared_committed_changes_fail(self):
        r=self.prepare(); before=self.store()
        for repo in [self.repo,self.a]:
            self.write(repo,'dirty.txt','still writing')
            with self.assertRaisesRegex(engine.Refusal,'clean'): self.amend(r)
            (repo/'dirty.txt').unlink()
            self.assertEqual(self.store(),before)
        self.write(self.a,'src/shared/required.txt','Not admitted yet')
        self.checkpoint=self.commit(self.a,'premature out-of-scope modification'); r=self.request()
        with self.assertRaisesRegex(engine.Refusal,'outside assigned'): self.amend(r)
        self.assertEqual(self.store(),before)

    def test_structured_stopped_writer_receipt_and_attestation_are_required(self):
        r=self.prepare(); before=self.store()
        for field,value in [('attested',False),('complete_writer_inventory',False),('coordinator','wrong'),('evidence_sha256','0'*64),('evidence_path','relative.json')]:
            bad=copy.deepcopy(r); bad['quiescence'][field]=value
            with self.subTest(field=field),self.assertRaises(engine.Refusal): self.amend(bad)
            self.assertEqual(self.store(),before)
        e=engine.read_json(r['quiescence']['evidence_path'])
        for mutation in ['writing','missing-worker','wrong-head','no-reference']:
            bad=copy.deepcopy(e)
            if mutation=='writing': bad['writers'][1]['state']='running'
            if mutation=='missing-worker': bad['writers']=bad['writers'][1:]
            if mutation=='wrong-head': bad['checkpoint_sha']=self.base
            if mutation=='no-reference': bad['writers'][1]['evidence_ref']=''
            path=self.file('bad-receipt',bad); bad_r=copy.deepcopy(r)
            bad_r['quiescence'].update(evidence_path=str(path.resolve()),evidence_sha256=hashlib.sha256(path.read_bytes()).hexdigest())
            with self.subTest(mutation=mutation),self.assertRaises(engine.Refusal): self.amend(bad_r)
            self.assertEqual(self.store(),before)

    def test_amendment_permits_shared_source_but_not_resource_or_team_transfer(self):
        self.plan['stories'][1]['conflict_domains']+=['resource:shared-db','test:general-browser-runtime']
        r=self.prepare(); self.claim('b'); before=self.store()
        r['add_write_paths']=['src/b/required.txt']
        for domain,reason in [('resource:shared-db','repository claim'),('module:other','single canonical module'),
                              ('resource:general-browser-runtime','repository claim')]:
            bad=copy.deepcopy(r); bad['add_conflict_domains']=[domain]
            with self.assertRaisesRegex(engine.Refusal,reason): self.amend(bad)
            self.assertEqual(self.store(),before)
        self.assertEqual(self.amend(r)['generation'],2)

    def test_legacy_shared_and_migration_ownership_checks_remain_enforced(self):
        r=self.prepare()
        self.write(self.c,'_bmad-output/auto-bmad/state/epic/epic-99.yaml','status: running\nepic_num: 99\n')
        with self.assertRaisesRegex(engine.Refusal,'Legacy ownership'): self.amend(r)
        (self.c/'_bmad-output/auto-bmad/state/epic/epic-99.yaml').unlink()
        bad=copy.deepcopy(r); bad['add_write_paths']=['supabase/migrations/20261012000000_fixture.sql']
        with self.assertRaisesRegex(engine.Refusal,'schema:migrations'): self.amend(bad)
        with engine.database(self.repo) as db:
            p=json.loads(db.execute('SELECT plan FROM runs').fetchone()[0]); p['shared_paths']=['src/shared/']
            db.execute('UPDATE runs SET plan=?,plan_hash=?',(engine.canonical(p),engine.digest(p)))
        r['expected_plan_hash']=engine.digest(p)
        self.assertEqual(self.amend(r)['generation'],2)

    def test_any_target_journal_or_prepared_repository_operation_blocks_recovery(self):
        r=self.prepare(); before=self.store()
        for run,story,state in [('pilot','a','merged'),('other-run','other-story','prepared')]:
            with engine.database(self.repo) as db: db.execute('INSERT INTO journal VALUES(?,?,?,?,?,?)',(run,story,self.base,self.checkpoint,None,state))
            with self.assertRaisesRegex(engine.Refusal,'journal'): self.amend(r)
            with engine.database(self.repo) as db: db.execute('DELETE FROM journal')
            self.assertEqual(self.store(),before)

    def test_audit_is_append_only_and_new_generation_fresh_checks_are_required(self):
        r=self.prepare(); aa=self.amend(r)
        for statement in ['UPDATE claim_amendments SET request_hash=\'tampered\'','DELETE FROM claim_amendments']:
            with self.assertRaisesRegex(sqlite3.IntegrityError,'append-only'),engine.database(self.repo) as db:
                db.execute(statement)
        e=copy.deepcopy(self.old_evidence); e['generation']=aa['generation']; e['base_sha']=aa['base_sha']
        self.write(self.a,'src/shared/required.txt','required addition\n'); result=self.commit(self.a,'admitted fix')
        e['result_sha']=result; e['changed_paths']=engine.changed(self.repo,aa['base_sha'],result)
        with self.assertRaisesRegex(engine.Refusal,'evidence commit mismatch'): self.call('submit',story='a',worker='worker-a',generation=2,evidence=self.file('stale-checks',e))
        e['checks']=[self.check(result)]; e['review']=self.review(result)
        self.call('submit',story='a',worker='worker-a',generation=2,evidence=self.file('fresh-checks',e))
        self.merge('a'); self.verify('a')
        self.assertTrue(engine.ancestor(self.repo,self.checkpoint,engine.sha(self.repo,'HEAD')))



class StoriesPrFixture(PilotFixture):
    """Independent native stories-source fixture; all custody is disposable."""
    folders = {'a': '_bmad-output/specs/spec-alpha',
               'b': '_bmad-output/specs/nested/spec-beta'}

    def setUp(self):
        super().setUp()
        self.v1_plan = copy.deepcopy(self.plan)
        stories = []
        for label in ['a', 'b']:
            folder = self.folders[label]
            key = 'spec-' + ('alpha' if label == 'a' else 'beta') + '-1'
            manifest = '- id: "1"\n  title: Fixture\n  description: Approved synthetic behavior.\n'
            spec_text = '# Approved ' + label + ' source\n'
            story_text = "---\ntitle: Fixture\ntype: feature\nstatus: ready-for-dev\n---\n\n## Tasks & Acceptance\n\n- Persist the synthetic result.\n"
            self.write(self.repo, folder + '/SPEC.md', spec_text)
            self.write(self.repo, folder + '/stories.yaml', manifest)
            story_path = folder + '/stories/1-fixture.md'
            self.write(self.repo, story_path, story_text)
            item = self.story(label)
            if folder.endswith('/spec-design-35-6'): item['conflict_domains']=[]
            item.update(id=key, spec_path=story_path,
                        independent_of_pending=True,
                        concurrency_approval_ref='synthetic-reviewed-independent-stories',
                        spec_revision=hashlib.sha256(story_text.encode()).hexdigest(),
                        write_paths=['src/' + label + '/', story_path,
                                     '_bmad-output/auto-bmad/state/' + key + '.yaml',
                                     '_bmad-output/auto-bmad/reports/' + key + '.md'],
                        source={'spec_folder': folder, 'story_id': '1',
                                'story_key': key, 'position': 0,
                                'spec_checkpoint': False, 'done_checkpoint': False,
                                'files': [{'path': folder + '/SPEC.md',
                                           'sha256': hashlib.sha256(spec_text.encode()).hexdigest()},
                                          {'path': folder + '/stories.yaml',
                                           'sha256': hashlib.sha256(manifest.encode()).hexdigest()}]})
            stories.append(item)
        self.base = self.commit(self.repo, 'approved native source fixtures')
        self.git(self.repo, 'branch', 'main', self.base)
        self.git(self.repo, 'update-ref', 'refs/remotes/origin/main', self.base)
        for path in [self.a, self.b, self.c]:
            self.git(path, 'merge', '--ff-only', self.base)
        self.plan.update(schema_version=2, story_source='stories',
                         publication_strategy='story-pr', repository='fixture/project',
                         base_branch='main', base_sha=self.base, stories=stories)
        self.save_plan()
        self.assignments = {}

    def item(self, label):
        return self.plan['stories'][0 if label == 'a' else 1]

    def claim(self, label, path=None, worker=None, **options):
        assignment = self.call('claim', story=self.item(label)['id'],
                               worker=worker or 'worker-' + label,
                               branch='codex/worker-' + (path.name if path else label),
                               worktree=path or getattr(self, label),
                               expected_head=options.pop('expected_head', self.base), **options)
        self.assignments[label] = assignment
        return assignment

    def publication(self, label, head):
        number = 101 if label == 'a' else 102
        return {'repository': 'fixture/project', 'pr_number': number,
                'pr_url': 'https://github.com/fixture/project/pull/' + str(number),
                'head_branch': 'codex/worker-' + label, 'base_branch': 'main',
                'head': head, 'observation_ref': 'synthetic-provider-observation/' + head,
                'qualified_main': True, 'exclusive_writer': True,
                'scope_matches': True, 'actual_frontend': False,
                'visible_ui': False}

    def evidence(self, label, extra=None):
        path = getattr(self, label)
        self.write(path, 'src/' + label + '/result.txt', label + ' complete\n')
        if extra: self.write(path, extra, 'Unauthorized synthetic result\n')
        result = self.commit(path, 'worker ' + label + ' reviewed result')
        assignment = self.assignments[label]
        return {'schema_version': 2, 'run_id': 'pilot',
                'story_id': self.item(label)['id'], 'worker': 'worker-' + label,
                'generation': assignment['generation'], 'base_sha': assignment['base_sha'],
                'result_sha': result,
                'spec_revision': self.item(label)['spec_revision'],
                'changed_paths': engine.changed(self.repo, assignment['base_sha'], result),
                'checks': [self.check(result)], 'review': self.review(result),
                'routes': [{'phase': 'build', 'effort': 'low',
                            'risk_domains': ['ordinary'], 'reason': 'Synthetic ordinary fixture'}],
                'publication': self.publication(label, result)}

    def submit(self, label, evidence):
        return self.call('submit', story=self.item(label)['id'], worker='worker-' + label,
                         generation=self.assignments[label]['generation'],
                         evidence=self.file('worker-' + label, evidence))

    def merge_evidence(self, label, candidate, request_id=None):
        publication = self.publication(label, candidate)
        publication.update(merge_method='merge', retain_branch=True)
        for gate in ['development', 'ci', 'coordinator_review', 'merge_authorization']:
            publication[gate] = {'revision': candidate, 'status': 'passed',
                                 'evidence': 'synthetic-independent-' + gate + '/' + candidate}
        return {'schema_version': 2, 'run_id': 'pilot', 'story_id': self.item(label)['id'],
                'worker': 'worker-' + label, 'generation': self.assignments[label]['generation'],
                'request_id': request_id or 'merge-intent-' + label, 'publication': publication,
                'quiescence': {'complete_writer_inventory': True,
                               'writers': [{'identity': 'worker-' + label, 'state': 'stopped',
                                            'evidence_ref': 'synthetic-stopped-worker/' + label}]}}

    def prepare(self, label, candidate, evidence=None, expected_main=None):
        return self.call('prepare-pr-merge', story=self.item(label)['id'],
                         expected_head=candidate,
                         expected_main=expected_main or engine.sha(self.repo, 'refs/remotes/origin/main'),
                         evidence=self.file('prepare-' + label, evidence or self.merge_evidence(label, candidate)))

    def main_merge(self, candidate):
        merge_worktree = self.root / 'qualified-main'
        if not merge_worktree.exists():
            self.git(self.repo, 'worktree', 'add', str(merge_worktree), 'main')
        self.git(merge_worktree, 'merge', '--no-ff', '--no-edit', candidate)
        merged = engine.sha(merge_worktree, 'HEAD')
        self.git(self.repo, 'update-ref', 'refs/remotes/origin/main', merged)
        return merged

    def observation(self, label, candidate, merged):
        pub = self.publication(label, candidate)
        return {'schema_version': 2, 'request_id': 'merge-intent-' + label,
                'run_id': 'pilot', 'story_id': self.item(label)['id'],
                'generation': self.assignments[label]['generation'],
                'repository': pub['repository'], 'pr_number': pub['pr_number'],
                'pr_url': pub['pr_url'], 'head_branch': pub['head_branch'],
                'base_branch': 'main', 'head_sha': candidate, 'merged': True,
                'merge_sha': merged, 'observation_ref': 'synthetic-provider-merged/' + merged,
                'qualified_main_sha': engine.sha(self.repo, 'refs/remotes/origin/main')}

    def observe(self, label, observation):
        return self.call('observe-pr-merge', story=self.item(label)['id'],
                         request=self.file('observe-' + label, observation))

    def combined(self, head, final=False):
        evidence = super().combined(head, final)
        evidence['schema_version'] = 2
        return evidence

    def verify(self, label):
        head = engine.sha(self.repo, 'refs/remotes/origin/main')
        return self.call('verify', story=self.item(label)['id'],
                         evidence=self.file('verify-' + label, self.combined(head)))

    def assert_clean_store(self, before):
        self.assertEqual(self.git(self.repo, 'rev-parse', 'HEAD'), before)
        self.assertEqual(self.git(self.repo, 'status', '--porcelain'), '')


class NumberedFixture(StoriesPrFixture):
    """Only disposable worktrees, local Git refs and the fixture's protocol store."""

    version = '20261216123456'
    path = 'supabase/migrations/' + version + '_fixture_jobs.sql'
    sibling = 'supabase/migrations/' + version + '_other.sql'
    fixture = 'resource:isolated-pilot'

    def setUp(self):
        super().setUp()
        self.second = self.item('b')
        self.plan.update(max_workers=1, stories=[self.item('a')])
        item = self.item('a')
        item['write_paths'].append(self.path)
        item.update(conflict_domains=['module:jobs', 'schema:migrations', self.fixture],
                    risk_domains=['transactional-integrity'])
        self.legacy = dict(epic='legacy', stories=['prior'], reason='Retained legacy scheduling',
                           worktree=str(self.c), write_paths=['supabase/migrations/'],
                           conflict_domains=['migrations', 'shared fixtures'])
        self.plan['legacy_reservations'] = [self.legacy]

    def assign(self):
        self.plan['migration_assignment'] = dict(
            parent=self.base, path=self.path, worker='worker-a', branch='codex/worker-a',
            worktree=str(self.a), fixture=self.fixture, dispositions=[dict(
                reservation=engine.digest(self.legacy), head=engine.sha(self.c, 'HEAD'),
                evidence='synthetic-reviewed-legacy-disposition')])
        return self.plan['migration_assignment']

    def approve(self):
        binding = self.plan['migration_assignment']
        receipt = self.repo / '.codex' / 'migration-assignments' / (self.version + '.sha256')
        receipt.parent.mkdir(parents=True, exist_ok=True)
        sealed = engine.digest(dict(self.plan, base_sha=binding['parent']))
        receipt.write_bytes((sealed + '\n').encode('ascii'))
        self.base = self.commit(self.repo, 'Synthetic protected allocation only')
        self.git(self.repo, 'update-ref', 'refs/remotes/origin/main', self.base)
        self.git(self.a, 'merge', '--ff-only', self.base)
        self.plan['base_sha'] = self.base
        self.save_plan()

    def result(self, with_migration=True):
        if with_migration:
            self.write(self.a, self.path, '-- Synthetic fixture only\n')
        evidence = self.evidence('a')
        evidence['review']['effort'] = 'high'
        evidence['routes'][0].update(effort='high', risk_domains=['transactional-integrity'])
        return evidence

    def combined(self, head, final=False):
        evidence = super().combined(head, final)
        evidence['review']['effort'] = 'high'
        return evidence

    def observe_assigned_merge(self):
        evidence = self.result()
        candidate = evidence['result_sha']
        self.assertEqual(self.submit('a', evidence)['state'], 'pr-ready')
        intent = self.prepare('a', candidate)
        self.assertEqual(intent['state'], 'merge-prepared')
        self.assertEqual(intent['expected_main'], self.base)
        # main_merge uses the local main branch of this disposable repository.
        self.git(self.repo, 'update-ref', 'refs/heads/main', self.base,
                 self.plan['migration_assignment']['parent'])
        merged = self.main_merge(candidate)
        receipt = '.codex/migration-assignments/' + self.version + '.sha256'
        for original, path in [(candidate, self.path), (self.base, receipt)]:
            self.assertEqual(self.git(self.repo, 'rev-parse', merged + ':' + path),
                             self.git(self.repo, 'rev-parse', original + ':' + path))
        observed = self.observe('a', self.observation('a', candidate, merged))
        self.assertEqual(observed['state'], 'awaiting-verification')
        return merged

class StoriesPrMigrationAssignment(NumberedFixture, unittest.TestCase):
    def test_exact_approval_plans_claims_and_submits_with_legacy_rows_preserved(self):
        self.assign()
        self.approve()
        report = self.call('plan')
        self.assertEqual(report['ready'], [self.item('a')['id']])
        self.assertEqual(report['legacy_conflicts'], [])
        self.assertEqual(self.init()['state'], 'active')
        assigned = self.claim('a')
        self.assertEqual(assigned['base_sha'], self.base)
        self.assertIn('schema:migrations', assigned['story']['conflict_domains'])
        merged = self.observe_assigned_merge()
        self.assertEqual(self.verify('a'), dict(state='integrated', merge_sha=merged, integration_sha=merged))
        with engine.database(self.repo) as db:
            stored = json.loads(db.execute("SELECT plan FROM runs WHERE run='pilot'").fetchone()[0])
        self.assertEqual(stored['legacy_reservations'], [self.legacy])

    def test_verify_refuses_changed_integrated_migration_bytes(self):
        self.assign()
        self.approve()
        self.init()
        self.claim('a')
        merged = self.observe_assigned_merge()
        main = self.root / 'qualified-main'
        self.write(main, self.path, '-- Different integrated fixture bytes\n')
        changed = self.commit(main, 'Changed migration after merge observation')
        self.assertEqual(engine.changed(self.repo, merged, changed), [self.path])
        self.git(self.repo, 'update-ref', 'refs/remotes/origin/main', changed, merged)
        with self.assertRaisesRegex(engine.Refusal, 'Integrated migration set differs'):
            self.verify('a')
        with engine.database(self.repo) as db:
            self.assertEqual(engine.rows(db, 'pilot')[self.item('a')['id']]['state'], 'awaiting-verification')
            self.assertFalse(db.execute('SELECT 1 FROM verifications').fetchone())

    def test_ordinary_plan_still_collides_and_unapproved_assignment_fails(self):
        self.save_plan()
        report = self.call('plan')
        self.assertFalse(report['ready'])
        self.assertEqual(len(report['legacy_conflicts']), 1)
        self.assign()
        with self.assertRaisesRegex(engine.Refusal, 'fresh numbering approval'):
            self.init()

    def test_grant_cannot_be_rebound_to_a_new_owner_or_base(self):
        self.assign()
        self.approve()
        with self.assertRaisesRegex(engine.Refusal, 'stale protected migration assignment'):
            self.call('plan', plan=self.file('altered', dict(self.plan, coordinator='other-owner')))
        self.write(self.repo, 'later.txt', 'Later main work\n')
        later = self.commit(self.repo, 'Main moved after allocation')
        self.git(self.repo, 'update-ref', 'refs/remotes/origin/main', later)
        with self.assertRaisesRegex(engine.Refusal, 'assignment base changed'):
            self.call('plan')

    def test_worker_binding_checked_at_claim(self):
        self.assign()
        self.approve()
        self.init()
        self.git(self.b, 'merge', '--ff-only', self.base)
        with self.assertRaisesRegex(engine.Refusal, 'Wrong migration writer'):
            self.claim('a', worker='other-worker')
        with self.assertRaisesRegex(engine.Refusal, 'Wrong migration writer'):
            self.claim('a', path=self.b)
        self.assertEqual(self.claim('a')['worker'], 'worker-a')

    def test_legacy_checkout_drift_between_init_and_claim(self):
        self.assign()
        self.approve()
        self.init()
        self.write(self.c, 'legacy.txt', 'Later legacy work\n')
        self.commit(self.c, 'Changed legacy head')
        with self.assertRaisesRegex(engine.Refusal, 'Legacy migration writer changed'):
            self.claim('a')

    def test_legacy_cannot_already_contain_assigned_path(self):
        self.write(self.c, self.path, '-- Existing legacy entry\n')
        self.commit(self.c, 'Earlier legacy file')
        self.assign()
        self.approve()
        with self.assertRaisesRegex(engine.Refusal, 'Legacy migration writer changed'):
            self.init()

    def test_same_version_different_basename_on_parent_is_not_available(self):
        self.write(self.repo, self.sibling, '-- Earlier entry\n')
        self.base = self.commit(self.repo, 'Version already used')
        self.assign()
        self.approve()
        with self.assertRaisesRegex(engine.Refusal, 'non-forward migration version'):
            self.init()

    def test_disposition_does_not_cover_another_legacy_row(self):
        self.assign()
        self.plan['legacy_reservations'].append(dict(self.legacy, worktree=str(self.b), epic='other'))
        self.approve()
        report = self.call('plan')
        self.assertFalse(report['ready'])
        self.assertEqual([x['path'] for x in report['legacy_conflicts']], [str(self.b)])

    def test_claim_rechecks_legacy_row_only_in_another_nonfinalized_run(self):
        extra = self.root / 'other-legacy'
        self.git(self.repo, 'worktree', 'add', '-b', 'codex/other-legacy', str(extra), self.base)
        unseen = dict(self.legacy, epic='prior-unseen', worktree=str(extra))
        old = dict(self.v1_plan, run_id='other', epic='other', base_sha=self.base,
                   integration_branch='codex/worker-b', integration_worktree=str(self.b),
                   stories=[self.story('b')], legacy_reservations=[unseen])
        self.call('init', plan=self.file('other-plan', old))
        self.assign()
        self.approve()
        report = self.call('plan')
        self.assertEqual(report['ready'], [self.item('a')['id']])
        self.assertEqual(report['legacy_conflicts'], [])
        self.init()
        with self.assertRaisesRegex(engine.Refusal, 'Shared resource or migration numbering in use'):
            self.claim('a')
        with engine.database(self.repo) as db:
            self.assertFalse(db.execute('SELECT 1 FROM claims').fetchone())
            stored = json.loads(db.execute("SELECT plan FROM runs WHERE run='other'").fetchone()[0])
        self.assertEqual(stored['legacy_reservations'], [unseen])

    def test_same_version_different_suffix_cannot_replace_assigned_path(self):
        self.assign()['path'] = self.sibling
        self.approve()
        with self.assertRaisesRegex(engine.Refusal, 'Expected one exact numbered migration path'):
            self.call('plan')

    def test_duplicate_disposition_for_one_legacy_row_is_refused(self):
        entries = self.assign()['dispositions']
        entries.append(dict(entries[0], evidence='synthetic-second-receipt'))
        self.approve()
        with self.assertRaisesRegex(engine.Refusal, 'duplicate or unconfirmed migration disposition'):
            self.call('plan')

    def test_legacy_runtime_collision_survives_numbering_disposition(self):
        self.legacy['conflict_domains'].append('runtime:isolated-pilot')
        self.assign()
        self.approve()
        report = self.call('plan')
        self.assertFalse(report['ready'])
        self.assertEqual(len(report['legacy_conflicts']), 1)

    def test_active_worker_migration_exclusion_survives_legacy_disposition(self):
        other = self.root / 'other-worker'
        self.git(self.repo, 'worktree', 'add', '-b', 'codex/other-worker', str(other), self.base)
        story = self.story('b')
        story['conflict_domains'].append('schema:migrations')
        story['write_paths'].append('supabase/migrations/20261216120000_other.sql')
        old = dict(self.v1_plan, run_id='other', epic='other', base_sha=self.base,
                   integration_branch='codex/worker-b', integration_worktree=str(self.b), stories=[story])
        self.call('init', plan=self.file('active-plan', old))
        self.call('claim', run='other', story='b', worker='other-worker',
                  worktree=other, branch='codex/other-worker')
        self.assign()
        self.approve()
        self.init()
        with self.assertRaisesRegex(engine.Refusal, 'Shared resource'):
            self.claim('a')

    def test_assignment_cannot_acquire_a_shared_fixture(self):
        self.item('a')['conflict_domains'].append('tests:shared-fixtures-resources')
        self.assign()
        self.approve()
        with self.assertRaisesRegex(engine.Refusal, 'Expected isolated fixture domain'):
            self.call('plan')

    def test_submit_requires_the_assigned_migration(self):
        self.assign()
        self.approve()
        self.init()
        self.claim('a')
        with self.assertRaisesRegex(engine.Refusal, 'Expected assigned migration only'):
            self.submit('a', self.result(with_migration=False))

    def test_submit_rechecks_legacy_head_before_publication(self):
        self.assign()
        self.approve()
        self.init()
        self.claim('a')
        evidence = self.result()
        self.write(self.c, self.sibling, '-- Later conflicting entry\n')
        self.commit(self.c, 'Version appeared after claim')
        with self.assertRaisesRegex(engine.Refusal, 'Legacy migration writer changed'):
            self.submit('a', evidence)
        with engine.database(self.repo) as db:
            self.assertFalse(db.execute('SELECT 1 FROM story_pr_publications').fetchone())


class UnclaimedFixture(NumberedFixture):
    """Controller admission on temporary local refs, checkouts and protocol stores."""
    next_version = '20261217123456'
    state = '_bmad-output/auto-bmad/state/epic/spec-alpha.yaml'
    design = '_bmad-output/test-artifacts/test-design-spec-alpha.md'

    def setUp(self):
        super().setUp()
        self.plan['epic'] = 'spec-alpha'
        self.item('a').pop('independent_of_pending')
        self.item('a').pop('concurrency_approval_ref')
        self.assign()
        self.store = engine.common(self.repo) / 'auto-bmad-parallel.sqlite3'

    def initial_preview(self):
        args = ['--repo', str(self.repo), 'preview-numbering', '--owner', self.plan['coordinator'],
                '--plan', str(self.file('before-issuance', self.plan))]
        return engine.execute(engine.parser().parse_args(args))

    def initialize(self):
        self.approve()
        self.init()
        self.original = copy.deepcopy(self.plan)
        self.old_hash = engine.digest(self.original)
        self.write(self.repo, self.state, 'story_key: spec-alpha\nstatus: in-progress\n'
                   'parallel_run_id: pilot\nbranch: codex/integration\nactive_story: null\n'
                   'completed_phases: [0, 1, 2]\nqualified_source_revision: '+self.base+'\n')
        self.write(self.repo, self.design, '# Synthetic E2 design\n')
        self.anchor = self.commit(self.repo, 'Coordinator anchor and design')

    def propose(self):
        self.plan = copy.deepcopy(self.original)
        new_path = self.path.replace(self.version, self.next_version)
        self.item('a')['write_paths'][-1] = new_path
        ref = f'replace-unclaimed:{self.old_hash}:{self.anchor}:focused synthetic approval'
        self.item('a').update(independent_of_pending=True, concurrency_approval_ref=ref)
        self.plan['migration_assignment'].update(parent=self.base, path=new_path)

    def issue(self, altered=False):
        receipt = engine.NUMBERING+self.next_version+'.sha256'
        self.write(self.a, receipt, engine.digest(self.plan)+'\n')
        self.base = self.commit(self.a, 'Synthetic protected successor approval')
        self.git(self.repo, 'update-ref', 'refs/remotes/origin/main', self.base)
        self.plan['base_sha'] = self.base
        self.git(self.repo, 'merge', '--no-ff', '--no-commit', self.base)
        if altered:
            self.write(self.repo, self.design, 'Changed design\n')
        self.commit(self.repo, 'Bring protected decision into coordinator checkout')

    def unclaimed(self, apply=False, **override):
        options = dict(expected_plan_hash=self.old_hash, anchor=self.anchor,
                       plan=self.file('replacement', self.plan))
        options.update(override)
        return self.call('replace-unclaimed' if apply else 'preview-unclaimed', **options)


class StoriesPrUnclaimed(UnclaimedFixture, unittest.TestCase):
    check = UnclaimedFixture.unclaimed

    def concurrent(self, independent):
        other = self.root/'other-worker'
        self.git(self.repo, 'worktree', 'add', '-b', 'codex/other-worker', str(other), self.base)
        self.git(self.b, 'merge', '--ff-only', self.base)
        item = copy.deepcopy(self.second)
        item['independent_of_pending'] = independent
        op = dict(self.plan, run_id='other', epic='spec-beta', base_sha=self.base,
                  integration_branch='codex/worker-b', integration_worktree=str(self.b),
                  stories=[item], legacy_reservations=[])
        op.pop('migration_assignment')
        self.call('init', plan=self.file('other-plan', op))
        self.call('claim', run='other', story=item['id'], worker='worker-b',
                  worktree=other, branch='codex/other-worker', expected_head=self.base)

    def test_preview_before_initial_issuance_inspects_real_pending_claim(self):
        self.concurrent(True)
        with patch.object(engine, 'current_controller', return_value=self.b):
            with self.assertRaisesRegex(engine.Refusal, 'Controller checkout already assigned'):
                self.initial_preview()
        with self.assertRaisesRegex(engine.Refusal, 'reviewed independence'):
            self.initial_preview()
        self.item('a').update(independent_of_pending=True, concurrency_approval_ref='reviewed')
        before = self.store.read_bytes()
        preview = self.initial_preview()
        self.assertEqual(preview['assignment_digest'], engine.digest(self.plan))
        self.assertFalse(preview['reserved'])
        self.assertEqual(self.store.read_bytes(), before)

    def test_replacement_is_atomic_and_ordinary_claim_recognizes_preserved_anchor(self):
        self.initialize()
        self.propose()
        self.concurrent(True)
        before = self.store.read_bytes()
        result = self.check()
        self.assertEqual(result['assignment_digest'], engine.digest(self.plan))
        self.assertEqual(self.store.read_bytes(), before)
        self.issue()
        with patch.object(engine, 'replace_checkpoint', side_effect=RuntimeError('synthetic fault')):
            with self.assertRaisesRegex(RuntimeError, 'synthetic fault'):
                self.check(True)
        with engine.database(self.repo) as db:
            self.assertFalse(db.execute('SELECT 1 FROM unclaimed_replacements').fetchone())
            self.assertEqual(db.execute("SELECT plan_hash FROM runs WHERE run='pilot'").fetchone()[0],
                             self.old_hash)
        applied = self.check(True)
        self.assertEqual(applied['state'], 'replaced')
        self.assertEqual(applied['assignment_digest'], result['assignment_digest'])
        with engine.database(self.repo) as db:
            row = db.execute('SELECT * FROM unclaimed_replacements').fetchone()
            self.assertEqual(row['before_plan'], engine.canonical(self.original))
            self.assertEqual(row['after_plan'], engine.canonical(self.plan))
            self.assertFalse(engine.rows(db, 'pilot'))
            for statement in ('DELETE FROM unclaimed_replacements',
                              'UPDATE unclaimed_replacements SET anchor=NULL',
                              'INSERT OR REPLACE INTO unclaimed_replacements SELECT * FROM unclaimed_replacements'):
                with self.assertRaisesRegex(sqlite3.IntegrityError, 'append-only'):
                    db.execute(statement)
        with closing(sqlite3.connect(self.store)) as db:
            with self.assertRaisesRegex(sqlite3.OperationalError, 'current_parallel_controller'):
                db.execute('DELETE FROM unclaimed_replacements')
        with self.assertRaisesRegex(engine.Refusal, 'Stale or inactive'):
            self.check(True)
        self.assertEqual(self.call('status')['admission']['ready'], [self.item('a')['id']])
        self.assertEqual(self.claim('a')['generation'], 1)

    def test_recheck_at_replace(self):
        self.initialize()
        self.propose()
        self.check()
        self.issue()
        self.concurrent(False)
        with self.assertRaisesRegex(engine.Refusal, 'reviewed independence'):
            self.check(True)

    def test_concurrent_change_after_replacement_blocks_claim(self):
        self.initialize()
        self.propose()
        self.issue()
        self.check(True)
        self.concurrent(False)
        with self.assertRaisesRegex(engine.Refusal, 'reviewed independence'):
            self.claim('a')

    def test_another_anchor_with_same_scalars_cannot_use_issued_digest(self):
        self.initialize()
        self.propose()
        self.write(self.repo, self.design, 'Different design, identical epic state\n')
        other = self.commit(self.repo, 'Unreviewed anchor')
        self.issue()
        with self.assertRaisesRegex(engine.Refusal, 'permission must bind'):
            self.check(True, anchor=other)

    def test_original_audited_head_required_for_first_claim(self):
        self.initialize()
        self.propose()
        self.issue()
        self.check(True)
        self.write(self.repo, self.design, 'Unexpected post-replacement changes\n')
        with self.assertRaisesRegex(engine.Refusal, 'completely clean'):
            self.claim('a')
        self.commit(self.repo, 'Unexpected change')
        with self.assertRaisesRegex(engine.Refusal, 'checkpoint changed'):
            self.claim('a')

    def test_claim_after_preview_cannot_be_replaced(self):
        self.initialize()
        self.propose()
        self.check()
        self.claim('a')
        with self.assertRaisesRegex(engine.Refusal, 'prior activity: claims'):
            self.check(True)

    def test_prior_publication_or_downstream_record_never_qualifies(self):
        self.initialize()
        self.propose()
        for table in ('story_pr_publications','claim_amendments','finalization_adoptions',
                      'journal','verifications','unclaimed_replacements'):
            with self.subTest(table=table), engine.database(self.repo) as db:
                names = [r[1] for r in db.execute('PRAGMA table_info('+table+')')]
                values = ['pilot' if key=='run' else 'synthetic' for key in names]
                db.execute('INSERT INTO '+table+' VALUES('+','.join('?'*len(names))+')', values)
                with self.assertRaisesRegex(engine.Refusal, 'prior activity: '+table):
                    engine.check_unused_numbering(db, 'pilot')
                db.execute('ROLLBACK')
                db.execute('BEGIN IMMEDIATE')

    def test_wrong_owner_hash_base_anchor_or_scope_refused(self):
        self.initialize()
        self.propose()
        for key,value in [('owner','wrong'),('expected_plan_hash','0'*64),('anchor',self.base)]:
            with self.subTest(key=key), self.assertRaises(engine.Refusal):
                self.check(**{key:value})
        self.item('a')['required_checks'].append('other')
        with self.assertRaisesRegex(engine.Refusal, 'frozen assignment scope'):
            self.check()
        self.propose()
        self.item('a')['concurrency_approval_ref'] = ''
        with self.assertRaisesRegex(engine.Refusal, 'reviewed permission'):
            self.check()
        self.propose()
        self.git(self.repo, 'update-ref', 'refs/remotes/origin/main', self.anchor)
        with self.assertRaisesRegex(engine.Refusal, 'current unissued numbering parent'):
            self.check()

    def test_edited_design_during_merge_refused(self):
        self.initialize()
        self.propose()
        self.issue(altered=True)
        with self.assertRaisesRegex(engine.Refusal, 'anchor-preserving'):
            self.check(True)


class StoriesPrTeaCorrection(UnclaimedFixture, unittest.TestCase):
    """A retained, once-replaced assignment and its original writer, all synthetic."""
    install_controller = True
    resolver = 'scripts/quality/story-tea-route.py'
    flat = '_bmad-output/test-artifacts/atdd-checklist-1-fixture.md'
    outputs = ['_bmad-output/test-artifacts/spec-alpha-1/' + name
               for name in ('atdd-checklist.md', 'automation-summary.md')]
    successor = '20261218123456'
    reason = 'TEA avbruten på grund av fel sökväg'

    def setUp(self):
        super().setUp()
        (self.repo/self.resolver).parent.mkdir(parents=True)
        (self.repo/self.resolver).write_bytes((SCRIPT.parents[4]/self.resolver).read_bytes().replace(b'\r\n', b'\n'))
        self.base = self.commit(self.repo, 'Include approved TEA resolver')
        self.git(self.repo, 'update-ref', 'refs/remotes/origin/main', self.base)
        self.git(self.a, 'merge', '--ff-only', self.base)
        self.plan['base_sha'] = self.base
        self.assign()
        self.item('a')['write_paths'].insert(-1, self.flat)
        self.story_id = self.item('a')['id']

    def test_numbering_checks_selected_story_outputs_before_issuance(self):
        with engine.database(self.repo):
            pass
        before = self.store.read_bytes()
        paths = self.item('a')['write_paths']
        pos = paths.index(self.flat)
        for tokens in ([self.flat], ['_bmad-output/test-artifacts/spec-alpha-1/unknown.md'],
                       [s.replace('alpha', 'beta') for s in self.outputs]):
            paths[pos:-1] = tokens
            with self.subTest(tokens=tokens), self.assertRaisesRegex(engine.Refusal, 'TEA'):
                self.initial_preview()
        for selected in (self.outputs[:1], self.outputs[1:], self.outputs):
            paths[pos:-1] = selected
            self.assertEqual(self.initial_preview()['assignment_digest'], engine.digest(self.plan))
        sibling = '_bmad-output/test-artifacts/sibling/existing.md'
        with (engine.common(self.a)/'info'/'exclude').open('a', encoding='utf-8') as exclude:
            exclude.write('\n/'+sibling+'\n')
        self.write(self.a, sibling, 'Ignored sibling evidence\n')
        self.assertEqual(self.git(self.a, 'status', '--porcelain'), '')
        with self.assertRaisesRegex(engine.Refusal, 'TEA evidence tree is dirty'):
            self.initial_preview()
        self.assertEqual(self.store.read_bytes(), before)

    def prepare_correction(self, block=True):
        # Only the historical controller allowed this flat token. Recreate
        # its actual protected issuance, unclaimed replacement and first claim.
        with patch.object(engine, 'check_numbered_tea'):
            self.initialize()
            self.propose()
            self.issue()
            self.unclaimed(True)
            self.claim('a')
        if block:
            self.call('block', story=self.story_id, worker='worker-a', reason=self.reason)
        self.prior = copy.deepcopy(self.plan)
        self.prior_head = engine.sha(self.repo, 'HEAD')
        self.git(self.b, 'merge', '--ff-only', self.base)
        self.write(self.b, 'docs/change.md', 'Unrelated main advancement\n')
        parent = self.commit(self.b, 'New qualified numbering parent')
        self.git(self.repo, 'update-ref', 'refs/remotes/origin/main', parent, self.base)
        paths = self.item('a')['write_paths']
        pos = paths.index(self.flat)
        paths[pos:pos+1] = self.outputs
        self.path = self.path.replace(self.version, self.successor)
        paths[-1] = self.path
        self.plan.update(base_sha=parent)
        self.plan['migration_assignment'].update(parent=parent, path=self.path)
        receipt = self.file('stopped', dict(
            schema_version=1, run_id='pilot', story_id=self.story_id, worker='worker-a',
            generation=1, branch='codex/worker-a', worktree=str(self.a), checkpoint_sha=self.base,
            writers=[dict(identity='worker-a', role='worker', state='stopped', evidence_ref='synthetic-stop')]))
        self.request = dict(
            schema_version=1, request_id='tea-one', run_id='pilot', story_id=self.story_id,
            owner=self.plan['coordinator'], worker='worker-a', expected_generation=1,
            expected_plan_hash=engine.digest(self.prior), expected_integration_sha=self.prior_head,
            expected_block_reason_sha256=hashlib.sha256(self.reason.encode('utf-8')).hexdigest(),
            checkpoint_sha=self.base, scope_approval_ref='synthetic-reviewed-TEA-only',
            recovery_tool_sha256=engine.recovery_tool_sha256(), review=self.review(parent, 'high'),
            assignment_digest=engine.digest(self.plan),
            quiescence=dict(coordinator=self.plan['coordinator'], attested=True, complete_writer_inventory=True,
                            evidence_path=str(receipt), evidence_sha256=hashlib.sha256(receipt.read_bytes()).hexdigest()))

    def correction(self, apply=False, request=None, **options):
        return self.call('correct-blocked-tea' if apply else 'preview-tea-correction',
                         expected_plan_hash=engine.digest(self.prior), anchor=self.anchor,
                         plan=self.file('proposal', self.plan),
                         request=self.file('request', request or self.request), **options)

    def issue_correction(self, preview):
        self.write(self.b, preview['assignment_path'], preview['assignment_digest']+'\n')
        self.base = self.commit(self.b, 'Protected correction digest only')
        self.git(self.repo, 'update-ref', 'refs/remotes/origin/main', self.base)
        self.git(self.repo, 'merge', '--no-ff', '--no-edit', self.base)
        self.git(self.a, 'merge', '--ff-only', self.base)
        self.plan['base_sha'] = self.base

    def inventory_request(self):
        request = copy.deepcopy(self.request)
        del request['review']  # Inventory supplies facts for review; it cannot preapprove itself.
        return request

    def inventory(self, request=None, **options):
        return self.call('inventory-tea-correction',
                         expected_plan_hash=engine.digest(self.prior), anchor=self.anchor,
                         plan=self.file('proposal', self.plan),
                         request=self.file('inventory', request if request is not None else self.inventory_request()),
                         **options)

    def inventory_store_bytes(self):
        return {suffix: Path(str(self.store)+suffix).read_bytes()
                if Path(str(self.store)+suffix).exists() else None
                for suffix in ('', '-wal', '-shm', '-journal')}

    def test_inventory_returns_bound_minimum_without_review_or_store_mutation(self):
        self.prepare_correction()
        before = self.inventory_store_bytes()
        reservations = copy.deepcopy(self.prior['legacy_reservations'])
        heads = [engine.sha(path, 'HEAD') for path in (self.repo, self.a, self.b, self.controller)]
        # A read must never fall back to schema bootstrap, status or a mutating transaction.
        with patch.object(engine, 'database', side_effect=AssertionError('mutating database helper')):
            result = self.inventory()
        self.assertEqual((result['state'], result['reserved'], result['generation']), ('inventory', False, 1))
        self.assertEqual(result['plan_hash'], engine.digest(self.prior))
        self.assertEqual(result['reservations_sha256'], engine.digest(reservations))
        self.assertEqual(result['assignment_digest'], engine.digest(self.plan))
        self.assertIs(result['fixture_conflict'], False)
        # No whole plans, writer evidence, receipt paths or unrelated story contents are disclosed.
        serialized = json.dumps(result, sort_keys=True)
        for private in ('Approved B', 'synthetic-stop', self.request['quiescence']['evidence_path']):
            self.assertNotIn(private, serialized)
        self.assertNotIn('legacy_reservations', result)
        self.assertNotIn('quiescence', result)
        self.assertEqual(self.prior['legacy_reservations'], reservations)
        self.assertEqual(self.inventory_store_bytes(), before)
        self.assertEqual([engine.sha(path, 'HEAD') for path in
                          (self.repo, self.a, self.b, self.controller)], heads)

    def test_inventory_cli_on_qualified_controller_does_not_create_cache(self):
        self.prepare_correction()
        self.git(self.controller, 'switch', '--detach', self.plan['base_sha'])
        script = self.controller/'.agents/skills/auto-bmad/scripts/parallel_run.py'
        cache = script.parent/'__pycache__'
        self.assertFalse(cache.exists())
        before = self.inventory_store_bytes()
        args = self.args('inventory-tea-correction',
                         expected_plan_hash=engine.digest(self.prior), anchor=self.anchor,
                         plan=self.file('proposal', self.plan),
                         request=self.file('inventory', self.inventory_request()))
        result = subprocess.run([sys.executable, '-I', str(script), *args],
                                capture_output=True, text=True, timeout=90)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(json.loads(result.stdout)['state'], 'inventory')
        self.assertFalse(cache.exists())
        self.assertEqual(self.inventory_store_bytes(), before)

    def test_inventory_refuses_wrong_owner_run_identity_and_unreviewed_unknown_fields(self):
        self.prepare_correction()
        before = self.inventory_store_bytes()
        for options in ({'owner':'foreign'}, {'run':'foreign'}):
            with self.subTest(options=options), self.assertRaises(engine.Refusal):
                self.inventory(**options)
        for field, value in [('owner','foreign'), ('run_id','foreign'), ('worker','foreign'),
                             ('story_id','foreign'), ('expected_generation',2),
                             ('expected_plan_hash','0'*64), ('checkpoint_sha',self.anchor),
                             ('assignment_digest','0'*64), ('unexpected','not authorized'),
                             ('review',self.request['review'])]:
            request = dict(self.inventory_request(), **{field:value})
            with self.subTest(field=field), self.assertRaises(engine.Refusal):
                self.inventory(request)
            self.assertEqual(self.inventory_store_bytes(), before)

    def test_inventory_refuses_running_or_drifted_worker_and_preserves_store(self):
        self.prepare_correction(block=False)
        before = self.inventory_store_bytes()
        with self.assertRaises(engine.Refusal):
            self.inventory()
        self.assertEqual(self.inventory_store_bytes(), before)
        self.call('block', story=self.story_id, worker='worker-a', reason=self.reason)
        before = self.inventory_store_bytes()
        self.write(self.a, 'src/a/dirty.txt', 'Synthetic unfinished writer\n')
        with self.assertRaises(engine.Refusal):
            self.inventory()
        self.assertEqual(self.inventory_store_bytes(), before)
        self.commit(self.a, 'Synthetic changed worker checkpoint')
        with self.assertRaises(engine.Refusal):
            self.inventory()
        self.assertEqual(self.inventory_store_bytes(), before)

    def test_inventory_refuses_incomplete_changed_and_live_writer_receipts(self):
        self.prepare_correction()
        before = self.inventory_store_bytes()
        request = self.inventory_request()
        receipt_path = Path(request['quiescence']['evidence_path'])
        original = receipt_path.read_bytes()
        for field, value in [('attested',False), ('complete_writer_inventory',False),
                             ('evidence_sha256','0'*64)]:
            changed = copy.deepcopy(request)
            changed['quiescence'][field] = value
            with self.subTest(field=field), self.assertRaises(engine.Refusal):
                self.inventory(changed)
        receipt_path.write_bytes(original+b' ')
        with self.assertRaises(engine.Refusal):
            self.inventory(request)
        receipt_path.write_bytes(original)
        for change in ('live', 'unknown-worker', 'unknown-field'):
            receipt = json.loads(original)
            if change == 'live': receipt['writers'][0]['state'] = 'running'
            elif change == 'unknown-worker': receipt['worker'] = 'foreign'
            else: receipt['unexpected'] = 'unknown'
            receipt_path.write_text(json.dumps(receipt), encoding='utf-8')
            changed = copy.deepcopy(request)
            changed['quiescence']['evidence_sha256'] = hashlib.sha256(receipt_path.read_bytes()).hexdigest()
            with self.subTest(change=change), self.assertRaises(engine.Refusal):
                self.inventory(changed)
        receipt_path.write_bytes(original)
        self.assertEqual(self.inventory_store_bytes(), before)

    def test_inventory_refuses_sidecar_before_open_without_deleting_it(self):
        self.prepare_correction()
        # No connection is open: this dummy file cannot represent a valid SQLite WAL.
        sidecar = Path(str(self.store)+'-wal')
        self.assertFalse(sidecar.exists())
        sidecar.write_bytes(b'Synthetic active-or-unknown sidecar')
        before = self.inventory_store_bytes()
        with self.assertRaises(engine.Refusal):
            self.inventory()
        self.assertEqual(self.inventory_store_bytes(), before)

    def test_explicit_correction_rolls_back_then_resolves_both_phases_and_submits(self):
        self.prepare_correction()
        before = self.store.read_bytes()
        preview = self.correction()
        self.assertEqual((preview['state'], preview['reserved']), ('preview', False))
        self.assertEqual(preview['assignment_digest'], engine.digest(self.plan))
        self.assertEqual(preview['assignment_path'], engine.NUMBERING+self.successor+'.sha256')
        self.assertEqual(self.store.read_bytes(), before)
        with self.assertRaisesRegex(engine.Refusal, 'Plan base is not integration ancestor'):
            self.correction(True)  # The preview parent is still ahead of the checkpoint.
        with patch.dict(self.plan, base_sha=self.base), self.assertRaisesRegex(engine.Refusal, 'fresh numbering approval'):
            self.correction(True)  # An earlier protected digest cannot authorize this correction.
        self.issue_correction(preview)
        with patch.object(engine, 'amendment_checkpoint', side_effect=RuntimeError('synthetic fault')):
            with self.assertRaisesRegex(RuntimeError, 'synthetic fault'):
                self.correction(True)
        self.assertEqual(self.store.read_bytes(), before)
        assignment = self.assignments['a'] = self.correction(True)
        self.assertEqual((assignment['state'], assignment['generation'], assignment['base_sha']),
                         ('claimed', 2, self.base))
        self.assertEqual(assignment['story'], self.item('a'))
        with engine.database(self.repo) as db:
            prior = db.execute('SELECT * FROM unclaimed_replacements').fetchone()
            self.assertEqual(prior['after_plan'], engine.canonical(self.prior))
            audit = db.execute('SELECT * FROM claim_amendments').fetchone()
            self.assertEqual(json.loads(audit['before_plan']), self.prior)
            self.assertEqual(json.loads(audit['after_plan']), self.plan)
            self.assertEqual(json.loads(audit['before_claim'])['state'], 'blocked')
            self.assertEqual(json.loads(audit['after_claim']), engine.rows(db, 'pilot')[self.story_id])
        for command, args in [('heartbeat', {}), ('block', {'reason':'stale'}),
                              ('submit', {'evidence':self.file('obsolete', {})})]:
            with self.subTest(command=command), self.assertRaisesRegex(engine.Refusal, 'Stale generation'):
                self.call(command, story=self.story_id, worker='worker-a', generation=1, **args)
        self.resolve_phases(assignment)
        self.assertEqual(self.submit('a', self.result())['state'], 'pr-ready')

    def resolve_phases(self, assignment):
        # Resolve the returned generation through the real read-only TEA CLI.
        receipt = self.file('assignment', dict(assignment, ok=True))
        planner = '.agents/skills/auto-bmad/scripts/story_plan.py'
        route = {key:assignment[key] for key in ('run_id','owner','worker','generation','branch')}
        route.update(schema_version=1, route='schema-2', checkout=str(self.a), story_key=self.story_id,
                     assignment_sha256=hashlib.sha256(receipt.read_bytes()).hexdigest(),
                     planner_revision=self.base, planner_sha256=hashlib.sha256(
                         engine.source_blob(self.a, self.base, planner).replace(b'\r\n', b'\n')).hexdigest(),
                     phases=['atdd','automate'], phase_test_paths={'atdd':[], 'automate':[]})
        path = self.file('route', route)
        for phase, output in zip(route['phases'], self.outputs):
            result = subprocess.run([sys.executable, '-B', str(self.a/self.resolver), 'resolve',
                                     '--assignment', str(receipt), '--checkout', str(self.a),
                                     '--route', str(path), '--route-sha256', hashlib.sha256(path.read_bytes()).hexdigest(),
                                     '--phase', phase, '--revision', self.base],
                                    capture_output=True, text=True, timeout=60)
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            self.assertEqual(json.loads(result.stdout)['output_path'], output)

    def test_wrong_actor_checkpoint_authority_or_changed_scope_cannot_issue(self):
        self.prepare_correction()
        before = self.store.read_bytes()
        with self.assertRaisesRegex(engine.Refusal, 'matching owner'):
            self.correction(owner='foreign')
        for field, value in [('worker','substitute'), ('expected_generation',2), ('checkpoint_sha',self.anchor),
                             ('expected_integration_sha',self.anchor), ('assignment_digest','0'*64),
                             ('scope_approval_ref',''), ('review',dict(self.request['review'],effort='low')),
                             ('review',dict(self.request['review'],reviewer='worker-a')),
                             ('quiescence',dict(self.request['quiescence'],complete_writer_inventory=False))]:
            reason = {'review':'requires high effort|exclude all writers', 'quiescence':'complete writer inventory'}
            with self.subTest(field=field, value=value), self.assertRaisesRegex(
                    engine.Refusal, reason.get(field, 'TEA correction authority')):
                self.correction(request=dict(self.request, **{field:value}))
        for field, value in [('write_paths',self.item('a')['write_paths']+['src/other/']),
                             ('write_paths',self.item('a')['write_paths'][:-2]+[self.path]),
                             ('write_paths',self.item('a')['write_paths'][:-3] +
                              ['_bmad-output/test-artifacts/spec-alpha-1/',self.path]),
                             ('concurrency_approval_ref','other approval'), ('required_checks',['changed'])]:
            with self.subTest(field=field), patch.dict(self.item('a'), {field:value}), self.assertRaisesRegex(
                    engine.Refusal, 'frozen assignment scope|stale flat TEA checklist'):
                self.correction(request=dict(self.request, assignment_digest=engine.digest(self.plan)))
        self.assertEqual(self.store.read_bytes(), before)
        preview = self.correction()
        self.call('block', story=self.story_id, worker='worker-a', reason='Different unresolved dependency')
        self.issue_correction(preview)
        before = self.store.read_bytes()
        with self.assertRaisesRegex(engine.Refusal, 'TEA correction block reason changed'):
            self.correction(True)
        self.assertEqual(self.store.read_bytes(), before)

    def test_unblocked_prior_result_or_verification_never_qualifies(self):
        self.prepare_correction(block=False)
        with self.assertRaisesRegex(engine.Refusal, 'blocked, unsubmitted generation 1'):
            self.correction()
        self.call('block', story=self.story_id, worker='worker-a', reason=self.reason)
        with engine.database(self.repo) as db:
            db.execute("UPDATE claims SET result_sha=? WHERE run='pilot'", (self.base,))
        with self.assertRaisesRegex(engine.Refusal, 'blocked, unsubmitted generation 1'):
            self.correction()
        with engine.database(self.repo) as db:
            db.execute("UPDATE claims SET result_sha=NULL WHERE run='pilot'")
            db.execute("INSERT INTO verifications VALUES('pilot',?,?,?)", (self.story_id, self.base, '{}'))
        before = self.store.read_bytes()
        with self.assertRaisesRegex(engine.Refusal, 'downstream activity: verifications'):
            self.correction()
        self.assertEqual(self.store.read_bytes(), before)


class StoriesPrAdmission(StoriesPrFixture, unittest.TestCase):

    def test_worker_limit_plan_bounds(self):
        self.assert_worker_limit_plan_bounds()

    def test_repository_allows_twentieth_claim_and_refuses_twenty_first(self):
        self.assert_repository_worker_boundary()

    def test_blocked_claim_retains_smaller_plan_limit(self):
        self.assert_blocked_claim_retains_plan_slot()

    def test_two_folders_keep_full_namespace_original_id_and_key_read_only(self):
        before = self.git(self.repo, 'rev-parse', 'HEAD')
        report = self.call('plan')
        self.assertEqual(report['ready_pairs'], [['spec-alpha-1', 'spec-beta-1']])
        self.assertFalse((engine.common(self.repo) / 'auto-bmad-parallel.sqlite3').exists())
        self.assert_clean_store(before)
        self.init()
        for label in ['a', 'b']:
            assignment = self.claim(label)
            self.assertEqual(assignment['schema_version'], 2)
            self.assertEqual(assignment['story']['source'], self.item(label)['source'])
            self.assertEqual(assignment['story']['source']['story_id'], '1')
            self.assertEqual(assignment['story']['id'], self.item(label)['id'])
            self.assertEqual(assignment['base_sha'], self.base)

    def test_basename_alias_and_source_identity_forgery_fail_closed(self):
        for field, value in [('spec_folder', '_bmad-output/specs/other/spec-alpha'),
                             ('story_id', '2'), ('story_key', 'spec-beta-1'),
                             ('position', 1)]:
            bad = copy.deepcopy(self.plan)
            bad['stories'][0]['source'][field] = value
            with self.subTest(field=field), self.assertRaises(engine.Refusal):
                engine.validate_plan(self.repo, bad)
        # Two real folders with the same basename would collide in the existing
        # key-derived state/report route even though their canonical sources differ.
        folder = '_bmad-output/specs/other/spec-alpha'
        for suffix in ['SPEC.md', 'stories.yaml', 'stories/1-fixture.md']:
            self.write(self.repo, folder + '/' + suffix,
                       (self.repo / (self.folders['a'] + '/' + suffix)).read_text(encoding='utf-8'))
        duplicate = copy.deepcopy(self.item('a'))
        duplicate['source']['spec_folder'] = folder
        duplicate['source']['files'] = [dict(x, path=x['path'].replace(self.folders['a'], folder))
                                         for x in duplicate['source']['files']]
        duplicate['spec_path'] = folder + '/stories/1-fixture.md'
        bad = copy.deepcopy(self.plan)
        bad['stories'][1] = duplicate
        with self.assertRaises(engine.Refusal):
            engine.validate_plan(self.repo, bad)

    def test_lf_equivalent_source_is_pinned_and_content_mutation_is_refused(self):
        for suffix in ['SPEC.md', 'stories.yaml', 'stories/1-fixture.md']:
            path = self.repo / (self.folders['a'] + '/' + suffix)
            original = path.read_bytes()
            path.write_bytes(original.replace(b'\r\n', b'\n').replace(b'\n', b'\r\n'))
            engine.validate_plan(self.repo, self.plan)
            path.write_bytes(original + b'Changed frozen source\n')
            with self.subTest(suffix=suffix), self.assertRaises(engine.Refusal):
                engine.validate_plan(self.repo, self.plan)
            path.write_bytes(original)

    def test_source_approval_checkpoint_and_manifest_coverage_are_not_invented(self):
        for mutation in ['approval', 'checkpoint', 'missing-manifest-entry']:
            bad = copy.deepcopy(self.plan)
            if mutation == 'approval': bad['stories'][0]['approved'] = False
            if mutation == 'checkpoint': bad['stories'][0]['source']['spec_checkpoint'] = True
            if mutation == 'missing-manifest-entry': bad['stories'][0]['source']['files'] = bad['stories'][0]['source']['files'][:1]
            with self.subTest(mutation=mutation), self.assertRaises(engine.Refusal):
                engine.validate_plan(self.repo, bad)

    def test_multi_entry_source_is_refused_and_terminal_done_checkpoint_is_preserved(self):
        folder = self.folders['a']
        manifest = self.repo / (folder + '/stories.yaml')
        original = manifest.read_bytes()
        multiple = original + b'- id: "2"\n  title: Second\n  description: Out of adapter scope.\n'
        manifest.write_bytes(multiple)
        bad = copy.deepcopy(self.plan)
        bad['stories'][0]['source']['files'][1]['sha256'] = hashlib.sha256(multiple.replace(b'\r\n', b'\n')).hexdigest()
        with self.assertRaises(engine.Refusal): engine.validate_plan(self.repo, bad)
        terminal = original + b'  done_checkpoint: true\n'
        manifest.write_bytes(terminal)
        self.plan['stories'][0]['source']['done_checkpoint'] = True
        self.plan['stories'][0]['source']['files'][1]['sha256'] = hashlib.sha256(terminal.replace(b'\r\n', b'\n')).hexdigest()
        self.base = self.commit(self.repo, 'approved terminal per-story checkpoint')
        self.plan['base_sha'] = self.base
        self.git(self.repo, 'update-ref', 'refs/remotes/origin/main', self.base)
        self.git(self.repo, 'update-ref', 'refs/heads/main', self.base)
        for path in [self.a, self.b, self.c]: self.git(path, 'merge', '--ff-only', self.base)
        self.init()
        self.assertTrue(self.claim('a')['story']['source']['done_checkpoint'])

    def test_native_spec_checkpoint_does_not_create_implicit_approval(self):
        path = self.repo / (self.folders['a'] + '/stories.yaml')
        content = path.read_bytes().replace(b'\r\n', b'\n') + b'  spec_checkpoint: true\n'
        path.write_bytes(content)
        self.plan['stories'][0]['source']['spec_checkpoint'] = True
        self.plan['stories'][0]['source']['files'][1]['sha256'] = hashlib.sha256(content).hexdigest()
        self.plan['base_sha'] = self.commit(self.repo, 'unapproved source checkpoint')
        self.git(self.repo, 'update-ref', 'refs/remotes/origin/main', self.plan['base_sha'])
        with self.assertRaises(engine.Refusal): engine.validate_plan(self.repo, self.plan)

    def test_claim_uses_qualified_main_instead_of_control_checkout_head(self):
        self.init()
        self.write(self.repo, 'coordinator-note.txt', 'Control-only bookkeeping\n')
        control_head = self.commit(self.repo, 'control bookkeeping after enrollment')
        self.assertNotEqual(control_head, self.base)
        self.assertEqual(self.claim('a')['base_sha'], self.base)
        self.assertEqual(engine.sha(self.a, 'HEAD'), self.base)

    def test_new_v2_claim_keeps_blocked_v2_and_active_v1_reservations(self):
        self.init(); self.claim('a')
        self.call('block', story=self.item('a')['id'], worker='worker-a',
                  generation=1, reason='Stopped pending approved input')
        legacy = copy.deepcopy(self.v1_plan)
        legacy.update(run_id='legacy-pilot', epic='100', base_sha=self.base,
                      integration_branch='codex/worker-c', integration_worktree=str(self.c))
        legacy['stories'] = [self.story('b')]
        legacy['stories'][0]['conflict_domains']=['module:legacy-b']
        legacy['stories'][0]['write_paths'] = ['src/legacy-b/', 'spec/b.md']
        self.call('init', plan=self.file('legacy-plan', legacy))
        worker = self.root / 'legacy-worker'
        self.git(self.repo, 'worktree', 'add', '-b', 'codex/legacy-worker', str(worker), self.base)
        self.call('claim', run='legacy-pilot', story='b', worker='legacy-worker',
                  branch='codex/legacy-worker', worktree=worker)
        self.assertEqual(self.claim('b')['state'], 'claimed')
        with engine.database(self.repo) as db:
            active = {row['worker']: row['state'] for row in db.execute(
                "SELECT worker,state FROM claims WHERE state!='integrated'")}
        self.assertEqual(active, {'worker-a': 'blocked', 'legacy-worker': 'claimed',
                                 'worker-b': 'claimed'})

    def test_unregistered_legacy_spec_anchor_blocks_related_source(self):
        anchor = '_bmad-output/auto-bmad/state/epic/spec-alpha.yaml'
        self.write(self.c, anchor, 'status: running\nstory_source: stories\nspec_folder: '
                   + str(self.c / self.folders['a']) + '\n')
        self.save_plan()
        report = self.call('plan')
        self.assertNotIn(self.item('a')['id'], report['ready'])
        self.assertTrue(report['legacy_conflicts'])

    def test_active_run_reserves_full_source_namespace_before_worker_dispatch(self):
        self.init()
        other = copy.deepcopy(self.plan)
        other.update(run_id='other-run', integration_branch='codex/worker-c',
                     integration_worktree=str(self.c))
        with self.assertRaises(engine.Refusal):
            self.call('init', plan=self.file('duplicate-source-plan', other))
        with engine.database(self.repo) as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM runs').fetchone()[0], 1)

    def test_main_base_worker_cleanliness_and_protected_paths_are_enforced(self):
        self.init()
        with self.assertRaises(engine.Refusal): self.claim('a', expected_head='0' * 40)
        self.write(self.a, 'dirty.txt', 'Uncommitted fixture\n')
        with self.assertRaisesRegex(engine.Refusal, 'clean'): self.claim('a')
        (self.a / 'dirty.txt').unlink()
        self.git(self.a, 'checkout', '-b', 'codex/wrong-worker')
        with self.assertRaises(engine.Refusal): self.claim('a')
        self.git(self.a, 'checkout', 'codex/worker-a')
        self.claim('a')
        self.write(self.a, '.agents/skills/auto-bmad/SKILL.md', 'Changed workflow\n')
        with self.assertRaises(engine.Refusal):
            self.call('heartbeat', story=self.item('a')['id'], worker='worker-a', generation=1)

    def test_existing_pr_claim_ignores_surplus_metadata_without_losing_review_gates(self):
        self.plan.pop('workflow_version')
        self.init(); self.claim('a')
        with engine.database(self.repo) as db:
            db.execute('CREATE TABLE claim_models(run, story, model)')
            db.execute('INSERT INTO claim_models VALUES(?,?,?)',('pilot',self.item('a')['id'],'arbitrary'))
        e=self.evidence('a')
        e['review']['model']='unrelated'
        e['routes'][0]['model']=None
        missing=copy.deepcopy(e); missing['checks']=[]
        with self.assertRaisesRegex(engine.Refusal,'Missing or duplicate'):
            self.submit('a',missing)
        self.assertEqual(self.submit('a',e)['state'],'pr-ready')
        with engine.database(self.repo) as db:
            self.assertNotIn('"model"',db.execute('SELECT evidence FROM claims').fetchone()[0])
            self.assertEqual(db.execute('SELECT model FROM claim_models').fetchone()[0],'arbitrary')
        with self.assertRaisesRegex(engine.Refusal,'does not support'):
            self.call('amend-blocked',story=self.item('a')['id'],worker='worker-a',generation=1,request='unused')

    def test_worker_owner_generation_and_blocked_custody_remain_bound(self):
        self.init(); self.claim('a')
        for options in [{'owner': 'impostor'}, {'worker': 'impostor'}, {'generation': 2}]:
            args = {'story': self.item('a')['id'], 'worker': 'worker-a', 'generation': 1}
            args.update(options)
            with self.subTest(options=options), self.assertRaises(engine.Refusal):
                self.call('heartbeat', **args)
        blocked = self.call('block', story=self.item('a')['id'], worker='worker-a',
                            generation=1, reason='Waiting for approved continuation')
        self.assertEqual(blocked['state'], 'blocked')
        for packet in (blocked, self.call('status')['claims'][0]):
            self.assertEqual('low',packet['required_effort'])
            self.assertTrue({'model','model_seed','workflow_version'}.isdisjoint(packet))
        with self.assertRaises(engine.Refusal): self.claim('a', path=self.c, worker='replacement')
        self.assertEqual(self.call('status')['claims'][0]['state'], 'blocked')

    def test_shared_approved_paths_keep_distinct_source_identity(self):
        for item in self.plan['stories']:
            item['write_paths'].append('src/shared.ts')
            item['conflict_domains'].append('registry:navigation')
        self.assertEqual(len(engine.report(self.repo, engine.validate_plan(self.repo,self.plan))['ready_pairs']),1)
        self.init(); self.claim('a'); self.claim('b')
        self.assertEqual(len(self.call('status')['claims']),2)

    def test_shared_runtime_still_requires_isolation(self):
        for item in self.plan['stories']: item['conflict_domains'].append('resource:shared-db')
        self.assertEqual(engine.report(self.repo,engine.validate_plan(self.repo,self.plan))['ready_pairs'],[])
        self.init(); self.claim('a')
        with self.assertRaisesRegex(engine.Refusal, 'Shared resource'): self.claim('b')

    def test_source_and_sibling_bookkeeping_never_become_worker_ownership(self):
        own = self.folders['a']
        paths = [own + '/SPEC.md', own + '/stories.yaml', own + '/.memlog.md',
                 own + '/RETROSPECTIVE.md',
                 '_bmad-output/auto-bmad/reports/spec-alpha.md',
                 '_bmad-output/auto-bmad/state/epic/spec-alpha.yaml',
                 '_bmad-output/auto-bmad/state/spec-beta-1.yaml',
                 '_bmad-output/auto-bmad/reports/spec-beta-1.md',
                 self.item('b')['spec_path']]
        for path in paths:
            bad = copy.deepcopy(self.plan)
            bad['stories'][0]['write_paths'].append(path)
            with self.subTest(path=path), self.assertRaises(engine.Refusal):
                engine.validate_plan(self.repo, bad)

class StoriesPrCustody(StoriesPrFixture, unittest.TestCase):
    def ready(self, *labels):
        self.init()
        results = {}
        for label in labels:
            self.claim(label)
            evidence = self.evidence(label)
            self.assertEqual(self.submit(label, evidence)['state'], 'pr-ready')
            results[label] = evidence['result_sha']
        return results

    def integration_fixture(self):
        self.init(); self.claim('a')
        e=self.evidence('a')
        prior=e['result_sha']
        self.write(self.a,'src/a/private.txt','unpublished work')
        worker=self.commit(self.a,'retain private checkpoint')
        self.call('block',story=e['story_id'],worker=e['worker'],reason='retained')
        self.write(self.b,'AGENTS.md','new protected workflow')
        main=self.main_merge(self.commit(self.b,'protected main move'))
        self.git(self.c,'merge','--ff-only',prior)
        self.git(self.c,'merge','--no-edit','--no-ff',main)
        head=engine.sha(self.c,'HEAD')
        old={k:e['publication'][k] for k in ('repository','pr_number','pr_url','head_branch','base_branch','head','observation_ref')}
        merge=self.merge_evidence('a',head)
        merge['quiescence']['writers'].append({'identity':self.plan['coordinator'],'state':'stopped','evidence_ref':'integration-stop'})
        ui={'visible_ui':True,'actual_frontend':True,'verified_labels':['agent-fix']}
        merge['publication'].update(ui,owner_preview_ok_for=head)
        e.update(result_sha=head,checks=[self.check(head)],review=self.review(head,'high'),
                 publication={**self.publication('a',head),**ui},quiescence=merge['quiescence'],
                 integrator={'worktree':str(self.c),'branch':engine.branch(self.c),'main':main,
                             'worker_head':worker,'prior_publication':old,'reconciled_tests':[]})
        e['routes'].append({'phase':'integration','effort':'high','risk_domains':['ordinary','critical-conflict'],'reason':'combined review'})
        return e,merge

    def bind(self,e,**options):
        return self.call('submit-integrated',story=e['story_id'],evidence=self.file('integrator',e),**options)

    def test_integrator_separate_result_through_verified_merge(self):
        e,merge=self.integration_fixture()
        head=e['result_sha']
        with self.assertRaises(engine.Refusal): self.bind(e,owner='worker-a')
        with self.assertRaises(engine.Refusal): self.submit('a',e)
        self.assertEqual(self.bind(e)['state'],'pr-ready')
        with self.assertRaises(engine.Refusal): self.call('heartbeat',story=e['story_id'],worker=e['worker'])
        bad=copy.deepcopy(merge); del bad['publication']['owner_preview_ok_for']
        with self.assertRaisesRegex(engine.Refusal,'Preview OK'): self.prepare('a',head,bad)
        self.prepare('a',head,merge)
        merged=self.main_merge(head)
        self.observe('a',self.observation('a',head,merged))
        self.assertEqual(self.verify('a')['state'],'integrated')
        self.assertEqual(engine.sha(self.a,'HEAD'),e['integrator']['worker_head'])
        self.assertFalse((self.c/'src/a/private.txt').exists())

    def test_integrator_excludes_delegated_writers_from_review_at_submit_and_merge(self):
        evidence,merge=self.integration_fixture()
        head=evidence['result_sha']
        fixer={'identity':'conflict-fixer','state':'stopped','evidence_ref':'delegate-stop'}
        evidence['quiescence']['writers'].append(fixer)
        self_review=copy.deepcopy(evidence)
        self_review['review']['reviewer']=' conflict-fixer '
        with self.assertRaisesRegex(engine.Refusal,'independent of all writers'):
            self.bind(self_review)
        self.assertEqual(self.bind(evidence)['state'],'pr-ready')
        refreshed=copy.deepcopy(merge)
        refreshed['quiescence']['writers'].append({**fixer,'identity':evidence['review']['reviewer']})
        with self.assertRaisesRegex(engine.Refusal,'independent of all writers'):
            self.prepare('a',head,refreshed)
        self.assertEqual(self.prepare('a',head,merge)['state'],'merge-prepared')

    def test_integrator_rejects_stale_incomplete_or_unreviewed_results(self):
        e,_=self.integration_fixture()
        for key,value in [('generation',2),('routes',e['routes'][:1]),('checks',[]),('review',self.review(e['result_sha'])),
                          ('changed_paths',[]),('quiescence',{'complete_writer_inventory':True,'writers':[]}),
                          ('publication',{**e['publication'],'verified_labels':[]})]:
            with self.subTest(key=key),self.assertRaises(engine.Refusal): self.bind({**e,key:value})
        for key,value in [('main',self.base),('worker_head',self.base),('reconciled_tests',['src/a/result.txt'])]:
            with self.subTest(key=key),self.assertRaises(engine.Refusal):
                self.bind({**e,'integrator':{**e['integrator'],key:value}})
        self.assertEqual(self.call('status')['claims'][0]['state'],'blocked')

    def test_integrator_reconciles_only_overlapping_tests(self):
        path='tests/shared.test.ts'
        self.item('a')['write_paths'].append(path)
        claim={'story':self.item('a')['id'],'base_sha':self.base}
        for wt,side in [(self.a,'submitted'),(self.b,'main')]:
            self.write(wt,path,side)
            self.commit(wt,side)
        self.write(self.a,'src/a/original.txt','intact')
        prior=self.commit(self.a,'original')
        main=engine.sha(self.b,'HEAD')
        self.git(self.c,'merge','--ff-only',prior)
        conflict=engine.git(self.c,'merge','--no-edit',main,check=False)
        self.assertEqual(conflict.returncode,1)
        self.assertEqual(self.git(self.c,'diff','--name-only','--diff-filter=U'),path)
        self.write(self.c,path,'both assertions')
        head=self.commit(self.c,'reviewed test')
        def check(result,base=main,old=prior,paths=(path,)):
            return engine.integrated_delta(self.repo,self.plan,claim,old,base,result,list(paths))
        self.assertEqual(check(head),['src/a/original.txt',path])
        # A later assignment may already include protected main's new commit.
        claim['base_sha']=main
        self.assertEqual(check(head),['src/a/original.txt',path])
        claim['base_sha']=self.base
        with self.assertRaises(engine.Refusal): check(head,paths=[])
        with self.assertRaises(engine.Refusal): check(head,base=prior,old=main)
        for file in ('src/a/original.txt','unrelated.txt','AGENTS.md'):
            self.write(self.c,file,'unexpected')
            self.git(self.c,'add','--all')
            self.git(self.c,'commit','--amend','--no-edit')
            with self.subTest(file=file),self.assertRaises(engine.Refusal):
                check(engine.sha(self.c,'HEAD'))
            self.git(self.c,'restore','--source='+head,'--staged','--worktree','--',file)

    def test_integrator_refresh_before_intent_and_freeze_after(self):
        e,merge=self.integration_fixture()
        self.bind(e)
        self.write(self.b,'other.txt','new main')
        main=self.main_merge(self.commit(self.b,'advance'))
        with self.assertRaises(engine.Refusal): self.prepare('a',e['result_sha'],merge)
        self.git(self.c,'merge','--no-ff','--no-edit',main)
        head=engine.sha(self.c,'HEAD')
        b=e['integrator']
        b['main']=main
        b['prior_publication'].update(head=e['result_sha'],observation_ref=e['publication']['observation_ref'])
        e.update(result_sha=head,checks=[self.check(head)],review=self.review(head,'high'))
        e['publication'].update(head=head,observation_ref='new-publication')
        self.bind(e)
        updated=self.merge_evidence('a',head)
        updated['quiescence']=merge['quiescence']
        updated['publication'].update(e['publication'],owner_preview_ok_for=head)
        self.prepare('a',head,updated)
        with self.assertRaises(engine.Refusal): self.bind(e)
        merged=self.main_merge(head)
        self.write(self.a,'src/a/private.txt','changed')
        self.commit(self.a,'worker moved')
        with self.assertRaisesRegex(engine.Refusal,'checkpoint changed'):
            self.observe('a',self.observation('a',head,merged))

    def test_integrator_overlap_is_refused_in_both_directions(self):
        with closing(sqlite3.connect(':memory:')) as db:
            db.row_factory=sqlite3.Row
            db.execute('create table claims(worktree,branch,evidence,state)')
            db.execute('create table runs(plan,state)')
            binding={'worktree':str(self.c),'branch':'codex/result'}
            one=(str(self.a),'codex/a',json.dumps({'integrator':binding}),'pr-ready')
            for wt,ref in [(self.c,'codex/other'),(self.b,'codex/RESULT')]:
                other=(str(wt),ref,None,'blocked')
                for order in [(one,other),(other,one)]:
                    db.execute('delete from claims')
                    db.executemany('insert into claims values(?,?,?,?)',order)
                    with self.assertRaisesRegex(engine.Refusal,'Integrator checkout or branch'):
                        engine.integration_occupancy(db,self.controller)
            db.execute('delete from claims')
            db.execute('insert into claims values(?,?,?,?)',one)
            engine.integration_occupancy(db,self.controller)
            for key in ('integration_worktree','legacy_reservations'):
                plan=dict(self.plan)
                plan[key]=str(self.c) if key=='integration_worktree' else [{'worktree':str(self.c)}]
                db.execute('delete from runs')
                db.execute("insert into runs values(?,'active')",(json.dumps(plan),))
                with self.assertRaises(engine.Refusal): engine.integration_occupancy(db,self.controller)

    def test_submitted_frontend_keeps_label_and_current_preview_ok_through_merge(self):
        self.init(); self.claim('a')
        evidence=self.evidence('a')
        candidate=evidence['result_sha']
        ui={'visible_ui':True,'actual_frontend':True,'verified_labels':['agent-fix']}
        evidence['publication'].update(ui)
        self.submit('a',evidence)
        downgraded=copy.deepcopy(evidence)
        downgraded['publication'].update(visible_ui=False,actual_frontend=False)
        with self.assertRaisesRegex(engine.Refusal,'submitted UI scope'): self.submit('a',downgraded)
        with self.assertRaisesRegex(engine.Refusal,'submitted UI scope'): self.prepare('a',candidate)
        merge=self.merge_evidence('a',candidate)
        merge['publication'].update(ui,owner_preview_ok_for=candidate)
        for field,value,reason in [('verified_labels',[],'agent-fix'),('visible_ui',False,'submitted UI scope'),
                                   ('owner_preview_ok_for',self.base,'Preview OK')]:
            bad=copy.deepcopy(merge); bad['publication'][field]=value
            with self.subTest(field=field),self.assertRaisesRegex(engine.Refusal,reason):
                self.prepare('a',candidate,bad)
        self.assertEqual(self.prepare('a',candidate,merge)['state'],'merge-prepared')

    def test_pr_ready_keeps_custody_and_cannot_use_epic_integration(self):
        result = self.ready('a')['a']
        before = engine.sha(self.repo, 'HEAD')
        self.assertEqual(self.call('status')['claims'][0]['state'], 'pr-ready')
        self.assertFalse(engine.ancestor(self.repo, result,
                                       engine.sha(self.repo, 'refs/remotes/origin/main')))
        with self.assertRaises(engine.Refusal):
            self.call('integrate', story=self.item('a')['id'], expected_head=before)
        with self.assertRaises(engine.Refusal): self.claim('a', path=self.c, worker='replacement')
        with self.assertRaises(engine.Refusal):
            self.call('finalize', evidence=self.file('premature-final', self.combined(before, True)))
        self.assert_clean_store(before)

    def test_publication_identity_and_revision_bound_checks_are_required(self):
        self.init(); self.claim('a'); evidence = self.evidence('a')
        for field, value in [('repository', 'other/project'), ('head', self.base),
                             ('head_branch', 'codex/worker-b'), ('base_branch', 'feature'),
                             ('pr_number', 0), ('observation_ref', '')]:
            bad = copy.deepcopy(evidence); bad['publication'][field] = value
            with self.subTest(field=field), self.assertRaises(engine.Refusal): self.submit('a', bad)
        self.submit('a', evidence)
        original_number = evidence['publication']['pr_number']
        self.write(self.a, 'src/a/revision.txt', 'Reviewed candidate fix\n')
        fixed = self.evidence('a')
        fixed['publication']['pr_number'] = original_number + 5
        fixed['publication']['pr_url'] = 'https://github.com/fixture/project/pull/106'
        with self.assertRaises(engine.Refusal): self.submit('a', fixed)
        fixed['publication'] = self.publication('a', fixed['result_sha'])
        self.assertEqual(self.submit('a', fixed)['state'], 'pr-ready')

    def test_durable_repository_wide_merge_intent_freezes_workers_until_verified(self):
        results = self.ready('a', 'b')
        self.prepare('a', results['a'])
        # The committed SQLite intent survives closing/reopening the connection.
        with engine.database(self.repo) as db:
            row = dict(db.execute('SELECT * FROM story_pr_publications WHERE story=?',
                                  (self.item('a')['id'],)).fetchone())
        self.assertIn('merge-intent-a', row['intent_json'])
        with self.assertRaises(engine.Refusal): self.prepare('b', results['b'])
        for command, options in [('heartbeat', {}), ('block', {'reason': 'late writer'}),
                                 ('submit', {'evidence': self.root / 'worker-a.json'})]:
            with self.subTest(command=command), self.assertRaises(engine.Refusal):
                self.call(command, story=self.item('a')['id'], worker='worker-a', generation=1, **options)
        merged = self.main_merge(results['a'])
        self.observe('a', self.observation('a', results['a'], merged))
        with self.assertRaises(engine.Refusal): self.prepare('b', results['b'])
        self.verify('a')
        self.assertEqual(self.call('status')['claims'][0]['state'], 'integrated')
        self.prepare('b', results['b'])

    def test_crash_after_preparation_commit_retains_one_recoverable_intent(self):
        candidate = self.ready('a')['a']
        with patch.object(engine, 'story_pr_merge_checkpoint',
                          side_effect=RuntimeError('synthetic process death after durable intent')):
            with self.assertRaisesRegex(RuntimeError, 'synthetic process death'):
                self.prepare('a', candidate)
        self.assertEqual(self.call('status')['claims'][0]['state'], 'merge-prepared')
        with self.assertRaises(engine.Refusal): self.prepare('a', candidate)
        with engine.database(self.repo) as db:
            rows = list(db.execute('SELECT intent_json FROM story_pr_publications'))
        self.assertEqual(len(rows), 1)
        self.assertEqual(json.loads(rows[0][0])['request_id'], 'merge-intent-a')
        merged = self.main_merge(candidate)
        self.observe('a', self.observation('a', candidate, merged))
        self.verify('a')
        self.assertEqual(self.call('status')['claims'][0]['state'], 'integrated')

    def test_merge_gates_quiescence_and_exact_main_are_required(self):
        candidate = self.ready('a')['a']
        for mutation in ['head', 'main', 'authorization', 'quiescence', 'owner', 'generation']:
            evidence = self.merge_evidence('a', candidate)
            expected_main = self.base
            if mutation == 'head': evidence['publication']['head'] = self.base
            if mutation == 'main': expected_main = candidate
            if mutation == 'authorization': evidence['publication']['merge_authorization']['status'] = 'pending'
            if mutation == 'quiescence': evidence['quiescence']['writers'][0]['state'] = 'running'
            if mutation == 'owner': evidence['worker'] = 'impostor'
            if mutation == 'generation': evidence['generation'] = 2
            with self.subTest(mutation=mutation), self.assertRaises(engine.Refusal):
                self.prepare('a', candidate, evidence, expected_main=expected_main)
        self.assertEqual(self.call('status')['claims'][0]['state'], 'pr-ready')
        self.prepare('a', candidate)

    def test_open_wrong_identity_and_arbitrary_ancestor_do_not_release_intent(self):
        candidate = self.ready('a')['a']; self.prepare('a', candidate)
        observation = self.observation('a', candidate, self.base)
        for field, value in [('merged', False), ('repository', 'other/project'),
                             ('pr_number', 999), ('head_sha', self.base),
                             ('base_branch', 'feature'), ('request_id', 'wrong-intent'),
                             ('generation', 2), ('merge_sha', self.base)]:
            bad = copy.deepcopy(observation); bad[field] = value
            with self.subTest(field=field), self.assertRaises(engine.Refusal): self.observe('a', bad)
        with engine.database(self.repo) as db:
            self.assertIsNotNone(db.execute('SELECT intent_json FROM story_pr_publications').fetchone()[0])
        merged = self.main_merge(candidate)
        self.observe('a', self.observation('a', candidate, merged))
        self.assertEqual(self.call('status')['claims'][0]['state'], 'awaiting-verification')

    def test_changed_main_parent_blocks_reconciliation_and_retains_custody(self):
        candidate = self.ready('a')['a']; self.prepare('a', candidate)
        merge_worktree = self.root / 'qualified-main'
        self.git(self.repo, 'worktree', 'add', str(merge_worktree), 'main')
        self.write(merge_worktree, 'main-change.txt', 'Concurrent qualified main change\n')
        drift = self.commit(merge_worktree, 'unrelated main advance')
        self.git(self.repo, 'update-ref', 'refs/remotes/origin/main', drift)
        merged = self.main_merge(candidate)
        with self.assertRaises(engine.Refusal): self.observe('a', self.observation('a', candidate, merged))
        with self.assertRaises(engine.Refusal):
            self.call('heartbeat', story=self.item('a')['id'], worker='worker-a', generation=1)

    def test_actual_merge_and_current_main_verification_are_required(self):
        candidate = self.ready('a')['a']; self.prepare('a', candidate)
        merged = self.main_merge(candidate)
        parents = self.git(self.repo, 'rev-list', '--parents', '-n', '1', merged).split()[1:]
        self.assertEqual(parents, [self.base, candidate])
        self.observe('a', self.observation('a', candidate, merged))
        old = self.combined(merged)
        main_worktree = self.root / 'qualified-main'
        self.write(main_worktree, 'main-change.txt', 'Main advanced after merge\n')
        current = self.commit(main_worktree, 'later main commit')
        self.git(self.repo, 'update-ref', 'refs/remotes/origin/main', current)
        with self.assertRaises(engine.Refusal):
            self.call('verify', story=self.item('a')['id'], evidence=self.file('stale-main', old))
        bad = self.combined(current); bad['checks'][0]['skipped'] = 1
        with self.assertRaises(engine.Refusal):
            self.call('verify', story=self.item('a')['id'], evidence=self.file('skipped-check', bad))
        self.verify('a')
        self.assertEqual(self.call('status')['claims'][0]['state'], 'integrated')
        self.assertEqual(engine.sha(self.repo, 'HEAD'), self.base,
                         'Main integration must not invent a coordinator-branch merge')

    def test_finalization_requires_both_verified_main_merges_and_current_final_gates(self):
        results = self.ready('a', 'b')
        for label in ['a', 'b']:
            self.prepare(label, results[label])
            merged = self.main_merge(results[label])
            self.observe(label, self.observation(label, results[label], merged))
            if label == 'b':
                with self.assertRaises(engine.Refusal):
                    self.call('finalize', evidence=self.file('unverified-final', self.combined(merged, True)))
            self.verify(label)
        current = engine.sha(self.repo, 'refs/remotes/origin/main')
        missing = self.combined(current, True)
        missing['checks'] = missing['checks'][:-1]
        with self.assertRaises(engine.Refusal):
            self.call('finalize', evidence=self.file('missing-final-gate', missing))
        final = self.call('finalize', evidence=self.file('final-main', self.combined(current, True)))
        self.assertEqual(final['state'], 'finalized')
        self.assertEqual(final['integration_sha'], current)
        for candidate in results.values(): self.assertTrue(engine.ancestor(self.repo, candidate, current))

    def test_prerequisite_requires_verified_main_ancestry_and_refreshed_worker_base(self):
        self.item('b')['prerequisites'] = [self.item('a')['id']]
        self.item('b')['requires_contracts'] = [{'story': self.item('a')['id'], 'contract': 'contract-a'}]
        self.init(); self.claim('a')
        evidence = self.evidence('a'); candidate = evidence['result_sha']
        self.submit('a', evidence)
        with self.assertRaises(engine.Refusal): self.claim('b')
        self.prepare('a', candidate)
        merged = self.main_merge(candidate)
        self.observe('a', self.observation('a', candidate, merged))
        with self.assertRaises(engine.Refusal): self.claim('b', expected_head=merged)
        self.verify('a')
        with self.assertRaises(engine.Refusal): self.claim('b', expected_head=merged)
        self.git(self.b, 'merge', '--ff-only', merged)
        self.assertEqual(self.claim('b', expected_head=merged)['base_sha'], merged)



# Synthetic successor refusals/rollback only; no successful adoption or live store.
class ActiveJobsSuccessorRefusals(PilotFixture, unittest.TestCase):
    def setUp(self):
        super().setUp()
        self.plan['stories']=self.plan['stories'][:1]
        self.plan['stories'][0]['write_paths']=['src/a/result.txt','spec/a.md']
        self.init(); self.claim('a')
        self.submit('a',self.evidence('a'))
        self.native=self.merge('a')['integration_sha']
        self.original_result=engine.sha(self.a,'HEAD')
        self.journal_before=self.base
        self.assignment='.codex/migration-assignments/20261224090841.sha256'
        self.write(self.b,self.assignment,'a'*64+'\n')
        self.minimum=self.commit(self.b,'synthetic protected assignment')
        # This source predates the controller delivery, as does the real source.
        # Deliberately do not enroll the later protected assignment in source.
        for path in engine.ACTIVE_JOBS_EXTRA_PATHS:
            self.write(self.repo,path,'synthetic exact test path\n')
        self.source=self.commit(self.repo,'synthetic browser helper')
        self.write(self.b,'docs/process/parallel-auto-bmad-contract.md','synthetic reviewed controller delivery\n')
        self.main=self.commit(self.b,'synthetic qualified controller delivery')
        self.git(self.repo,'update-ref','refs/remotes/origin/main',self.main)
        self.git(self.c,'checkout','--detach',self.main)
        self.write(self.c,'src/a/result.txt','a complete\n')
        for path in engine.ACTIVE_JOBS_EXTRA_PATHS:
            self.write(self.c,path,'synthetic exact test path\n')
        self.git(self.c,'add','--all'); tree=self.git(self.c,'write-tree')
        self.head=self.new_head(tree)
        self.git(self.repo,'reset','--hard',self.head)
        self.pin={'run':'pilot','story':'a','epic':'99','owner':'coordinator-session','worker':'worker-a',
                  'generation':3,'plan_hash':engine.digest(self.plan),'base':self.base,
                  'result':self.original_result,'integration':self.native,'before':self.journal_before,
                  'source_base':self.base,'source':self.source,
                  'source_tree':self.git(self.repo,'rev-parse',self.source+'^{tree}'),
                  'minimum_main':self.minimum,'assignment':self.assignment}
        self.pin_patch=patch.object(engine,'ACTIVE_JOBS_SUCCESSOR',self.pin); self.pin_patch.start()
        self.maintenance_patch=patch.object(engine,'maintenance_identity',return_value=str(self.controller))
        self.maintenance_mock=self.maintenance_patch.start()
        with engine.database(self.repo) as db:
            row=db.execute('SELECT evidence FROM claims WHERE run=? AND story=?',('pilot','a')).fetchone()
            e=json.loads(row[0]); e['generation']=3
            db.execute('UPDATE claims SET generation=3,evidence=? WHERE run=? AND story=?',
                       (engine.canonical(e),'pilot','a'))
        self.quiet={'schema_version':1,'run_id':'pilot','owner':'coordinator-session',
                    'plan_hash':engine.digest(self.plan),'integration_sha':self.head,
                    'complete_writer_inventory':True,'includes_subsequent_authors_and_verifiers':True,
                    'inventory_source_refs':['synthetic terminal permission inventory'],
                    'writers':[{'identity':who,'role':role,'state':'stopped','evidence_ref':'synthetic terminal'}
                               for who,role in [('coordinator-session','coordinator'),('worker-a','worker'),
                                                ('independent-reviewer','prior-reviewer'),
                                                ('subsequent-author','author'),('subsequent-verifier','verifier')]]}
        ci={'schema_version':1,'commit':self.main,'result':'passed',
            'required_checks':engine.ACTIVE_JOBS_MAIN_CHECKS.copy(),
            'checks':[self.check(self.main,name) for name in engine.ACTIVE_JOBS_MAIN_CHECKS],
            'source_ref':'synthetic qualified main CI'}
        for c in ci['checks']: c['environment']={'SUPABASE_TEST_REQUIRED':'1'}
        self.request={'schema_version':1,'request_id':'synthetic-active-jobs-successor','run_id':'pilot',
            'story_id':'a','owner':'coordinator-session','worker':'worker-a','expected_generation':3,
            'expected_plan_hash':engine.digest(self.plan),'expected_integration_sha':self.native,
            'qualified_main_sha':self.main,'checkpoint_sha':self.head,'source_sha':self.source,
            'source_tree':self.pin['source_tree'],'add_write_paths':engine.ACTIVE_JOBS_EXTRA_PATHS.copy(),
            'scope_approval_ref':'synthetic exact scope decision','reason':'synthetic refusal contracts',
            'reviewed_tooling_sha':self.main,'tool_sha256':engine.recovery_tool_sha256(),
            'tooling_ci':self.artifact('main-ci',ci),'quiescence':self.artifact('quiet',self.quiet),
            'review':{**self.review(self.head,'high'),'reviewer':'successor-independent-reviewer'}}

    def tearDown(self):
        if hasattr(self,'maintenance_patch'): self.maintenance_patch.stop()
        if hasattr(self,'pin_patch'): self.pin_patch.stop()
        super().tearDown()

    def new_head(self,tree,parents=None):
        parents=parents or [self.native,self.main,self.source]
        args=['commit-tree',tree]
        for parent in parents: args+=['-p',parent]
        return self.git(self.repo,*args,'-m','synthetic successor checkpoint')

    def artifact(self,name,value):
        path=self.file(name,value)
        return {'path':str(path),'sha256':hashlib.sha256(path.read_bytes()).hexdigest()}

    def snapshot(self):
        # Logical committed state only; no real store, resource or volume exists.
        with engine.database(self.repo) as db:
            return {table:[tuple(row) for row in db.execute('SELECT * FROM '+table)] for table in
                    ['runs','claims','journal','verifications','claim_amendments','active_jobs_successors']}

    def invoke(self):
        return self.call('adopt-active-jobs-successor',story='a',request=self.file('request',self.request))

    def refuse(self,match):
        before=self.snapshot()
        with self.assertRaisesRegex(engine.Refusal,match): self.invoke()
        self.assertEqual(self.snapshot(),before)

    def test_valid_tree_is_read_only_and_retains_main_and_assignment(self):
        before=self.snapshot(); status=self.git(self.repo,'status','--porcelain')
        paths=engine.active_jobs_successor_tree(self.repo,self.plan,self.main,self.head)
        self.assertEqual(set(paths),{'src/a/result.txt',*engine.ACTIVE_JOBS_EXTRA_PATHS})
        self.assertTrue(engine.ancestor(self.repo,self.main,self.head))
        self.assertEqual(self.git(self.repo,'rev-parse',self.main+':'+self.assignment),
                         self.git(self.repo,'rev-parse',self.head+':'+self.assignment))
        self.assertEqual(self.snapshot(),before)
        self.assertEqual(self.git(self.repo,'status','--porcelain'),status)

    def test_transactional_refusal_rolls_back_every_record_and_preserves_journal(self):
        with patch.object(engine,'active_jobs_successor_checkpoint',side_effect=engine.Refusal('synthetic atomic refusal')) as checkpoint:
            self.refuse('synthetic atomic refusal')
            checkpoint.assert_called_once()
        self.maintenance_mock.assert_called_once()

    def test_pinned_request_fields_cannot_widen_assignment(self):
        original=copy.deepcopy(self.request)
        for field,value in [('expected_generation',4),('worker','another-worker'),('expected_plan_hash','0'*64),
                            ('expected_integration_sha',self.base),('source_sha',self.main),
                            ('source_tree','0'*40),('add_write_paths',engine.ACTIVE_JOBS_EXTRA_PATHS+['src/auth.ts'])]:
            with self.subTest(field=field):
                self.request=copy.deepcopy(original); self.request[field]=value
                self.refuse('Pinned successor|Original awaiting checkpoint')

    def test_wrong_owner_and_run_refused(self):
        before=self.snapshot()
        for kwargs in [{'owner':'other-owner'},{'run':'other-run'},{'story':'b'}]:
            with self.subTest(kwargs=kwargs),self.assertRaisesRegex(engine.Refusal,'Unsupported successor assignment|Pinned successor owner|Exact coordinator owner'):
                self.call('adopt-active-jobs-successor',request=self.file('request',self.request),
                          **{'story':'a',**kwargs})
        self.assertEqual(self.snapshot(),before)

    def test_nonawaiting_or_changed_claim_refused(self):
        for column,value in [('state','running'),('generation',4),('base_sha',self.main),
                             ('result_sha',self.base),('integration_sha',self.source)]:
            with self.subTest(column=column):
                with engine.database(self.repo) as db:
                    old=db.execute('SELECT '+column+' FROM claims').fetchone()[0]
                    db.execute('UPDATE claims SET '+column+'=?',(value,))
                self.refuse('Original awaiting checkpoint')
                with engine.database(self.repo) as db: db.execute('UPDATE claims SET '+column+'=?',(old,))

    def test_changed_journal_refused(self):
        with engine.database(self.repo) as db: db.execute('UPDATE journal SET after_sha=?',(self.source,))
        self.refuse('Original integration journal')

    def test_existing_verification_refused(self):
        with engine.database(self.repo) as db:
            db.execute('INSERT INTO verifications VALUES(?,?,?,?)',('pilot','a',self.native,'{}'))
        self.refuse('Existing verification')

    def test_replay_and_audit_mutation_refused(self):
        with engine.database(self.repo) as db:
            db.execute('INSERT INTO active_jobs_successors VALUES(?,?,?,?,?,?,?,?)',
                       ('prior','pilot','a','{}','{}','{}','{}',0))
        self.refuse('Successor already recorded')
        for sql in ['UPDATE active_jobs_successors SET request=\'{}\'','DELETE FROM active_jobs_successors']:
            with self.subTest(sql=sql),self.assertRaisesRegex(sqlite3.IntegrityError,'append-only'):
                with engine.database(self.repo) as db: db.execute(sql)

    def test_main_and_tooling_pins_refused(self):
        original=copy.deepcopy(self.request)
        for field,value in [('qualified_main_sha',self.minimum),('reviewed_tooling_sha',self.minimum),
                            ('tool_sha256','0'*64)]:
            with self.subTest(field=field):
                self.request=copy.deepcopy(original); self.request[field]=value
                self.refuse('current qualified main/tooling|executable digest')

    def test_wrong_source_tree_and_parent_order_refused(self):
        tree=self.git(self.repo,'rev-parse',self.head+'^{tree}')
        for parents in [[self.native,self.source,self.main],[self.native,self.source]]:
            with self.subTest(parents=parents),self.assertRaisesRegex(engine.Refusal,'ordered native/main/source parents'):
                engine.active_jobs_successor_tree(self.repo,self.plan,self.main,self.new_head(tree,parents))
        with patch.dict(self.pin,source_tree='0'*40),self.assertRaisesRegex(engine.Refusal,'source tree changed'):
            engine.active_jobs_successor_tree(self.repo,self.plan,self.main,self.head)

    def test_assignment_deletion_and_unrelated_tree_change_refused(self):
        for path,value in [(self.assignment,None),('src/unrelated.txt','unreviewed')]:
            with self.subTest(path=path):
                self.git(self.c,'reset','--hard',self.main)
                self.write(self.c,'src/a/result.txt','a complete\n')
                for extra in engine.ACTIVE_JOBS_EXTRA_PATHS: self.write(self.c,extra,'synthetic exact test path\n')
                if value is None: (self.c/path).unlink()
                else: self.write(self.c,path,value)
                self.git(self.c,'add','--all'); tree=self.git(self.c,'write-tree')
                with self.assertRaisesRegex(engine.Refusal,'exact qualified-main overlay'):
                    engine.active_jobs_successor_tree(self.repo,self.plan,self.main,self.new_head(tree))

    def test_unrelated_current_main_product_drift_refused(self):
        self.write(self.b,'src/unrelated.txt','not a reviewed controller delivery')
        drift=self.commit(self.b,'unrelated product change')
        tree=self.git(self.repo,'rev-parse',self.head+'^{tree}')
        head=self.new_head(tree,[self.native,drift,self.source])
        with self.assertRaisesRegex(engine.Refusal,'unrelated changes'):
            engine.active_jobs_successor_tree(self.repo,self.plan,drift,head)

    def test_active_missing_and_duplicate_writers_refused(self):
        variants=[]
        q=copy.deepcopy(self.quiet); q['writers'][1]['state']='running'; variants.append(q)
        q=copy.deepcopy(self.quiet); q['writers']=q['writers'][1:]; variants.append(q)
        q=copy.deepcopy(self.quiet); q['writers'].append(q['writers'][1]); variants.append(q)
        q=copy.deepcopy(self.quiet); q['includes_subsequent_authors_and_verifiers']=False; variants.append(q)
        for number,q in enumerate(variants):
            with self.subTest(number=number):
                self.request['quiescence']=self.artifact('quiet-negative',q)
                self.refuse('writer|coordinator|inventory')

    def test_review_must_be_high_independent_and_unresolved_free(self):
        original=copy.deepcopy(self.request['review'])
        for field,value in [('effort','low'),('reviewer','worker-a'),('reviewer','coordinator-session'),
                            ('reviewer','independent-reviewer'),('approved',False),('unresolved',['finding'])]:
            with self.subTest(field=field,value=value):
                self.request['review']=copy.deepcopy(original); self.request['review'][field]=value
                self.refuse('review|Review|High|high|Sensitive')

    def test_receipt_replacement_and_race_refused(self):
        ref=self.request['quiescence']; Path(ref['path']).write_text('{}',encoding='utf-8')
        self.refuse('receipt hash mismatch')
        self.request['quiescence']=self.artifact('quiet',self.quiet)
        self.maintenance_mock.reset_mock()
        with patch.object(engine,'story_pr_main',side_effect=lambda repo: self.main if
                          self.maintenance_mock.call_count==0 else self.minimum):
            self.refuse('Qualified main changed')

    def test_original_repair_still_rejects_merges_and_scope_is_unchanged(self):
        self.refuse_original_repair()
        self.assertEqual(self.plan['stories'][0]['write_paths'],['src/a/result.txt','spec/a.md'])
        self.assertEqual(self.plan['stories'][0]['required_checks'],['unit'])

    def refuse_original_repair(self):
        before=self.snapshot()
        with self.assertRaisesRegex(engine.Refusal,'Repair cannot integrate unassigned branches'):
            self.call('repair',story='a',expected_head=self.native,
                      evidence=self.file('combined',self.combined(self.head)))
        self.assertEqual(self.snapshot(),before)


if __name__=='__main__': unittest.main()
