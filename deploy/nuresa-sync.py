"""Read an enrolled NURESA experiment and its Mongo publications into Cortex."""
import argparse
from collections import Counter
from datetime import datetime, timezone
import hashlib
import json
import math
import os

import psycopg
from cortex_logging import log
from psycopg.types.json import Jsonb
from mlflow import MlflowClient
from pymongo import MongoClient


def paged(fetch):
    token = None
    seen = set()
    while True:
        page = fetch(token)
        yield from page
        token = getattr(page, "token", None)
        if not token:
            return
        if token in seen:
            raise RuntimeError("Repeated source cursor")
        seen.add(token)


def number(value):
    return value if math.isfinite(value) else str(value)


def collect(config, enabled=None):
    if enabled is None:
        enabled = {"mlflow-runs","mlflow-metrics","mongo-states"}
    inventory = {}
    if enabled & {"mlflow-runs","mlflow-metrics"}:
        inventory.update(collect_mlflow(config, enabled))
    if "mongo-states" in enabled:
        inventory["mongo-states"] = collect_mongo(config)
    return inventory


def collect_mlflow(config, enabled):
    client = MlflowClient(tracking_uri=config["tracking_uri"])
    experiment = client.get_experiment(config["experiment_id"])
    if experiment.name != config["experiment_name"]:
        raise ValueError("Experiment identity changed")
    runs = {}
    for run in paged(lambda token: client.search_runs([experiment.experiment_id], max_results=100, page_token=token)):
        info = run.info
        runs[info.run_id] = {
            "kind": "run", "title": info.run_name or info.run_id, "experiment": experiment.experiment_id,
            "status": info.status, "start": info.start_time, "end": info.end_time,
            "params": {k: run.data.params[k] for k in config["params"] if k in run.data.params},
            "metrics": {k: number(v) for k, v in run.data.metrics.items() if k in config["metrics"]},
        }
    inventory = {"mlflow-runs":runs} if "mlflow-runs" in enabled else {}
    if "mlflow-metrics" not in enabled:
        return inventory
    histories = {}
    for run_id, run in runs.items():
        for metric in run["metrics"]:
            values = client.get_metric_history(run_id, metric)
            histories[json.dumps([run_id, metric], separators=(",", ":"))] = {
                "kind": "metric", "title": metric, "run": run_id,
                "samples": sorted([[m.timestamp, m.step, number(m.value)] for m in values], key=lambda s:(s[0],s[1],str(s[2]))),
            }
    return {**inventory,"mlflow-metrics":histories}


def collect_mongo(config):
    states = {}
    with MongoClient(os.environ["CORTEX_NURESA_MONGO_URI"], serverSelectionTimeoutMS=5000) as mongo:
        db = mongo[config["mongo_db"]]
        if config["collection"] not in db.list_collection_names(filter={"name":config["collection"]}):
            raise ValueError("Enrolled Mongo collection unavailable")
        projection = {"phase":1,"campaign":1,"mlflow."+config["mongo_tracking_key"]:1}
        if config["metrics"]:
            projection["metrics"] = 1  # Mongo metric names can contain literal periods.
        for row in db[config["collection"]].find({}, projection):
            run_id = (row.get("mlflow") or {}).get(config["mongo_tracking_key"])
            metrics = row.get("metrics") or {}
            states[str(row["_id"])] = {"kind":"state","title":str(row.get("phase") or row["_id"]),
                "collection":config["mongo_db"]+"."+config["collection"],"reference_field":"mlflow."+config["mongo_tracking_key"],
                "campaign":row.get("campaign"),"run_reference":run_id,
                "metrics":{k:number(metrics[k]) for k in config["metrics"] if isinstance(metrics.get(k),(int,float))}}
    return states


