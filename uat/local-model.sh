#!/bin/bash
set -eu
cd "$HOME/cortex"
. ./.env
export DATABASE_URL
export CORTEX_CONFIG="$PWD/config.yaml"
exec "$HOME/Programming/researcher/.venv/bin/python" "$(dirname "$(realpath "$0")")/../deploy/gpu-controller.py"
