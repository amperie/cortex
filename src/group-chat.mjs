import {knowledgeGroup,skipReason} from './research.mjs';

// Offsets use JavaScript string indices so slicing the original turn is lossless.
export function groupChat(turns){
  const groups=[];
  let group;
  for(const {turn,role,body} of turns){
    if(!body?.trim() || skipReason(body))continue;
    const parts=body.length>4000?body.split(/(?=^#{1,3} .+)/m):[body];
    let offset=0;
    for(const [index,part] of parts.entries()){
      const start=offset;offset+=part.length;
      if(!part.trim())continue;
      if(!group || index || (role==='user' && group.answered)){
        group={citations:[],answered:false};groups.push(group);
      }
      group.citations.push({turn,start,end:offset});
      if(role==='assistant')group.answered=true;
      const category=knowledgeGroup(part);
      if(category && !group.category)group.category=category;
      if(!group.label || role==='assistant' && !group.responseLabel){
        group.label=part.trim().split(/\n|(?<=[.!?])\s/)[0].slice(0,180);
        group.responseLabel=role==='assistant';
      }
    }
  }
  return groups.filter(g=>g.answered||g.category).map(({label,category,citations})=>({label,category:category||'Discussion',citations}));
}
