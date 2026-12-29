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
case "$2" in
  show) [[ ${MOCK_BUS_DOWN:-0} != 1 ]] ;;
  list-units)
    for unit in "${@:3}"; do
      if [[ $unit == cortex-import-worker.service || $unit == cortex-passage-index.timer ]]; then
        echo "$unit loaded active running"
      fi
    done ;;
  is-enabled) [[ $4 == cortex-passage-index.timer ]] ;;
  is-active|cat) exit 3 ;;
esac
MOCK
cat > "$tmp/bin/docker" <<'MOCK'
#!/usr/bin/env bash
echo "$*" >> "$TRACE"
if [[ ${MOCK_BUILD_FAIL:-0} == 1 && $1 == build ]]; then exit 1; fi
MOCK
chmod +x "$tmp/bin/"*
for arg in help -h --help; do
  output=$(bash "$root/cortex.sh" "$arg")
  grep -q "Usage: ./cortex.sh COMMAND" <<< "$output"
done
[[ ! -e "$TRACE" ]]
if MOCK_BUS_DOWN=1 bash "$root/cortex.sh" install 2>/dev/null; then exit 1; fi
[[ $(wc -l < "$TRACE") -eq 2 && ! -d "$HOME/cortex/releases" ]]
bash "$root/cortex.sh" start
grep -qx -- '--user start cortex-passage-index.timer' "$TRACE"
if grep -Eq -- '--user start cortex-(import-worker.timer|replay.path)' "$TRACE"; then exit 1; fi
bash "$root/cortex.sh" stop
grep -qx -- '--user stop cortex-import-worker.service cortex-nuresa-sync.service cortex-passage-index.service cortex-replay.service' "$TRACE"
bash "$root/deploy/z440-service.sh" stack
bash "$root/deploy/z440-service.sh" stop-stack
grep -q 'cortex-hindsight .* up -d$' "$TRACE"
grep -q 'replay-ui.yaml stop$' "$TRACE"
grep -q 'hindsight.compose.yaml stop$' "$TRACE"
echo 'Lifecycle command checks passed'

checkout="$tmp/checkout"
mkdir -p "$checkout/deploy" "$HOME/cortex/deploy"
cp "$root/cortex.sh" "$checkout/"
cp "$root/deploy/z440-service.sh" "$checkout/deploy/"
git -C "$checkout" init -q
git -C "$checkout" add .
git -C "$checkout" -c user.name=test -c user.email=test@localhost commit -qm fixture
for file in config.yaml compose.yaml replay-ui.yaml deploy/hindsight.env deploy/hindsight-image.env; do
  touch "$HOME/cortex/$file"
done
echo CORTEX_TAG=previous > "$HOME/cortex/.env"
for tool in npm flock; do
  printf '#!/usr/bin/env bash\nexit 0\n' > "$tmp/bin/$tool"
  chmod +x "$tmp/bin/$tool"
done
encoder=cortex-passage-encoder.service
units="$HOME/.config/systemd/user"
backup="$HOME/cortex/rollback/logging-2bef9fe-1798399872"
mkdir -p "$units" "$backup"
echo 'Description=Cortex passage-encoder' > "$units/$encoder"
echo 'Environment=CORTEX_EMBED_PORT=48935' > "$backup/$encoder"
echo 'Description=Site unit' > "$units/cortex-local-model.service"
: > "$TRACE"
if MOCK_BUILD_FAIL=1 bash "$checkout/cortex.sh" install; then exit 1; fi
grep -qx cortex-passage-index.timer "$HOME/cortex/.install-resume-triggers"
if grep -q -- '--user start' "$TRACE"; then exit 1; fi
: > "$TRACE"
bash "$checkout/cortex.sh" install
awk '/--user stop cortex-passage-index.timer/ {t=NR}
     /--user stop cortex-import-worker.service/ {j=NR}
     /hindsight.compose.yaml stop$/ {s=NR}
     /^build --target server/ {b=NR}
     /server node src\/migrate.mjs/ {m=NR}
     /--user start cortex-stack.service/ {c=NR}
     /--user start cortex-passage-index.timer/ {r=NR}
     END {exit !(t && t<j && j<s && s<b && b<m && m<c && c<r)}' "$TRACE"
[[ ! -e "$HOME/cortex/.install-resume-triggers" ]]
cmp "$backup/$encoder" "$units/$encoder"
grep -qx 'Description=Site unit' "$units/cortex-local-model.service"
tag=$(git -C "$checkout" rev-parse HEAD)
grep -qx "CORTEX_TAG=$tag" "$HOME/cortex/.env"
grep -qx CORTEX_TAG=previous "$HOME/cortex/rollback/before-$tag.env"
grep -q 'server node src/migrate.mjs' "$TRACE"
grep -q "$tag/deploy/z440-service.sh" "$HOME/.config/systemd/user/cortex-replay.service.d/zz-manual-release.conf"
echo 'Mock installation checks passed'