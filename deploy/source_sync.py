"""Synchronize opted-in MLflow/Mongo source configurations."""

import os
import sys


def enabled_sources(config):
    for name, source in config.get("syncSources", {}).items():
        if source.get("enabled") is True:
            yield name, {k: v for k, v in source.items() if k != "enabled"}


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
        counts = sync(source, connection)
    log.info("sources.synced", extra={"fields": counts})


if __name__ == "__main__":
    from runtime_config import read_config
    sys.exit(run(read_config(), sync_one))
