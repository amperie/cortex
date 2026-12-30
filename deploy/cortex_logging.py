"""JSON-lines diagnostics for native services. stdout is reserved for CLI and model output."""
import json
import logging
import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from runtime_config import read_config


class EventFormatter(logging.Formatter):
    def format(self, record):
        level = "WARN" if record.levelno == logging.WARNING else record.levelname
        return json.dumps({"time": datetime.now(timezone.utc).isoformat(), "level": level,
                           "event": record.getMessage(), **getattr(record, "fields", {})})


def make_logger():
    config = read_config()
    settings = config.get("settings", {})
    def setting(key, default=None):
        value = settings.get(key)
        return value if value is not None else os.getenv(key,default)
    logger = logging.getLogger("cortex")
    logger.propagate = False
    logger.setLevel(logging.DEBUG)
    levels = {"DEBUG": logging.DEBUG, "INFO": logging.INFO, "WARN": logging.WARNING, "ERROR": logging.ERROR}
    path = Path(config.get("logFiles",{}).get(Path(sys.argv[0]).name) or setting("CORTEX_LOG_FILE") or Path.home() / ".cortex" / "logs" / "cortex.log").expanduser()
    for destination in ("CONSOLE", "FILE"):
        key = f"CORTEX_LOG_{destination}_LEVEL"
        level = setting(key, "INFO").upper()
        if level not in levels:
            raise ValueError(f"Invalid {key} (use DEBUG, INFO, WARN or ERROR)")
        if destination == "FILE":
            try:
                path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
                fd = os.open(path, os.O_WRONLY | os.O_APPEND | os.O_CREAT, 0o600)
                handler = logging.StreamHandler(os.fdopen(fd, "a", encoding="utf-8"))
            except OSError:
                print("Cortex file logging unavailable; check CORTEX_LOG_FILE permissions and disk space.", file=sys.stderr)
                continue
        else:
            handler = logging.StreamHandler()
        handler.setLevel(levels[level])
        handler.setFormatter(EventFormatter())
        logger.addHandler(handler)
    return logger


log = make_logger()
