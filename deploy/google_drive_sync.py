"""Pull enrolled Google Drive files into the Cortex document archive."""
import argparse
import hashlib
import io
import json
import os
import re
from pathlib import Path
from urllib.parse import quote

from cortex_logging import log

API = "https://www.googleapis.com/drive/v3/"
DOCS = "https://docs.googleapis.com/v1/documents/"
FOLDER = "application/vnd.google-apps.folder"
DOC = "application/vnd.google-apps.document"
PDF = "application/pdf"
NATIVE_PDF = {"application/vnd.google-apps.presentation", "application/vnd.google-apps.spreadsheet"}
FIELDS = "id,name,mimeType,version,createdTime,modifiedTime,parents,trashed,webViewLink,size,driveId,capabilities(canDownload)"
LIMIT = 10_000_000


class TooLarge(Exception):
    pass


def enroll(config):
    roots = config["roots"]
    if not isinstance(roots, list) or not roots or any(not isinstance(i, str) or not re.fullmatch(r"[\w-]+", i) for i in roots):
        raise ValueError("roots must contain Drive file or folder IDs")
    if not isinstance(config["account"], str) or not config["account"].strip():
        raise ValueError("a Cortex account is required")
    return {"roots": sorted(set(roots)), "shared_drive": config.get("shared_drive")}


def document_id(file_id):
    return hashlib.sha256(("drive-api:"+file_id).encode()).hexdigest()


class Drive:
    def __init__(self, session, shared):
        self.session = session
        self.shared = shared

    def get(self, path, params, *, binary=False, missing_ok=False):
        from requests import HTTPError
        with self.session.get(path, params=params, timeout=(10, 60), stream=True, allow_redirects=False) as response:
            if missing_ok and response.status_code == 404:
                return None
            if response.is_redirect:
                raise ValueError("Unexpected Google API redirect")
            if response.status_code >= 400:
                # Report status only. Response bodies can contain source data.
                raise HTTPError(f"Google API HTTP {response.status_code}", response=response)
            data = bytearray()
            for chunk in response.iter_content(65536):
                if len(data)+len(chunk)>LIMIT:
                    raise TooLarge()
                data.extend(chunk)
            return bytes(data) if binary else json.loads(data)

    def metadata(self, file_id):
        return self.get(API+"files/"+quote(file_id,safe=""), {"fields":FIELDS,"supportsAllDrives":"true"},missing_ok=True)

    def children(self, folder):
        params = {"q":f"'{folder}' in parents and trashed=false","fields":f"nextPageToken,incompleteSearch,files({FIELDS})",
                  "supportsAllDrives":"true","includeItemsFromAllDrives":"true","pageSize":100}
        if self.shared:
            params.update(corpora="drive", driveId=self.shared)
        for page in self.pages("files",params):
            if page.get("incompleteSearch"):
                raise RuntimeError("Incomplete Drive inventory")
            yield from page["files"]

    def pages(self, route, params):
        seen = set()
        while True:
            page = self.get(API+route,params)
            yield page
            token = page.get("nextPageToken")
            if not token:
                return
            if token in seen:
                raise RuntimeError("Repeated Drive cursor")
            seen.add(token)
            params = {**params,"pageToken":token}

    def token(self):
        params = {"supportsAllDrives":"true"}
        if self.shared:
            params["driveId"]=self.shared
        return self.get(API+"changes/startPageToken",params)["startPageToken"]

    def changes(self, token, known):
        from requests import HTTPError
        params={"pageToken":token,"supportsAllDrives":"true","includeItemsFromAllDrives":"true",
                "fields":"changes(fileId,file(parents)),nextPageToken,newStartPageToken","pageSize":1000}
        if self.shared:
            params["driveId"]=self.shared
        dirty=False
        try:
            for page in self.pages("changes",params):
                dirty |= any(c.get("fileId") in known or known.intersection((c.get("file") or {}).get("parents",[]))
                             for c in page["changes"])
            return dirty,page["newStartPageToken"]
        except HTTPError as err:
            if err.response.status_code!=410:
                raise
            return True,self.token()

    def content(self, file):
        kind, key = file["mimeType"],quote(file["id"],safe="")
        if kind==FOLDER:
            return [],"folder"
        if not file.get("capabilities",{}).get("canDownload"):
            return [],"restricted"
        if kind==DOC:
            doc=self.get(DOCS+key,{"includeTabsContent":"true"})
            return doc_tabs(doc["tabs"]),"text"
        if kind in NATIVE_PDF:
            data=self.get(API+"files/"+key+"/export",{"mimeType":PDF},binary=True)
        elif kind==PDF or kind.startswith("text/") or kind in {"application/json","application/xml"} or (
                kind=="application/octet-stream" and file.get("name","").lower().endswith((".md",".markdown"))):
            if int(file.get("size",0))>LIMIT:
                raise TooLarge()
            data=self.get(API+"files/"+key,{"alt":"media","supportsAllDrives":"true"},binary=True)
            if kind!=PDF:
                try:
                    return [data.decode("utf-8-sig")],"text"
                except UnicodeDecodeError:
                    return [],"unsupported_encoding"
        else:
            return [],"unsupported"
        from pypdf import PdfReader
        pdf=PdfReader(io.BytesIO(data))
        if pdf.is_encrypted:
            return [],"encrypted"
        if len(pdf.pages)>500:
            raise TooLarge()
        return [page.extract_text() or "" for page in pdf.pages],"text"


