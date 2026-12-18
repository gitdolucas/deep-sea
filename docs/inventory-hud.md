# Inventory HUD

The top bar shows Citadel HP, Shells, wave number and phase, preparation time, pause, speed, and Send wave. The board stays in the center. The Armory docks at the bottom.

| Region | Behavior |
|---|---|
| Vital HUD (`#hudMissionRail`) | Remains visible during placement and supply targeting. Preparation time comes from the wave director. The percentage shown during combat measures how many enemies have entered play. |
| Armory (`#hudRightRail`) | Horizontal, collapsible row with scrolling and edge fades when needed. `deepSeaArmoryOpen` stores the preference. The row defaults to collapsed at 720 px or narrower or in short landscape viewports (480 px high or less), and collapses when a defense is picked there. |
| Placement dock (`#placementDock`) | The selected defense, level, perk, range or aura, and projected cost sit above the Armory. The dock shows the aiming state and the Cancel action. |
| Defense details (`#defenseDetailDrawer`) | The drawer opens from the left on wide screens and as a scrollable sheet from the bottom at 720 px or narrower. The board and mission controls are inert while the modal is open. |

## Visual direction — Optical Glass

The live HUD uses smoked, desaturated glass surfaces, subtle hairline separators, matte sea-green action accents and muted brass for shells. Space Grotesk is used for labels and actions, with IBM Plex Mono for compact readouts. The Armory is one shared strip of defense slots, with independent tiles distinguished by separators, existing artwork, focus and selection states. The same treatment extends to forecasts, placement, quick actions, details, spells and HUD settings. Tutorial gold, error and danger colors remain distinct; the geometry, responsive layout, accessible labels and persisted preferences follow the existing HUD contract.

The mission briefing and match results share these materials and semantic accents. The briefing keeps the map, conditions, mission values, enemy variants and a durability bar in a scrollable area with Dive and Back always accessible. The result dialog keeps the session summary, shell savings and match statistics together, with fixed access to the applicable mission actions. Both adapt to landscape and portrait safe areas. Each enemy variant card shows its portrait, quantity, actual HP and shield ranges, speed and the proportional composition of its maximum HP and shield.

## Defense cards

Each card shows the level-one defense thumbnail, shortcut, name, and cost. The tooltip and accessible description give the perk, range, and damage or utility effect. Cards display the map's available defenses by ascending level-one build cost. Ties follow the map's order or the default Armory order. The standard armory shows Ink Veil as locked. It can be selected on maps that include it in their available defenses.

You can select an unaffordable defense to preview it. The card shows the shell deficit. The session checks funds and tile eligibility when you confirm a build. A tutorial objective can lock or fund specific builds.

## Next wave

Each upcoming spawn shows only the enemies assigned to its portal. Compact letters identify portals in map order, with numbers as a fallback after Z. Portraits distinguish variants and armor. Select a preview to see the full portal label, names and quantities in its roster.

Compact Optical Glass popup forecasts use a sea-green perimeter countdown and point directly to each portal. They stay adjacent to the portal, avoid HUD controls and each other, and use the roster when no adjacent slot fits. Open **Next wave** below the vital bar when a portal is off screen or its card has no clear space. The countdown follows the wave director. Each preview clears when its own portal starts releasing enemies.

## Spells

**Spells** opens the campaign mission spell choices after the tutorial. The panel shows each effect and its match-shell price. A successful cast spends that amount from the current mission and uses the mission's single cast. Opening the panel, aiming or an invalid target leaves shells intact. The Shell Shop is a spell catalogue and the stored campaign balance remains available.

Aim an area spell and click a valid tile with the mouse. On touch, tap a tile to preview and tap it again to cast. With the keyboard, aim, navigate to a tile with the arrow keys and press Enter. **Cancel aim** and **Escape** clear the preview. **Use Citadel Repair** restores Citadel HP when it is missing. The vital HUD remains available throughout.

## Combat readability and motion

- The Citadel shows a short local damage highlight and a persistent danger color at one quarter HP or lower. Shell gains and purchases briefly highlight the balance in their respective states. These cues stay visible with reduced motion.
- Repeated hits on an enemy share a brief damage label. Shell rewards on the same tile share a gold `+N` label. The HUD projects both with the camera, gives rewards priority over damage, skips overlapping labels, and in Balanced detail, limits the display to 10 damage / 5 reward labels on desktop or 5 / 3 in compact viewports. Damage labels yield during placement, details, or spell aim. The actual HP and shell balance always come from the session.
- Full-health unarmored enemies have no health bar unless they are the boss or part of the tutorial. Wounded and armored enemies keep their bars when there is space, with the boss and enemies nearest the Citadel prioritized when bars overlap. In the tutorial the instructional bars remain available. Tower cooldown bars appear for the selected tower and during active recharge.
- Armory cards render still thumbnails. During preparation, only the hovered or keyboard-focused card previews its motion. Upgrade indicators stay still and respond to hover or focus. Placement and spell panels appear with a short opacity transition. Reduced HUD motion keeps the previews and combat labels stationary and disables those transitions.

## HUD settings

Open the gear beside Spells and the camera controls. The Leva panel changes presentation live while the session keeps its current simulation speed and interaction mode. Close with the × button or Escape. The panel uses an isolated Leva store, independently of the developer tuners.

