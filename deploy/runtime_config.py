import os
from pathlib import Path
import yaml


def read_config(path=None):
    path = path or os.getenv("CORTEX_CONFIG") or os.getenv("CORTEX_LLM_CONFIG")
    default = Path(__file__).resolve().parents[1] / "config.yaml"
    if not path and not default.exists():
        return {}
    with open(path or default, encoding="utf8") as stream:
        data = yaml.safe_load(stream)
    if not isinstance(data, dict):
        raise ValueError("Expected a Cortex configuration mapping")
    return data
