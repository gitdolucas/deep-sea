export type ForecastPoint = { x: number; y: number };
export type ForecastRect = { left: number; top: number; width: number; height: number };

const PORTAL_GAP = 15;
const CARD_GAP = 5;
const MAX_LEADER_LENGTH = 136;

export function closestForecastEdge(point: ForecastPoint, card: ForecastRect): ForecastPoint {
  return {
    x: Math.max(card.left, Math.min(card.left + card.width, point.x)),
    y: Math.max(card.top, Math.min(card.top + card.height, point.y)),
  };
}

function overlaps(a: ForecastRect, b: ForecastRect): boolean {
  return a.left < b.left + b.width + CARD_GAP && a.left + a.width + CARD_GAP > b.left &&
    a.top < b.top + b.height + CARD_GAP && a.top + a.height + CARD_GAP > b.top;
}

/** Anchor a compact forecast to its portal, preferring the familiar popup above it. */
export function placeSpawnPopup(
  anchor: ForecastPoint, width: number, height: number, bounds: ForecastRect,
  obstacles: readonly ForecastRect[],
): ForecastRect | undefined {
  const gap = 8;
  const minLeft = Math.ceil(bounds.left), minTop = Math.ceil(bounds.top);
  const maxLeft = Math.floor(bounds.left + bounds.width - width);
  const maxTop = Math.floor(bounds.top + bounds.height - height);
  if (maxLeft < minLeft || maxTop < minTop) return;
  const left = Math.max(minLeft, Math.min(maxLeft, Math.round(anchor.x - width / 2)));
  const top = Math.max(minTop, Math.min(maxTop, Math.round(anchor.y - height / 2)));
  const candidates = [
    { left, top: Math.floor(anchor.y - height - gap), width, height },
    { left, top: Math.ceil(anchor.y + gap), width, height },
    { left: Math.floor(anchor.x - width - gap), top, width, height },
    { left: Math.ceil(anchor.x + gap), top, width, height },
  ];
  return candidates.find((card) => {
    const edge = closestForecastEdge(anchor, card);
    return card.left >= minLeft && card.left <= maxLeft && card.top >= minTop && card.top <= maxTop &&
      Math.hypot(edge.x - anchor.x, edge.y - anchor.y) <= gap + 1 &&
      !obstacles.some((obstacle) => overlaps(card, obstacle));
  });
}

export function convexForecastOutline(points: readonly ForecastPoint[]): ForecastPoint[] {
  const ordered = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (ordered.length < 3) return ordered;
  function chain(items: ForecastPoint[]): ForecastPoint[] {
    const hull: ForecastPoint[] = [];
    for (const point of items) {
      while (hull.length > 1) {
        const a = hull[hull.length - 2]!;
        const b = hull[hull.length - 1]!;
        if ((b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x) > 0) break;
        hull.pop();
      }
      hull.push(point);
    }
    return hull.slice(0, -1);
  }
  return [...chain(ordered), ...chain(ordered.reverse())];
}

/** The perpendicular extent of a convex outline within a screen-space strip. */
function outlineSpan(
  outline: readonly ForecastPoint[], axis: "x" | "y", from: number, to: number,
): { min: number; max: number } | undefined {
  const across = axis === "x" ? "y" : "x";
  let min = Infinity;
  let max = -Infinity;
  for (let index = 0; index < outline.length; index++) {
    const a = outline[index]!;
    const b = outline[(index + 1) % outline.length]!;
    if (a[axis] >= from && a[axis] <= to) {
      min = Math.min(min, a[across]);
      max = Math.max(max, a[across]);
    }
    const delta = b[axis] - a[axis];
    if (delta === 0) continue;
    for (const bound of [from, to]) {
      const t = (bound - a[axis]) / delta;
      if (t < 0 || t > 1) continue;
      const value = a[across] + (b[across] - a[across]) * t;
      min = Math.min(min, value);
      max = Math.max(max, value);
    }
  }
  return min <= max ? { min, max } : undefined;
}

