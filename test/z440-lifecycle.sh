#!/usr/bin/env bash
# Test the service boundary without touching Docker, a database or systemd.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/bin" "$tmp/home/cortex"
export HOME="$tmp/home" PATH="$tmp/bin:$PATH" TRACE="$tmp/trace"
cat > "$tmp/bin/systemctl" <<'MOCK'
#!/usr/bin/env bash
echo "$*" >> "$TRACE"
if [[ $1 == --user ]]; then
  [[ $DBUS_SESSION_BUS_ADDRESS == "unix:path=/run/user/$(id -u)/bus" ]] || exit 1
  shift
fi
case "$1" in
  show) [[ ${MOCK_BUS_DOWN:-0} != 1 ]] ;;
  list-unit-files)
    [[ $# == 2 ]] || exit 1
    printf "%s enabled enabled\n" cortex-passage-index.timer cortex-nuresa-sync.timer
    printf "%s static -\n" cortex-import-worker.service cortex-local-model.service cortex-nuresa-sync.service
    echo 'cortex-source-sync.timer enabled-runtime disabled' ;;
  disable) [[ $* != *'.service' ]] || exit 1 ;;
  is-enabled) [[ $3 == cortex-passage-index.timer ]] ;;
esac
MOCK
cat > "$tmp/bin/sudo" <<'MOCK'
#!/usr/bin/env bash
case "$1" in
  -v) exit 0 ;;
  install)
    args=()
    for arg in "${@:2}"; do args+=("${arg/#\/etc\/systemd\/system/$HOME/system-units}"); done
    exec install "${args[@]}" ;;
  mv|systemctl) exec "$@" ;;
  *) exit 1 ;;
esac
MOCK
cat > "$tmp/bin/docker" <<'MOCK'
#!/usr/bin/env bash
echo "$*" >> "$TRACE"
if [[ ${MOCK_BUILD_FAIL:-0} == 1 && $1 == build ]]; then exit 1; fi
if [[ ${MOCK_APP_STOP_FAIL:-0} == 1 && $* == *"app.yaml stop" ]]; then exit 1; fi
MOCK
chmod +x "$tmp/bin/"*
for arg in help -h --help; do
  output=$(bash "$root/cortex.sh" "$arg")
  grep -q "Usage: ./cortex.sh COMMAND" <<< "$output"
done
[[ ! -e "$TRACE" ]]
for command in up start; do bash "$root/cortex.sh" "$command"; done
grep -qx -- 'start cortex-stack.service' "$TRACE"
if grep -Eq -- 'start cortex-(import-worker.timer|replay.path)' "$TRACE"; then exit 1; fi
for command in down stop; do bash "$root/cortex.sh" "$command"; done
grep -qx -- 'stop cortex-stack.service' "$TRACE"
export CORTEX_RENDERED_DIR="$tmp/platform"
python3 "$root/deploy/render-platform.py" "$root/config.yaml" "$CORTEX_RENDERED_DIR" fixture
bash "$root/deploy/z440-service.sh" stack
bash "$root/deploy/z440-service.sh" stop-stack
grep -q 'hindsight.yaml up -d$' "$TRACE"
grep -qx 'info' "$TRACE"
grep -q 'app.yaml stop$' "$TRACE"
grep -q 'hindsight.yaml stop$' "$TRACE"
: > "$TRACE"
if MOCK_APP_STOP_FAIL=1 bash "$root/deploy/z440-service.sh" stop-stack; then exit 1; fi
grep -q 'hindsight.yaml stop$' "$TRACE"
echo 'Lifecycle command checks passed'

checkout="$tmp/checkout"
mkdir -p "$checkout/deploy" "$HOME/cortex/deploy"
sed 's|^units=/etc/systemd/system$|units="$HOME/system-units"|' "$root/cortex.sh" > "$checkout/cortex.sh"
cp "$root/deploy/z440-service.sh" "$root/deploy/render-platform.py" "$checkout/deploy/"
cp "$root/config.yaml" "$root/.gitignore" "$checkout/"
git -C "$checkout" init -q
git -C "$checkout" add .
git -C "$checkout" -c user.name=test -c user.email=test@localhost commit -qm fixture
git init -q --bare "$tmp/origin.git"
git -C "$checkout" remote add origin "$tmp/origin.git"
: > "$TRACE"
if bash "$checkout/cortex.sh" install; then exit 1; fi
[[ ! -s "$TRACE" ]]
git -C "$checkout" push -q origin HEAD:refs/heads/main
printf "%s\n" CORTEX_TAG=previous WORKER_TOKEN=test-worker HINDSIGHT_API_DATABASE_URL=postgresql://test > "$checkout/.env"
for tool in npm flock; do
  printf '#!/usr/bin/env bash\nexit 0\n' > "$tmp/bin/$tool"
  chmod +x "$tmp/bin/$tool"
done
# Unit installation only needs a provisioned model runtime in this fixture.
mkdir -p "$HOME/cortex/runtime/model-env/bin"
printf '#!/usr/bin/env bash\nexit 0\n' > "$HOME/cortex/runtime/model-env/bin/python"
chmod +x "$HOME/cortex/runtime/model-env/bin/python"
encoder=cortex-passage-encoder.service
units="$HOME/.config/systemd/user"
backup="$HOME/cortex/rollback/logging-2bef9fe-1798399872"
mkdir -p "$units" "$backup"
echo 'Description=Cortex passage-encoder' > "$units/$encoder"
echo 'Environment=CORTEX_EMBED_PORT=48935' > "$backup/$encoder"
echo 'Description=Site unit' > "$units/cortex-local-model.service"
mkdir -p "$HOME/system-units"
for dir in "$units" "$HOME/system-units"; do
  touch "$dir/cortex-nuresa-sync.service" "$dir/cortex-nuresa-sync.timer"
