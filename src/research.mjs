import {groupChat} from './group-chat.mjs';
const subjects = [
  ["Findings", /\b(?:replicat(?:ed|ion)|observed|outperform\w*|found that|showed that|failed to generalize|no significant|accuracy|transfer rate|confidence interval|effect size)\b/i],
  ["Methods", /\b(?:control group|baseline|disjoint|held[- ]out|evaluation split|randomi[sz]\w*|sample size|measure[ds]?|protocol|ablation|unseen donors?)\b/i],
  ["Concepts", /\b(?:hypothes\w*|concept|mechanism|representation|theory|defined as|refers to|predicts? that|adjacent[- ]layer|knowledge graph)\b/i],
  ["Decisions", /\b(?:we (?:decided|chose|will use)|decision was|agreed to|we should use|trade-?off)\b/i],
];
const scientific=/\b(?:experiment|dataset|replication|donors?|research|metric|samples?|evaluation|activation|training run|run provenance|scientific)\b/i;
const gitOps=/\b(?:merge conflict|rebase conflict|resolve conflicts?|git (?:merge|rebase|cherry-pick|status|checkout|push|pull)|unmerged paths|non-fast-forward)\b/i;
const uiOps=/\b(?:UI|frontend|button|dialog|stylesheet|CSS|React|browser|DOM)\b/i;
const debug=/\b(?:debug\w*|bug|glitch|stack trace|exception|error|fails? to render|not (?:rendering|working|clickable)|broken|misaligned|fix(?:ed|ing)?)\b/i;

export function skipReason(body) {
  // Mixed research and troubleshooting stays intact so retained citations remain exact.
  if(scientific.test(body)||subjects.some(([,pattern])=>pattern.test(body)))return null;
  if(gitOps.test(body))return "Git troubleshooting";
  if(uiOps.test(body)&&debug.test(body))return "UI troubleshooting";
  return null;
}
export function knowledgeGroup(text){return subjects.find(([,pattern])=>pattern.test(text))?.[0];}
export function digest(turns) {
  const groups=new Map(subjects.map(([name])=>[name,[]]));
  const seen=new Set();
  for(const [index,t] of turns.entries()){
    if(skipReason(t.body))continue;
    const prose=t.body.replace(/```[\s\S]*?(?:```|$)/g," ");
    for(const part of prose.split(/(?<=[.!?])\s+|\n+/)){
      const text=part.trim().replace(/^[-*#>]+\s*/,"");
      if(text.length<16||seen.has(text))continue;
      const group=knowledgeGroup(text);
      if(!group)continue;
      seen.add(text);
      const score=(t.role==="assistant"?2:0)+(/\d/.test(text)?2:0)+(scientific.test(text)?1:0);
      groups.get(group).push({group,turn:t.turn,text:text.length>420?text.slice(0,419)+"…":text,score,index});
    }
  }
  return [...groups.values()].flatMap(points=>{
    const picked=new Set();
    return points.sort((a,b)=>b.score-a.score||b.index-a.index).filter(p=>!picked.has(p.turn)&&picked.add(p.turn)).slice(0,2).map(({group,turn,text})=>({group,turn,text}));
  });
}
export async function refreshDigest(db,account,id,model=false){
  const {rows}=await db.query("SELECT turn,role,body FROM turns WHERE account=$1 AND id=$2 ORDER BY position NULLS LAST,source_time NULLS LAST,turn",[account,id]);
  await db.query("INSERT INTO chat_research_digests(account,id,points,knowledge_groups) VALUES($1,$2,$3::jsonb,$4::jsonb) ON CONFLICT(account,id) DO UPDATE SET points=excluded.points,knowledge_groups=CASE WHEN $5 THEN chat_research_digests.knowledge_groups ELSE excluded.knowledge_groups END,grouping_key=CASE WHEN $5 THEN chat_research_digests.grouping_key END",[account,id,JSON.stringify(digest(rows)),model?null:JSON.stringify(groupChat(rows)),model]);
}
