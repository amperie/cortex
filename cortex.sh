#!/usr/bin/env bash
# Manual lifecycle for the existing Z440 installation.
set -euo pipefail
legacy="$HOME/.config/systemd/user"
units=/etc/systemd/system
here=$(cd "$(dirname "$0")" && pwd -P)
core=(cortex-stack.service cortex-local-model.service cortex-passage-encoder.service cortex-container-monitor.service)
jobs=(cortex-automated-ingest cortex-manual-ingest cortex-import-worker cortex-source-sync cortex-passage-index cortex-replay)
triggers=(cortex-automated-ingest.timer cortex-manual-ingest.path cortex-import-worker.timer cortex-source-sync.timer cortex-passage-index.timer cortex-replay.path)
ctl() { sudo systemctl "$@"; }
userctl() {
  XDG_RUNTIME_DIR="/run/user/$(id -u)" DBUS_SESSION_BUS_ADDRESS="unix:path=/run/user/$(id -u)/bus" systemctl --user "$@"
}
fail() { echo "$*" >&2; exit 1; }

case ${1:-} in
  help|-h|--help)
    cat <<'HELP'
Usage: ./cortex.sh COMMAND

  install  Build this revision, migrate the database and install the services.
  up       Start core services and enabled ingestion schedules (alias: start).
  down     Stop Cortex schedules, jobs and core services (alias: stop).
  status   Show Cortex system-wide units.
  help     Show this help (-h or --help).
HELP
    exit 0 ;;
  up|start) ctl start cortex-stack.service; exit ;;
  down|stop) ctl stop cortex-stack.service; exit ;;
  status)
    exec systemctl --no-pager list-units --all 'cortex*' ;;
  install) ;;
  *) fail "Usage: bash cortex.sh {install|up|down|start|stop|status}" ;;
esac

[[ $(id -u) != 0 ]] || fail "Run as the Cortex service account. The installer invokes sudo for systemd."
base=$(python3 "$here/deploy/render-platform.py" "$here/config.yaml" --home)
sudo -v
service_user=$(id -un)
# Use the checked-out revision even if the operator runs this from elsewhere.
tag=$(git -C "$here" rev-parse HEAD)
[[ -z $(git -C "$here" status --porcelain) ]] || fail "Install from a clean checkout."
[[ -n $(git -C "$here" for-each-ref --contains "$tag" --format='%(refname)' refs/remotes/origin/) ]] ||
  fail "Push this revision to origin and fetch it in the install checkout first."
release="$base/releases/$tag"
mkdir -p "$base/releases" "$base/rollback"
for folder in replay-control drive-sources chat-originals; do
  sudo install -d -m 0755 -o "$service_user" -g "$(id -gn)" "$base/$folder"
