import {watch} from 'node:fs';

// A missed notification, deleted root or unsupported watcher heals on the next full scan.
export function scanChanges(){
  const entries=new Map();
  return {
    due(key,roots){
      let entry=entries.get(key);
      const now=Date.now();
      if(entry&&now-entry.created>=300000){this.remove(key);entry=null}
      if(!entry){
        entry={dirty:true,created:now,watchers:[]};
        entries.set(key,entry);
        for(const {path,recursive,accept} of roots){
          try{
            const watcher=watch(path,{recursive,persistent:false},(event,file)=>{
              if(!file||!accept||accept(event,file))entry.dirty=true;
            });
            watcher.on('error',()=>{if(entries.get(key)===entry)this.remove(key)});
            entry.watchers.push(watcher);
          }catch{/* Polling also supports roots that appear later. */}
        }
      }
      if(!entry.dirty&&entry.watchers.length)return false;
      entry.dirty=false;
      return true;
    },
    remove(key){
      for(const w of entries.get(key)?.watchers||[])w.close();
      entries.delete(key);
    },
    retain(keys){for(const key of entries.keys())if(!keys.has(key))this.remove(key)}
  };
}