export function forecastIntersectsOutline(card: ForecastRect, outline: readonly ForecastPoint[]): boolean {
  const span = outlineSpan(outline, "x", card.left - CARD_GAP, card.left + card.width + CARD_GAP);
  return span !== undefined && card.top < span.max + CARD_GAP && card.top + card.height > span.min - CARD_GAP;
}

/** Place an overlay near its anchor, keeping it clear of obstacles and the optional outline. */
export function placeBoardOverlay(
  anchor: ForecastPoint,
  width: number,
  height: number,
  bounds: ForecastRect,
  obstacles: readonly ForecastRect[],
  outline: readonly ForecastPoint[] = [],
  preferredClear: readonly ForecastRect[] = [],
): ForecastRect | undefined {
  if (width > bounds.width || height > bounds.height) return;
  const maxLeft = bounds.left + bounds.width - width;
  const maxTop = bounds.top + bounds.height - height;
  const step = Math.max(width / 2, height) + CARD_GAP;
  const candidates: ForecastRect[] = [];

  for (const offset of [0, -step, step, -2 * step, 2 * step]) {
    const left = Math.max(bounds.left, Math.min(maxLeft, anchor.x - width / 2 + offset));
    const top = Math.max(bounds.top, Math.min(maxTop, anchor.y - height / 2 + offset));
    const vertical = outlineSpan(outline, "x", left - CARD_GAP, left + width + CARD_GAP);
    const horizontal = outlineSpan(outline, "y", top - CARD_GAP, top + height + CARD_GAP);
    for (const gap of [PORTAL_GAP, PORTAL_GAP + height + CARD_GAP]) {
      candidates.push(
        { left, top: Math.min(anchor.y, vertical?.min ?? anchor.y) - height - gap, width, height },
        { left, top: Math.max(anchor.y, vertical?.max ?? anchor.y) + gap, width, height },
        { left: Math.max(anchor.x, horizontal?.max ?? anchor.x) + gap, top, width, height },
        { left: Math.min(anchor.x, horizontal?.min ?? anchor.x) - width - gap, top, width, height },
      );
    }
  }

  if (outline.length === 0) {
    const left = anchor.x - width / 2;
    const top = anchor.y - height / 2;
    for (const obstacle of obstacles) {
      for (const side of [0, -1, 1]) {
        const offsetX = side * (width / 2 + 2 * PORTAL_GAP);
        const offsetY = side * (height / 2 + 2 * PORTAL_GAP);
        candidates.push(
          { left: left + offsetX, top: Math.floor(obstacle.top - height - CARD_GAP), width, height },
          { left: left + offsetX, top: Math.ceil(obstacle.top + obstacle.height + CARD_GAP), width, height },
          { left: Math.floor(obstacle.left - width - CARD_GAP), top: top + offsetY, width, height },
          { left: Math.ceil(obstacle.left + obstacle.width + CARD_GAP), top: top + offsetY, width, height },
        );
      }
    }
  }

  let closest: ForecastRect | undefined;
  const maxDistance = outline.length ? Infinity : MAX_LEADER_LENGTH;
  let distance = maxDistance;
  let covered = Infinity;
  for (const candidate of candidates) {
    candidate.left = Math.round(Math.max(bounds.left, Math.min(maxLeft, candidate.left)));
    candidate.top = Math.round(Math.max(bounds.top, Math.min(maxTop, candidate.top)));
    const edge = closestForecastEdge(anchor, candidate);
    const length = Math.hypot(edge.x - anchor.x, edge.y - anchor.y);
    if (length < PORTAL_GAP - 1 || length >= maxDistance ||
        obstacles.some((rect) => overlaps(candidate, rect)) || forecastIntersectsOutline(candidate, outline)) continue;
    const intersections = preferredClear.filter((rect) => overlaps(candidate, rect)).length;
    if (intersections > covered || (intersections === covered && length >= distance)) continue;
    closest = candidate;
    distance = length;
    covered = intersections;
  }
  return closest;
}
