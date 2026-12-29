#!/usr/bin/env bash
# Compatibility entry point for operators using the previous installer name.
set -eu
checkout=$(cd "$(dirname "$0")/.." && pwd)
if [[ ! -e "$checkout/.git" ]]; then
  echo "Run bash deploy/cortex.sh install from the main Git checkout (normally ~/cortex-src)." >&2
  exit 1
fi
exec bash "$checkout/deploy/cortex.sh" install