done
exec 9>"$base/.install.lock"
flock -n 9 || fail "Another install is running."
all=("${triggers[@]}" "${jobs[@]/%/.service}" "${core[@]}")
tmp=$(mktemp -d "$base/releases/.install.XXXXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
export CORTEX_RELEASE="$release" CORTEX_TAG="$tag"
python3 "$here/deploy/render-platform.py" "$here/config.yaml" "$tmp/platform" "$tag"
. "$tmp/platform/native.env"
[[ -r "$SERVICE_SECRETS" ]] || fail "Missing service credentials: $SERVICE_SECRETS"
if [[ $MODEL_ENGINE == transformers ]] && ! "$MODEL_PYTHON" -c 'import torch, transformers, accelerate, bitsandbytes' 2>/dev/null; then
  [[ $MODEL_PYTHON == "$base/runtime/model-env/bin/python" ]] || fail "Provision the configured model interpreter: $MODEL_PYTHON"
  python3 -m venv "$base/runtime/model-env"
  "$MODEL_PYTHON" -m pip install 'torch>=2.4,<3' 'transformers>=4.45,<5' 'accelerate>=1,<2' 'bitsandbytes>=0.44,<1'
  "$MODEL_PYTHON" -c 'import torch, transformers, accelerate, bitsandbytes; assert torch.cuda.is_available(), "CUDA unavailable"'
fi
# Both managers can own units after an interrupted migration. Quiesce all
# triggers before stopping any jobs, and remove all legacy boot links.
quiesce() {
  local manager=$1 listing unit state
  shift
  listing=$("$manager" list-unit-files --no-legend)
  for unit in "$@"; do
    state=$(awk -v u="$unit" '$1==u {print $2; exit}' <<< "$listing")
    [[ -n $state ]] || continue
    "$manager" stop "$unit"
    case "$state" in
      enabled|linked) "$manager" disable "$unit" ;;
      enabled-runtime|linked-runtime) "$manager" disable --runtime "$unit" ;;
    esac
  done
}
managers=(ctl)
retired=(cortex-nuresa-sync.timer cortex-nuresa-sync.service)
for unit in "${all[@]}" "${retired[@]}"; do
  if [[ -e "$legacy/$unit" || -d "$legacy/$unit.d" ]]; then
    userctl show --property=Version --value >/dev/null || fail "Cannot retire the legacy user units. Check loginctl user-status $service_user."
    managers+=(userctl)
    break
  fi
done
for manager in "${managers[@]}"; do quiesce "$manager" cortex-nuresa-sync.timer "${triggers[@]}"; done
for manager in "${managers[@]}"; do quiesce "$manager" cortex-nuresa-sync.service "${jobs[@]/%/.service}" cortex-local-model.service cortex-passage-encoder.service cortex-container-monitor.service cortex-stack.service; done
# Older installations started these Compose projects outside of systemd.
CORTEX_RENDERED_DIR="$tmp/platform" bash "$here/deploy/z440-service.sh" stop-stack

if [[ ! -d "$release" ]]; then
  mkdir "$tmp/release"
  git -C "$here" archive "$tag" | tar -x -C "$tmp/release"
  mv "$tmp/release" "$release"
fi
cd "$release"
python3 deploy/render-platform.py "$here/config.yaml" "$release/.platform" "$tag"
npm ci --omit=dev --ignore-scripts
docker build --target server -t "$SERVER_IMAGE" .
docker build --target worker -t "$WORKER_IMAGE" .
export CORTEX_TAG="$tag"
# Same network, secrets and database as the actual server. No published ports.
docker compose --project-directory "$base" --env-file "$SERVICE_SECRETS" -f "$release/.platform/app.yaml" run --rm --no-deps -T server node src/migrate.mjs

if [[ ! -e "$base/rollback/before-$tag.env" ]]; then
  cp -p "$SERVICE_SECRETS" "$base/rollback/before-$tag.env"
fi
envtmp=$(mktemp "${SERVICE_SECRETS}.XXXXXXXX")
sed '/^CORTEX_TAG=/d' "$SERVICE_SECRETS" > "$envtmp"
printf '\nCORTEX_TAG=%s\n' "$tag" >> "$envtmp"
mv "$envtmp" "$SERVICE_SECRETS"

docker_unit=docker.service
if systemctl is-active --quiet snap.docker.dockerd.service; then
  docker_unit=snap.docker.dockerd.service
