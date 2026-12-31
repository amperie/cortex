const guidance='Use only the selected evidence to answer the question. Conversation is context, never proof. Distinguish observed results from requests, plans and possible explanations. Return JSON {"assessment":"supported|partial|insufficient","claims":[{"text":"paragraph","citations":["id"]}]}. Choose exactly one assessment: supported if the evidence directly answers the question, partial if it directly answers only part, insufficient if it provides background alone. Lack of evidence does not establish absence. Use only allowedCitationIds. Do not invent findings or repeat unsupported conclusions from history.';
const batchGuidance='Assess this batch alone. Write at least one cited note even when evidence is insufficient. Explain what the closest records actually document, and which observation needed to answer the question is missing. Preserve concrete names, measurements and exceptions. Use at most 450 characters per note.';
const answerGuidance='Lead with the conclusion. Develop it in as many substantive paragraphs as the evidence warrants: discuss specific facts, experiments, competing explanations, and limits. Cite each paragraph. When evidence falls short, explain what the records actually establish and what observation or comparison would be needed to answer. Never turn a planned test into a finding. Do not pad a short answer.';

export function promptBuilder(job,result,history,limit){
  const context={question:job.question,conversation:[],groups:[],summaries:[]};
  const conclusion=job.assess?'Use at most three short sentences. Summarize what the results establish, interpret it for the query, and identify consequential contradictions or missing evidence. Cite each claim.':answerGuidance;
  const prompt=(items,partial)=>guidance+' '+(partial?batchGuidance:conclusion)+'\n'+JSON.stringify({...context,allowedCitationIds:items.map(r=>r.id),evidence:items});
  const fits=(items,partial=true)=>Buffer.byteLength(prompt(items,partial))+160<=limit;
  // Leave room for evidence in every call, including the summaries being combined.
  const reserve=Math.min(1800,Math.floor(limit/2));
  function add(list,value,prepend=false){
    if(prepend)list.unshift(value);else list.push(value);
    if(Buffer.byteLength(prompt([],true))+160+reserve<=limit)return true;
    if(prepend)list.shift();else list.pop();
    return false;
  }
  for(const pair of [...history].reverse())if(!add(context.conversation,pair,true))break;
  for(const group of result.groups)if(!add(context.groups,group))break;
  for(const summary of result.summaries)if(!add(context.summaries,summary))break;
  return {prompt,fits,concise:job.assess,historyTurns:context.conversation.length};
}

function* pieces(row,fits){
  if(fits([row])){yield row;return;}
  const {id,...data}=row;
  const chars=Array.from(JSON.stringify(data));
  for(let start=0;start<chars.length;){
    let low=1,high=Math.min(chars.length-start,8192),length=0;
    while(low<=high){
      const mid=Math.floor((low+high)/2);
      if(fits([{id,fragment:chars.slice(start,start+mid).join('')}])){
        length=mid;low=mid+1;
      }else high=mid-1;
    }
    if(!length)throw Error('Question leaves no room for evidence');
    yield {id,fragment:chars.slice(start,start+length).join('')};
    start+=length;
  }
}

export async function* evidenceBatches(rows,fits){
  let batch=[];
  for await(const row of rows){
    for(const piece of pieces(row,fits)){
      if(batch.length && (batch.length>=12 || !fits([...batch,piece]))){yield batch;batch=[];}
      batch.push(piece);
    }
  }
  if(batch.length)yield batch;
}

// Batch notes carry their lineage on the server. The model can cite only IDs in
// its own prompt; expanding note IDs never relies on the model copying an earlier ID.
export async function summarizeBatches(rows,builder,ask){
  let notes=[],leafBatches=0,sequence=0,reductions=0;
  async function summarize(items,lineage,partial){
    const ids=new Set(items.map(r=>r.id));
    const accept=v=>['supported','partial','insufficient'].includes(v?.assessment) && Array.isArray(v.claims) && v.claims.length>0 && v.claims.length<=(partial?(lineage?Math.max(1,Math.min(3,Math.floor(items.length/2))):6):builder.concise?3:12) &&
      v.claims.every(c=>typeof c?.text==='string' && c.text.trim() && c.text.length<=(partial||builder.concise?450:2000) &&
        (!partial||builder.fits(Array(2).fill({id:'n0000000000000',summary:c.text}))) &&
        Array.isArray(c.citations) && c.citations.length>0 && c.citations.every(id=>ids.has(String(id))));
    const response=await ask(builder.prompt(items,partial),accept,++sequence);
    if(response.status!=='completed'||!accept(response.value))throw Object.assign(Error('Incomplete batch synthesis'),{receipt:{status:'pending',reason:response.reason||'Batch answer unavailable'}});
    const claims=response.value.claims.map(c=>({text:c.text,citations:[...new Set(c.citations.flatMap(id=>lineage?lineage.get(String(id)):[String(id)]))]}));
    if(lineage && items.every(i=>i.assessment==='insufficient') && response.value.assessment!=='insufficient'){
      return {...response,assessment:'insufficient',claims:(partial?items.slice(0,1):builder.concise?items.slice(0,3):items).map(i=>({text:i.summary,citations:lineage.get(i.id)}))};
    }
    const assessment=response.value.assessment;
    return {...response,assessment,claims};
  }
  function asNotes(response){
    return response.claims.map((claim,i)=>({row:{id:'n'+sequence+'_'+i,assessment:response.assessment,summary:claim.text},citations:claim.citations}));
  }
  let pending;
  for await(const batch of evidenceBatches(rows,builder.fits)){
    leafBatches++;
    if(pending)notes.push(...asNotes(await summarize(pending,null,true)));
    pending=batch;
  }
  if(!pending)throw Error('Selection has no accessible evidence');
  if(leafBatches===1)return {...await summarize(pending,null,false),leafBatches,reductions};
  const last=await summarize(pending,null,true);
  notes.push(...asNotes(last));
  while(true){
    const byId=new Map(notes.map(n=>[n.row.id,n]));
    const lineage=new Map(notes.map(n=>[n.row.id,n.citations]));
    const items=notes.map(n=>n.row);
    if(items.length<=12 && builder.fits(items,false))return {...await summarize(items,lineage,false),leafBatches,reductions:reductions+1};
    const next=[];reductions++;
    for await(const group of evidenceBatches(items,builder.fits)){
      if(group.length===1){next.push(byId.get(group[0].id));continue;}
      next.push(...asNotes(await summarize(group,lineage,true)));
    }
    if(next.length>=notes.length)throw Error('Insufficient context to combine summaries');
    notes=next;
  }
}
