# Deep Abyss agent instructions

## Live development preview

For every task that changes gameplay, mechanics, VFX, visuals, or UI, keep a visible live preview open in the Codex in-app browser so the user can watch the changes while the agent works.

- Before editing, reuse the project's running Vite dev server or start it with `npm run dev` (default URL: `http://127.0.0.1:3000`). Avoid starting duplicate servers.
- Open or reuse a visible in-app browser tab in the right-hand Codex panel. Show the relevant playable scene (`/play`), visual showcase (`/visual-showcase.html`), or focused mechanic demo when one exists.
- Keep the preview visible throughout implementation. Let Vite's hot reload apply changes automatically, and reload the page when necessary to verify the latest code.
- After implementation, verify the result in the browser and leave the relevant preview open for the user. Keep the dev server running. Mark the tab as a deliverable when browser tools support it.