fi
for name in automated-ingest manual-ingest stack local-model passage-encoder container-monitor import-worker source-sync passage-index replay; do
  unit="cortex-$name.service"
  dropin="$units/$unit.d/10-migrated-environment.conf"
  if [[ -f "$dropin" ]]; then
    archive=$(mktemp -d "$base/rollback/environment-$name.XXXXXXXX")
    sudo mv -- "$dropin" "$archive/"
  fi
  {
    printf '[Unit]\nDescription=Cortex %s\nAfter=network-online.target\nWants=network-online.target\nRequiresMountsFor=%s\n' "$name" "$base"
    if [[ $name == stack ]]; then
      printf 'Wants=cortex-automated-ingest.timer\n'
      printf 'Wants=cortex-container-monitor.service\n'
      printf 'Wants=cortex-manual-ingest.path cortex-local-model.service cortex-passage-encoder.service\n'
    else
      printf 'PartOf=cortex-stack.service\nAfter=cortex-stack.service\nRequisite=cortex-stack.service\n'
    fi
    if [[ $name == stack || $name == import-worker || $name == replay ]]; then
      printf 'After=%s\nRequires=%s\n' "$docker_unit" "$docker_unit"
    fi
    printf '[Service]\nUser=%s\nEnvironment="HOME=%s"\nWorkingDirectory=%s\nExecStart=/bin/bash "%s/deploy/z440-service.sh" %s\n' "$service_user" "$HOME" "$release" "$release" "$name"
    case "$name" in
      local-model|passage-encoder|container-monitor) printf 'Type=simple\nRestart=on-failure\nRestartSec=%s\n' "$RESTART_SECONDS" ;;
      stack) printf 'Type=oneshot\nRemainAfterExit=yes\nTimeoutStartSec=%s\nExecStopPost=/bin/bash "%s/deploy/z440-service.sh" stop-stack\n' "$START_TIMEOUT_SECONDS" "$release" ;;
      import-worker) printf 'Type=oneshot\nExecStop=-/snap/bin/docker stop cortex-scheduled-import\n' ;;
      *) printf 'Type=oneshot\n' ;;
    esac
    if [[ $name == stack ]]; then printf '[Install]\nWantedBy=multi-user.target\n'; fi
  } > "$tmp/$unit"
done
for item in $SERVICE_SCHEDULES; do
  name=${item%:*}; interval=${item#*:}
  printf '[Unit]\nDescription=Cortex %s schedule\nPartOf=cortex-stack.service\nAfter=cortex-stack.service\nRequisite=cortex-stack.service\n[Timer]\nOnActiveSec=%s\nOnUnitInactiveSec=%s\n[Install]\nWantedBy=cortex-stack.service\n' "$name" "$interval" "$interval" > "$tmp/cortex-$name.timer"
done
printf '[Unit]\nDescription=Cortex replay requests\nPartOf=cortex-stack.service\nAfter=cortex-stack.service\nRequisite=cortex-stack.service\n[Path]\nPathExists=%s/replay-control/request\n[Install]\nWantedBy=cortex-stack.service\n' "$base" > "$tmp/cortex-replay.path"
printf '[Unit]\nDescription=Cortex manual ingest requests\nPartOf=cortex-stack.service\nAfter=cortex-stack.service\nRequisite=cortex-stack.service\n[Path]\nPathExists=%s/replay-control/manual-request\nPathExists=%s/replay-control/manual-refresh\n' "$base" "$base" > "$tmp/cortex-manual-ingest.path"
for unit in "${all[@]}"; do sudo install -m 0644 "$tmp/$unit" "$units/$unit"; done
for unit in "${retired[@]}"; do
  for path in "$units/$unit" "$units/$unit.d"; do
    if [[ -e $path || -L $path ]]; then
      archive=$(mktemp -d "$base/rollback/retired-$unit.XXXXXXXX")
      sudo mv -- "$path" "$archive/"
    fi
  done
done
ctl daemon-reload
if [[ ${#managers[@]} == 2 ]]; then
  archive=$(mktemp -d "$base/rollback/user-units-$tag.XXXXXXXX")
  for unit in "${all[@]}" "${retired[@]}"; do
    for path in "$legacy/$unit" "$legacy/$unit.d"; do
      if [[ -e $path || -L $path ]]; then mv -- "$path" "$archive/"; fi
    done
  done
  userctl daemon-reload
fi
ctl enable cortex-stack.service
ctl start cortex-stack.service
echo "Installed Cortex $tag. Check it with systemctl status cortex-stack."
