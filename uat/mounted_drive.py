"""Load a frozen, read-only mounted Drive snapshot into a selected Cortex database."""
import hashlib
import json
import os
from html.parser import HTMLParser
from pathlib import Path
import re
import zipfile
import xml.etree.ElementTree as ET
import psycopg
from psycopg.types.json import Jsonb

class Text(HTMLParser):
    def __init__(self):super().__init__();self.parts=[]
    def handle_data(self,data):self.parts.append(data)

def extract(path,ext):
    if ext==".pdf":
        from pypdf import PdfReader
        return [p.extract_text() or "" for p in PdfReader(path).pages]
    if ext==".ipynb":
        return ["".join(cell.get("source","")) for cell in json.loads(path.read_bytes()).get("cells",[])]
    if ext in (".md",".txt",".csv",".ini"):return [path.read_text(encoding="utf-8-sig",errors="replace")]
    if ext==".html":
        parser=Text();parser.feed(path.read_text(encoding="utf-8",errors="replace"));return [" ".join(parser.parts)]
    if ext in (".docx",".pptx",".xlsx"):
        with zipfile.ZipFile(path) as doc:
            if ext==".docx":names=["word/document.xml"]
            elif ext==".pptx":names=sorted((n for n in doc.namelist() if re.fullmatch(r"ppt/slides/slide\d+.xml",n)),key=lambda n:int(re.search(r"\d+",n)[0]))
            else:names=[n for n in doc.namelist() if n=="xl/sharedStrings.xml"]
            return ["\n".join(t.text for t in ET.fromstring(doc.read(n)).iter() if t.tag.endswith("}t") and t.text) for n in names]
    return []

def ingest(db,root,account,manifest=None):
    if manifest is None:
        manifest=json.loads((root/"manifest.json").read_bytes())
    if "sources" in manifest:
        from collections import Counter
        totals=Counter()
        for source in manifest["sources"]:
            totals.update(ingest(db,root,account,source))
        return dict(totals)
    counts={}
    def identity(path):return hashlib.sha256(json.dumps([manifest["account"],path],ensure_ascii=False).encode()).hexdigest()
    for obj in manifest["items"]:
        rel=obj["path"];source=Path(rel);doc=identity(rel)
        original=obj.get("sha256")
        if original and not re.fullmatch("[a-f0-9]{64}",original):raise ValueError("Invalid blob ID")
        meta=dict(obj,owner=manifest["account"],parent=identity(source.parent.as_posix()) if rel!="." else None)
        if original and obj["state"]=="archived":
            recovered=root/"extracted"/(original+".json")
            if recovered.is_file():
                raw=recovered.read_bytes()
                pages=json.loads(raw)
                if not isinstance(pages,list) or not pages or not all(isinstance(p,str) for p in pages):
                    raise ValueError("Invalid recovered PDF pages")
                meta.update(extraction="Local PDF text with OCR fallback",extractionHash=hashlib.sha256(raw).hexdigest())
            else:
                try:pages=extract(root/"blobs"/original,source.suffix.lower())
                except Exception as err:pages=[];meta["extractError"]=type(err).__name__
        else:pages=[]
        pages=[p.replace("\0","") for p in pages]
        meta["coverage"]="text" if any(p.strip() for p in pages) else meta.get("state","folder")
        counts[meta["coverage"]]=counts.get(meta["coverage"],0)+1
        title=source.name if rel!="." else manifest["account"]+" · My Drive"
        changed=db.execute("""INSERT INTO documents(account,id,title,kind,pages,drive) VALUES(%s,%s,%s,'google-drive',%s,%s)
         ON CONFLICT(account,id) DO UPDATE SET title=excluded.title,pages=excluded.pages,drive=excluded.drive,updated=now()
         WHERE documents.drive IS DISTINCT FROM excluded.drive OR documents.pages IS DISTINCT FROM excluded.pages""",
         (account,doc,title,Jsonb(pages),Jsonb(meta))).rowcount
        if changed and pages:
            db.execute("DELETE FROM document_links WHERE account=%s AND id=%s",(account,doc))
            db.execute("""INSERT INTO document_links SELECT account,id,ordinality,f.* FROM documents
              CROSS JOIN LATERAL jsonb_array_elements_text(pages) WITH ORDINALITY p(body,ordinality)
              CROSS JOIN LATERAL cortex_link_facts(body) f WHERE account=%s AND id=%s""",(account,doc))
    print("Drive coverage",counts,flush=True)
    return counts

if __name__=="__main__":
    import sys
    with psycopg.connect(os.environ["DATABASE_URL"]) as db:ingest(db,Path(sys.argv[1]),os.environ["CORTEX_CORPUS_ACCOUNT"])
