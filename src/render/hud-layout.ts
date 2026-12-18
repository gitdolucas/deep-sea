import type { ForecastRect } from "./spawn-wave-layout.js";

/** Safe rectangle in the coordinate system of a full-screen HUD overlay. */
export function hudSafeBounds(view: DOMRect): ForecastRect {
  const safe = document.getElementById("hudSafeArea")?.getBoundingClientRect();
  if (!safe?.width || !safe.height) return { left: 8, top: 8, width: view.width - 16, height: view.height - 16 };
  return { left: safe.left - view.left, top: safe.top - view.top, width: safe.width, height: safe.height };
}

export function rectInsideHudBounds(rect: ForecastRect, bounds: ForecastRect): boolean {
  return rect.left >= bounds.left && rect.top >= bounds.top &&
    rect.left + rect.width <= bounds.left + bounds.width && rect.top + rect.height <= bounds.top + bounds.height;
}

export function hudRectsOverlap(a: ForecastRect, b: ForecastRect): boolean {
  return a.left < b.left + b.width && a.left + a.width > b.left &&
    a.top < b.top + b.height && a.top + a.height > b.top;
}

export function readHudRects(root: ParentNode, selector: string, view: DOMRect): ForecastRect[] {
  return Array.from(root.querySelectorAll<HTMLElement>(selector)).flatMap((el) => {
    const { left, top, width, height } = el.getBoundingClientRect();
    return width > 0 && height > 0 && !el.closest("[hidden]")
      ? [{ left: left - view.left, top: top - view.top, width, height }] : [];
  });
}
