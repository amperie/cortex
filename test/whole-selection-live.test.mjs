import test from 'node:test';
import assert from 'node:assert/strict';

test('production whole-selection chat preserves follow-ups and opens original citations',
  {skip:!process.env.CORTEX_TEST_WHOLE_CHAT,timeout:600000},async()=>{
    const {CORTEX_URL,CORTEX_TOKEN,CORTEX_ACCOUNT:account,CORTEX_PROJECT:project}=process.env;
    const headers={authorization:'Bearer '+CORTEX_TOKEN,'content-type':'application/json'};
    if(process.env.CORTEX_DATABASE)headers['x-cortex-database']=process.env.CORTEX_DATABASE;
    async function api(op,b){
      const r=await fetch(new URL('/api/evidence/'+op,CORTEX_URL),{method:'POST',headers,body:JSON.stringify({account,project,...b})});
      assert.equal(r.ok,true,op+' HTTP '+r.status);return r.json();
    }
    const {selection,count}=await api('select',{query:''});assert.ok(count>12);
    const members=new Set();let cursor='0';
    do{const page=await api('members',{selection,cursor,limit:100});for(const row of page.hits)members.add(row.version);cursor=page.next;}while(cursor);
    assert.equal(members.size,count);
    const last=[...members].at(-1);
    for(const [i,question] of ['Which kinds of evidence are present? Give a concise overview of the full selected set.',
      'Looking back at your overview, which type of source published record '+last+'? Cite that specific record.'].entries()){
      const {id}=await api('ask',{selection,question,inference:'local'});let result;
      do{
        const receipt=await api('result',{selection,id});
        assert.ok(['queued','synthesizing','completed'].includes(receipt.state));
        if(receipt.state==='completed'){result=receipt.result;break;}
        await new Promise(resolve=>setTimeout(resolve,1000));
      }while(true);
      assert.equal(result.model.status,'completed');assert.equal(result.context.evidenceRecords,count);
      assert.equal(result.context.historyTurns,i);assert.ok(result.context.batches>1);
      const citations=new Set(result.claims.flatMap(c=>c.citations));assert.ok(citations.size);
      for(const version of citations){
        assert.ok(members.has(version));
        const {record}=await api('get',{version});assert.equal(String(record.version),version);
      }
      if(i)assert.ok(citations.has(last),'Follow-up must cite the requested record beyond the first batch');
    }
});