done
if MOCK_BUS_DOWN=1 bash "$checkout/cortex.sh" install; then exit 1; fi
[[ -f "$units/$encoder" ]]
: > "$TRACE"
if MOCK_BUILD_FAIL=1 bash "$checkout/cortex.sh" install; then exit 1; fi
if grep -Eq '^(--user )?start ' "$TRACE"; then exit 1; fi
: > "$TRACE"
DBUS_SESSION_BUS_ADDRESS=unix:path=/stale bash "$checkout/cortex.sh" install
awk '/--user disable cortex-passage-index.timer/ {t=NR}
     /--user stop cortex-import-worker.service/ {j=NR}
     /hindsight.yaml stop$/ {s=NR}
     /^build --target server/ {b=NR}
     /server node src\/migrate.mjs/ {m=NR}
     /^start cortex-stack.service/ {c=NR}
     END {exit !(t && t<j && j<s && s<b && b<m && m<c)}' "$TRACE"
assert_core_only() {
  if grep -E '^(--user )?(enable|start) ' "$TRACE" | grep -E '(timer|\.path|import-worker|source-sync|nuresa-sync|passage-index|replay|local-model|passage-encoder)'; then exit 1; fi
}
assert_core_only
grep -qx 'stop cortex-local-model.service' "$TRACE"
grep -qx 'disable --runtime cortex-source-sync.timer' "$TRACE"
[[ ! -e "$units/$encoder" && -f "$HOME/system-units/cortex-replay.path" ]]
for dir in "$units" "$HOME/system-units"; do
  [[ ! -e "$dir/cortex-nuresa-sync.service" && ! -e "$dir/cortex-nuresa-sync.timer" ]]
done
for unit in "$HOME/system-units"/cortex-*; do
  [[ ! -f "$unit" || $unit == */cortex-stack.service ]] && continue
  grep -qx 'PartOf=cortex-stack.service' "$unit"
  grep -qx 'Requisite=cortex-stack.service' "$unit"
done
grep -qx 'WantedBy=cortex-stack.service' "$HOME/system-units/cortex-source-sync.timer"
grep -qx 'Wants=cortex-automated-ingest.timer' "$HOME/system-units/cortex-stack.service"
grep -qx 'Wants=cortex-container-monitor.service' "$HOME/system-units/cortex-stack.service"
grep -qx 'Restart=on-failure' "$HOME/system-units/cortex-container-monitor.service"
grep -qx 'OnUnitInactiveSec=1min' "$HOME/system-units/cortex-automated-ingest.timer"
grep -qx 'Wants=cortex-manual-ingest.path cortex-local-model.service cortex-passage-encoder.service' "$HOME/system-units/cortex-stack.service"
grep -qx 'Requires=snap.docker.dockerd.service' "$HOME/system-units/cortex-stack.service"
grep -qx 'After=snap.docker.dockerd.service' "$HOME/system-units/cortex-stack.service"
grep -qx "User=$(id -un)" "$HOME/system-units/$encoder"
grep -qx 'WantedBy=multi-user.target' "$HOME/system-units/cortex-stack.service"
[[ ! -e "$HOME/system-units/$encoder.d/10-migrated-environment.conf" ]]
grep -qx 'Description=Site unit' "$HOME"/cortex/rollback/user-units-*/cortex-local-model.service
tag=$(git -C "$checkout" rev-parse HEAD)
for image in server worker; do
  grep -Fxq "build --target $image -t ghcr.io/amperie/cortex-$image:$tag ." "$TRACE"
done
grep -Fxq "ExecStopPost=/bin/bash \"$HOME/cortex/releases/$tag/deploy/z440-service.sh\" stop-stack" "$HOME/system-units/cortex-stack.service"
for job in import-worker source-sync passage-index replay; do
  test -f "$HOME/system-units/cortex-$job.service"
done
if command -v systemd-analyze >/dev/null; then
  printf '[Service]\nExecStart=/bin/true\n' > "$HOME/system-units/snap.docker.dockerd.service"
  systemd-analyze verify "$HOME/system-units"/cortex-*.{service,timer,path}
fi
grep -Fq -- "--env-file $checkout/.env" "$TRACE"
grep -Fq '${WORKER_TOKEN:-}' "$HOME/cortex/releases/$tag/.platform/app.yaml"
grep -Fq '${HINDSIGHT_API_DATABASE_URL:?required}' "$HOME/cortex/releases/$tag/.platform/hindsight.yaml"
grep -qx "CORTEX_TAG=$tag" "$checkout/.env"
grep -qx CORTEX_TAG=previous "$HOME/cortex/rollback/before-$tag.env"
: > "$TRACE"
MOCK_BUS_DOWN=1 bash "$checkout/cortex.sh" install
assert_core_only
if grep -q -- '--user' "$TRACE"; then exit 1; fi
echo 'System-wide migration and repeat installation checks passed'