| Preference | Choices and behavior |
|---|---|
| HUD scale | 90–120% in steps of 5%, default 100%. Scales text, card thumbnails, buttons and projected forecast/actions without transforming the board or its picking coordinates. Compact layouts limit effective scale to fit the safe area (115% on tablets, 110% on narrow portrait, 105% on small portrait or short landscape). Primary controls retain at least 44 CSS pixels. |
| Visual detail | Minimal hides damage labels, limits reward labels to 2/1 (desktop/compact), and shows enemy health for bosses, armored enemies or enemies at half health or lower. Cooldown bars appear for the selected tower. Balanced retains automatic combat feedback. Detailed allows 16/8 damage and 8/4 reward labels (desktop/compact), includes full-health bars when space permits and shows all tower cooldown bars. Tutorial instructional bars remain available. |
| HUD motion | System follows `prefers-reduced-motion`. Reduced keeps HUD motion static. Full enables the short HUD transitions, focused Armory previews and combat label motion, independently of the device setting. World combat animations and gameplay timing retain their existing behavior. |

Preferences save immediately as `deepSeaHudPreferences` in local storage and apply to every mission on the same origin. Reset defaults restores 100%, Balanced and System. Invalid saved values fall back to supported defaults; the live setting stays usable if storage is unavailable. The layout measures the scaled HUD, so camera framing and spatial overlays adjust to the new sizes.

## Camera

The automatic wave camera starts with an overview of the playable board, then frames the relevant spawns, paths and defenses according to the current wave as in main. The camera control beside rotation shows its on, paused or off state. Manual touch, mouse or keyboard navigation keeps control during interaction. The automatic frame measures the vital HUD, Armory and safe area to keep its subjects visible.

## Controls

- **1–6** select or toggle the corresponding defense while the match is active. Ctrl, Cmd, Alt, and key repeats are ignored.
- **Tab** reaches the board and HUD controls. On the board, **arrow keys** move the focused tile according to camera rotation. **Enter** or **Space** builds, casts or selects a tower through the same session actions as pointer input. **+ / −** zoom and **R** rotates the camera by 90°.
- **Escape**, **Cancel**, or selecting the same card clears placement. Collapsing the Armory preserves the selection.
- **Pause** sets simulation speed to zero. Resume restores the last selected running speed. Tutorial lessons keep control of their own pace.

The automatic overview fits the playable board within the available HUD space. In short landscape layouts, the compact horizontal Armory leaves room for the camera to center the board above it while browsing defenses. Manual camera zoom and pan remain available. Safe-area insets are shared by the vital bar, Armory, spell and placement panels, and projected overlays. Details retain focus until dismissed, and focus returns to the corresponding control. Touch targets are at least 44 CSS pixels for the primary mission controls.

## Interaction model

### 1. Idle

- The vital bar shows the mission state. The Armory may be collapsed.
- The board has normal orbit. Focusing a tower can move the camera toward it.

### 2. Select a defense (placement mode)

- **Click** a card or press **1–6** → active placement type; selected card `aria-pressed="true"`.
- The dock displays the level-one defense and projected cost. Tutorial credit is included when building on the guided tile.
- Hover with a mouse or hold a tile on touch to see the translucent defense, tile border, and range. Flat maps show a dashed radius. Terrain maps show the route segments the defense can cover and the segments blocked by terrain.
- The badge near the tile and the dock report the same validity. After a hold locks to a tile, the preview follows the target used for the release. Selecting a defense or previewing a tile does not spend shells.

### 3–5. Tap, press-hold drag, commit, cancel

- **Quick tap (empty tile):** small movement (~5px), release → `tryPurchaseDefenseL1` on the cell under the cursor (no hold).
- **Press-hold:** ~180ms mouse / ~450ms touch–pen arms preview with a **fixed** ortho zoom toward `PLACEMENT_PREVIEW_ORTHO_ZOOM` (mouse) / `PLACEMENT_PREVIEW_ORTHO_ZOOM_TOUCH` (touch–pen, wider view) in `GameApp` (same framing no matter the zoom before hold). On arm, the camera **immediately** cruises to frame the first **buildable + affordable** cell under the pointer (or ray-picked from that contact if no move yet). Moving to a **different** tile still needs **0.3s** dwell; then cruise as before while ghost/rings **stay** on the tile; **0.3s** settle before another handoff. **Release** after arming commits the **locked** tile (or ray pick fallback).
- **Existing tower (while placing):** short tap still selects that tower; same ~5px threshold.
- A second touch cancels an in-progress placement gesture, including when that contact lands on the HUD. Two canvas contacts control pinch zoom. Available-upgrade markers stay hidden while placing or aiming a spell.
- **Escape**, **Cancel**, or same-type card toggle clears placement.

### Defense details

Select a placed defense for **Upgrade**, **Targeting** if supported, **Selling**, and **Details**. Selling shows the live refund and asks for confirmation before removing the tower. The refund includes any adjustments for tutorial or supply-card credit.

**Details** compares the current and next levels, including added effects, the live upgrade cost, and any restriction. Opening the drawer slows the simulation to one quarter of the selected speed. Closing it restores the selected pace.

## Architecture

`play/index.html` defines the HUD structure. `src/render/tactical-hud.css` styles the vital bar and Armory. `GameApp` reads `GameSession` for prices, build eligibility, economy, Citadel HP, and wave state, and sends player actions through the existing game methods.

Append `?stats=1` to the game URL to show the performance monitor during a regular mission.
