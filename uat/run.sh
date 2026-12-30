#!/usr/bin/env bash
set -euo pipefail
release=$(cd "$(dirname "$0")/.." && pwd -P)
. "$release/.platform/native.env"
cd "$PLATFORM_HOME"
set -a
. "$SERVICE_SECRETS"
set +a
export CORTEX_CONFIG="$release/.platform/config.yaml"
. "$release/.platform/native.env"
test -d "$CORTEX_CORPUS"
exec "$RESEARCH_PYTHON" "$release/uat/manage.py" "$@"
