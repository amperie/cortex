import {btn,check,dialog,el,field,form,h,label,link,note,row,select,stack} from './ui.js'
export async function agent(v,device){
 const box=stack(note('Reading agent settings…'))
 const d=dialog('Workstation agent',box)
 try{
  const data=await v.request('agent-settings')
  const agents=data.agents.filter(a=>a.accounts.includes(v.account))
  const a=agents.find(a=>a.settings.device===device)||agents[0]
  box.replaceChildren()
  if(data.canEnroll){
   const name=field({required:true,pattern:'[a-z][a-z0-9-]{0,62}',placeholder:'Device name'})
   box.append(form('Enroll workstation',async()=>{
    try{await v.request('agent-settings',{action:'enroll',device:name.value,account:v.account});agent(v,name.value)}
    catch(e){box.append(note(e.message))}
   },name))
  }
  if(!a){box.append(note('No agent enrolled for this workspace.'));return}
  const s={...a.settings},out=note('')
  const download=link('Download configured ZIP','/api/agent-package?device='+encodeURIComponent(s.device))
  const fields=[label('Workspace',select(a.accounts,s.account,val=>s.account=val))]
  for(const [key,title] of Object.entries({url:'Server URL',pollSeconds:'Seconds between scans',codexHome:'Codex home',inboxRoot:'Folder inbox',checkpoint:'Checkpoint file'})){
   const input=field({type:key==='pollSeconds'?'number':key==='url'?'url':'text',value:s[key],oninput:e=>s[key]=key==='pollSeconds'?Number(e.target.value):e.target.value})
   fields.push(label(title,input))
  }
  for(const [key,title] of Object.entries({enabled:'Enable agent',pickerEnabled:'Publish chat library',foldersEnabled:'Watch configured folders',startAtLogin:'Start at login'}))fields.push(check(title,s[key],val=>s[key]=val))
  const settings=form('Save settings',async()=>{
   try{
    const updated=await v.request('agent-settings',{...s,revision:a.revision})
    a.revision=updated.revision;download.hidden=false;out.textContent='Saved. Download the updated package.'
   }catch(e){out.textContent=e.message}
  },...fields)
  settings.className='stack'
  settings.oninput=()=>{download.hidden=true;out.textContent='Save changes before downloading.'}
  box.append(label('Workstation',select(agents.map(a=>a.settings.device),s.device,val=>agent(v,val))),settings,out,
   row(download,btn('Scan saved settings now',async()=>{
    try{await v.request('agent-settings',{action:'upload-now',device:s.device});out.textContent='Requested. Offline agents scan when they reconnect.'}
    catch(e){out.textContent=e.message}
   })),el('details',{},el('summary',{},'Install and manage the agent'),
    el('p',{},'Install Node.js 22.15 or newer and extract the ZIP into a permanent folder. Run the command there.'),
    h('Windows · PowerShell',3),el('code',{},'.\\windows-agent.ps1 install'),
    h('macOS · Terminal',3),el('code',{},'sh mac-agent.sh install'),
    note('Install starts the agent. Substitute status, start, stop or uninstall. Reinstall after changing paths or login settings.')))
 }catch(e){if(d.open)box.replaceChildren(note(e.message))}
}
