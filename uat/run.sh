#!/usr/bin/env bash
set -euo pipefail
release=$(cd "$(dirname "$0")/.." && pwd -P)
. "$release/.platform/native.env"
cd "$PLATFORM_HOME"
set -a
. "./$SERVICE_SECRETS"
if [[ -r $CONNECTOR_SECRETS ]]; then . "./$CONNECTOR_SECRETS"; fi
if [[ -r $PROVISION_SECRETS ]]; then . "./$PROVISION_SECRETS"; fi
set +a
export CORTEX_CONFIG="$release/.platform/config.yaml"
. "$release/.platform/native.env"
test -d "$CORTEX_CORPUS"
exec "$RESEARCH_PYTHON" "$release/uat/manage.py" "$@"
