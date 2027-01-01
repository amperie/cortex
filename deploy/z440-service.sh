#!/usr/bin/env bash
# Execute a systemd unit using the installed revision of the root configuration.
set -euo pipefail
release=$(cd "$(dirname "$0")/.." && pwd -P)
export PATH="$PATH:/snap/bin"
platform=${CORTEX_RENDERED_DIR:-$release/.platform}
export CORTEX_RELEASE=${CORTEX_RELEASE:-$release} CORTEX_CONFIG="$platform/config.yaml"
. "$platform/native.env"
cd "$PLATFORM_HOME"
app=(docker compose --project-directory "$PWD" --env-file "$SERVICE_SECRETS" -f "$platform/app.yaml")
memory=(docker compose --project-directory "$PWD" --env-file "$SERVICE_SECRETS" -f "$platform/hindsight.yaml")
case "$1" in
  container-monitor) exec "$RESEARCH_PYTHON" "$release/deploy/container_monitor.py" ;;
  stack)
    # The daemon unit can be active before the service account can use its socket.
    until docker info >/dev/null 2>&1; do sleep 2; done
    "${memory[@]}" up -d
    "${app[@]}" up -d ;;
  stop-stack)
    status=0
    "${app[@]}" stop || status=$?
    "${memory[@]}" stop || status=$?
    exit "$status" ;;
  local-model|passage-index|source-sync|replay|manual-ingest|automated-ingest)
    set -a
    . "$SERVICE_SECRETS"
    set +a
    . "$platform/native.env"
    case "$1" in
      local-model) exec "$RESEARCH_PYTHON" "$release/deploy/gpu-controller.py" ;;
      passage-index) exec node "$release/deploy/run-passage-index.mjs" ;;
      source-sync) exec "$RESEARCH_PYTHON" "$release/deploy/source_sync.py" ;;
      replay) exec bash "$release/uat/run.sh" --run ;;
      automated-ingest) exec "$RESEARCH_PYTHON" "$release/uat/manual_ingest.py" scheduled ;;
      manual-ingest) exec "$RESEARCH_PYTHON" "$release/uat/manual_ingest.py" run ;;
    esac ;;
  passage-encoder) exec "$ENCODER_PYTHON" "$release/deploy/cpu-embeddings.py" ;;
  import-worker)
    exec "${app[@]}" run --rm --no-deps --name cortex-scheduled-import --user "$(id -u):$(id -g)" worker --once ;;
  *) exit 2 ;;
esac
