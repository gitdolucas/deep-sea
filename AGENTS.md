# Deep Abyss agent instructions

## Required workflow for every agent task

1. **Start from the latest main.** Create a fresh branch and worktree for each task. Replace `example-task` with a unique name. Work only in the new worktree.

   ```sh
   task=example-task
   git fetch origin main &&
     git worktree add --no-track -b "codex/$task" "$HOME/.codex/worktrees/$task/deep-sea" origin/main
   ```

2. **Show changes live in Codex.** Attach the worktree to the chat. Before the first edit, open the right-hand Codex panel and keep it visible throughout the task. For game changes, follow the preview instructions below. For all other changes, including documentation and configuration, show the worktree's live diff or the file being edited. Leave the final result open.
3. **Finish with a pull request.** Run the relevant checks, commit only the task's changes, and push the branch to `origin`. Open a pull request against `main`, attach it to the Codex chat, and share its link and the check results in the final reply.
4. **Sync local main after merging a pull request.** Fetch `origin/main` and fast-forward the local `main` branch, including its checked-out worktree if present. Preserve all uncommitted work; never force an update or discard changes. If the update cannot be completed safely, report the blocker.

## 3D models

- Target the realistic V2 models by default. For V2 enemies, use the matching V2 sheet and `assets/enemies/versions/v2/<id>/`. Keep classic and V1 assets intact unless the user explicitly targets them.
- Always use [$deep-sea-model-sheet](.agents/skills/deep-sea-model-sheet/SKILL.md) first when working with any Deep Sea model, including creation, edits, materials, rigging, animation, optimization, review and export. Find the matching version and consult its source art, views, measurements and inventory. Reuse current sheets. For model creation or changes, fill missing references needed for the work and keep affected artifacts in sync. Adapt the views to creatures, props and structures. A review alone does not require file changes.
- For 3D creation or modification, then use [$deep-sea-model](.agents/skills/deep-sea-model/SKILL.md). Derive the physical proportions, scale, posture, materials and attachments from that evidence. Compare the actual exported model with the references before delivery and report remaining discrepancies.

## Live game preview

For every task that changes gameplay, mechanics, VFX, visuals, or UI, use the Codex in-app browser for the live view.

- Before editing, reuse a running Vite server only if it serves the task's worktree. Otherwise, run `npm run dev` in that worktree. Use the URL Vite reports (default `http://127.0.0.1:3000`).
- Open or reuse a visible in-app browser tab in the right-hand Codex panel. Show the relevant playable scene (`/play`), visual showcase (`/visual-showcase.html`), or focused mechanic demo when one exists.
- Keep the preview visible throughout implementation. Let Vite's hot reload apply changes automatically, and reload the page when necessary to verify the latest code.
- After implementation, verify the result in the browser and leave the relevant preview open for the user. Mark the tab as a deliverable when browser tools support it.

## Local server lifetime

- Stop each Deep Sea dev or preview server after five minutes without use, even when its preview tab remains open. Restart it on demand.
- Count HTTP requests and interactive dev preview input as use. An open tab or Vite's automatic WebSocket pings alone do not count. Never send keepalive requests to bypass this limit.
- Apply this rule only to this project's local servers. Leave other projects and system services alone.
