(() => {
  const get = id => document.getElementById(id);
  const status = get("graphStatus"), account = get("knowledgeAccount"), tools = get("graphTools");
  let data, scope, selected, previous, labels;
  function action(button, work) {
    button.onclick = async () => {
      button.disabled = true;
      try { await work(); } catch (error) { status.textContent = error.message; }
      finally { button.disabled = false; }
    };
  }
  function btn(text,work) { const b=el("button",text); action(b,work); return b; }
  function clearEditor() {
    previous=null; get("linkFrom").value=""; get("linkTo").value="";
  }
  function render() {
    const q=get("nodeSearch").value.toLowerCase();
    const matches=Object.entries(data.nodes).filter(([id,label])=>(label+" "+id).toLowerCase().includes(q));
    get("nodeResults").replaceChildren(...matches.slice(0,40).map(([id,label])=>btn(label,()=>{selected=id;render();})));
    if(matches.length>40) get("nodeResults").append(el("small","Showing 40 matches. Refine your search to see others."));
    const panel=get("neighbors"); panel.replaceChildren();
    if(!Object.hasOwn(data.nodes,selected)) return;
    panel.append(el("h3",data.nodes[selected]));
    const file=data.files?.[selected];
    if(file) {
      panel.append(el("small",file.status==="stored"?file.size+" bytes · SHA-256 "+file.sha256:"Original "+file.status));
      if(file.status==="stored") panel.append(btn("Open original file",()=>openOriginal(data.nodes[selected],{account:scope,...(file.documentId?{documentId:file.documentId}:{fileKey:file.key})})));
    }
    if(selected.startsWith("doc:")) {
      const id=selected.slice(4), reader=el("div");
      const read=async(page)=>{
        const doc=await api("passage",{account:scope,id,page});
        reader.replaceChildren(el("small","Page "+page+" of "+doc.count),el("p",doc.body));
        if(doc.source)reader.prepend(el('small',[doc.source.origin,doc.source.folder+'/'+doc.source.path,doc.source.present?'':'Last known location'].filter(Boolean).join(' · ')));
        for(const entry of doc.source?.metadata||[]){
          const details=el('details');details.append(el('summary',entry.path),el('pre',entry.body));reader.append(details);
        }
        if(page>1) reader.append(btn("Previous page",()=>read(page-1)));
        if(page<doc.count) reader.append(btn("Next page",()=>read(page+1)));
      };
      panel.append(btn("Read source",()=>read(1)),reader);
    }
    const edges=data.links.filter(e=>[e.subject,e.object].includes(selected) && (get("suggestions").checked || e.status!=="Suggested"));
    if(!edges.length) panel.append(el("p","No visible connections."));
    for(const e of edges) {
      const row=el("article"), details=el("details"), other=e.subject===selected?e.object:e.subject;
      details.append(el("summary",data.nodes[e.subject]+" → "+e.predicate+" → "+data.nodes[e.object]+" · "+e.status));
      for(const v of e.evidence) {
        const cite=el("p",v.source+" · "+(v.locator || "project metadata")+" — "+v.text);
        if(v.url) { const a=el("a"," Open source"); a.href=v.url; a.target="_blank"; a.rel="noopener noreferrer"; cite.append(a); }
        details.append(cite);
      }
      if(!e.evidence.length) details.append(el("p","Added by a user."));
      details.append(btn("Explore "+data.nodes[other],()=>{selected=other;render();}),
        btn("Correct or confirm",()=>{previous=e; get("linkFrom").value=labels.get(e.subject); get("linkTo").value=labels.get(e.object); get("linkType").value=e.predicate;get("linkEditor").open=true;}),
        btn("Dismiss",async()=>{await api("link",{account:scope,previous:e,dismiss:true});await load();}));
      row.append(details); panel.append(row);
    }
  }
  async function load() {
    const requested=account.value.trim();
    if(!requested) throw Error("Enter an account.");
    const result=await api("graph",{account:requested});
    if(account.value.trim()!==requested) return;
    scope=requested;data=result; clearEditor(); tools.hidden=false;
    labels=new Map(Object.entries(data.nodes).map(([id,label])=>[id,label+" ["+id+"]"]));
    get("nodeOptions").replaceChildren(...[...labels.values()].map(value=>Object.assign(el("option"),{value})));
    get("linkType").replaceChildren(...data.predicates.map(p=>el("option",p)));
    status.textContent=Object.keys(data.nodes).length+" records · "+data.links.length+" connections";render();
  }
  account.oninput=()=>{tools.hidden=true;scope=null;selected=null;clearEditor();};
  action(get("loadGraph"),load);
  get("nodeSearch").oninput=render; get("suggestions").onchange=render;
  get("cancelLink").onclick=clearEditor;
  function endpoint(value) {
    value=value.trim(); if(!value) throw Error("Enter both endpoints.");
    for(const [id,label] of labels) if(label===value) return id;
    const matches=Object.entries(data.nodes).filter(([,label])=>label.toLowerCase()===value.toLowerCase());
    if(matches.length>1) throw Error("Choose a specific record from the list.");
    return matches[0]?.[0] || "name:"+value.toLowerCase();
  }
  action(get("saveLink"),async()=>{
    const subject=endpoint(get("linkFrom").value),object=endpoint(get("linkTo").value);
    await api("link",{account:scope,subject,object,predicate:get("linkType").value,previous});
    selected=subject; await load();
  });
  async function imported(body) {
    const target=scope;
    const r=await api("document",{account:target,...body});
    if(scope!==target) return;
    if(r.skipped==='paused'){status.textContent='Import paused for '+body.title;return;}
    selected="doc:"+r.id; await load();
    status.textContent=(r.extracted===false?'Reused archived PDF: ':'Imported ')+body.title+" · "+r.pages+" page(s)";
  }
  action(get("importPdf"),async()=>{
    const file=get("pdfFile").files[0];
    if(!file || file.size>10000000) throw Error("Select a PDF under 10 MB.");
    const base64=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result.split(",")[1]);r.onerror=reject;r.readAsDataURL(file);});
    await imported({kind:"pdf",title:file.name,base64});
  });
  action(get("importPage"),()=>imported({kind:"website",url:get("pageUrl").value,title:get("pageTitle").value,text:get("pageText").value,...(get("pageDate").value.trim()&&{content_date:get("pageDate").value.trim(),date_basis:"publication"})}));
})();
