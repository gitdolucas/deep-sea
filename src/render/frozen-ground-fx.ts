import * as THREE from "three";
import { AREA_SUPPLY_RADIUS_TILES } from "../game/supply-cards.js";

const SECTORS = 36;
const THAW_SEC = 0.42;
const ICE_PALETTE = [0x509ccb, 0x75c9ee, 0x99daee, 0xc2efff, 0x6baacf].map((hex) => new THREE.Color(hex));

function iceGeometry(): { facets: THREE.BufferGeometry; cracks: THREE.BufferGeometry } {
  const radius = AREA_SUPPLY_RADIUS_TILES;
  const points = (fraction: (i: number) => number) => Array.from({ length: SECTORS }, (_, i) => {
    const angle = 2 * Math.PI * i / SECTORS;
    const r = radius * fraction(i);
    return [Math.cos(angle) * r, 0, Math.sin(angle) * r];
  });
  const rim = points(() => 1);
  const inner = points((i) => 0.42 + 0.12 * Math.sin(i * 2.35));
  const positions: number[] = [];
  const colors: number[] = [];
  const cracks: number[] = [];
  const addTriangle = (a: number[], b: number[], c: number[], shade: number) => {
    positions.push(...a, ...b, ...c);
    const color = ICE_PALETTE[shade % ICE_PALETTE.length]!;
    for (let i = 0; i < 3; i++) colors.push(color.r, color.g, color.b);
  };
  for (let i = 0; i < SECTORS; i++) {
    const next = (i + 1) % SECTORS;
    const a = inner[i]!;
    const b = inner[next]!;
    const c = rim[i]!;
    const d = rim[next]!;
    addTriangle([0, 0, 0], b, a, i * 3);
    addTriangle(a, b, c, i * 2 + 1);
    addTriangle(c, b, d, i * 4 + 2);
    if (i % 3 === 0) cracks.push(...a, ...c, ...a, ...b);
    if (i % 8 === 0) cracks.push(...a, ...inner[(i + 13) % SECTORS]!);
  }
  return {
    facets: new THREE.BufferGeometry()
      .setAttribute("position", new THREE.Float32BufferAttribute(positions, 3))
      .setAttribute("color", new THREE.Float32BufferAttribute(colors, 3)),
    cracks: new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(cracks, 3)),
  };
}

/** A ground decal driven entirely by the lifetime of the simulation field. */
export function createFrozenGroundFx(origin: THREE.Vector3) {
  const root = new THREE.Group();
  root.name = "frozen-ground";
  root.position.copy(origin);
  const radius = AREA_SUPPLY_RADIUS_TILES;
  const geometry = iceGeometry();
  const surface = new THREE.Mesh(geometry.facets, new THREE.MeshBasicMaterial({
    vertexColors: true, side: THREE.DoubleSide, transparent: true, depthWrite: false,
  }));
  const outline = new THREE.Mesh(new THREE.RingGeometry(radius - 0.034, radius, SECTORS).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xc2f4ff, transparent: true, depthWrite: false }));
  const cracks = new THREE.LineSegments(geometry.cracks, new THREE.LineBasicMaterial({
    color: 0xe3faff, transparent: true, depthWrite: false,
  }));
  outline.position.y = 0.003;
  cracks.position.y = 0.006;
  surface.renderOrder = 4;
  outline.renderOrder = 5;
  cracks.renderOrder = 6;
  root.add(surface, outline, cracks);

  return {
    root,
    update(remainingSec: number) {
      const alpha = Math.min(1, remainingSec / THAW_SEC);
      surface.material.opacity = 0.6 * alpha;
      outline.material.opacity = 0.9 * alpha;
      cracks.material.opacity = 0.7 * alpha;
    },
    dispose() {
      root.removeFromParent();
      for (const mesh of [surface, outline, cracks]) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
    },
  };
}
