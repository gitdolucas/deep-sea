import { describe, expect, it } from "vitest";
import { closestForecastEdge, convexForecastOutline, forecastIntersectsOutline, placeBoardOverlay, placeSpawnPopup } from "../src/render/spawn-wave-layout.js";

const viewport = { left: 8, top: 8, width: 304, height: 224 };

describe("spawn forecast layout", () => {
  it("anchors the popup directly above a portal", () => {
    const anchor = { x: 160, y: 120 };
    const card = placeSpawnPopup(anchor, 80, 30, viewport, [])!;
    expect(card).toEqual({ left: 120, top: 82, width: 80, height: 30 });
    expect(closestForecastEdge(anchor, card)).toEqual({ x: 160, y: 112 });
  });

  it("uses another adjacent side if the HUD blocks the preferred popup", () => {
    const anchor = { x: 160, y: 80 };
    const vitals = { left: 8, top: 8, width: 304, height: 54 };
    const card = placeSpawnPopup(anchor, 80, 30, viewport, [vitals])!;
    expect(card).toEqual({ left: 120, top: 88, width: 80, height: 30 });
    expect(placeSpawnPopup(anchor, 80, 30, viewport, [viewport])).toBeUndefined();
  });

  it("places the card by an edge without clipping it or covering its portal", () => {
    const p = { x: 4, y: 41 };
    const card = placeBoardOverlay(p, 112, 56, viewport, [])!;
    expect(card.left).toBeGreaterThanOrEqual(viewport.left);
    expect(card.top).toBeGreaterThanOrEqual(viewport.top);
    expect(card.left + card.width).toBeLessThanOrEqual(viewport.left + viewport.width);
    expect(card.top + card.height).toBeLessThanOrEqual(viewport.top + viewport.height);
    expect(closestForecastEdge(p, card)).not.toEqual(p);
  });

  it("gives close portals separate cards clear of the vital HUD", () => {
    const vitals = { left: 8, top: 8, width: 304, height: 54 };
    const first = placeBoardOverlay({ x: 142, y: 105 }, 105, 48, viewport, [vitals])!;
    const second = placeBoardOverlay({ x: 153, y: 109 }, 105, 48, viewport, [vitals, first])!;
    expect(first.top).toBeGreaterThanOrEqual(62);
    expect(second.top).toBeGreaterThanOrEqual(62);
    expect(
      first.left + first.width <= second.left || second.left + second.width <= first.left ||
      first.top + first.height <= second.top || second.top + second.height <= first.top,
    ).toBe(true);
  });

  it("excludes the projected board and uses the free space beside a rotated edge", () => {
    const rim = convexForecastOutline([
      { x: 160, y: 41 }, { x: 285, y: 115 }, { x: 160, y: 196 }, { x: 35, y: 115 },
      { x: 160, y: 115 },
    ]);
    const card = placeBoardOverlay({ x: 180, y: 102 }, 70, 34, viewport, [], rim)!;
    expect(card).toBeDefined();
    expect(forecastIntersectsOutline(card, rim)).toBe(false);
    expect(placeBoardOverlay({ x: 150, y: 110 }, 270, 165, viewport, [], rim)).toBeUndefined();
  });

  it("leaves forecasts with no clear slot to the accessible list", () => {
    expect(placeBoardOverlay({ x: 100, y: 100 }, 105, 48, viewport, [viewport])).toBeUndefined();
  });

  it("fits tower actions in the narrow gap between the landscape HUD and armory", () => {
    const bounds = { left: 8, top: 8, width: 828, height: 374 };
    const vitals = { left: 8.4, top: 8.4, width: 827, height: 103 };
    const armory = { left: 114, top: 219.5, width: 616, height: 162 };
    const panel = placeBoardOverlay({ x: 423, y: 199 }, 218, 96, bounds, [vitals, armory])!;
    expect(panel.top).toBeGreaterThanOrEqual(117);
    expect(panel.top + panel.height).toBeLessThanOrEqual(214);
  });

  it("prefers a nearby tower action position clear of the route", () => {
    const route = { left: 80, top: 150, width: 160, height: 50 };
    const panel = placeBoardOverlay({ x: 150, y: 120 }, 110, 48, viewport, [], [], [route])!;
    expect(panel.top + panel.height).toBeLessThanOrEqual(route.top - 5);
  });
});