def doc_tabs(tabs):
    def text(node):
        if isinstance(node,list):
            return "".join(map(text,node))
        if not isinstance(node,dict):
            return ""
        if "textRun" in node:
            return node["textRun"].get("content","")
        return "".join(text(node[k]) for k in ("content","paragraph","elements","table","tableRows","tableCells","tableOfContents") if k in node)
    sections=[]
    for tab in tabs:
        sections.append(text(tab.get("documentTab",{}).get("body",{})))
        sections.extend(doc_tabs(tab.get("childTabs",[])))
    return sections


def inventory(api, enrollment):
    files={}
    pending=[f for root in enrollment["roots"] if (f:=api.metadata(root))]
    while pending:
        f=pending.pop()
        if f.get("trashed") or f["id"] in files:
            continue
        if enrollment["shared_drive"] and f.get("driveId")!=enrollment["shared_drive"]:
            continue
        files[f["id"]]=f
        if f["mimeType"]==FOLDER:
            pending.extend(api.children(f["id"]))
    return files


def drive_filing(api, files, roots, problems=None):
    parents={fid:next((p for p in f.get("parents",[]) if p in files),None)
             for fid,f in files.items()}
    blocked=set()
    descriptors={}
    controls=set()
    for fid,f in files.items():
        if f["mimeType"]==FOLDER or f["name"].lower()!="metadata.md":
            continue
        controls.add(fid)
        parent=parents[fid]
        if not parent or not f.get("capabilities",{}).get("canDownload"):
            continue
        try:
            if parent in descriptors:
                raise ValueError("Multiple metadata.md files in one Drive folder")
            pages,coverage=api.content(f)
            latest=api.metadata(fid)
            if not latest or latest.get("trashed") or latest["version"]!=f["version"] or not latest.get("capabilities",{}).get("canDownload"):
                raise RuntimeError("Drive metadata changed during capture; retry")
            body="\n".join(pages)
            if coverage!="text" or "\0" in body or len(body.encode())>1_500_000:
                raise ValueError("Unreadable Drive folder metadata")
            lines=body.lstrip("\ufeff").splitlines()
            if lines[:1]==["---"]:
                lines=lines[1:lines.index("---",1)]
            entry={"fileId":fid,"body":body}
            for line in lines:
                match=re.fullmatch(r"(project|idea):[ \t]*(.*)",line,re.I)
                if match:
                    field,value=match[1].lower(),match[2].strip()
                    if not value or len(value)>512 or field in entry:
                        raise ValueError("Invalid or repeated Drive folder metadata field")
                    entry[field]=value
            descriptors[parent]=entry
        except Exception as exc:
            if problems is None:raise
            problems[fid]=dict(key=fid,state="failed",item=f["name"]+" ("+fid+")",reason=type(exc).__name__)
            blocked.add(parent)
    filing={}
    for fid,f in files.items():
        if fid in controls or f["mimeType"]==FOLDER or not parents[fid]:
            continue
        chain=[]
        parent=parents[fid]
        while parent:
            if parent in chain:
                raise ValueError("Cyclic Drive folder hierarchy")
            chain.append(parent)
            if parent in roots:
                break
            parent=parents[parent]
        if blocked.intersection(chain):
            problems[fid]=dict(key=fid,state="deferred",item=f["name"],reason="Folder metadata needs repair")
            continue
        chain.reverse()
        hierarchy=[files[p]["name"] for p in chain[1:]]
        metadata=[{**descriptors[p],"path":"/".join([*hierarchy[:i],"metadata.md"])}
                  for i,p in enumerate(chain) if p in descriptors]
        project,idea=(hierarchy+[None,None])[:2]
        for entry in metadata:
            project=entry.get("project",project)
            idea=entry.get("idea",idea)
        root=chain[0]
        filing[fid]={"folderId":"drive:"+root,"folder":files[root]["name"],"origin":"Google Drive",
                     "path":"/".join([*hierarchy,f["name"]]),"hierarchy":hierarchy,
                     "filingHierarchy":[v for v in [project,idea,*hierarchy[2:]] if v],
                     "project":project,"idea":idea,"metadata":metadata,"present":True}
    return controls,filing


