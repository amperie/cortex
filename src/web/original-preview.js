(async()=>{
  const params=new URLSearchParams(location.hash.slice(1));
  const view=document.querySelector('#preview'),status=document.querySelector('[role=status]'),download=document.querySelector('#download');
  const name=params.get('name')||'Original file';
  document.title=name+' · Cortex';document.querySelector('h1').textContent=name;
  const add=(tag,text)=>{const el=document.createElement(tag);el.textContent=text;view.append(el);return el};
  const chat=params.get('chat'),account=params.get('account'),key=params.get('fileKey');
  try{
    const body=chat?{account,id:chat,original:true}:key?{account,fileKey:key}:{account,documentId:params.get('documentId')};
    const response=await fetch('/api/'+(chat?'conversation':'original'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    if(!response.ok)throw Error('Original unavailable ('+response.status+').');
    if(chat){
      const {messages}=await response.json();
      status.textContent=messages.length+' messages';
      for(const m of messages){const h=add('h2',m.role);if(m.turn===params.get('turn'))h.id='selected-turn';add('pre',m.body)}
      document.querySelector('#selected-turn')?.scrollIntoView();return;
    }
    const blob=await response.blob(),head=new Uint8Array(await blob.slice(0,512).arrayBuffer());
    const starts=(...bytes)=>bytes.every((b,i)=>head[i]===b);
    const pdf=starts(37,80,68,70,45);
    const image=starts(137,80,78,71,13,10,26,10)?'image/png':starts(255,216,255)?'image/jpeg':starts(71,73,70,56)?'image/gif':null;
    const url=URL.createObjectURL(blob.slice(0,blob.size,pdf?'application/pdf':image||'application/octet-stream'));
    download.href=url;download.download=name;download.hidden=false;
    status.textContent=blob.size.toLocaleString()+' bytes';
    if(pdf || image){
      const media=add(pdf?'iframe':'img','');media.title=name;media.src=url;return;
    }
    const limit=2*1024*1024,bytes=new Uint8Array(await blob.slice(0,limit).arrayBuffer());
    let text;
    try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes,{stream:blob.size>limit})}catch{}
    if(text===undefined || /[\u0000-\u0008\u000e-\u001f]/.test(text)){
      status.textContent='Preview unavailable for this file type. Download the original to open it.';download.click();return;
    }
    if(blob.size>limit)status.textContent+=' · Showing the first 2 MiB.';
    if(/\.ipynb$/i.test(name)&&blob.size<=limit){
      let cells;try{cells=JSON.parse(text).cells}catch{}
      if(Array.isArray(cells)){
        for(const [i,c] of cells.entries()){add('h2',(i+1)+'. '+(c?.cell_type||'Cell'));add('pre',Array.isArray(c?.source)?c.source.join(''):c?.source||'')}
        status.textContent+=' · '+cells.length+' notebook cells · source only';return;
      }
    }
    add('pre',text);
  }catch(e){status.textContent=e.message}
})();
