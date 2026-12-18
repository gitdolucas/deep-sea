import { validateMapDocument } from "../game/map-validation.js";
import { VIBRATION_PULSE } from "../game/combat-balance.js";
import { ENEMY_TYPE_KEYS } from "../game/types.js";
import { loadSceneAssets } from "./scene-assets.js";
import { mountVisualShowcaseLeva } from "./mount-visual-showcase-leva.js";
import { SHOWCASE_MAP_DOCUMENT } from "./showcase-map-document.js";
import { VisualShowcaseApp } from "./visual-showcase-app.js";
import { loadVibrationLedgeWall } from "./vibration-ledge-preview.js";

const issues = validateMapDocument(SHOWCASE_MAP_DOCUMENT);
if (issues.length > 0) {
  console.error("Showcase map invalid:", issues);
}

const mount = document.getElementById("showcaseMount");
if (!mount) {
  throw new Error("Missing #showcaseMount");
}

const params = new URLSearchParams(location.search);
const focus = params.get("focus");
const ledgeTest = focus === "vibration-ledge";
const ledgeHeight = params.get("height") === "2" ? 2 : 1;
const sourceOnUpper = params.get("floor") === "upper";
const focusVibrationZone = focus === "vibration-zone" || ledgeTest;
if (focusVibrationZone) {
  const legend = document.querySelector(".showcase-legend");
  const title = legend?.querySelector("h1");
  const [intro, fxNote] = legend?.querySelectorAll("p") ?? [];
  if (title) title.textContent = ledgeTest ? "Vibration Zone · Second floor" : "Vibration Zone";
  if (intro) intro.textContent = ledgeTest
    ? `L3 on the ${sourceOnUpper ? "upper" : "lower"} floor · ${ledgeHeight}-tile wall. Reaches adjacent floors.`
    : `Two ripples every ${VIBRATION_PULSE.cycleSec}s. Each dazes enemies for ${VIBRATION_PULSE.dazeSec}s and chips armor. Drag to pan. Scroll to zoom.`;
  fxNote?.remove();
  if (ledgeTest && legend) {
    const controls = document.createElement("nav");
    controls.className = "showcase-ledge-controls";
    const source = document.createElement("a");
    source.href = `?focus=vibration-ledge&floor=${sourceOnUpper ? "lower" : "upper"}&height=${ledgeHeight}`;
    source.textContent = sourceOnUpper ? "Move gong down" : "Move gong up";
    const height = document.createElement("a");
    height.href = `?focus=vibration-ledge&floor=${sourceOnUpper ? "upper" : "lower"}&height=${ledgeHeight === 2 ? 1 : 2}`;
    height.textContent = ledgeHeight === 2 ? "1-tile ledge" : "2-tile ledge";
    controls.append(source, height);
    legend.append(controls);
  }
  document.querySelector<HTMLElement>(".showcase-fx-tick")?.setAttribute("hidden", "");
}

void (async () => {
  const [assets, ledgeWall] = await Promise.all([
    loadSceneAssets([], focusVibrationZone ? ["stoneclaw"] : ENEMY_TYPE_KEYS, [], false, focusVibrationZone ? ["stoneclaw"] : []),
    ledgeTest ? loadVibrationLedgeWall() : undefined,
  ]);
  new VisualShowcaseApp(SHOWCASE_MAP_DOCUMENT, mount, ...assets, focusVibrationZone, ledgeWall, { height: ledgeHeight, sourceOnUpper });
})();
if (!focusVibrationZone) mountVisualShowcaseLeva();
