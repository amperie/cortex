import fs from 'node:fs';
const root=new URL('./',import.meta.url);
const read=f=>JSON.parse(fs.readFileSync(new URL(f,root)));
const cases=read('cases.json'),titles=read('cited-titles.json');
const md=s=>String(s??'').replaceAll('|','\\|').replace(/\s+/g,' ').trim();
const title=h=>h?.title||titles[h?.record]||h?.record||'No match';
const providers=['ordinary','local','openai','anthropic'];
const key=h=>JSON.stringify([h.project,h.kind,h.record]);
const median=a=>{const n=[...a].sort((x,y)=>x-y);return n.length%2?n[Math.floor(n.length/2)]:(n[n.length/2-1]+n[n.length/2])/2};
const scores=[];
for(const [dir,label] of [['largest','Largest saved ingest'],['final','Historical holdout']]){
 const logs=Object.fromEntries(providers.map(p=>[p,read(dir+'/'+p+'.json')]));
 const stats=Object.fromEntries(providers.map(p=>[p,{calls:0,returned:0,ideas:0,verified:0,newTop3:0,newTop20:0,latencies:[],records:new Set()}]));
 for(const [i,c] of cases.entries()){
  let out='# '+label+' · '+c.project+' · '+c.label+'\n\n';
  for(let l=0;l<c.levels.length;l++){
   const tag=(i+1)+'.'+(l+1),r=logs.ordinary.find(x=>x.tag===tag);if(!r)throw Error(dir+' '+tag);
   const hits=r.response.hits??[],unique=[...new Map(hits.map(h=>[key(h),key(h)])).keys()];
   out+='## Context '+(l+1)+'\n\n'+r.args.task+'\n\n';
   for(const p of providers){
    const a=logs[p].find(x=>x.tag===tag);if(!a)throw Error('Missing '+p+' '+tag);
    const v=a.response,st=stats[p];st.calls++;st.latencies.push(a.ms);
    out+='### '+p+'\n\n';
    if(p==='ordinary'){
      if(hits.length)st.returned++;
      out+=(hits.length?hits.length+' passages. First three in returned order.':'No passages returned.')+'\n\n';
      hits.slice(0,3).forEach((h,j)=>{out+=(j+1)+'. **'+md(title(h))+'** · '+h.passage+' · '+md(h.matched?.join(', '))+'\n\n    '+md(h.excerpt)+'\n\n'});continue;
    }
    const ideas=v.connections??[];if(ideas.length)st.returned++;
    out+='Search angles: '+Object.entries(v.queries??{}).map(([k,x])=>k+' — '+md(x)).join(' · ')+'. The literal brief also enters retrieval.\n\n';
    if(!ideas.length)out+='**No published connection.** '+md(v.error||v.reason)+'\n\n';
    for(const [j,item] of ideas.entries()){
      const ref=item.citation,refKey=key(ref);st.ideas++;st.records.add(refKey);
      const unseen=!hits.slice(0,3).some(h=>key(h)===refKey),outside=!unique.includes(refKey);
      st.newTop3+=Number(unseen);st.newTop20+=Number(outside);
      const opened=logs[p].find(x=>x.tag===tag+'-verify'&&(ref.version?x.args.version===ref.version:x.args.passage===ref.passage)&&x.args.source_project===ref.project&&!x.response.error);if(opened)st.verified++;
      out+='**'+(j+1)+'. '+md(title(ref))+'** · '+md(ref.project)+' · '+(ref.version?'version '+ref.version:'passage '+ref.passage)+' · '+(outside?'outside ordinary results':unseen?'outside first three ordinary records':'also in first three ordinary records')+'\n\n';
      for(const [k,text] of [['Observation',item.observation],['Transfer',item.transfer],['Limit',item.limit],['Action',item.action],['Cited excerpt',ref.quote],['Review',item.review]])out+='- **'+k+'** — '+md(text)+'\n';
      out+='\n';
    }
   }
  }
  out+='Full requests, responses, candidate IDs, source reopens and timings: '+providers.map(p=>'['+p+'](../'+dir+'/'+p+'.json)').join(' · ')+'\n';
  fs.writeFileSync(new URL('reports/'+dir+'-'+(i+1)+'.md',root),out);
 }
 for(const [p,s] of Object.entries(stats))scores.push({corpus:label,provider:p,calls:s.calls,answered:s.returned,connections:s.ideas,reopened:s.verified,distinctSources:s.records.size,beyondTop3:s.newTop3,beyondReturned:s.newTop20,medianSeconds:Math.round(median(s.latencies)/100)/10});
}
fs.writeFileSync(new URL('reports/scorecard.json',root),JSON.stringify(scores,null,2));
console.table(scores);
