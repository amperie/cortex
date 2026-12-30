#!/bin/bash
# Install only from an immutable release directory on the production Z440.
set -euo pipefail
release=$(pwd -P)
tag=$(basename "$release")
base="$HOME/cortex"
test "$release" = "$base/releases/$tag"
mkdir -p "$base/chat-originals" "$base/replay-control" "$base/corpus-v1/enrolled" "$HOME/.config/systemd/user"
chmod 700 "$base/replay-control" "$base/corpus-v1"
docker build -q --target server -t "ghcr.io/amperie/cortex-server:$tag" .
docker build -q --target worker -t "ghcr.io/amperie/cortex-worker:$tag" .
previous=()
if docker inspect --format '{{.State.Running}}' cortex-server-1 2>/dev/null | grep -qx true; then
  previous=(cortex-server-1)
fi
python3 "$release/deploy/migrate-config.py" "$base" "$release/config.yaml" "${previous[@]}"
cat > "$base/replay-ui.yaml" <<'YAML'
services:
  server:
    environment:
      OPENAI_API_KEY: ${OPENAI_API_KEY:-}
      CORTEX_CONFIG: /etc/cortex/config.yaml
    volumes:
      - ./config.yaml:/etc/cortex/config.yaml:ro
      - ./chat-originals:/var/lib/cortex-chats:ro
      - ./drive-sources:/var/lib/cortex-drive:ro
      - ./replay-control:/var/lib/cortex-replay
YAML
cat > "$HOME/.config/systemd/user/cortex-replay.path" <<EOF
[Unit]
Description=Cortex production corpus replay requests
[Path]
PathExists=$base/replay-control/request
[Install]
WantedBy=default.target
EOF
cat > "$HOME/.config/systemd/user/cortex-replay.service" <<EOF
[Unit]
Description=Replay the production Cortex corpus
[Service]
Type=oneshot
ExecStart=/bin/bash $release/uat/run.sh --run
EOF
cd "$base"
test -e "rollback/before-$tag.env" || cp -p .env "rollback/before-$tag.env"
sed -i "s/^CORTEX_TAG=.*/CORTEX_TAG=$tag/" .env
args=(-f compose.yaml -f replay-ui.yaml)

docker compose -p cortex "${args[@]}" up -d --no-deps server
cat > "$HOME/.config/systemd/user/cortex-local-model.service" <<EOF
[Unit]
Description=Cortex leased local inference
[Service]
ExecStart=/bin/bash $release/uat/local-model.sh
Restart=on-failure
RestartSec=10
[Install]
WantedBy=default.target
EOF
systemctl --user daemon-reload
systemctl --user enable --now cortex-local-model.service
systemctl --user enable --now cortex-replay.path
