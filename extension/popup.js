const $ = id => document.getElementById(id);
(async()=>{
  const settings=await chrome.storage.local.get(["server","account"]);
  for(const [key,value] of Object.entries(settings)) $(key).value=value;
  await chrome.storage.session.remove(['credential','credentialOrigin']);
})();
$("capture").onclick=async()=>{
  const button=$("capture"); button.disabled=true;
  try {
    const server=new URL($("server").value).origin, account=$("account").value.trim();
    const u=new URL(server);
    if(u.protocol!=="https:" && !(u.protocol==="http:" && ["localhost","127.0.0.1"].includes(u.hostname))) throw Error("Use HTTPS or localhost.");
    if(!account) throw Error("Choose a source workspace.");
    if(!await chrome.permissions.request({origins:[server+"/*"]})) throw Error("Server access was declined.");
    const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
    if(!/^https?:\/\//.test(tab.url)) throw Error("Open a webpage first.");
    let page;
    if(!/\.pdf$/i.test(new URL(tab.url).pathname)) {
      const [capture]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>{
        const root=document.querySelector("article,main") || document.body;
        const published=document.querySelector('meta[property="article:published_time"],meta[itemprop="datePublished"]')?.content;
        const dated=typeof published==='string'&&/^(?:\d{4}-\d{2}(?:-\d{2})?|\d{4}-\d{2}-\d{2}T.+(?:Z|[+-]\d{2}:\d{2}))$/.test(published)&&Number.isFinite(Date.parse(published));
        return {...(dated&&{content_date:published,date_basis:'publication'}),kind:"website",url:location.href,title:document.title,text:root.innerText.trim(),type:document.contentType,
          links:[...new Set([...root.querySelectorAll("a[href]")].map(a=>a.href))].slice(0,200)};
      }});
      page=capture.result;
    }
    if(!page || page.type==="application/pdf") {
      const file=await fetch(tab.url,{credentials:"omit",redirect:"error"});
      if(!file.ok || Number(file.headers.get("content-length"))>10000000) throw Error("Download failed or PDF exceeds 10 MB. Use the navigator for a saved copy.");
      const blob=await file.blob();
      if(blob.size>10000000) throw Error("PDF exceeds 10 MB.");
      const base64=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result.split(",")[1]);r.onerror=reject;r.readAsDataURL(blob);});
      page={kind:"pdf",url:tab.url,title:tab.title,base64};
    } else if(!page.text || page.text.length>1500000) throw Error("No readable text or page exceeds the limit.");
    const target=await chrome.tabs.create({url:server,active:false});
    let result;
    try{
      for(let i=0;i<100;i++){if((await chrome.tabs.get(target.id)).status==='complete')break;await new Promise(r=>setTimeout(r,100))}
      const [reply]=await chrome.scripting.executeScript({target:{tabId:target.id},args:[server,{account,...page}],func:async(origin,body)=>{
        if(location.origin!==origin)return {error:'Unexpected Cortex origin'};
        const r=await fetch('/api/document',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
        return r.ok?await r.json():{error:'Import failed ('+r.status+')'};
      }});
      result=reply.result;if(!result||result.error)throw Error(result?.error||'Import unavailable');
    }finally{await chrome.tabs.remove(target.id)}
    await chrome.storage.local.set({server,account});
    $("status").textContent=(result.skipped==='paused'?'Import paused: ':result.extracted===false?'Reused archived PDF: ':'Imported ')+page.title;
  } catch(e) { $("status").textContent=e.message; }
  finally {button.disabled=false;}
};
