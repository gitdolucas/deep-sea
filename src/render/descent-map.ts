import { terrainHeightAt } from "../game/map-terrain.js";
import { gridCellKey } from "../game/path-cells.js";
import {
  clampPreviewPitch,
  PREVIEW_LEVEL_HEIGHT,
  PREVIEW_PITCH,
  PREVIEW_YAW,
  previewProjection,
  reliefPathD,
  type MapPreviewGeometry,
  type PreviewProjection,
  type previewRelief,
} from "./descent-data.js";

export function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>,
): SVGElementTagNameMap[K] {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

let patternSeq = 0;
const CORAL_PATH_COLOR = "#37c4bd";

/** Keep the sand reference and the same warm/cool scale across missions. */
export function elevationColor(height: number): string {
  if (height === 0) return "#c0a477";
  if (height < 0) return `hsl(${186 - 25 * height} 86% ${Math.max(46, 86 + 10 * height)}%)`;
  const hue = height <= 2 ? 77 - 26 * height : 25 - 44 * (height - 2);
  return `hsl(${hue} 100% ${height >= 3 ? 69 : 64}%)`;
}

type Relief = ReturnType<typeof previewRelief>;

/** Draw the same orthographic silhouette in both the porthole and the lens. */
export function buildMapSvg(geo: MapPreviewGeometry, variant: "mini" | "lens", relief?: Relief) {
  const svg = svgEl("svg", { viewBox: geo.viewBox, "aria-hidden": "true", focusable: "false" });
  svg.classList.add(`descent-map--${variant}`);
  const id = `descentSand${++patternSeq}`;
  const defs = svgEl("defs", {});
  const pattern = svgEl("pattern", { id, width: 2, height: 2, patternUnits: "userSpaceOnUse" });
  pattern.append(
    svgEl("rect", { width: 2, height: 2, fill: "#b39669" }),
    svgEl("path", { d: "M0 0h1v1h-1zM1 1h1v1h-1z", fill: "#c0a477" }),
    svgEl("path", {
      d: "M0 0H2M0 1H2M0 0V2M1 0V2", fill: "none", stroke: "#725c45",
      "stroke-opacity": 0.42, "stroke-width": 0.06,
    }),
  );
  defs.append(pattern);
  svg.append(defs);

  // Keep the SVG nodes and the running flow animation while the camera moves.
  const slabs: {
    x: number; z: number; w: number; d: number; base: number; height: number;
    raised: SVGGElement; top: SVGRectElement; sideX: SVGPolygonElement; sideZ: SVGPolygonElement;
  }[] = [];
  const slab = (
    x: number, z: number, w: number, d: number, base: number, height: number,
    colors: readonly [top: string, sideX: string, sideZ: string],
  ): SVGGElement => {
    const raised = svgEl("g", {});
    const top = svgEl("rect", { x, y: z, width: w, height: d, fill: colors[0] });
    const sideX = svgEl("polygon", { fill: colors[1] });
    const sideZ = svgEl("polygon", { fill: colors[2] });
    raised.append(sideX, sideZ, top);
    slabs.push({ x, z, w, d, base, height, raised, top, sideX, sideZ });
    return raised;
  };

  svg.append(slab(0, 0, geo.width, geo.depth, -0.7, 0.7, [`url(#${id})`, "#70583f", "#413344"]));
  const ground = svgEl("g", {});
  ground.append(svgEl("path", { d: geo.pathCellsD, fill: CORAL_PATH_COLOR }));
  svg.append(ground);
  const { x, y: z, w, h: d } = geo.castle;
  const features = [
    ...geo.spawns.map((spawn) => ({
      ...spawn, w: 1, d: 1, height: 0.26, colors: ["#ff716b", "#bb3b52", "#812d46"] as const,
    })),
    { x, z, w, d, height: 1.15, colors: ["#35e5ff", "#147eb8", "#17568d"] as const },
  ];
  const hasMarker = (x: number, z: number) => features.some(f => f.x === x && f.z === z);
  const arrow = () => svgEl("path", {
    class: "descent-map__arrow", d: "M0 -.15L.15 0H.05V.14H-.05V0H-.15Z",
    fill: "#fff", stroke: "#142139", "stroke-width": 0.065, "paint-order": "stroke", "stroke-linejoin": "round",
  });

  const hasRelief = relief && relief.cells.length > 0;
  const stacks = svgEl("g", {});
  const templates = new Map<number, string>();
  if (hasRelief) {
    svg.classList.add("descent-map--relief");
    // Remove the flat lane beneath the stacks. The flow follows their caps instead.
    ground.append(svgEl("path", {
      d: relief.cells.map(({ x, z }) => `M${x} ${z}h1v1h-1z`).join(" "), fill: `url(#${id})`,
    }));
    svg.append(stacks);

    // Each distinct height needs only one SVG stack, including the partial cube on a ramp.
    for (const { height } of relief.cells) {
      if (templates.has(height)) continue;
      const stack = svgEl("g", {
        id: `${id}Stack${templates.size}`, "stroke-width": 0.035, "stroke-linejoin": "round",
      });
      for (let layer = 0; layer < Math.abs(height); layer++) {
        const thickness = Math.min(1, Math.abs(height) - layer);
        const color = elevationColor(Math.sign(height) * (layer + thickness));
        stack.append(slab(-0.5, -0.5, 1, 1, layer * PREVIEW_LEVEL_HEIGHT, thickness * PREVIEW_LEVEL_HEIGHT, [
          "currentColor",
          `var(--path-right, color-mix(in srgb, ${color} 69%, #091a39))`,
          `var(--path-front, color-mix(in srgb, ${color} 43%, #091a39))`,
        ]));
      }
      defs.append(stack);
      templates.set(height, stack.id);
    }
  }
  const flow = svgEl("path", {
    class: "descent-map__flow", d: geo.pathD, fill: "none", stroke: "#e6fffa", "stroke-width": 0.16,
    "stroke-dasharray": "0.35 0.65", opacity: 0.9,
  });
  if (variant === "lens") (hasRelief ? svg : ground).append(flow);

  const tiles = (relief?.cells ?? []).map(({ x, z, height }) => {
    const mask = geo.pathMasks.get(gridCellKey(x, z));
    const tile = svgEl("use", {
      href: `#${templates.get(height)}`, "data-elevation": height,
      color: mask !== undefined ? CORAL_PATH_COLOR : elevationColor(height),
      stroke: mask !== undefined ? "#229d9c" : "#142139",
    });
    const label = hasMarker(x, z) ? null : arrow();
    return { x, z, height, tile, mask, label };
  });

  const markers = features.map(({ x, z, w, d, height, colors }) => {
    const elevation = hasRelief ? terrainHeightAt(geo.terrain, [x, z]) : 0;
    const base = elevation * PREVIEW_LEVEL_HEIGHT;
    const rise = elevation ? Math.max(0.48, height) : height;
    const block = slab(x, z, w, d, base, rise, colors);
    const label = elevation ? arrow() : null;
    if (label) block.append(label);
    return { x, z, w, d, block, label, rise, elevation };
  });

  let lastX = 0, lastZ = 0;
  function project(view: PreviewProjection): void {
    svg.setAttribute("viewBox", view.viewBox);
    const [rightX, downX, rightZ, downZ] = view.axes;
    const dirX = rightZ <= 0 ? 1 : -1;
    const dirZ = rightX >= 0 ? 1 : -1;
    const matrix = `matrix(${view.axes.join(" ")} 0 0)`;
    const point = (x: number, z: number): [number, number] => [rightX * x + rightZ * z, downX * x + downZ * z];
    ground.setAttribute("transform", matrix);
    for (const { x, z, w, d, base, height, raised, top, sideX, sideZ } of slabs) {
      const nearX = dirX > 0 ? x + w : x;
      const nearZ = dirZ > 0 ? z + d : z;
      const [ex, ey] = point(nearX, nearZ);
      const vertical = height * view.verticalScale;
      const side = ([sx, sy]: [number, number]) =>
        `${sx},${sy} ${ex},${ey} ${ex},${ey + vertical} ${sx},${sy + vertical}`;
      raised.setAttribute("transform", `translate(0 ${-(base + height) * view.verticalScale})`);
      top.setAttribute("transform", matrix);
      sideX.setAttribute("points", side(point(nearX, dirZ > 0 ? z : z + d)));
      sideZ.setAttribute("points", side(point(dirX > 0 ? x : x + w, nearZ)));
    }

    // Axis-aligned cells only change their overlap order when the camera crosses an axis.
    if (dirX !== lastX || dirZ !== lastZ) {
      lastX = dirX;
      lastZ = dirZ;
      const depth = ({ x, z }: { x: number; z: number }) => dirX * x + dirZ * z;
      const order = (tile: typeof tiles[number]) => Math.sign(tile.height) * depth(tile);
      tiles.sort((a, b) => Math.sign(a.height) - Math.sign(b.height) || order(a) - order(b));
      for (const { tile, mask, height, label } of tiles) {
        // Recesses expose the opposite wall. Only paint the risers crossed by the lane.
        if (mask !== undefined) {
          tile.style.setProperty("--path-right", mask & (height * dirX > 0 ? 1 : 2) ? "#2daea9" : "");
          tile.style.setProperty("--path-front", mask & (height * dirZ > 0 ? 4 : 8) ? "#208c90" : "");
        }
        stacks.append(tile);
        if (label) stacks.append(label);
      }
      markers.sort((a, b) => depth(a) - depth(b));
      for (const marker of markers) svg.append(marker.block);
    }

    // Prefer the wider visible wall. On plateaus and from overhead, use the edge of the cap.
    const faceZ = Math.abs(rightX) >= Math.abs(rightZ);
    const nx = faceZ ? 0 : dirX;
    const nz = faceZ ? dirZ : 0;
    const step = PREVIEW_LEVEL_HEIGHT * view.verticalScale;
    const capScale = Math.min(1, Math.hypot(downX, downZ) * 2);
    for (const { x, z, height, tile, label } of tiles) {
      const sign = Math.sign(height);
      const [sx, sy] = point(x + 0.5, z + 0.5);
      tile.setAttribute("transform", `translate(${sx} ${sy}) scale(${sign})`);
      if (!label) continue;
      const dx = sign * nx, dz = sign * nz;
      const neighbor = terrainHeightAt(geo.terrain, [x + dx, z + dz]);
      const exposed = Math.min(Math.abs(height), (height - neighbor) * sign) * step;
      const blocked = exposed < 0 || hasMarker(x + dx, z + dz);
      const wall = !blocked && exposed >= 0.32;
      const edge = wall ? 0.5 : (blocked ? -0.22 : 0.22) * capScale;
      const inset = wall ? 0.15 : 0.26;
      const [ax, ay] = point(dx * edge + dz * inset, dz * edge - dx * inset);
      const offset = wall ? sign * Math.min(exposed, step) / 2 : 0;
      const scale = wall ? 1 : capScale;
      label.setAttribute("transform", `translate(${sx + ax} ${sy + ay - height * step + offset}) scale(${scale} ${sign * scale})`);
    }
    if (hasRelief) flow.setAttribute("d", reliefPathD({ ...geo, ...view }));
    for (const { x, z, w, d, rise, label, elevation } of markers) {
      if (!label) continue;
      const vertical = rise * view.verticalScale;
      const edge = vertical >= 0.32 ? 0.5 : 0.22;
      const [ax, ay] = point(x + w * (0.5 + nx * edge), z + d * (0.5 + nz * edge));
      label.setAttribute("transform", `translate(${ax} ${ay + (vertical >= 0.32 ? vertical / 2 : 0)}) scale(1 ${Math.sign(elevation)})`);
    }
  }
  project(geo);
  return { svg, project };
}

/** The lens alone owns the orbit. Each selection starts at the gameplay camera. */
export function createMapLens(slot: HTMLElement) {
  const reset = slot.querySelector<HTMLButtonElement>(".descent__reset-view")!;
  let map: ReturnType<typeof buildMapSvg> | undefined;
  let geo: MapPreviewGeometry;
  let yaw = PREVIEW_YAW, pitch = PREVIEW_PITCH;
  let drag: { id: number; x: number; y: number; diameter: number } | undefined;
  let frame = 0;

  function rotate(horizontal: number, vertical: number): void {
    yaw = (yaw + horizontal) % (Math.PI * 2);
    pitch = clampPreviewPitch(pitch + vertical);
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      map?.project(previewProjection(geo.width, geo.depth, yaw, pitch));
      reset.hidden = yaw === PREVIEW_YAW && pitch === PREVIEW_PITCH;
    });
  }

  function endDrag(): void {
    if (!drag) return;
    if (slot.hasPointerCapture(drag.id)) slot.releasePointerCapture(drag.id);
    drag = undefined;
    slot.classList.remove("is-dragging");
  }

  function stop(): void {
    endDrag();
    cancelAnimationFrame(frame);
    frame = 0;
  }

  function resetView(): void {
    stop();
    yaw = PREVIEW_YAW;
    pitch = PREVIEW_PITCH;
    map?.project(geo);
    reset.hidden = true;
    slot.focus({ preventScroll: true });
  }

  slot.addEventListener("pointerdown", (event) => {
    if (drag || !event.isPrimary || event.button !== 0 || reset.contains(event.target as Node)) return;
    event.preventDefault();
    slot.focus({ preventScroll: true });
    slot.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, diameter: slot.getBoundingClientRect().width };
    slot.classList.add("is-dragging");
  });
  slot.addEventListener("pointermove", (event) => {
    if (event.pointerId !== drag?.id) return;
    const scale = Math.PI / drag.diameter;
    rotate((drag.x - event.clientX) * scale * 2, (event.clientY - drag.y) * scale);
    drag.x = event.clientX;
    drag.y = event.clientY;
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const) {
    slot.addEventListener(type, (event) => {
      if (event.pointerId === drag?.id) endDrag();
    });
  }
  slot.addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    switch (event.key) {
      case "ArrowLeft": rotate(Math.PI / 12, 0); break;
      case "ArrowRight": rotate(-Math.PI / 12, 0); break;
      case "ArrowUp": rotate(0, Math.PI / 18); break;
      case "ArrowDown": rotate(0, -Math.PI / 18); break;
      case "Home": resetView(); break;
      default: return;
    }
    event.preventDefault();
  });
  reset.addEventListener("click", resetView);

  return {
    show(geometry: MapPreviewGeometry, relief: Relief) {
      stop();
      yaw = PREVIEW_YAW;
      pitch = PREVIEW_PITCH;
      reset.hidden = true;
      geo = geometry;
      map?.svg.remove();
      map = buildMapSvg(geo, "lens", relief);
      slot.append(map.svg);
    },
    projection: () => previewProjection(geo.width, geo.depth, yaw, pitch),
    stop,
  };
}
