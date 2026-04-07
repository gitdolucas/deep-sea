# Inventory HUD

**Board-first** layout: **left mission rail** (citadel, waves, speed, send wave, leave mission), **right rail** for **shells**, **collapsible defenses inventory**, and the optional **hotkey hint** (`#hudHotkeyHint` while playing), and a **placed-defense detail** surface (`#defenseDetailBackdrop` + `#defenseDetailDrawer`). On **wide** viewports the detail panel is a **left slide-in** sheet; on **narrow** (`max-width: 720px`) mission chrome moves to a **condensed top strip**, armory to a **bottom dock**, and detail becomes a **bottom sheet** over the armory. Placement is defense-first: **quick tap** (~5px movement) still builds on the release cell; **press-hold** (longer on touch/pen) arms a **stronger zoom** and **stable** preview — the camera only re-aims after **0.3s** dwell on a **new** tile, **cruises** slowly, keeps ghost/rings on that tile until done, then **0.3s** settle before the next tile can take over; spend rules live in `GameSession`, `EconomyController`, `MapController`.

## HUD / UX rationale (evaluation summary)

- **Wallet / armory coupling:** Shell currency is primarily spent in the armory; keeping **`#statShells`** in the right rail (above the Defenses toggle) groups spend UI with defense cards. Citadel survival reads stay in the **left mission** stack with wave controls.
- **Hierarchy:** Display typography is reserved for high-impact labels (e.g. main menu title, armory toggle wordmark); body copy, stats, and card text use the UI sans for legibility at small sizes.
- **Narrow / mobile (`max-width: 720px`):** Mission controls stack as a **heavily condensed top** strip (`#hudMissionBarBody`): tighter padding/type, **Citadel** label screen-reader-only, short **Send** label (full phrase in **`aria-label`** on `#sendWave`), **Leave** icon with **`aria-label`**. A **`#btnMissionBarToggle`** row (hidden on desktop) **collapses the mission block upward** (`#hudMissionBarBody` hidden) leaving a slim bar with live citadel HP (`#missionBarCollapsedSummary`) and `localStorage` **`deepSeaMissionBarOpen`** (`"1"` expanded, `"0"` collapsed; default expanded). Armory docks to the **bottom**. Defense strip: `#defenseInventoryGrid` in `#defenseInventoryScrollWrap` with horizontal scroll + edge fades. **`--hud-bottom-stack-h`** reserves space for `#placementDock` / `#gameplayTips`. Defense detail: **bottom sheet** (see Breakpoints).
- **Sprite cohesion:** Card thumbnails keep pixelated rendering; UI uses a crisp sans plus sparse display accents so HUD does not fight billboard sprites.

## Layout (`#gameHud` in `index.html`)

| Region | Content |
|--------|---------|
| **Left mission rail (`#hudMissionRail`)** | Single glass panel (`.hud-mission-rail__panel`): **Mission stack** (`#hudMissionBarBody` > `.hud-mission-rail__mgmt`) — **Citadel** (`#statCastle`, `#citadelHpTrack`), wave progress (`#waveProgressHost`), speed (`#hudSpeed`), **Send** (`#sendWave`), **Leave** (`#btnMainMenu`). **Narrow:** **`#btnMissionBarToggle`** below the stack collapses to class **`hud-mission-rail--bar-collapsed`** on `#hudMissionRail`. |
| **Right rail (`#hudRightRail`)** | **Armory** panel (`.hud-right-rail__panel--armory`) — **Shells** (`#statShells`, `#statShellsRow`), **Defenses toggle** (`#btnDefensesToggle`, `aria-expanded`, controls `#section-armory`), optional hotkey hint (`#hudHotkeyHint` under the toggle while playing), **inventory grid** (`#defenseInventoryGrid`). The armory panel scrolls when needed. |
| **Placement dock (`#placementDock`, bottom center)** | Shown only while a defense **type** is selected for placement: hint (`#placementHint`), **Cancel placement** (`#invCancel`). While placing, `#gameHud` gets **`hud--placement-minimal`**: mission and armory **panels** hide (tips hidden too); dock + cancel stay so the player is never stranded. On narrow viewports, **`--hud-bottom-stack-h`** is cleared so the dock can sit lower. |
| **Defense detail** | **Backdrop** (`#defenseDetailBackdrop`) + **`role="dialog"`** panel (`#defenseDetailDrawer`, `aria-modal`, `aria-labelledby="defenseDetailTitle"`): opens when a **placed** defense is focused (tower tap). Details, **Targeting**, **Upgrade** (with current vs next level compare), **Salvage**, **Dismiss**. **Wide:** slides in from the **left**. **Narrow:** **bottom sheet** over the armory (`translateY`). While open, **Tab** cycles within the dialog and mission/armory rails are **`inert`** (progressive enhancement). Closes on backdrop tap, **Dismiss**, **Escape** (clears focus), or when the tower is removed. |

### Breakpoints

