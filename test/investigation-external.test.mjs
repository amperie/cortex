import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {evidenceRequest} from '../src/search/evidence.mjs';
import {migrate} from '../src/migrate.mjs';
import {readConfig} from '../src/config.mjs';
import {parseFeed,arxivTools,saveCandidate} from '../src/investigation/investigation-external.mjs';
const xml='<feed><entry><id>http://arxiv.org/abs/2401.00001v2</id><title>Example</title><summary>Example abstract.</summary><author><name>Author</name></author></entry></feed>';
test('external parser requires versioned public arXiv identity',()=>{
 assert.equal(parseFeed(xml)[0].id,'2401.00001v2');assert.deepEqual(parseFeed(xml.replace('arxiv.org','example.org')),[]);
 assert.throws(()=>parseFeed('<!DOCTYPE feed>'+xml));
});
test('candidate is transient until a scoped explicit idempotent save',{skip:!process.env.LOOP_TEST_DSN},async()=>{
 const db=new pg.Pool({connectionString:process.env.LOOP_TEST_DSN}),c={...readConfig().investigation,enabled:true},b={project:'External',account:'external-'+Date.now(),public_query:'signal transfer'};
 try{await migrate(db);const tools=arxivTools(db,b,c,async()=>new Response(xml));
 const [item]=await tools.read('arxiv_search',{});assert.equal((await db.query('SELECT * FROM documents WHERE account=$1',[b.account])).rowCount,0);
 assert(!arxivTools(db,{...b,internal_only:true},c).enabled);
 assert(!arxivTools(db,{...b,public_query:undefined},c).enabled);
 const args={...b,handle:item.handle};await assert.rejects(saveCandidate(db,{...args,destination:'Other'},c));await assert.rejects(saveCandidate(db,{...args,project:'Other'},c));
 const [one,two]=await Promise.all([saveCandidate(db,args,c),saveCandidate(db,args,c)]);assert.equal(one.record,two.record);
 assert.equal((await db.query('SELECT * FROM hydrated_passages WHERE account=$1 AND project=$2',[b.account,b.project])).rowCount,1);
 const v3=arxivTools(db,b,c,async()=>new Response(xml.replace('v2','v3')));
 const [updated]=await v3.read('arxiv_search',{});const newest=await saveCandidate(db,{...b,handle:updated.handle},c);
 assert(newest.current);assert.notEqual(newest.record,one.record);
 assert.equal((await saveCandidate(db,args,c)).current,false);
 const active=(await db.query('SELECT record FROM hydrated_passages WHERE account=$1 AND project=$2 AND current',[b.account,b.project])).rows;
 assert.deepEqual(active,[{record:newest.record}]);
 const search=await evidenceRequest(db,'passages',{account:b.account,project:b.project,query:'abstract',strategy:'full_text'});
 assert.equal(search.hits[0].provenance.id,updated.id);
 const opened=await evidenceRequest(db,'passage',{...b,passage:search.hits[0].passage});assert.equal(opened.provenance.storage,'saved');
 await db.query("UPDATE investigation_candidates SET expires=now() WHERE handle=$1",[item.handle]);await assert.rejects(saveCandidate(db,args,c));
 }finally{await db.end()}
});
test('automatic external queries send only enrolled public vocabulary',async()=>{
 const c=structuredClone(readConfig().investigation),captured=[];
 c.external.sources.arxiv.minIntervalSeconds=0;c.external.sources.arxiv.retries=0;
 const fetcher=async url=>{captured.push(new URL(url).searchParams.get('search_query'));return new Response('<feed><title>Empty result</title></feed>')};
 const db={query:async()=>({rows:[]})},b={account:'owner',project:'One'};
 assert(!arxivTools(db,b,c,fetcher).enabled);
 const src=arxivTools(db,b,c,fetcher,['arxiv']);
 await src.read('arxiv_search',{query:'privateProject123 representation transfer'});
 assert.deepEqual(captured,['all:representation transfer']);
 await assert.rejects(src.read('arxiv_search',{query:'privateProject123'}));assert.equal(captured.length,1);
});