def sync(db, api, account, enrollment, force=False, report=False, only=None):
    from psycopg.types.json import Jsonb
    outcomes=[]
    counts=dict(updated=0,unchanged=0,withdrawn=0,metadata_only=0)
    with db.transaction():
        db.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s,0))",("drive-api:"+account,))
        state=db.execute("""SELECT enrollment,page_token,reconciled_at < now()-interval '1 day'
            FROM google_drive_cursor WHERE account=%s""",(account,)).fetchone()
        if state and state[0]!=enrollment:
            raise ValueError("Enrollment changed; use a distinct Cortex account for a different scope")
        if state and not force and not state[2]:
            known=set(enrollment["roots"])
            known.update(r[0] for r in db.execute("SELECT drive->>'fileId' FROM documents WHERE account=%s AND drive->>'source'='drive-api'",(account,)))
            known.update(r[0] for r in db.execute("""SELECT DISTINCT m->>'fileId' FROM documents,
                LATERAL jsonb_array_elements(folder_source->'metadata') m
                WHERE account=%s AND drive->>'source'='drive-api'""",(account,)))
            dirty,token=api.changes(state[1],known)
        else:
            dirty,token=True,api.token()
        if not dirty:
            dirty=bool(db.execute("SELECT 1 FROM documents WHERE account=%s AND drive->>'source'='drive-api' AND NOT drive ? 'timeChecked' LIMIT 1",(account,)).fetchone())
        if dirty:
            files=inventory(api,enrollment)
            problems={}
            controls,filing=drive_filing(api,files,enrollment["roots"],problems if report else None)
            outcomes.extend(r for fid,r in problems.items() if only is None or fid in only)
            old={key:(meta,enabled,source) for key,meta,enabled,source in db.execute(
                "SELECT id,drive,import_enabled,folder_source FROM documents WHERE account=%s AND drive->>'source'='drive-api'",(account,))}
            for fid,f in files.items():
                if only is not None and fid not in only:continue
                if fid in controls:
                    if only is not None and fid not in problems:outcomes.append(dict(state="imported",key=fid,item=f["name"]))
                    continue
                key=document_id(fid)
                previous,enabled,old_source=old.pop(key,(None,True,None))
                if fid in problems and f.get("capabilities",{}).get("canDownload"):continue
                def store_file():
                    nonlocal previous
                    source=filing.get(fid)
                    parent=next((document_id(p) for p in f.get("parents",[]) if p in files),None)
                    meta={"source":"drive-api","fileId":fid,"version":f["version"],"mimeType":f["mimeType"],
                          "parent":parent,"canDownload":bool(f.get("capabilities",{}).get("canDownload"))}
                    meta["timeChecked"]=True
                    meta.update({k:f[k] for k in ("createdTime","modifiedTime") if f.get(k)})
                    if previous and previous.get("version")==meta["version"] and previous.get("canDownload")==meta["canDownload"] and not previous.get("timeChecked"):
                        previous={**previous,**meta}
                        db.execute("UPDATE documents SET drive=%s WHERE account=%s AND id=%s",(Jsonb(previous),account,key))
                    if previous and (all(previous.get(k)==v for k,v in meta.items()) or
                                     (not enabled and meta["canDownload"])):
                        if old_source!=source:
                            db.execute("UPDATE documents SET folder_source=%s,updated=now() WHERE account=%s AND id=%s",
                                       (Jsonb(source) if source else None,account,key))
                            counts["updated"]+=1
                            return "imported"
                        counts["unchanged"]+=1
                        return "skipped"
                    try:
                        pages,coverage=api.content(f)
                        if sum(map(len,pages))>1_500_000:
                            raise TooLarge()
                    except TooLarge:
                        pages,coverage=[],"too_large"
                    if pages:
                        latest=api.metadata(fid)
                        if not latest or latest.get("trashed") or latest["version"]!=f["version"] or not latest.get("capabilities",{}).get("canDownload"):
                            raise RuntimeError("Drive file changed during capture; retry")
                    pages=[page.replace("\0","") for page in pages]
                    meta["coverage"]="empty" if coverage=="text" and not any(p.strip() for p in pages) else coverage
                    if meta["coverage"]!="text":
                        counts["metadata_only"]+=1
                    if coverage=="restricted" and previous:
                        # Purge prior passage versions as well as current excerpts.
                        db.execute("DELETE FROM documents WHERE account=%s AND id=%s",(account,key))
                    if previous and previous.get("coverage")=="text" and pages and db.execute(
                        "SELECT pages=%s FROM documents WHERE account=%s AND id=%s",(Jsonb(pages),account,key)).fetchone()[0]:
                        db.execute("UPDATE documents SET title=%s,url=%s,drive=%s,folder_source=%s,updated=now() WHERE account=%s AND id=%s",
                                   (f["name"],f.get("webViewLink"),Jsonb(meta),Jsonb(source) if source else None,account,key))
                        counts["updated"]+=1
                        return "skipped"
                    db.execute("""INSERT INTO documents(account,id,title,url,kind,pages,drive,import_enabled,folder_source)
                        VALUES(%s,%s,%s,%s,'google-drive',%s,%s,%s,%s) ON CONFLICT(account,id) DO UPDATE
                        SET title=excluded.title,url=excluded.url,pages=excluded.pages,drive=excluded.drive,
                        folder_source=excluded.folder_source,updated=now()""",
                        (account,key,f["name"],f.get("webViewLink"),Jsonb(pages),Jsonb(meta),enabled,Jsonb(source) if source else None))
                    db.execute("DELETE FROM document_links WHERE account=%s AND id=%s",(account,key))
                    if pages:
                        db.execute("""INSERT INTO document_links SELECT account,id,ordinality,f.* FROM documents
                            CROSS JOIN LATERAL jsonb_array_elements_text(pages) WITH ORDINALITY p(body,ordinality)
                            CROSS JOIN LATERAL cortex_link_facts(body) f WHERE account=%s AND id=%s""",(account,key))
                    counts["updated"]+=1
                    return "imported"
                if not report:
                    store_file()
                    continue
                try:
                    with db.transaction():outcome=store_file()
                    outcomes.append(dict(state=outcome,item=f["name"],key=fid))
                except Exception as exc:
                    outcomes.append(dict(state="failed",key=fid,item=f["name"],reason=type(exc).__name__))
            if old and only is None:
                counts["withdrawn"]=db.execute("DELETE FROM documents WHERE account=%s AND id=ANY(%s)",(account,list(old))).rowcount
        if report:counts["outcomes"]=outcomes
        if only is not None or any(r["state"]=="failed" for r in outcomes):return counts
        db.execute("""INSERT INTO google_drive_cursor VALUES(%s,%s,%s,now()) ON CONFLICT(account) DO UPDATE SET
            page_token=excluded.page_token,reconciled_at=CASE WHEN %s THEN now() ELSE google_drive_cursor.reconciled_at END""",
            (account,Jsonb(enrollment),token,dirty))
    return counts


