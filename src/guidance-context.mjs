const patterns={
  deployment:/\b(deploy(?:s|ed|ing|ments?)?|systemd|systemctl|rollouts?|roll out|install(?:ation)? scripts?|service lifecycle|docker images?)\b/i,
  ui:/\b(ui|dashboard|browser|interface design|web client|web app|screens?|workbench|explorer)\b/i,
  extensions:/\b(plugins?|plug-ins?|adapters?|extensions?|independently maintained modules)\b/i,
  workflow:/\b(workflows?|common stages|same stages|shared (navigation|layout)|different (outputs|measurements|artifacts))\b/i,
  evidence:/\b(evidence|diagnostics|raw json|logs)\b/i,
  parity:/\b(parity|legacy|existing icons)\b/i
};
export const traitDescriptions={
  deployment:'Delivering a release to a target machine, installing the application, or managing the lifecycle of its services.',
  ui:'A person interacts with screens or visual views.',
  extensions:'Several independently owned or replaceable components contribute their own domain data or behavior. They may be called modules, providers or instruments.',
  workflow:'Users follow a common task, lifecycle, review sequence or navigation across those contributions.',
  evidence:'The task specifically asks to inspect detailed evidence, diagnostic output, logs or raw records.',
  parity:'The task explicitly asks to preserve behavior or appearance from a previous implementation.'
};
export function observedTraits(brief){
  const text=[brief.project_brief,brief.task,...brief.constraints??[]].join('\n');
  const traits=new Set(Object.entries(patterns).filter(([,pattern])=>pattern.test(text)).map(([name])=>name));
  if(/\b(each|every|independent(?:ly)?|different)\b[^.!?\n]{0,60}\b(module|provider|component)s?\b[^.!?\n]{0,65}\b(own|suppl\w+|report\w+|contribut\w+)\b/i.test(text))traits.add('extensions');
  if(/\b(all|common|same|shared)\b[^.!?\n]{0,65}\b(sequence|lifecycle|stages|review process)\b/i.test(text))traits.add('workflow');
  for(const t of excludedTraits(brief))traits.delete(t);
  return traits;
}
export function excludedTraits(brief){
  const constraints=(brief.constraints??[]).join('\n'),excluded=[];
  const negativeUI=/\b(headless|no (ui|user interface)|without (a |any )?(ui|dashboard))\b/i;
  const negativeExtensions=/\b(no (plugins?|adapters?|extensions?)|fixed[- ]purpose|single[- ]purpose)\b/i;
  for(const [trait,negative] of [['ui',negativeUI],['extensions',negativeExtensions]]){
    if(negative.test(constraints)||negative.test(brief.task)||
      (negative.test(brief.project_brief)&&!patterns[trait].test(brief.task)))excluded.push(trait);
  }
  return excluded;
}
export async function retrieveContext(pool,account,project,brief,library={}){
  const projects=[...new Set([project,...library.projects?.[project]?.readProjects??[]])];
  const tokens=[...new Set((brief.task+' '+brief.project_brief).toLowerCase().match(/[a-z0-9_]{4,}/g)??[])]
    .filter(t=>!['that','with','from','this','what','should','have','which','will','into','their','where','about','would'].includes(t)).slice(0,64);
  const refs=brief.references??[];
  const db=await pool.connect();
  try{
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const items=[],watermarks=[];
    for(const scope of projects){
      await db.query("SELECT set_config('cortex.account',$1,true),set_config('cortex.project',$2,true)",[account,scope]);
      const coverage=await db.query('SELECT source,cutoff,records FROM source_coverage WHERE account=$1 AND project=$2 ORDER BY source',[account,scope]);
      watermarks.push({project:scope,reported:coverage.rows});
      const {rows}=await db.query(`WITH q AS (SELECT to_tsquery('simple',$3) terms)
        SELECT passage::text AS id,record,project,part,excerpt FROM hydrated_passages,q
        WHERE account=$1 AND project=$2 AND current AND
          (record=ANY($4::text[]) OR passage::text=ANY($4::text[]) OR words @@ terms)
        ORDER BY (record=ANY($4::text[]) OR passage::text=ANY($4::text[])) DESC,
          ts_rank(words,terms) DESC,passage LIMIT 5`,[account,scope,tokens.join(' | '),refs.map(r=>r.locator)]);
      items.push(...rows.filter(row=>!refs.some(r=>(r.locator===row.id||r.locator===row.record)&&r.revision&&r.revision!==row.id)));
    }
    await db.query('COMMIT');
    return {items,projects,watermarks,unresolved:refs.filter(r=>!items.some(i=>(i.id===r.locator||i.record===r.locator)&&(!r.revision||r.revision===i.id)))};
  }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
}

// Resolve saved source dependencies even when the cited passage ranks below today's search hits.
export async function visibleDependencies(pool,account,projects,rows){
  const ids=[...new Set(rows.flatMap(r=>r.sources).filter(s=>/^passage:\d+$/.test(s)).map(s=>s.slice(8)))];
  if(!ids.length)return new Set();
  const db=await pool.connect(),visible=new Set();
  try{
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    for(const project of projects){
      await db.query("SELECT set_config('cortex.account',$1,true),set_config('cortex.project',$2,true)",[account,project]);
      const found=await db.query('SELECT passage::text AS id FROM hydrated_passages WHERE account=$1 AND project=$2 AND current AND passage=ANY($3::bigint[])',[account,project,ids]);
      for(const row of found.rows)visible.add('passage:'+row.id);
    }
    await db.query('COMMIT');return visible;
  }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
}
