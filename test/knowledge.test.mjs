import test from "node:test";
import assert from "node:assert/strict";
import {prepareDocument} from "../src/ingestion/knowledge.mjs";

test("imports PDF text with its page boundary",async()=>{
  const content="BT /F1 12 Tf 30 40 Td (Quorum builds on Cortex.) Tj ET";
  const objects=[
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 400] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Length "+content.length+" >>\nstream\n"+content+"\nendstream"
  ];
  let pdf="%PDF-1.4\n"; const offsets=[0];
  for(const [i,obj] of objects.entries()){offsets.push(pdf.length);pdf+=(i+1)+" 0 obj\n"+obj+"\nendobj\n";}
  const start=pdf.length;
  pdf+="xref\n0 6\n0000000000 65535 f \n"+offsets.slice(1).map(n=>String(n).padStart(10,"0")+" 00000 n \n").join("")+
    "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n"+start+"\n%%EOF";
  const doc=await prepareDocument({kind:"pdf",title:"Paper",base64:Buffer.from(pdf).toString("base64")});
  assert.deepEqual(doc.pages,["Quorum builds on Cortex."]);
});
