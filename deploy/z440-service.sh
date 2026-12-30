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
  stack) "${memory[@]}" up -d; "${app[@]}" up -d ;;
  stop-stack)
    status=0
    "${app[@]}" stop || status=$?
    "${memory[@]}" stop || status=$?
    exit "$status" ;;
  local-model|passage-index|source-sync|replay|manual-ingest)
    set -a
    . "$SERVICE_SECRETS"
    set +a
    . "$platform/native.env"
    case "$1" in
      local-model) exec "$RESEARCH_PYTHON" "$release/deploy/gpu-controller.py" ;;
      passage-index) exec node "$release/deploy/run-passage-index.mjs" ;;
      source-sync|replay|manual-ingest)
        set -a
        if [[ -f $CONNECTOR_SECRETS ]]; then . "$CONNECTOR_SECRETS"; fi
        set +a
        if [[ $1 == manual-ingest ]]; then
          set -a
          if [[ -r $PROVISION_SECRETS ]]; then . "$PROVISION_SECRETS"; fi
          set +a
          exec "$RESEARCH_PYTHON" "$release/uat/manual_ingest.py" run
        fi
        if [[ $1 == replay ]]; then exec bash "$release/uat/run.sh" --run; fi
        exec "$RESEARCH_PYTHON" "$release/deploy/source_sync.py" ;;
    esac ;;
  passage-encoder) exec "$ENCODER_PYTHON" "$release/deploy/cpu-embeddings.py" ;;
  import-worker)
    exec "${app[@]}" run --rm --no-deps --name cortex-scheduled-import --user "$(id -u):$(id -g)" worker --once ;;
  *) exit 2 ;;
esac
