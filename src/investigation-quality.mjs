const string={type:'string'};
const object=properties=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
const checkSchema=object({index:{type:'integer'},unsupportedPremise:string,basis:string,sources:{type:'array',items:string}});
const auditSchema=object({checks:{type:'array',items:checkSchema},answersQuestion:{type:'boolean'},reason:string});
const nonempty=value=>typeof value==='string'&&Boolean(value.trim());

export async function checkReasoning({question,claims,sources,experiment,infer,instruction='Audit each claim against its sources and the question.'}){
  const prompt=instruction+'\n'+JSON.stringify({question,claims,sources,experiment});
  function valid(result){
    if(typeof result?.answersQuestion!=='boolean'||!nonempty(result.reason))return false;
    if(!Array.isArray(result.checks)||result.checks.length!==claims.length)return false;
    return claims.every((claim,index)=>{
      const check=result.checks.find(item=>item?.index===index);
      if(!check||!nonempty(check.basis)||typeof check.unsupportedPremise!=='string')return false;
      if(check.unsupportedPremise&&!claim.text.includes(check.unsupportedPremise))return false;
      if(!Array.isArray(check.sources)||!check.sources.every(id=>Object.hasOwn(sources,id)&&claim.sources.includes(id)))return false;
      return claim.kind!=='observation'||!!check.unsupportedPremise||check.sources.length>0;
    });
  }
  const result=await infer(auditSchema,prompt,valid);
  if(!valid(result))return {passed:false,reason:'The reasoning audit could not be verified.',checks:[]};
  const checks=result.checks.map(k=>({...k,supported:!k.unsupportedPremise,claim:claims[k.index].text}));
  const rejected=checks.find(k=>!k.supported);
  const reason=rejected?'Unsupported premise: '+rejected.unsupportedPremise+' — '+rejected.basis:result.reason;
  return {passed:result.answersQuestion&&!rejected,answersQuestion:result.answersQuestion,reason,checks};
}
