#!/usr/bin/env bash
set -euo pipefail

# Run from a terminal on the repository owner's machine, with GitHub access.
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
patch="$here/bubble-burst-multilevel.patch"
branch="codex/bubble-burst-multilevel"
worktree="$(dirname "$repo")/deep-sea-bubble-burst-pr"
git_bin="${GIT_BIN:-git}"
if ! "$git_bin" --version >/dev/null 2>&1 && [[ -x /Library/Developer/CommandLineTools/usr/bin/git ]]; then
  git_bin=/Library/Developer/CommandLineTools/usr/bin/git
fi

"$git_bin" -C "$repo" fetch origin main
if "$git_bin" -C "$repo" show-ref --verify --quiet "refs/heads/$branch" || [[ -e "$worktree" ]]; then
  printf 'Branch or worktree already exists; stopping without overwriting anything.\n' >&2
  exit 1
fi
"$git_bin" -C "$repo" worktree add -b "$branch" "$worktree" origin/main
"$git_bin" -C "$worktree" apply --check "$patch"
"$git_bin" -C "$worktree" apply --index "$patch"
"$git_bin" -C "$worktree" diff --cached --stat
"$git_bin" -C "$worktree" commit -m "Add terrain-aware experimental Bubble Shotgun burst"
"$git_bin" -C "$worktree" push -u origin "$branch"

if command -v gh >/dev/null 2>&1 && gh auth status >/dev/null 2>&1; then
  cd "$worktree"
  gh pr create --draft --base main --head "$branch" \
    --title "Add terrain-aware experimental Bubble Shotgun burst" \
    --body "Opt-in sequential burst with 10 projectiles, balanced damage, route locking, yaw/pitch tracking, terrain collisions, and comparison lab. Default spread unchanged. Verified against main 40ba771: 466 Vitest tests passed, production build passed. Full TypeScript check has errors outside the feature; interactive 3D review remains pending. See docs/experiments/bubble-burst.md."
else
  printf '\nBranch pushed. Open the draft pull request at:\nhttps://github.com/gitdolucas/deep-sea/compare/main...codex/bubble-burst-multilevel?expand=1\n'
fi
