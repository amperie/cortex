const $ = id => document.getElementById(id);
(async()=>{
  const settings=await chrome.storage.local.get(["server","account"]);
  const session=await chrome.storage.session.get(["credential","credentialOrigin"]);
  if(session.credentialOrigin!==settings.server) delete session.credential;
  delete session.credentialOrigin;
  for(const [key,value] of Object.entries({...settings,...session})) $(key).value=value;
})();
$("server").oninput=()=>{ $("credential").value=""; };
$("capture").onclick=async()=>{
  const button=$("capture"); button.disabled=true;
  try {
    const server=new URL($("server").value).origin, account=$("account").value.trim(), credential=$("credential").value;
    const u=new URL(server);
    if(u.protocol!=="https:" && !(u.protocol==="http:" && ["localhost","127.0.0.1"].includes(u.hostname))) throw Error("Use HTTPS or localhost.");
    if(!account || !credential) throw Error("Enter an account and import token.");
    if(!await chrome.permissions.request({origins:[server+"/*"]})) throw Error("Server access was declined.");
    const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
    if(!/^https?:\/\//.test(tab.url)) throw Error("Open a webpage first.");
    let page;
    if(!/\.pdf$/i.test(new URL(tab.url).pathname)) {
      const [capture]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>{
        const root=document.querySelector("article,main") || document.body;
        return {kind:"website",url:location.href,title:document.title,text:root.innerText.trim(),type:document.contentType,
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
    const response=await fetch(server+"/api/document",{method:"POST",credentials:"omit",redirect:"error",
      headers:{Authorization:"Bearer "+credential,"Content-Type":"application/json"},
      body:JSON.stringify({account,...page})});
    if(!response.ok) throw Error("Import failed ("+response.status+").");
    await chrome.storage.local.set({server,account}); await chrome.storage.session.set({credential,credentialOrigin:server});
    const result=await response.json();
    $("status").textContent=(result.skipped==='paused'?'Import paused: ':result.extracted===false?'Reused archived PDF: ':'Imported ')+page.title;
  } catch(e) { $("status").textContent=e.message; }
  finally {button.disabled=false;}
};
