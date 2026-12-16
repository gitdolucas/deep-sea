import * as THREE from "three";
import type { MapController } from "../game/map-controller.js";
import { createMapCellSurfaceContext } from "../game/map-cell-surface.js";
import { cellsAlongSegment, gridCellKey } from "../game/path-cells.js";
import type { GridPos } from "../game/types.js";
import { MAP_TILE_SURFACE_Y, worldFromGrid } from "./board.js";
import { BubbleShotgunTower } from "./bubble-shotgun-tower.js";
import { COLORS } from "./constants.js";
import { createLoreSpawnMurk } from "./lore-intro-ocean.js";
import { LORE_MAP } from "./lore-intro-scenario.js";
import { LORE_DEFENSE_CUES, LORE_DEFENSE_DIVE_START, LORE_DEFENSE_RISE_SEC, LORE_ROUTE_CELL_DELAY, LORE_ROUTE_START, LORE_WAVE_START } from "./lore-intro-timeline.js";
import { smoothstep01 } from "./map-board-intro.js";
import { selectMapTileModel, type MapTileModels } from "./map-tile-models.js";

function routeCells(): { cell: GridPos; rank: number }[] {
  const context = createMapCellSurfaceContext(LORE_MAP);
  const ranks = new Map<string, { cell: GridPos; rank: number }>();
  for (const { waypoints } of LORE_MAP.paths) {
    let rank = 0;
    for (let i = waypoints.length - 1; i > 0; i--) {
      const end = waypoints[i]!;
      const segment = cellsAlongSegment(end, waypoints[i - 1]!);
      // Axis-aligned segments come back sorted by coordinate. Start at the Citadel.
      if (gridCellKey(...segment[0]!) !== gridCellKey(...end)) segment.reverse();
      for (const cell of segment.slice(1)) {
        const key = gridCellKey(...cell);
        if (!context.decorationKeys.has(key) && !context.castleRect(...cell) && !ranks.has(key)) {
          ranks.set(key, { cell, rank });
        }
        rank++;
      }
    }
  }
  return [...ranks.values()];
}

function createDrift() {
  const geometry = new THREE.BufferGeometry();
  const positions = [];
  for (let i = 0; i < 420; i++) {
    const seed = (value: number) => THREE.MathUtils.euclideanModulo(Math.sin(i * 12.9898 + value) * 43758.5453, 1);
    positions.push((seed(2) - .5) * 35, seed(4) * 18, (seed(6) - .5) * 35);
  }
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color: 0x9be5c1, size: .035, transparent: true, opacity: .56, depthWrite: false,
  });
  const points = new THREE.Points(geometry, material);
  return { points, geometry, material };
}

