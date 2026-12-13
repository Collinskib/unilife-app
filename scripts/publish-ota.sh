#!/usr/bin/env bash
# Publish an OTA update to production + preview for ALL runtimes in the fleet.
#
# Why two runtimes: vc1007 (the binary currently in the wild) embeds the
# fingerprint runtime 1a545415… and will only ever accept updates published
# under it. Builds after the appVersion-policy switch embed the app version
# (e.g. "1.0.0"). This script publishes under both so nobody is stranded.
#
# Once the next AAB has rolled out to testers, the bridge publish can be
# retired (delete section 2).
#
# Usage: scripts/publish-ota.sh "what changed"
set -euo pipefail
cd "$(dirname "$0")/.."
ALLOW_DIRTY=0
if [ "${1:-}" = "--allow-dirty" ]; then ALLOW_DIRTY=1; shift; fi
MSG="${1:?usage: scripts/publish-ota.sh [--allow-dirty] \"update message\"}"

# Serialize concurrent runs: the script swaps app.json's runtimeVersion
# mid-publish, so two overlapping runs clobber each other and every publish
# lands on the same runtime. A lock file makes the second run wait instead.
LOCK_DIR="$(git rev-parse --git-dir 2>/dev/null || echo /tmp)"
exec 9>"$LOCK_DIR/publish-ota.lock"
flock 9

# Refuse to publish a dirty tree: `eas update` bundles the working tree, NOT
# git HEAD, so half-finished edits ship to every device. A mid-refactor
# publish crash-looped the whole fleet once. Pass --allow-dirty only when you
# really mean it (e.g. republishing an emergency fix from a clean worktree
# whose only diff is intentional).
DIRTY=0
git diff --quiet && git diff --cached --quiet || DIRTY=1
[ -n "$(git ls-files --others --exclude-standard -- src app.json eas.json 2>/dev/null)" ] && DIRTY=1
if [ "$ALLOW_DIRTY" != 1 ] && [ "$DIRTY" = 1 ]; then
  echo "Refusing to publish: working tree has uncommitted changes." >&2
  echo "eas update bundles the working tree, not git HEAD — commit first," >&2
  echo "or pass --allow-dirty if the tree state is intentional." >&2
  git status --short | head -10 >&2
  exit 1
fi
BRIDGE_RUNTIME="1a545415f6be9b948b4c6c4b4c1f81f1d1e5fa9a"
BACKUP="$(mktemp)"
cp app.json "$BACKUP"
restore() { cp "$BACKUP" app.json; rm -f "$BACKUP"; }
trap restore EXIT

publish() {
  local branch
  for branch in production preview; do
    npx eas-cli@latest update --branch "$branch" --platform android \
      --environment "$branch" --message "$MSG" --non-interactive
  done
}

echo "== 1/2 appVersion runtime (current binaries) =="
publish

echo "== 2/2 bridge runtime $BRIDGE_RUNTIME (vc1007 fleet) =="
python3 - "$BRIDGE_RUNTIME" <<'PYEOF'
import json, sys
d = json.load(open('app.json'))
d['expo']['runtimeVersion'] = sys.argv[1]
json.dump(d, open('app.json', 'w'), indent=2)
open('app.json', 'a').write('\n')
PYEOF
publish

echo "Done — app.json restored."
