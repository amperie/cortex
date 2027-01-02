"""Synchronize opted-in MLflow/Mongo source configurations."""

import os
import sys


def researcher_owned(config, source):
    return any(s.get("enabled") is True and s["account"] == source.get("account")
               and s["project"] == source.get("project")
               for s in config.get("researcherSources", {}).values())


def enabled_sources(config):
    for name, source in config.get("syncSources", {}).items():
        if source.get("enabled") is True:
            settings = {k: v for k, v in source.items() if k != "enabled"}
            if source.get("collection") and researcher_owned(config, source):
                settings["_publications"] = True
            yield name, settings


def run(config, sync_one):
    failed = False
    for name, source in enabled_sources(config):
        try:
            sync_one(source)
        except Exception as error:
            print(f"Source {name} failed ({type(error).__name__})", file=sys.stderr)
            failed = True
    return int(failed)


def sync_one(source):
    import psycopg
    from mlflow_mongo import sync
    from cortex_logging import log

    with psycopg.connect(os.environ["DATABASE_URL"]) as connection:
        if connection.execute("SELECT FROM ingest_schedules WHERE account=%s",(source["account"],)).fetchone() is not None:return
        # Preserve the enrolled MLflow configuration hash while excluding direct Mongo capture.
        selected = {"mlflow-runs", "mlflow-metrics"} if source.pop("_publications", False) else None
        counts = sync(source, connection, selected)
    log.info("sources.synced", extra={"fields": counts})


if __name__ == "__main__":
    from runtime_config import read_config
    sys.exit(run(read_config(), sync_one))
