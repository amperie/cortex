#!/bin/bash
set -eu
cd "$HOME/cortex"
set -a
. ./.env
. ./imports/connector.env
. ./deploy/passage-index.env
if [ -r ./provision.env ]; then . ./provision.env; fi
set +a
export CORTEX_CORPUS="${CORTEX_CORPUS:-$HOME/cortex/corpus-real-v3}"
test -d "$CORTEX_CORPUS"
export CORTEX_CORPUS_ACCOUNT=codex-w11
export CORTEX_API_URL=http://127.0.0.1:8841
export CORTEX_FIXTURE_TRACKING_URI=http://z440.lan:5000
exec "$HOME/Programming/researcher/.venv/bin/python" "$(dirname "$(realpath "${BASH_SOURCE[0]}")")/manage.py" "$@"
