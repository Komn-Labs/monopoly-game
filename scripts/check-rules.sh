#!/usr/bin/env bash
# Checks the project rules (see CLAUDE.md) that a simple search can catch.
# CI runs this on every pull request. Run it yourself with: npm run check:rules
#
# Rule 6 (no browser or Node APIs in shared/) is checked by `npm run typecheck`:
# shared's tsconfig has no DOM or Node types.
set -uo pipefail
cd "$(dirname "$0")/.."

failed=0
problem() {
  echo "✗ $1"
  printf '%s\n' "$2" | sed 's/^/    /'
  failed=1
}

# Rule 3: every cash change goes through transfer()/payFee() in rules/money.ts.
# Tests may set cash directly to build a situation. client/src/game/eventQueue.ts
# replays the engine's `payment` events onto a display copy (the "view"), which
# is replaced by the engine's own state when playback ends: it decides nothing.
hits=$(grep -rnE '\.cash[[:space:]]*([-+*/]=|=[^=])|\.cash(\+\+|--)' shared/src client/src server/src \
  --include='*.ts' --include='*.tsx' \
  | grep -vE '^shared/src/rules/money\.ts:|\.test\.tsx?:|^shared/src/testUtils\.ts:|^client/src/game/eventQueue\.ts:' || true)
[ -n "$hits" ] && problem "Cash changed outside rules/money.ts: use transfer() or payFee()" "$hits"

# Rule 4: game randomness comes from state.rng (rollGameDice, nextRandom, shuffle).
# Allowed: rng.ts (randomSeed picks a seed for a new game) and movement.ts (the
# rollDice helper takes the generator as a parameter; Math.random is only its default).
hits=$(grep -rn 'Math\.random' shared/src --include='*.ts' \
  | grep -vE '^shared/src/(rng|movement)\.ts:|\.test\.ts:' || true)
[ -n "$hits" ] && problem "Math.random() in shared/: use the game's generator (state.rng)" "$hits"

# No AI attribution in commits or the pull request description (CI sets these).
attribution='co-authored-by:.*(claude|anthropic)|generated with .*claude'
if [ -n "${BASE_SHA:-}" ] && [ -n "${HEAD_SHA:-}" ]; then
  for commit in $(git rev-list "$BASE_SHA..$HEAD_SHA"); do
    line=$(git log -1 --format=%B "$commit" | grep -iE "$attribution" || true)
    [ -n "$line" ] && problem "Commit $(git log -1 --format='%h %s' "$commit") has an attribution line" "$line"
  done
fi
if [ -n "${PR_BODY:-}" ]; then
  line=$(printf '%s\n' "$PR_BODY" | grep -iE "$attribution" || true)
  [ -n "$line" ] && problem "The pull request description has an attribution line" "$line"
fi

if [ "$failed" -ne 0 ]; then
  echo
  echo "Project rules: FAILED (see CLAUDE.md)"
  exit 1
fi
echo "✓ Project rules: all passed"