export function createLoreStaging(models: MapTileModels) {
  const root = new THREE.Group();
  const drift = createDrift();
  root.add(drift.points);
  const heart = new THREE.PointLight(0x71ffdc, 0, 3.8, 1.8);
  const [castleX, castleZ] = LORE_MAP.castle.position;
  heart.position.copy(worldFromGrid(castleX, castleZ - .48, LORE_MAP, 1.15));
  root.add(heart);
  const coverBox = new THREE.BoxGeometry(.995, .1, .995);
  const coverMaterial = new THREE.MeshStandardMaterial({ color: COLORS.cellSand, roughness: .9 });
  const sand = { surfaceKind: "sand", pathShape: null, pathNeighborOffsets: null, label: "sand" } as const;
  const covers = routeCells().map(({ cell, rank }) => {
    const slab = new THREE.Group();
    const tile = selectMapTileModel(models, sand, ...cell);
    const base = tile ? MAP_TILE_SURFACE_Y + .078 - tile.model.surfaceY : MAP_TILE_SURFACE_Y + .028;
    if (tile) {
      slab.rotation.y = tile.yaw;
      for (const { geometry, material } of tile.model.floor) slab.add(new THREE.Mesh(geometry, material));
    } else {
      slab.add(new THREE.Mesh(coverBox, coverMaterial));
    }
    slab.position.copy(worldFromGrid(...cell, LORE_MAP, base));
    root.add(slab);
    return { slab, base, cell, start: LORE_ROUTE_START + rank * LORE_ROUTE_CELL_DELAY };
  });
  const ringGeo = new THREE.RingGeometry(.47, .51, 48);
  ringGeo.rotateX(-Math.PI / 2);

  function createRing(cell: GridPos, color: number) {
    const material = new THREE.MeshBasicMaterial({
      color, transparent: true, depthWrite: false,
      side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    });
    const ring = new THREE.Mesh(ringGeo, material);
    ring.position.copy(worldFromGrid(...cell, LORE_MAP, MAP_TILE_SURFACE_Y + .061));
    ring.renderOrder = 2;
    ring.visible = false;
    root.add(ring);
    return ring;
  }

  const portals = LORE_MAP.spawnPoints.map(({ position }) => {
    const cover = covers.find(({ cell }) =>
      cell[0] === position[0] && cell[1] === position[1]);
    return { ring: createRing(position, 0xff8b64), start: (cover?.start ?? LORE_ROUTE_START) + .52 };
  });
  const murk = createLoreSpawnMurk(portals.map(({ ring, start }) => ({ position: ring.position, start })));
  root.add(murk.root);
  const towers = LORE_DEFENSE_CUES.flatMap(({ id, start }) => {
    const defense = LORE_MAP.defenses.find((entry) => entry.id === id);
    return defense ? [{ defense, start, ring: createRing(defense.position, 0x81ffcc) }] : [];
  });
  const portalLights = portals.map(({ ring }) => {
    const light = new THREE.PointLight(0xff684c, 0, 4.3, 1.7);
    light.position.copy(ring.position).add(new THREE.Vector3(0, .42, 0));
    root.add(light);
    return light;
  });

  let placedDefenses = 0;
  return {
    root,
    placeDefenses(time: number, map: MapController) {
      while (placedDefenses < towers.length) {
        const { start, defense } = towers[placedDefenses]!;
        if (time < start) break;
        if (!map.placeDefense(defense)) throw new Error(`Invalid cinematic placement: ${defense.id}`);
        placedDefenses++;
      }
    },
    update(time: number, defenses: ReadonlyMap<string, { root: THREE.Group }>) {
      murk.update(time);
      drift.points.position.set(time * .037, Math.sin(time * .26) * .36, time * .016);
      const heartReveal = smoothstep01((time - 2) / 1.2) * (1 - smoothstep01((time - 8) / 2));
      heart.intensity = heartReveal * (.9 + .9 * Math.pow(.5 + .5 * Math.sin(time * 3.1), 3));
      for (const { slab, base, start } of covers) {
        const opening = smoothstep01((time - start) / .66);
        slab.visible = opening < 1;
        slab.position.y = base + Math.sin(opening * Math.PI) * .28 - opening * .44;
        slab.scale.set(1 - opening * .9, 1, 1 - opening * .9);
      }
      for (const [i, { ring, start }] of portals.entries()) {
        const warmup = smoothstep01((time - start) / .7);
        const pulse = .5 + .5 * Math.sin((time - start) * 4.15 + i);
        const waveFlash = time >= LORE_WAVE_START ? Math.exp((LORE_WAVE_START - time) * 2.4) : 0;
        ring.visible = warmup > 0;
        ring.scale.setScalar(1 + warmup * (.2 + pulse * .6 + waveFlash));
        ring.material.opacity = warmup * (.39 + .34 * pulse + .26 * waveFlash);
        portalLights[i]!.intensity = warmup * (1.3 + .4 * pulse + waveFlash * 7);
      }
      const overhead = 1 - smoothstep01((time - LORE_DEFENSE_DIVE_START) / .65);
      for (const { defense, start, ring } of towers) {
        const rise = smoothstep01((time - start) / LORE_DEFENSE_RISE_SEC);
        const tower = defenses.get(defense.id)?.root;
        if (tower) {
          tower.visible = rise > 0;
          tower.position.y -= (1 - rise) * .82;
          tower.scale.setScalar(.7 + rise * .3);
          const model = tower.children[0];
          if (time < LORE_WAVE_START && model instanceof BubbleShotgunTower) {
            model.aimAt(defense.position, [12, 11]);
          }
        }
        const ripple = smoothstep01((time - start + .19) / 1.25);
        const pulse = Math.sin(ripple * Math.PI);
        ring.material.opacity = Math.max(.52 * overhead * rise, .88 * pulse);
        ring.visible = ring.material.opacity > .002;
        ring.scale.setScalar(.66 + .72 * ripple + .56 * pulse);
      }
    },
    dispose() {
      root.removeFromParent();
      murk.dispose();
      coverBox.dispose();
      coverMaterial.dispose();
      ringGeo.dispose();
      for (const { ring } of [...portals, ...towers]) ring.material.dispose();
      drift.geometry.dispose();
      drift.material.dispose();
    },
  };
}