if __name__=="__main__":
    import google.auth
    from google.auth.transport.requests import AuthorizedSession
    import psycopg
    parser=argparse.ArgumentParser()
    source=parser.add_mutually_exclusive_group(required=True)
    source.add_argument("config",type=Path,nargs="?")
    source.add_argument("--oauth-stdin",action="store_true")
    parser.add_argument("--reconcile",action="store_true")
    args=parser.parse_args()
    if args.oauth_stdin:
        import sys
        from google.oauth2.credentials import Credentials
        config=json.load(sys.stdin)
        creds=Credentials(None,refresh_token=config.pop("refresh_token"),client_id=config.pop("client_id"),
                          client_secret=config.pop("client_secret"),token_uri="https://oauth2.googleapis.com/token")
    else:
        config=json.loads(args.config.read_text())
        creds,_=google.auth.default(scopes=["https://www.googleapis.com/auth/drive.readonly"])
    report=config.pop("manual_report",False) if args.oauth_stdin else False
    keys=config.pop("manual_keys",None) if args.oauth_stdin else None
    enrollment=enroll(config)
    try:
        with AuthorizedSession(creds) as session, psycopg.connect(os.environ["DATABASE_URL"]) as db:
            counts=sync(db,Drive(session,enrollment["shared_drive"]),config["account"],enrollment,args.reconcile or keys is not None,report,None if keys is None else set(keys))
        log.info("drive.synced",extra={"fields":{k:v for k,v in counts.items() if k!="outcomes"}})
        print(json.dumps(counts))
    except Exception:
        log.error("drive.sync_failed")
        raise
