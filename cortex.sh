#!/usr/bin/env bash
# Manual lifecycle for the existing Z440 installation.
set -euo pipefail
base="$HOME/cortex"
legacy="$HOME/.config/systemd/user"
units=/etc/systemd/system
here=$(cd "$(dirname "$0")" && pwd -P)
core=(cortex-stack.service cortex-local-model.service cortex-passage-encoder.service)
jobs=(cortex-import-worker cortex-source-sync cortex-passage-index cortex-replay)
triggers=(cortex-import-worker.timer cortex-source-sync.timer cortex-passage-index.timer cortex-replay.path)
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
sudo -v
service_user=$(id -un)
# Use the checked-out revision even if the operator runs this from elsewhere.
tag=$(git -C "$here" rev-parse HEAD)
[[ -z $(git -C "$here" status --porcelain) ]] || fail "Install from a clean checkout."
[[ -n $(git -C "$here" for-each-ref --contains "$tag" --format='%(refname)' refs/remotes/origin/) ]] ||
  fail "Push this revision to origin and fetch it in the install checkout first."
release="$base/releases/$tag"
for path in .env config.yaml compose.yaml replay-ui.yaml deploy/hindsight.env deploy/hindsight-image.env; do
  [[ -r "$base/$path" ]] || fail "Missing existing Z440 configuration: $base/$path"
done
mkdir -p "$base/releases" "$base/rollback"
exec 9>"$base/.install.lock"
flock -n 9 || fail "Another install is running."
all=("${triggers[@]}" "${jobs[@]/%/.service}" "${core[@]}")
tmp=$(mktemp -d "$base/releases/.install.XXXXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
# Both managers can own units after an interrupted migration. Quiesce all
# triggers before stopping any jobs, and remove all legacy boot links.
quiesce() {
  local manager=$1 listing unit
  shift
  listing=$("$manager" list-unit-files --no-legend)
  for unit in "$@"; do
    if awk -v u="$unit" '$1==u {found=1} END {exit !found}' <<< "$listing"; then
      "$manager" stop "$unit"
      "$manager" disable "$unit"
    fi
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
for manager in "${managers[@]}"; do quiesce "$manager" cortex-nuresa-sync.service "${jobs[@]/%/.service}" cortex-local-model.service cortex-passage-encoder.service cortex-stack.service; done
# Older installations started these Compose projects outside of systemd.
bash "$here/deploy/z440-service.sh" stop-stack

if [[ ! -d "$release" ]]; then
  mkdir "$tmp/release"
  git -C "$here" archive "$tag" | tar -x -C "$tmp/release"
  mv "$tmp/release" "$release"
fi
cd "$release"
npm ci --omit=dev --ignore-scripts
docker build --target server -t "ghcr.io/amperie/cortex-server:$tag" .
docker build --target worker -t "ghcr.io/amperie/cortex-worker:$tag" .
export CORTEX_TAG="$tag"
# Same network, secrets and database as the actual server. No published ports.
docker compose --project-directory "$base" -p cortex -f "$base/compose.yaml" -f "$base/replay-ui.yaml" run --rm --no-deps -T server node src/migrate.mjs

if [[ ! -e "$base/rollback/before-$tag.env" ]]; then
  cp -p "$base/.env" "$base/rollback/before-$tag.env"
fi
envtmp=$(mktemp "$base/.env.XXXXXXXX")
sed '/^CORTEX_TAG=/d' "$base/.env" > "$envtmp"
printf '\nCORTEX_TAG=%s\n' "$tag" >> "$envtmp"
mv "$envtmp" "$base/.env"

# Copy only host environment settings, never legacy executable directives.
# Keep the migrated settings separate so subsequent installs preserve them.
for name in stack local-model passage-encoder import-worker source-sync passage-index replay; do
  unit="cortex-$name.service"
  if [[ -f "$legacy/$unit" ]]; then
    source_unit="$legacy/$unit"
    backup="$base/rollback/logging-2bef9fe-1798399872/$unit"
    if [[ $name == passage-encoder && -r $backup ]] && grep -qx 'Description=Cortex passage-encoder' "$source_unit"; then
      source_unit="$backup"
    fi
    echo '[Service]' > "$tmp/site.conf"
    for file in "$source_unit" "$legacy/$unit.d/"*.conf; do
      if [[ -f $file ]]; then sed -n '/^Environment\(File\)\?=/p' "$file" >> "$tmp/site.conf"; fi
    done
    sudo install -d "$units/$unit.d"
    sudo install -m 0600 "$tmp/site.conf" "$units/$unit.d/10-migrated-environment.conf"
  fi
  {
    printf '[Unit]\nDescription=Cortex %s\nAfter=network-online.target\nWants=network-online.target\nRequiresMountsFor=%s\n' "$name" "$base"
    if [[ $name == stack ]]; then
      printf 'Wants=cortex-local-model.service cortex-passage-encoder.service\n'
    else
      printf 'PartOf=cortex-stack.service\nAfter=cortex-stack.service\nRequisite=cortex-stack.service\n'
    fi
    if [[ $name == stack || $name == import-worker || $name == replay ]]; then
      printf 'After=snap.docker.dockerd.service\nWants=snap.docker.dockerd.service\n'
    fi
    printf '[Service]\nUser=%s\nEnvironment="HOME=%s"\nWorkingDirectory=%s\nExecStart=/bin/bash "%s/deploy/z440-service.sh" %s\n' "$service_user" "$HOME" "$release" "$release" "$name"
    case "$name" in
      local-model|passage-encoder) printf 'Type=simple\nRestart=on-failure\nRestartSec=3\n' ;;
      stack) printf 'Type=oneshot\nRemainAfterExit=yes\nTimeoutStartSec=300\nExecStopPost=/bin/bash "%s/deploy/z440-service.sh" stop-stack\n' "$release" ;;
      import-worker) printf 'Type=oneshot\nExecStop=-/snap/bin/docker stop cortex-scheduled-import\n' ;;
      *) printf 'Type=oneshot\n' ;;
    esac
    if [[ $name == stack ]]; then printf '[Install]\nWantedBy=multi-user.target\n'; fi
  } > "$tmp/$unit"
done
for item in import-worker:1min source-sync:15min passage-index:5min; do
  name=${item%:*}; interval=${item#*:}
  printf '[Unit]\nDescription=Cortex %s schedule\nPartOf=cortex-stack.service\nAfter=cortex-stack.service\nRequisite=cortex-stack.service\n[Timer]\nOnActiveSec=%s\nOnUnitInactiveSec=%s\n[Install]\nWantedBy=cortex-stack.service\n' "$name" "$interval" "$interval" > "$tmp/cortex-$name.timer"
done
printf '[Unit]\nDescription=Cortex replay requests\nPartOf=cortex-stack.service\nAfter=cortex-stack.service\nRequisite=cortex-stack.service\n[Path]\nPathExists=%s/replay-control/request\n[Install]\nWantedBy=cortex-stack.service\n' "$base" > "$tmp/cortex-replay.path"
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
