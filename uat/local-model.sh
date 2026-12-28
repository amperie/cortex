#!/bin/bash
set -eu
cd "$HOME/cortex"
. ./.env
export DATABASE_URL
export CORTEX_LLM_CONFIG="$PWD/replay-catalog.json"
export CORTEX_MODEL_PYTHON="$HOME/Programming/nuresa/.venv-transfer/bin/python"
export CORTEX_MODEL_SNAPSHOT="$HOME/.cache/huggingface/hub/models--microsoft--Phi-4-mini-instruct/snapshots/cfbefacb99257ffa30c83adab238a50856ac3083"
export CORTEX_GPU_LOCK_DIRS="$HOME/.researcher-execution:$HOME/.nsr-execution"
exec "$HOME/Programming/researcher/.venv/bin/python" "$PWD/releases/$CORTEX_TAG/deploy/gpu-controller.py"
