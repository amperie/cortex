// Only a source protocol can define the required controls and success criterion.
export function checkReplication(protocol,original,candidate){
  const checks=[];
  const add=(name,status,evidence)=>checks.push({name,status,evidence});
  if(!protocol || !original || !candidate)return {status:'unresolved',checks:[{name:'locate protocol and both runs',status:'unresolved'}]};
  const ids=[original.version,candidate.version];
  add('distinct executions',!original.execution||!candidate.execution?'unresolved':
    original.execution===candidate.execution?'contradicted':'supported',ids);
  for(const key of ['metric','unit','split','dataset']){
    const values=[protocol[key],original[key],candidate[key]];
    add('matching '+key,values.some(x=>typeof x!=='string'||!x)?'unresolved':
      new Set(values).size===1?'supported':'contradicted',[protocol.version,...ids]);
  }
  for(const key of ['donors','questions']){
    const a=original[key],b=candidate[key];
    const valid=xs=>Array.isArray(xs)&&xs.length>0&&xs.every(x=>typeof x==='string'&&x.length);
    const observed=valid(a)?new Set(a):null;
    add('disjoint '+key,!observed||!valid(b)?'unresolved':b.some(x=>observed.has(x))?'contradicted':'supported',ids);
  }
  const {minimum}=protocol;
  add('protocol success threshold',!Number.isFinite(minimum)||!Number.isFinite(candidate.value)?'unresolved':
    candidate.value>=minimum?'supported':'contradicted',[protocol.version,candidate.version]);
  const status=checks.some(c=>c.status==='contradicted')?'contradicted':checks.every(c=>c.status==='supported')?'supported':'unresolved';
  return {status,checks};
}
