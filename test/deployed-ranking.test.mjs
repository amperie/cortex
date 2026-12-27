import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';

test('deployed MCP ranking agrees with exhaustive cosine, lexical and live-bank ranks',{
  skip:process.env.CORTEX_DEPLOY_RANK_TEST!=='1',timeout:180000
},async t=>{
  const env=process.env,scope=[env.CORTEX_ACCOUNT,env.CORTEX_PROJECT];
  const db=new pg.Client({connectionString:env.DATABASE_URL,options:'-c default_transaction_read_only=on'});
  await db.connect();t.after(()=>db.end());
  const client=new Client({name:'deployment-verification',version:'1'});
  await client.connect(new StdioClientTransport({command:process.execPath,args:['src/evidence-mcp.mjs'],env:{
    CORTEX_URL:env.CORTEX_URL,CORTEX_TOKEN:env.CORTEX_TOKEN,CORTEX_ACCOUNT:scope[0],CORTEX_PROJECT:scope[1]}}));
  t.after(()=>client.close());
  const call=async(name,args)=>{
    const r=await client.callTool({name,arguments:args});assert.ok(!r.isError);return JSON.parse(r.content[0].text);
  };
  async function post(url,body){
    const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
    assert.ok(r.ok);return r.json();
  }
  const queries=['baseline','independent replication','held-out dataset split','donor overlap','shuffle control',
    'adjacent metric','failed experiment','original evaluation protocol','corrected result','reproduce experiment'];
  const totals={fullText:0,semantic:0,hindsight:0},searchTimes=[],openTimes=[];
  let verified=0;
  for(const q of queries){
    const start=performance.now(),r=await call('memory_search_passages',{query:q});searchTimes.push(performance.now()-start);
    const [v,recall]=await Promise.all([
      post(env.CORTEX_EMBED_URL,{text:q}),
      post(new URL('/v1/default/banks/cortex-nuresa-w11/memories/recall',env.HINDSIGHT_URL),{query:q,budget:'mid',max_tokens:3000})
    ]);
    const ids=[...new Set(recall.results.map(x=>x.document_id).filter(x=>typeof x==='string' && x.length===64))].slice(0,100);
    const eligible='p.account=$1 AND p.project=$2 AND p.current';
    const lex=await db.query(`select passage::text as id from hydrated_passages p where ${eligible}
      and words @@ plainto_tsquery('simple',$3) order by ts_rank(words,plainto_tsquery('simple',$3)) desc,id limit 40`,[...scope,q]);
    const sem=await db.query(`with distances as materialized (select p.passage,e.embedding <=> $3::vector as distance
      from hydrated_passages p join passage_embeddings e using(passage) where ${eligible} and e.model=$4)
      select passage::text as id from distances order by distance,passage limit 40`,[...scope,JSON.stringify(v.values),v.model]);
    const bank=await db.query(`select id from (select p.passage::text as id,rank.ord,count(*) over(partition by p.record,p.part) as spans
      from unnest($3::text[]) with ordinality rank(doc,ord) join hindsight_message_sources s on s.document_id=rank.doc
      join hydrated_passages p on (p.account,p.record,p.part)=(s.account,s.id,s.turn) where ${eligible} and p.kind='chat') hits
      where spans=1 order by ord`,[...scope,ids]);
    const scores=new Map();
    for(const [name,channel] of Object.entries({fullText:lex,semantic:sem,hindsight:bank})){
      assert.equal(r.channels[name],channel.rowCount);
      channel.rows.forEach(({id},i)=>scores.set(id,(scores.get(id)??0)+1/(61+i)));
    }
    const expected=[...scores].sort((a,b)=>b[1]-a[1]).slice(0,20).map(([id])=>id);
    assert.ok(expected.length);assert.deepEqual(r.hits.map(h=>h.passage),expected,q);
    for(const hit of r.hits){
      const started=performance.now(),p=await call('memory_get_passage',{passage:hit.passage});openTimes.push(performance.now()-started);
      const {rows}=await db.query(`select substr(t.body,$5+1,$6) as body from turns t join chats c using(account,id)
        left join projects pr on (pr.account,pr.project)=(c.account,c.project) where t.account=$1 and c.project=$2 and t.id=$3 and t.turn=$4
        and not c.erased and coalesce(c.choice,'')<>'skip' and coalesce(pr.choice,'')<>'skip' and (c.choice='include' or pr.choice='include')`,
        [...scope,p.record,p.part,p.first_char,p.char_count]);
      assert.ok(p.current && rows.length===1 && p.excerpt===rows[0].body && hit.excerpt===p.excerpt,'Source span mismatch');
      verified++;for(const name of hit.matched)totals[name]++;
    }
  }
  const stats=a=>{a.sort((x,y)=>x-y);return [0.5,0.95].map(p=>Math.round(a[Math.ceil(p*a.length)-1]*10)/10);};
  t.diagnostic(JSON.stringify({queries:queries.length,verified,totals,searchMedianP95ms:stats(searchTimes),openMedianP95ms:stats(openTimes)}));
});
