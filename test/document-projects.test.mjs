import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import {migrate} from '../src/migrate.mjs';
import {documentInput,suggestDocumentProject,reviewDocumentProject} from '../src/ingestion/document-projects.mjs';
import {classifiedEvidence} from '../src/search/classified-evidence.mjs';

test('document input budgets include serialized multilingual text and the eligible project list',()=>{
  const input=documentInput('Beacon '+ '研究'.repeat(3000),[...Array.from({length:200},(_,i)=>'Project '+i),'Beacon'],1024);
  assert.ok(Buffer.byteLength(input.prompt)+64<=1024);
  assert.equal(input.candidates[0],'Beacon');assert.ok(input.text.startsWith('Beacon'));
  assert.ok(input.candidates.length<201);
});

test('document project suggestions stay provisional until reviewed, survive retries, respect source grants and preserve owner decisions',
  {skip:!process.env.TEST_DATABASE_URL},async t=>{
    const pool=new pg.Pool({connectionString:process.env.TEST_DATABASE_URL});
    t.after(()=>pool.end());await migrate(pool);
    const account=randomUUID(),source='Unassigned',target='Beacon',body='Beacon experiment design and results.';
    await pool.query("INSERT INTO projects(account,project,choice) VALUES($1,$2,'include')",[account,target]);
    await pool.query("INSERT INTO documents(account,id,title,kind,pages) VALUES($1,'paper','Experiment','pdf',$2)",[account,JSON.stringify([body])]);
    const policy={projectAccess:{[source]:[target],[target]:[source]}};
    const gateway=(_pool,_config,authorized,profile)=>async job=>{
      assert.equal(job.provider,'local');assert.deepEqual(profile.cloudDestinations,[]);assert.ok(await authorized(pool));
      const value={project:target,quote:'Beacon experiment'};
      assert.ok(job.accept(value));assert.equal(job.accept({...value,quote:'invented quote'}),false);
      await job.commit(pool,value);return {status:'completed'};
    };
    assert.equal(await suggestDocumentProject(pool,{}, {[account]:policy},gateway),true);
    const list=body=>classifiedEvidence(pool,{account,project:target,...body},policy);
    const {items:[candidate]}=await list({reviewOnly:true});
    assert.equal(candidate.project,source);assert.equal(candidate.suggestedProject,target);
    assert.equal((await list({project_filter:target})).items.length,0);
    const review={account,id:'paper',project:target,revision:candidate.revision,action:'assign',targetProject:target};
    await assert.rejects(reviewDocumentProject(pool,review,{projectAccess:{[target]:[]}}),{code:404});
    await assert.rejects(reviewDocumentProject(pool,{...review,project:source,action:'inherit'},{projectAccess:{[source]:[]}}),{code:404});
    await reviewDocumentProject(pool,review,policy);
    await assert.rejects(reviewDocumentProject(pool,review,policy),{code:409});
    assert.equal((await list({project_filter:target})).items[0].basis,'owner');
    assert.equal((await list({reviewOnly:true})).items.length,0);
    await pool.query("UPDATE documents SET pages=$2,updated=now() WHERE account=$1",[account,JSON.stringify(['Revised text'])]);
    assert.equal((await list({project_filter:target})).items[0].project,target);
  });
