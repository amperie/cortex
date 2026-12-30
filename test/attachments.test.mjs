import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,writeFile,rm} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {zipSync,strToU8} from "fflate";
import {scan} from "../src/ingestion/sources.mjs";
import {original} from "../src/ingestion/attachments.mjs";

test("ZIP originals retain distinct input and output turn associations",async()=>{
 const root=await mkdtemp(join(tmpdir(),"cortex-files-"));
 try {
  const data=[{id:"thread",mapping:{
    a:{message:{id:"input",author:{role:"user"},metadata:{attachments:[{id:"file-X",name:"input.pdf"}]},content:{parts:[]}}},
    b:{message:{id:"output",author:{role:"assistant"},content:{parts:["[Download](sandbox:/mnt/data/table.csv)"]}}}
  }}];
  await writeFile(join(root,"export.zip"),zipSync({"conversations.json":strToU8(JSON.stringify(data)),
    "file-X-original":new Uint8Array([255,0,11]),"table.csv":strToU8("a,b\n1,2")}));
  const feed={root,kind:"chatgpt-export"};
  for await(const chat of scan(feed)){
    assert.deepEqual(chat.turns.map(t=>[t.id,t.role]),[["input","user"],["output","assistant"]]);
    const blobs=await Promise.all(chat.turns.map(t=>original(t.attachments[0],chat.attachmentSource,feed)));
    assert.deepEqual(blobs[0].bytes,Buffer.from([255,0,11]));
    assert.equal(blobs[1].bytes.toString(),"a,b\n1,2");
  }
 } finally {await rm(root,{recursive:true,force:true});}
});
