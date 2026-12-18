#!/usr/bin/env bash
set -euo pipefail
# Import the already prepared commit without changing the current checkout.
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
branch="codex/bubble-burst-multilevel"
ref="refs/heads/$branch"
bundle="$here/bubble-burst-multilevel.bundle"
expected="$(cat "$here/bubble-burst-multilevel-commit.txt")"
git -C "$repo" bundle verify "$bundle"
if git -C "$repo" show-ref --verify --quiet "$ref"; then
  actual="$(git -C "$repo" rev-parse "$ref")"
  if [[ "$actual" != "$expected" ]]; then
    echo "A local branch named $branch already exists at $actual. Stopping without overwriting it." >&2
    exit 1
  fi
else
  git -C "$repo" fetch "$bundle" "$ref:$ref"
fi
git -C "$repo" push -u origin "$branch"
if command -v gh >/dev/null 2>&1 && gh auth status >/dev/null 2>&1; then
  if ! gh pr view "$branch" --repo gitdolucas/deep-sea --json url --jq .url 2>/dev/null; then
    gh pr create --repo gitdolucas/deep-sea --draft --base main --head "$branch" \
      --title "Add terrain-aware experimental Bubble Shotgun burst" \
      --body "Opt-in sequential burst with 10 projectiles, balanced damage, route locking, yaw/pitch tracking, terrain collisions, and comparison lab. Default spread unchanged. Integrated on main a9c4547. See docs/experiments/bubble-burst.md."
  fi
else
  printf '\nBranch pushed. Open the draft pull request at:\nhttps://github.com/gitdolucas/deep-sea/compare/main...codex/bubble-burst-multilevel?expand=1\n'
fi
