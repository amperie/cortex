#!/usr/bin/env bash
# systemd entry points. Use cortex.sh for operator commands.
set -euo pipefail
release=$(cd "$(dirname "$0")/.." && pwd -P)
export PATH="$PATH:/snap/bin"
cd "$HOME/cortex"
export CORTEX_CONFIG="$PWD/config.yaml"
# Keep container crash recovery, but let systemd alone decide boot startup.
compose_up() {
  local services name
  services=$("$@" config --services)
  [[ -n $services ]]
  {
    echo 'services:'
    for name in $services; do printf '  %s:\n    restart: on-failure\n' "$name"; done
  } | "$@" -f - up -d
}
case "$1" in
  stack|stop-stack)
    app=(docker compose -p cortex -f compose.yaml -f replay-ui.yaml)
    memory=(docker compose --env-file deploy/hindsight-image.env -p cortex-hindsight -f deploy/hindsight.compose.yaml)
    if [[ $1 == stack ]]; then
      compose_up "${memory[@]}"
      compose_up "${app[@]}" -f "$release/deploy/z440-ui.yaml"
    else
      status=0
      "${app[@]}" stop || status=$?
      "${memory[@]}" stop || status=$?
      exit "$status"
    fi ;;
  local-model) exec bash "$release/uat/local-model.sh" ;;
  passage-encoder) exec "$HOME/Programming/nuresa/.venv-transfer/bin/python" "$release/deploy/cpu-embeddings.py" ;;
  replay) exec bash "$release/uat/run.sh" --run ;;
  import-worker)
    . ./.env
    exec docker run --rm --name cortex-scheduled-import --network host --user "$(id -u):$(id -g)" --env-file imports/worker.env \
      -v "$PWD/imports/worker.json:/config/worker.json:ro" -v "$PWD/imports/inboxes:/sources:ro" \
      -v "$PWD/imports/checkpoint:/state" "ghcr.io/amperie/cortex-worker:$CORTEX_TAG" /config/worker.json --once ;;
  passage-index|source-sync)
    set -a
    . ./.env
    if [[ $1 == passage-index ]]; then
      . ./deploy/passage-index.env
      exec node "$release/deploy/run-passage-index.mjs"
    fi
    if [[ -f ./imports/connector.env ]]; then . ./imports/connector.env; fi
    exec "$HOME/Programming/researcher/.venv/bin/python" "$release/deploy/source_sync.py" ;;
  *) exit 2 ;;
esac
