import { validateMapDocument } from "../game/map-validation.js";
import { ENEMY_TYPE_KEYS } from "../game/types.js";
import { loadSceneAssets } from "./scene-assets.js";
import { mountVisualShowcaseLeva } from "./mount-visual-showcase-leva.js";
import { SHOWCASE_MAP_DOCUMENT } from "./showcase-map-document.js";
import { VisualShowcaseApp } from "./visual-showcase-app.js";

const issues = validateMapDocument(SHOWCASE_MAP_DOCUMENT);
if (issues.length > 0) {
  console.error("Showcase map invalid:", issues);
}

const mount = document.getElementById("showcaseMount");
if (!mount) {
  throw new Error("Missing #showcaseMount");
}

const focusVibrationZone = new URLSearchParams(location.search).get("focus") === "vibration-zone";
if (focusVibrationZone) {
  const legend = document.querySelector(".showcase-legend");
  const title = legend?.querySelector("h1");
  const [intro, fxNote] = legend?.querySelectorAll("p") ?? [];
  if (title) title.textContent = "Vibration Zone";
  if (intro) intro.textContent = "Two ground ripples per stomp. L1 to L3, left to right. Drag to pan. Scroll to zoom.";
  fxNote?.remove();
  document.querySelector<HTMLElement>(".showcase-fx-tick")?.setAttribute("hidden", "");
}

void (async () => {
  const assets = await loadSceneAssets([], focusVibrationZone ? [] : ENEMY_TYPE_KEYS);
  new VisualShowcaseApp(SHOWCASE_MAP_DOCUMENT, mount, ...assets, focusVibrationZone);
})();
if (!focusVibrationZone) mountVisualShowcaseLeva();
