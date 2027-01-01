import {authoredContentTypes} from './note-declaration.mjs';
import {experimentContent} from './experiment-presentation.mjs';

export const documentContent={types:[
  {id:'documentation',label:'Documentation'},{id:'code',label:'Code'},
  {id:'configuration',label:'Configuration'},{id:'asset',label:'Assets'},
  ...authoredContentTypes
]};

// Source owners publish types and native-record presenters. The workspace consumes
// only labels, filter IDs and the resulting facts, samples and references.
export function createContentCatalog(owners,groups=[]){
  const types=new Map(),members=new Map(),presenters=new Map(),defaults=[];
  for(const group of groups)members.set(group.id,[]);
  for(const owner of owners){
    for(const type of owner.types){
      if(types.has(type.id)||members.has(type.id))throw Error('Duplicate content type: '+type.id);
      types.set(type.id,{id:type.id,label:type.label});
      if(type.defaultLabel)defaults.push({id:type.id,label:type.defaultLabel});
      for(const group of type.groups??[]){
        if(!members.has(group))throw Error('Unknown content group: '+group);
        members.get(group).push(type.id);
      }
    }
    for(const [source,present] of Object.entries(owner.presenters??{})){
      if(presenters.has(source))throw Error('Duplicate structured presenter: '+source);
      presenters.set(source,present);
    }
  }
  return {kinds:[...groups.map(g=>({...g,members:members.get(g.id)})),...types.values()],defaultContentTypes:defaults,
    filterKinds:id=>!id?null:members.get(id)??(types.has(id)?[id]:[]),
    presentStructured:(source,payload)=>presenters.get(source)?.(source,payload)??{facts:[],samples:[],totalSamples:0}};
}

export const {kinds,defaultContentTypes,filterKinds,presentStructured}=createContentCatalog([
  {types:[{id:'conversation',label:'Conversations'}]},documentContent,experimentContent,
  {types:[{id:'unclassified',label:'Unclassified'}]}
],[{id:'results',label:'Experiment results'}]);