def sync(config, connection):
    scope = (config["account"], config["project"])
    counts = Counter()
    with connection.transaction(), connection.cursor() as db:
        db.execute("SELECT set_config('cortex.account',%s,true),set_config('cortex.project',%s,true)",scope)
        # Serialize capture as well as publication so a slow older sweep cannot replace a newer one.
        db.execute("SELECT pg_advisory_xact_lock(hashtextextended(jsonb_build_array(%s::text,%s::text)::text,0))",scope)
        enrollment = hashlib.sha256(json.dumps(config,sort_keys=True).encode()).hexdigest()
        db.execute("INSERT INTO source_enrollment VALUES(%s,%s,%s) ON CONFLICT DO NOTHING",(*scope,enrollment))
        if db.execute("SELECT connector_config_hash FROM source_enrollment WHERE account=%s AND project=%s",scope).fetchone()[0] != enrollment:
            raise ValueError("Source enrollment changed; use a distinct project or migrate the existing enrollment")
        db.execute("INSERT INTO projects(account,project) VALUES(%s,%s) ON CONFLICT DO NOTHING",scope)
        cutoff = datetime.now(timezone.utc)
        for source,label in [("mlflow-runs",config["experiment_name"]),("mlflow-metrics",config["experiment_name"]),("mongo-states",config["mongo_db"]+"."+config["collection"])]:
            db.execute("""INSERT INTO source_import_settings(account,project,source,label) VALUES(%s,%s,%s,%s)
                ON CONFLICT(account,project,source) DO UPDATE SET label=excluded.label
                WHERE source_import_settings.label IS DISTINCT FROM excluded.label""",(*scope,source,label))
        enabled = {row[0] for row in db.execute("SELECT source FROM source_import_settings WHERE account=%s AND project=%s AND enabled",scope)}
        inventory = collect(config,enabled)
        for source, rows in inventory.items():
            partition = (*scope, source)
            current = {k:(v,h,vis) for k,v,h,vis in db.execute("""
                SELECT r.native_id,r.current_version,v.content_hash,r.visible FROM source_records r
                JOIN source_versions v ON v.version=r.current_version
                WHERE (r.account,r.project,r.source)=(%s,%s,%s)""",partition)}
            for key,payload in rows.items():
                digest = hashlib.sha256(json.dumps(payload,sort_keys=True,allow_nan=False).encode()).hexdigest()
                prior = current.pop(key,None)
                if prior and prior[1:] == (digest,True):
                    counts["unchanged"] += 1
                    continue
                identity = (*partition,key)
                db.execute("INSERT INTO source_records(account,project,source,native_id) VALUES(%s,%s,%s,%s) ON CONFLICT DO NOTHING",identity)
                version = db.execute("""INSERT INTO source_versions(account,project,source,native_id,content_hash,payload)
                    VALUES(%s,%s,%s,%s,%s,%s) ON CONFLICT DO NOTHING RETURNING version""",(*identity,digest,Jsonb(payload))).fetchone()
                if not version:
                    version = db.execute("""SELECT version FROM source_versions WHERE
                        (account,project,source,native_id,content_hash)=(%s,%s,%s,%s,%s)""",(*identity,digest)).fetchone()
                db.execute("UPDATE source_records SET current_version=%s,visible=true WHERE (account,project,source,native_id)=(%s,%s,%s,%s)",(*version,*identity))
                db.execute("INSERT INTO source_changes(account,project,version) VALUES(%s,%s,%s)",(*scope,*version))
                counts["published"] += 1
            for key,(version,_,visible) in current.items():
                if visible:
                    db.execute("UPDATE source_records SET visible=false WHERE (account,project,source,native_id)=(%s,%s,%s,%s)",(*partition,key))
                    db.execute("INSERT INTO source_changes(account,project,version,withdrawn) VALUES(%s,%s,%s,true)",(*scope,version))
                    counts["withdrawn"] += 1
            db.execute("""INSERT INTO source_coverage VALUES(%s,%s,%s,%s,%s) ON CONFLICT(account,project,source)
                DO UPDATE SET cutoff=excluded.cutoff,records=excluded.records""",(*partition,cutoff,len(rows)))
            db.execute("UPDATE source_import_settings SET replay_requested=NULL WHERE account=%s AND project=%s AND source=%s AND replay_requested IS NOT NULL",partition)
    return dict(counts)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("config",nargs="?",help="Legacy single-source enrollment file")
    parser.add_argument("--source",help="Name under nuresaSources in config.yaml")
    args = parser.parse_args()
    if args.source:
        from runtime_config import read_config
        config = read_config()["nuresaSources"][args.source]
    elif args.config:
        with open(args.config,encoding="utf8") as stream:
            config = json.load(stream)
    else:
        parser.error("select a configured --source")
    try:
        with psycopg.connect(os.environ["DATABASE_URL"]) as connection:
            counts = sync(config, connection)
    except Exception:
        log.error("sources.sync_failed")
        raise
    log.info("sources.synced", extra={"fields": counts})
    print(json.dumps(counts))