- **Wide (default desktop):** Side **mission** rail (left) and **armory** rail (right), full viewport height. Inventory grid **2 cards per row**; armory defaults **expanded** unless the user has stored a preference in `localStorage` (`deepSeaArmoryOpen`: `"1"` / `"0"`). Placed-defense detail: **left** drawer.
- **Narrow (`max-width: 720px`):** **Stacked HUD:** mission **top** bar — **dense** row+wrap (citadel, speed, send, leave, full-width wave), then **mission bar toggle** to hide/show the stack; **`deepSeaMissionBarOpen`** persists preference. Armory **bottom** dock (`max-height` ~`min(320px, 45dvh)`; shells + Defenses toggle; **`#section-armory`** scrolls vertically if needed). **`--hud-bottom-stack-h`** on `:root` for placement/tips. **Inventory:** horizontal scroller + edge fades. Armory defaults **collapsed** on first visit (`deepSeaArmoryOpen`). Placed-defense detail: **bottom sheet** (`overscroll-behavior: contain`); reduced motion disables sheet transition.

### Defenses toggle + placement

- Collapsing the armory **does not** cancel placement. **Cancel** remains on `#placementDock`, and **Escape** still clears placement.
- Expanding the armory is optional before picking a card; keyboard **1–6** still selects defenses when the match is **playing**.

## Inventory defense card

Each card (`[data-defense-card]`) includes:

- **1:1** icon/thumbnail (tower glyph),
- **Title** (`ARMORY_DISPLAY_NAME`),
- **Role tags** (1–2 chips from `ARMORY_ROLE_TAGS` in `src/game/defense-armory-meta.ts`),
- **Main perk** (one line from `ARMORY_CARD_PERK`),
- **Cost** accent (L1 build cost from `buildCostL1`).

**Click / tap** the card (`.pick`, `data-defense`) enters placement mode like the legacy hotbar. **Hotkeys 1–6** map to `ARMORY_DEFENSE_ORDER` via `hotbarIndexFromKey` (`src/game/hotbar-key.ts`).

## Keyboard

- **1–6** select/toggle the matching defense (same as clicking the card): only while outcome is **playing**; ignored with Ctrl/Cmd/Alt and on key repeat.

## Interaction model

### 1. Idle

- Right rail shows mission controls; armory may be collapsed (narrow default).
- Left drawer is closed; board has normal orbit unless a tower is focused (camera eases to focused tower).

### 2. Select a defense (placement mode)

- **Click** a card or press **1–6** → active placement type; selected card `aria-pressed="true"`.
- **Placement dock** appears (hint + cancel).
- Before hold: range rings follow the **hovered** tile. After hold **arms**: ghost appears on tiles committed by the **stability** pipeline (`GameApp`): rings/ghost track the **locked** cell, not live hover, during camera cruise and settle.

### 3–5. Tap, press-hold drag, commit, cancel

- **Quick tap (empty tile):** small movement (~5px), release → `tryPurchaseDefenseL1` on the cell under the cursor (no hold).
- **Press-hold:** ~180ms mouse / ~450ms touch–pen arms preview with a **fixed** ortho zoom toward `PLACEMENT_PREVIEW_ORTHO_ZOOM` (mouse) / `PLACEMENT_PREVIEW_ORTHO_ZOOM_TOUCH` (touch–pen, wider view) in `GameApp` (same framing no matter the zoom before hold). On arm, the camera **immediately** cruises to frame the first **buildable + affordable** cell under the pointer (or ray-picked from that contact if no move yet). Moving to a **different** tile still needs **0.3s** dwell; then cruise as before while ghost/rings **stay** on the tile; **0.3s** settle before another handoff. **Release** after arming commits the **locked** tile (or ray pick fallback).
- **Existing tower (while placing):** short tap still selects that tower; same ~5px threshold.
- **Escape**, **Cancel**, or same-type card toggle clears placement.

### Disabled / insufficient funds

- Card button **disabled** when not playing or when shells insufficient (unless already selected for placement). Status is reflected in `aria-label`.

### Defense focus — drawer + grid move

When a placed defense is focused, the **left drawer** opens. **Upgrade** → `tryUpgradeDefense`; **Salvage** → `trySalvageDefense`; **Targeting** cycles `cycleDefenseTargetMode`. (`GameSession.tryMoveDefenseStep` remains available for programmatic/tests use; the drawer no longer exposes a Move control.) Camera FOV/orbit behavior is unchanged (`GameApp.syncDefenseFocusCamera`).

## Architecture notes

- Do **not** duplicate combat math in HUD markup — costs and stats come from `buildCostL1`, `DefenseController.upgradeShellCost`, `buildPlacedDefenseTooltipSpec`, etc.
- **Orchestration:** `GameApp` drives DOM and calls `GameSession` only for mutations.
- **Accessibility:** defenses toggle uses `aria-controls` / `aria-expanded`; drawer uses `aria-modal` when open and focus moves to the dismiss control; respect `prefers-reduced-motion` for slide transitions.

## Relation to MVP UI

`GameApp` + `index.html`: Bloons-style rails with collapsible armory and left detail drawer; keyboard shortcuts preserved from the hotbar era.
