#!/usr/bin/env bash
# Manual lifecycle for the existing Z440 installation.
set -euo pipefail
base="$HOME/cortex"
units="$HOME/.config/systemd/user"
here=$(cd "$(dirname "$0")" && pwd -P)
core=(cortex-stack.service cortex-local-model.service cortex-passage-encoder.service)
jobs=(cortex-import-worker cortex-nuresa-sync cortex-passage-index cortex-replay)
triggers=(cortex-import-worker.timer cortex-nuresa-sync.timer cortex-passage-index.timer cortex-replay.path)
ctl() { systemctl --user "$@"; }
fail() { echo "$*" >&2; exit 1; }

# An SSH or tmux shell can inherit a stale address for a healthy user manager.
case ${1:-} in
  install|start|stop|status)
    if ! ctl show --property=Version --value >/dev/null 2>&1; then
      export XDG_RUNTIME_DIR="/run/user/$(id -u)"
      export DBUS_SESSION_BUS_ADDRESS="unix:path=$XDG_RUNTIME_DIR/bus"
      ctl show --property=Version --value >/dev/null ||
        fail "Cannot reach the systemd user manager. Reconnect as the Cortex service user and check systemctl --user status."
    fi ;;
esac

case ${1:-} in
  help|-h|--help)
    cat <<'HELP'
Usage: ./cortex.sh COMMAND

  install  Build this revision, migrate the database and install the services.
  start    Start core services and enabled ingestion schedules.
  stop     Stop Cortex schedules, jobs and core services.
  status   Show Cortex systemd user units.
  help     Show this help (-h or --help).
HELP
    exit 0 ;;
  start)
    ctl start "${core[@]}"
    for unit in "${triggers[@]}"; do
      if ctl is-enabled --quiet "$unit"; then ctl start "$unit"; fi
    done
    exit ;;
  stop)
    ctl stop "${triggers[@]}"
    ctl stop "${jobs[@]/%/.service}"
    ctl stop cortex-local-model.service cortex-passage-encoder.service
    ctl stop cortex-stack.service
    exit ;;
  status)
    exec systemctl --user --no-pager list-units --all 'cortex*' ;;
  install) ;;
  *) fail "Usage: bash cortex.sh {install|start|stop|status}" ;;
esac

# Use the checked-out revision even if the operator runs this from elsewhere.
tag=$(git -C "$here" rev-parse HEAD)
[[ -z $(git -C "$here" status --porcelain) ]] || fail "Install from a clean checkout."
release="$base/releases/$tag"
for path in .env config.yaml compose.yaml replay-ui.yaml deploy/hindsight.env deploy/hindsight-image.env; do
  [[ -r "$base/$path" ]] || fail "Missing existing Z440 configuration: $base/$path"
done
mkdir -p "$base/releases" "$base/rollback" "$units"
exec 9>"$base/.install.lock"
flock -n 9 || fail "Another install is running."
# Save active schedules until a successful cutover, including across retries.
pending="$base/.install-resume-triggers"
tmp=$(mktemp -d "$base/releases/.install.XXXXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
active=$(ctl list-units --state=active,activating --plain --no-legend "${triggers[@]}")
for unit in "${triggers[@]}"; do
  if awk -v u="$unit" '$1==u {found=1} END {exit !found}' <<< "$active"; then
    if ! grep -Fqx "$unit" "$pending" 2>/dev/null; then echo "$unit" >> "$pending"; fi
  fi
done
stop_loaded() {
  local listing unit
  listing=$(ctl list-units --all --plain --no-legend "$@")
  for unit in "$@"; do
    if awk -v u="$unit" '$1==u && $2!="not-found" {found=1} END {exit !found}' <<< "$listing"; then
      ctl stop "$unit"
    fi
  done
}
stop_loaded "${triggers[@]}"
stop_loaded "${jobs[@]/%/.service}" cortex-local-model.service cortex-passage-encoder.service cortex-stack.service
# Older installations started these Compose projects outside of systemd.
bash "$here/deploy/z440-service.sh" stop-stack

if [[ ! -d "$release" ]]; then
  git -C "$here" archive "$tag" | tar -x -C "$tmp"
  mv "$tmp" "$release"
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

# Retain site-specific environment and resource settings. Override obsolete
# release paths even on machines with older service drop-ins.
for name in stack local-model passage-encoder import-worker nuresa-sync passage-index replay; do
  unit="cortex-$name.service"
  case "$name" in
    local-model|passage-encoder) type=simple ;;
    *) type=oneshot ;;
  esac
  if [[ ! -e "$units/$unit" ]] && ! ctl cat "$unit" >/dev/null 2>&1; then
    printf '[Unit]\nDescription=Cortex %s\n[Service]\nType=%s\n[Install]\nWantedBy=default.target\n' "$name" "$type" > "$units/$unit"
  fi
  # The first manual installer could replace the base encoder unit with an
  # empty template. Recover the site settings before reloading systemd.
  if [[ $name == passage-encoder ]] && grep -qx 'Description=Cortex passage-encoder' "$units/$unit"; then
    backup="$base/rollback/logging-2bef9fe-1798399872/$unit"
    if [[ -r $backup ]]; then
      cp -p "$backup" "$units/$unit"
    fi
  fi
  mkdir -p "$units/$unit.d"
  {
    printf '[Service]\nWorkingDirectory=%s\nExecStart=\nExecStart=/bin/bash "%s/deploy/z440-service.sh" %s\n' "$release" "$release" "$name"
    if [[ $type == simple ]]; then
      printf 'Restart=on-failure\nRestartSec=3\n'
    fi
    if [[ $name == import-worker ]]; then
      printf 'ExecStop=\nExecStop=-/snap/bin/docker stop cortex-scheduled-import\n'
    fi
    if [[ $name == stack ]]; then
      printf 'RemainAfterExit=yes\nExecStop=\nExecStop=/bin/bash "%s/deploy/z440-service.sh" stop-stack\nTimeoutStartSec=300\n' "$release"
    fi
  } > "$units/$unit.d/zz-manual-release.conf"
done
for item in import-worker:1min nuresa-sync:15min passage-index:5min; do
  name=${item%:*}; interval=${item#*:}; unit="cortex-$name.timer"
  if [[ ! -e "$units/$unit" ]] && ! ctl cat "$unit" >/dev/null 2>&1; then
    printf '[Unit]\nDescription=Cortex %s schedule\n[Timer]\nOnActiveSec=%s\nOnUnitInactiveSec=%s\n[Install]\nWantedBy=timers.target\n' "$name" "$interval" "$interval" > "$units/$unit"
  fi
done
if [[ ! -e "$units/cortex-replay.path" ]] && ! ctl cat cortex-replay.path >/dev/null 2>&1; then
  printf '[Unit]\nDescription=Cortex replay requests\n[Path]\nPathExists=%s/replay-control/request\n[Install]\nWantedBy=default.target\n' "$base" > "$units/cortex-replay.path"
fi
ctl daemon-reload
ctl enable "${core[@]}"
ctl start cortex-stack.service
ctl start cortex-local-model.service cortex-passage-encoder.service
for unit in "${triggers[@]}"; do
  if [[ -f $pending ]] && grep -Fqx "$unit" "$pending"; then ctl start "$unit"; fi
done
rm -f -- "$pending"
echo "Installed Cortex $tag"
