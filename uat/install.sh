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
python3 - "$base" <<'PY'
import json, pathlib,sys
root=pathlib.Path(sys.argv[1])
project=r"E:\Programming\NURESA"
goals="Retain durable experimental findings, methods, provenance, decisions and meaningful negative results."
catalog=json.loads((root/"deploy/cortex.yaml").read_text())
catalog["routes"]["local"]["model"]="microsoft/Phi-4-mini-instruct"
catalog["tasks"]["import_relevance"]["routes"]=["local","openai"]
catalog["tasks"]["import_relevance"]["maxAttempts"]=2
catalog["tasks"]["import_relevance"]["maxOutputTokens"]=256
catalog["tasks"]["chat_summary"].update(routes=["local","openai"],maxAttempts=2,maxOutputTokens=384)
catalog["tasks"]["answer_synthesis"].update(routes=["local","openai"],maxAttempts=2,maxOutputTokens=384)
(root/"replay-catalog.json").write_text(json.dumps(catalog))
real=root/"corpus-real-v3"/"real"
projects={json.loads(next(p.open(encoding="utf-8")))["payload"]["cwd"] for p in real.glob("*/*.jsonl")} if real.exists() else set()
(root/"replay-profiles.json").write_text(json.dumps([dict(account="codex-w11",project=p,goals=goals,queueUnresolved=p in projects,cloudDestinations=[] if p in projects else ["openai"])
                                                     for p in sorted(projects|{"canopy","estuary","transit",project})]))
PY
cat > "$base/replay-ui.yaml" <<'YAML'
services:
  server:
    environment:
      OPENAI_API_KEY: ${OPENAI_API_KEY:-}
      CORTEX_LLM_CONFIG: /etc/cortex/ingest-catalog.json
      CORTEX_MAINTENANCE_SCOPES: ${CORTEX_MAINTENANCE_SCOPES:-[]}
      CORTEX_EVIDENCE_SYNTHESIS: "1"
      CORTEX_RUN_PROFILES: /etc/cortex/replay-profiles.json
      CORTEX_REPLAY_CONTROL: /var/lib/cortex-replay
      CORTEX_LEASED_CHAT_URL: http://127.0.0.1:48931/v1/chat/completions
    volumes:
      - ./replay-catalog.json:/etc/cortex/ingest-catalog.json:ro
      - ./chat-originals:/var/lib/cortex-chats:ro
      - ./drive-sources:/var/lib/cortex-drive:ro
      - ./replay-control:/var/lib/cortex-replay
      - ./replay-profiles.json:/etc/cortex/replay-profiles.json:ro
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
