import {skipReason, knowledgeGroup} from './research.mjs';

export function artifactFormat(name) {
  if(/\.(md|markdown|mdown|mkd)$/i.test(name))return 'markdown';
  if(/\.(json|ya?ml|toml)$/i.test(name))return 'metadata';
}
const category=/^(?:#{1,6}\s*)?(findings?|results?|methods?|protocol|decisions?|conclusions?|limitations?|hypothesis|observations?|metrics?|parameters?)\s*:?$/i;
const metadataKey=/^(?:run_id|dataset|metric|accuracy|experiment|method|result|decision|seed|sample_size)$/i;
const noise=/\b(?:troubleshoot\w*|git (?:status|rebase|merge)|stack trace|debugging)\b/i;
export function extractArtifact(bytes,format) {
  const text=bytes.toString('utf8'), points=[];
  if(format==='metadata' && /^[\s]*[\[{]/.test(text)){
    let parsed;
    try{parsed=JSON.parse(text);}catch{return points;}
    const stack=[{value:parsed,path:'',group:null}];
    while(stack.length){
      const {value,path,group}=stack.pop();
      if(value && typeof value==='object'){
        for(const [key,v] of Object.entries(value)){
          if(noise.test(key)||/^(?:debug|log|trace|messages?)$/i.test(key))continue;
          stack.push({value:v,path:path+'/'+key.replaceAll('~','~0').replaceAll('/','~1'),
            group:metadataKey.test(key)||/^(?:metrics|params|parameters|findings)$/i.test(key)?'Metadata':group});
        }
      }else if(value!==null && !noise.test(String(value)) && !skipReason(String(value))){
        const label=group||knowledgeGroup(String(value));
        if(label)points.push({group:label,locator:path,text:JSON.stringify(value)});
      }
    }
    return points;
  }
  let section='', fence='';
  const lines=text.split(/\r?\n/);
  for(const [i,line] of lines.entries()){
    const value=line.trim();
    const marker=value.match(/^(`{3,}|~{3,})/);
    if(marker){if(!fence)fence=marker[1];else if(marker[1].startsWith(fence))fence='';continue;}
    if(fence || !value)continue;
    if(/^#{1,6}\s/.test(value)){section=value.match(category)?.[1]||'';continue;}
    if(skipReason(value)||noise.test(value)||/^(?:thanks\b|okay\b|let me\b|can you\b|please\b)/i.test(value))continue;
    const group=knowledgeGroup(value) || (format==='metadata' && /^\s*["']?(?:run_id|dataset|metric|accuracy|experiment|method|result|decision|seed|sample_size)["']?\s*[:=]/i.test(value)?'Metadata':null)
      || (section && value.length>=16 && !/\?|^(?:thanks|okay|let me|can you|please)\b/i.test(value)?section:null);
    if(group)points.push({group,line:i+1,text:line});
  }
  return points;
}
