import * as T from "three";
import { VIBRATION_PULSE } from "../src/game/combat-balance.js";
import { vibrationArrivalSec } from "../src/game/vibration-pulses.js";
import { bindPulse } from "../src/render/terrain-lab/habitat-flow.js";
import { foot, seismicBed } from "../src/render/terrain-lab/seismic-bed.js";
import {
  pressLevels,
  fullPress,
} from "../src/render/terrain-lab/seismic-levels.js";
import { meadowMask } from "../src/render/terrain-lab/meadow.js";
import { habitat } from "../src/render/terrain-lab/habitat.js";
import { surfaceSampler } from "../src/render/terrain-lab/stoneclaw-ground.js";
import { describe, expect, it } from "vitest";
import source from "../data/campaign/normal/map-10-drowned-terrace.json" with { type: "json" };
import type { MapDocument } from "../src/game/map-types.js";
import { terrainHeightAt } from "../src/game/map-terrain.js";
import {
  reliefUniforms,
  reliefTile,
} from "../src/render/terrain-lab/surface-relief.js";
import { makeMaps } from "../src/render/terrain-lab/seabed.js";
import { createField, makeSurface } from "../src/render/terrain-lab/surface.js";

const doc = source as unknown as MapDocument;
const field = createField(doc, 42);

describe("Drowned Terrace visual surface", () => {
  it("keeps every cell center at its logical height", () => {
    for (const { x, z } of field.cells) {
      expect(field.height(x, z)).toBe(terrainHeightAt(doc.terrain, [x, z]));
    }
  });

  it("keeps all three centerlines on the authored ramps and terraces", () => {
    for (const path of doc.paths) {
      for (const [i, [x, z]] of path.waypoints.slice(1).entries()) {
        const [a, b] = path.waypoints[i]!;
        for (let t = 0; t <= 1; t += 1 / 32) {
          const u = x + (a - x) * t;
          const v = z + (b - z) * t;
          expect(field.distance(u, v)).toBeCloseTo(0);
          expect(field.height(u, v)).toBe(terrainHeightAt(doc.terrain, [u, v]));
        }
      }
    }
  });

  it("keeps build pads flat even beside a cliff", () => {
    for (const { x, z, kind, region } of field.cells) {
      if (kind !== "sand" || region?.slope) continue;
      for (const dx of [-0.125, 0.125])
        for (const dz of [-0.125, 0.125]) {
          expect(field.height(x + dx, z + dz)).toBe(
            terrainHeightAt(doc.terrain, [x, z]),
          );
        }
    }
  });

  it("erodes the vertical step continuously without moving either pad", () => {
    // Plateau at (16,4), sand at (17,4).
    const section = Array.from({ length: 101 }, (_, i) =>
      field.height(16 + i / 100, 4),
    );
    expect(section[0]).toBe(2);
    expect(section[100]).toBe(0);
    expect(section.filter((y) => y > 0.05 && y < 1.95).length).toBeGreaterThan(
      10,
    );
    expect(
      section.slice(1).every((y, i) => Math.abs(y - section[i]!) < 0.35),
    ).toBe(true);
  });

  it("has one shared mesh vertex at every grid corner and cell center", () => {
    const mesh = makeSurface(field, 4);
    const pos = mesh.getAttribute("position");
    const nodes = new Map<string, number>();
    for (let i = 0; i < pos.count; i++)
      nodes.set(pos.getX(i) + "," + pos.getZ(i), pos.getY(i));
    expect(nodes.size).toBe(pos.count);
    for (const { x, z } of field.cells) {
      expect(nodes.get(x + "," + z)).toBeCloseTo(
        terrainHeightAt(doc.terrain, [x, z]),
      );
      for (const dx of [-0.5, 0.5])
        for (const dz of [-0.5, 0.5])
          expect(nodes.has(x + dx + "," + (z + dz))).toBe(true);
    }
    mesh.dispose();
  });

  it("varies the relief by seed while preserving the map", () => {
    const sample = (seed: number) => {
      const terrain = createField(doc, seed);
      return terrain.cells.map(({ x, z }) => terrain.height(x + 0.375, z));
    };
    expect(sample(42)).toEqual(sample(42));
    expect(sample(43)).not.toEqual(sample(42));
  });

  it("keeps the baked channel inside route cells", () => {
    const { bare, coverage, detail, materials, algae, relief } = makeMaps(
      field,
      42,
    );
    const { data, width } = bare.image;
    let painted = 0,
      overflow = 0;
    for (let j = 0; j < width; j++)
      for (let i = 0; i < width; i++) {
        if (!data![(i + j * width) * 4]) continue;
        const x = ((i + 0.5) / width - 0.5) * 36 + (field.w - 1) / 2;
        const z = ((j + 0.5) / width - 0.5) * 36 + (field.h - 1) / 2;
        painted++;
        if (field.distance(x, z) > 0.5) overflow++;
      }
    expect(painted).toBeGreaterThan(0);
    expect(overflow).toBe(0);
    bare.dispose();
    coverage.dispose();
    detail.dispose();
    materials.dispose();
    algae.dispose();
    relief.rockRelief.value.dispose();
    relief.grassRelief.value.dispose();
  });

  it.each([2, 4, 8])(
    "never spans two logical cells with one triangle at %i×",
    (steps) => {
      const mesh = makeSurface(field, steps);
      const vertices = mesh.getAttribute("position");
      const ids = mesh.getIndex()!.array;
      let crossings = 0;
      for (let i = 0; i < ids.length; i += 3) {
        const a = ids[i]!,
          b = ids[i + 1]!,
          c = ids[i + 2]!;
        for (const axis of [0, 2]) {
          const u = vertices.getComponent(a, axis),
            v = vertices.getComponent(b, axis),
            w = vertices.getComponent(c, axis);
          const min = Math.min(u, v, w),
            max = Math.max(u, v, w);
          if (Math.floor(min + 0.5) + 0.5 < max) crossings++;
        }
      }
      expect(crossings).toBe(0);
      mesh.dispose();
    },
  );

  it.each([2, 4, 8])("builds a valid indexed mesh at %i subdivisions", (n) => {
    const mesh = makeSurface(field, n);
    const vertices = mesh.getAttribute("position");
    const indices = mesh.getIndex()!;
    expect(indices.count / 3).toBeGreaterThan(field.w * field.h * 2 * n * n);
    expect(indices.array.every((i) => i < vertices.count)).toBe(true);
    expect(vertices.array.every(Number.isFinite)).toBe(true);
    expect(mesh.getAttribute("normal").array.every(Number.isFinite)).toBe(true);
    mesh.dispose();
  });
});

describe("surface relief", () => {
  it("wraps normal derivatives across edges and preserves the independent bump channel", () => {
    const values = new Float32Array(16);
    values[3] = 0.5;
    values[12] = 0.25;
    const tile = reliefTile(4, new Float32Array(16).fill(0.75), values, 2);
    const { data } = tile.image;
    const normal = new T.Vector3(1, 0.5, 1).normalize();
    for (const [i, v] of normal.toArray().entries()) {
      expect(data![i] / 127.5 - 1).toBeCloseTo(v, 2);
    }
    expect(data![3]).toBe(191);
    expect(tile.wrapS).toBe(T.RepeatWrapping);
    expect(tile.wrapT).toBe(T.RepeatWrapping);
    expect(tile.colorSpace).toBe(T.NoColorSpace);
    tile.dispose();
  });
});

describe("seagrass response to Vibration Zone", () => {
  const [x, z] = foot;
  const peak = (d: number) => vibrationArrivalSec(d, fullPress.radius) + 0.09;

  it("waits for each front, attenuates the echo and settles after contact", () => {
    const geometry = new T.BufferGeometry();
    const roots = new T.Float32BufferAttribute(
      [x + 1, 0, z, x - 3, 0, z, x, 0, z, x + 4.1, 0, z],
      3,
    );
    const update = bindPulse(undefined, geometry, roots);
    const pressure = geometry.getAttribute("pressure") as T.BufferAttribute;
    update(0, fullPress);
    expect(pressure.array.every((v) => v === 0)).toBe(true);
    update(peak(1), fullPress);
    const first = pressure.getX(0);
    expect(first).toBeGreaterThan(0.8);
    expect(pressure.getX(1)).toBe(0);
    const version = pressure.version;
    update(peak(1), fullPress);
    expect(pressure.version).toBe(version);
    update(peak(3), fullPress);
    expect(pressure.getX(1)).toBeGreaterThan(0);
    expect(pressure.getX(1)).toBeLessThan(first);
    expect(pressure.getX(2)).toBe(0);
    expect(pressure.getX(3)).toBe(0);
    update(peak(1) + VIBRATION_PULSE.echoDelaySec, fullPress);
    expect(pressure.getX(0)).toBeCloseTo(0.62 * first, 5);
    update(peak(3) + VIBRATION_PULSE.echoDelaySec + 0.56, fullPress);
    expect(pressure.array.every((v) => v === 0)).toBe(true);
  });

  it("respects stepped barriers, emitted level, new root indices and disarming", () => {
    const geo = new T.InstancedBufferGeometry();
    geo.instanceCount = 2;
    const roots = new T.InstancedBufferAttribute(
      new Float32Array([x + 2, 0, z, 0.11, x - 2, 0, z, 0.12]),
      4,
    );
    const update = bindPulse(
      [
        { position: [x + 1, z], size: [1, 1], height: 1 },
        { position: [x + 2, z], size: [1, 1], height: 2 },
      ],
      geo,
      roots,
    );
    const pressure = geo.getAttribute("pressure");
    update(peak(2), fullPress);
    expect(pressure.getX(0)).toBe(0);
    expect(pressure.getX(1)).toBeGreaterThan(0);
    roots.setX(1, x - 5);
    update(peak(2), fullPress, true);
    expect(pressure.getX(1)).toBe(0);
    roots.setX(1, x - 1);
    const amplitudes = pressLevels.map((tier) => {
      update(vibrationArrivalSec(1, tier.radius) + 0.09, tier, true);
      return pressure.getX(1);
    });
    expect(amplitudes[0]).toBeGreaterThan(0);
    expect(amplitudes[0]).toBeLessThan(amplitudes[1]);
    expect(amplitudes[1]).toBeLessThan(amplitudes[2]);
    update(-1, fullPress);
    expect(pressure.getX(1)).toBe(0);
  });
});

describe("Drowned Terrace habitat", () => {
  function build(steps: number) {
    const geometry = makeSurface(field, steps);
    const reef = habitat(
      doc,
      field,
      42,
      {
        shade: () => {},
        encrust: () => {},
        detail: new T.DataTexture(),
        relief: reliefUniforms(new T.DataTexture(), new T.DataTexture()),
      },
      geometry,
    );
    const roots = (name: string) => {
      const mesh = reef.getObjectByName(name) as T.InstancedMesh;
      return Array.from({ length: mesh.count }, (_, i) => {
        const matrix = new T.Matrix4();
        mesh.getMatrixAt(i, matrix);
        return new T.Vector3().setFromMatrixPosition(matrix);
      });
    };
    return { geometry, reef, roots };
  }

  it("retracts the anemone before the kelp bends and lets the kelp trail the echo", () => {
    const { reef, roots } = build(4);
    const camera = new T.OrthographicCamera(-14, 14, 14, -14);
    const nearest = (name: string) => {
      const plants = reef.getObjectByName(name) as T.InstancedMesh<
        T.BufferGeometry,
        T.ShaderMaterial
      >;
      const distances = roots(name).map(({ x, z }) =>
        Math.hypot(x - foot[0], z - foot[1]),
      );
      const d = Math.min(...distances);
      expect(d).toBeLessThan(pressLevels[0].radius);
      const i = distances.indexOf(d);
      const pressure = plants.geometry.getAttribute("pressure");
      return { plants, d, i, pressure };
    };
    const flower = nearest("anemones"),
      kelp = nearest("giant-kelp");
    const at = (target: typeof flower, t: number, tier = fullPress) => {
      const age = vibrationArrivalSec(target.d, tier.radius) + t;
      const time = age + VIBRATION_PULSE.stompSec;
      reef.updateFlow(camera, time, age, tier);
      expect(target.plants.material.uniforms.time.value).toBe(time);
      return target.pressure.getX(target.i);
    };
    const echo = VIBRATION_PULSE.echoDelaySec;
    for (const plant of [flower, kelp]) {
      expect(at(plant, -0.01)).toBe(0);
      expect(at(plant, echo + 1.22)).toBe(0);
    }
    const fast = at(flower, 0.08),
      slow = at(kelp, 0.34);
    expect(fast).toBeGreaterThan(slow);
    expect(at(kelp, 0.08)).toBeLessThan(slow * 0.05);
    expect(at(flower, 0.62)).toBe(0);
    expect(at(kelp, 0.62)).toBeGreaterThan(0.2);
    expect(at(flower, echo + 0.08)).toBeCloseTo(fast * 0.62, 4);
    expect(at(kelp, echo + 0.34)).toBeGreaterThan(slow * 0.6);
    expect(at(kelp, 0.34, pressLevels[0])).toBeLessThan(slow);
    expect(at(flower, 0.08, pressLevels[0])).toBeLessThan(fast);
    reef.updateFlow(camera, 3);
    expect(flower.pressure.getX(flower.i)).toBe(0);
    expect(kelp.pressure.getX(kelp.i)).toBe(0);
  });

  it("keeps moving roots and tentacle lights together through the impact and pause", () => {
    const { reef, roots, geometry } = build(4);
    const camera = new T.OrthographicCamera(-14, 14, 14, -14);
    const bed = seismicBed(geometry, doc);
    const sample = surfaceSampler(geometry, 1);
    const glows = reef.getObjectByName("habitat-glow") as T.Points<
      T.BufferGeometry,
      T.ShaderMaterial
    >;
    const anchor = glows.geometry.getAttribute("tipAnchor");
    const motion = glows.geometry.getAttribute(
      "tipMotion",
    ) as T.BufferAttribute;
    const colony = reef.getObjectByName("anemones") as T.InstancedMesh;
    const pressure = colony.geometry.getAttribute("pressure");
    const age = vibrationArrivalSec(1.18, fullPress.radius) + 0.06;
    bed.update(age, true);
    reef.updateFlow(camera, 1.4, age);
    expect(glows.material.uniforms.time.value).toBe(1.4);
    for (const name of ["giant-kelp", "anemones"]) {
      for (const { x, y, z } of roots(name))
        expect(y).toBeCloseTo(sample.height(x, z), 5);
    }
    const points = roots("anemones");
    let moving = 0;
    for (let i = 0; i < anchor.count; i++) {
      if (anchor.getW(i) <= 0) continue;
      const index = points.findIndex(
        (p) => p.x === anchor.getX(i) && p.z === anchor.getZ(i),
      );
      expect(index).toBeGreaterThanOrEqual(0);
      expect(motion.getX(i)).toBe(pressure.getX(index));
      expect(motion.getY(i)).toBeCloseTo(points[index].y - anchor.getY(i), 5);
      if (motion.getX(i) > 0 && motion.getY(i) > 0) moving++;
    }
    expect(moving).toBeGreaterThan(0);
    const version = motion.version;
    reef.updateFlow(camera, 1.4, age);
    expect(motion.version).toBe(version);
    bed.update(age, false);
    reef.updateFlow(camera, 1.4);
    expect(motion.array.every((v) => v === 0)).toBe(true);
  });

  it("keeps seeded colonies off routes and on the rendered triangles at all detail levels", () => {
    const reference = build(4);
    for (const { roots, geometry } of [reference, build(2), build(8)]) {
      const { height } = surfaceSampler(geometry, 1);
      for (const kind of [
        "seagrass",
        "needle-grass",
        "giant-kelp",
        "rhodoliths",
        "brain-coral",
        "staghorn",
        "fire-coral",
        "plate-corals",
        "tube-sponges",
        "anemones",
        "tube-worms",
        "vent-chimneys",
      ]) {
        const plants = roots(kind);
        expect(plants.length).toBeGreaterThan(0);
        expect(plants.map((p) => [p.x, p.z])).toEqual(
          reference.roots(kind).map((p) => [p.x, p.z]),
        );
        for (const { x, y, z } of plants) {
          expect(field.distance(x, z)).toBeGreaterThan(0.7);
          expect(y).toBeCloseTo(height(x, z), 4);
        }
      }
    }
  });

  it("tiles each material without a jump at the texture boundary", () => {
    const maps = makeMaps(field, 42);
    for (const tile of [
      maps.relief.rockRelief.value,
      maps.relief.grassRelief.value,
    ]) {
      const pixels = tile.image.data!;
      let min = 255,
        max = 0,
        maxLengthError = 0,
        slopes = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        const x = pixels[i] / 127.5 - 1,
          y = pixels[i + 1] / 127.5 - 1,
          z = pixels[i + 2] / 127.5 - 1;
        maxLengthError = Math.max(
          maxLengthError,
          Math.abs(Math.sqrt(x * x + y * y + z * z) - 1),
        );
        if (x * x + y * y > 0.04) slopes++;
        min = Math.min(min, pixels[i + 3]);
        max = Math.max(max, pixels[i + 3]);
      }
      expect(maxLengthError).toBeLessThan(0.007);
      expect(slopes).toBeGreaterThan(pixels.length / 32);
      expect(max - min).toBeGreaterThan(130);
    }
    const { width: n, data } = maps.materials.image;
    for (let c = 0; c < 4; c++) {
      for (const stride of [1, n]) {
        // Compare mean adjacent differences at the wrap with interior samples.
        const delta = (offset: number) => {
          let total = 0;
          for (let i = 0; i < n; i++) {
            const start = i * (stride === 1 ? n : 1);
            const at = (j: number) => data![(start + (j % n) * stride) * 4 + c];
            total += Math.abs(at(offset) - at(offset + 1));
          }
          return total / n;
        };
        const interior = (delta(41) + delta(107) + delta(289)) / 3;
        expect(interior).toBeGreaterThan(0);
        expect(delta(n - 1)).toBeLessThan(interior * 1.75);
      }
    }
    for (const map of [
      maps.bare,
      maps.coverage,
      maps.detail,
      maps.materials,
      maps.algae,
      maps.relief.rockRelief.value,
      maps.relief.grassRelief.value,
    ])
      map.dispose();
  });

  it("aligns every bubble burst with an authored vent", () => {
    const { reef, roots } = build(4);
    const mouths = roots("vent-chimneys").filter((_, i) => i % 4 === 0);
    const anchors = doc.decorations
      .filter((d) => d.type === "vent_bubble")
      .map(({ position: [x, , z] }) => [Math.floor(x), Math.floor(z)]);
    expect(mouths.map(({ x, z }) => [x, z]).sort()).toEqual(anchors.sort());
    const bubbles = reef.children.find(
      (o) => o instanceof T.Points && o.geometry.hasAttribute("jet"),
    ) as T.Points;
    const sources = bubbles.geometry.getAttribute("position");
    expect(sources.count).toBe(mouths.length * 48);
    for (let i = 0; i < sources.count; i++) {
      const p = mouths[Math.floor(i / 48)];
      expect(sources.getX(i)).toBe(p.x);
      expect(sources.getZ(i)).toBe(p.z);
      expect(sources.getY(i)).toBeCloseTo(p.y + 0.39);
    }
  });

  it("emits both mineral plume colors at the mouths and anchors tube worms around each vent", () => {
    const { reef, roots } = build(4);
    const plumes = reef.getObjectByName("mineral-plumes") as T.Points;
    const source = plumes.geometry.getAttribute("position");
    const puffs = plumes.geometry.getAttribute("puff");
    const worms = roots("tube-worms");
    const mouths = roots("vent-chimneys").filter((_, i) => i % 4 === 0);
    const colors = new Set<number>();
    for (const [i, mouth] of mouths.entries()) {
      expect(source.getX(i * 38)).toBe(mouth.x);
      expect(source.getZ(i * 38)).toBe(mouth.z);
      expect(source.getY(i * 38)).toBeCloseTo(mouth.y + 0.39);
      colors.add(puffs.getW(i * 38));
      expect(
        worms.filter((p) => Math.hypot(p.x - mouth.x, p.z - mouth.z) < 0.33),
      ).toHaveLength(8);
    }
    expect(colors).toEqual(new Set([0, 1]));
  });

  it("shares relief controls across both grasses and the red and grey outcrops", () => {
    const { reef, roots } = build(4);
    const rocks = reef.getObjectByName("outcrops") as T.InstancedMesh<
      T.BufferGeometry,
      T.ShaderMaterial
    >;
    const tints = new Set<number>();
    const color = new T.Color();
    for (let i = 0; i < rocks.count; i++) {
      rocks.getColorAt(i, color);
      tints.add(color.getHex());
    }
    expect(tints.size).toBe(2);
    const short = reef.getObjectByName("short-seagrass") as T.Mesh<
      T.InstancedBufferGeometry,
      T.ShaderMaterial
    >;
    expect(short.material.uniforms.grassRelief).toBe(
      rocks.material.uniforms.grassRelief,
    );
    for (const name of ["needle-grass", "seagrass"]) {
      const grass = reef.getObjectByName(name) as T.InstancedMesh<
        T.BufferGeometry,
        T.ShaderMaterial
      >;
      for (const control of ["bumpStrength", "normalStrength"]) {
        expect(short.material.uniforms[control]).toBe(
          rocks.material.uniforms[control],
        );
        expect(grass.material.uniforms[control]).toBe(
          rocks.material.uniforms[control],
        );
      }
      for (const rock of roots("outcrops")) {
        const overlap = roots(name).some(
          (p) => Math.hypot(p.x - rock.x, p.z - rock.z) < 0.395,
        );
        expect(overlap).toBe(false);
      }
    }
  });

  it("roots close-up grass in green patches beside the vent and follows moving triangles", () => {
    const { geometry, reef } = build(4);
    const grass = reef.getObjectByName(
      "short-seagrass",
    ) as T.Mesh<T.InstancedBufferGeometry>;
    const camera = new T.OrthographicCamera(-0.8, 0.8, 1, -1, 0.1, 120);
    camera.position.set(15, 9, 9.5);
    camera.lookAt(15, 0, 9);
    reef.updateFlow(camera);
    const { instanceCount } = grass.geometry;
    const roots = grass.geometry.getAttribute("root");
    expect(grass.visible).toBe(true);
    expect(instanceCount).toBeGreaterThan(100);
    expect(instanceCount).toBeLessThanOrEqual(roots.count);
    const { height, pos } = surfaceSampler(geometry, 1);
    let nearby = 0,
      invalid = 0;
    for (let i = 0; i < instanceCount; i++) {
      const x = roots.getX(i),
        z = roots.getZ(i);
      if (Math.hypot(x - 15, z - 9) < 0.65) nearby++;
      if (
        field.distance(x, z) < 0.5499 ||
        meadowMask(field.noise, x, z) < 0.3999 ||
        Math.abs(roots.getY(i) - height(x, z)) > 1e-5
      )
        invalid++;
    }
    expect(nearby).toBeGreaterThan(60);
    expect(invalid).toBe(0);
    const y = roots.getY(0);
    for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) + 0.1);
    pos.needsUpdate = true;
    reef.updateFlow(camera);
    expect(roots.getY(0)).toBeCloseTo(y + 0.1, 5);
    camera.zoom = 0.1;
    camera.updateProjectionMatrix();
    reef.updateFlow(camera);
    expect(grass.visible).toBe(false);
  });

  it("keeps tall and short stands legible at map scale and out of the lanes", () => {
    const { reef, geometry, roots } = build(4);
    const canopy = reef.getObjectByName("meadow-canopy") as T.Points;
    const positions = canopy.geometry.getAttribute("position");
    const sizes = canopy.geometry.getAttribute("size");
    const { height } = surfaceSampler(geometry, 1);
    const shortCount =
      positions.count - roots("seagrass").length - roots("needle-grass").length;
    let high = 0,
      low = 0,
      invalid = 0;
    const perCell = new Uint16Array(field.cells.length);
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i),
        z = positions.getZ(i),
        size = sizes.getX(i);
      if (
        field.distance(x, z) < 0.5499 ||
        Math.abs(positions.getY(i) - height(x, z)) > 1e-5
      )
        invalid++;
      if (i >= shortCount) continue;
      const mask = meadowMask(field.noise, x, z);
      if (mask < 0.3999 || (size > 0.1 && mask < 0.58)) invalid++;
      if (size > 0.15) high++;
      if (size < 0.05) low++;
      perCell[Math.round(x) + Math.round(z) * field.w]++;
    }
    expect(invalid).toBe(0);
    expect(high).toBeGreaterThan(200);
    expect(low).toBeGreaterThan(200);
    expect(perCell.filter((n) => n > 80).length).toBeGreaterThan(4);
    expect(perCell.filter((n) => n > 0 && n < 20).length).toBeGreaterThan(4);
  });

  it("overlaps zoom levels and keeps the same roots as the ground moves", () => {
    const { reef, geometry } = build(4);
    const canopy = reef.getObjectByName("meadow-canopy") as T.Points<
      T.BufferGeometry,
      T.ShaderMaterial
    >;
    const grass = reef.getObjectByName("short-seagrass") as T.Mesh<
      T.InstancedBufferGeometry,
      T.ShaderMaterial
    >;
    const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 120);
    camera.position.set(15, 9, 9.5);
    camera.lookAt(15, 0, 9);
    const zoom = (scale: number) => {
      camera.zoom = scale;
      camera.updateProjectionMatrix();
      reef.updateFlow(camera);
    };
    zoom(0.06);
    expect(canopy.visible).toBe(true);
    expect(grass.visible).toBe(false);
    const bases = canopy.geometry.getAttribute("position");
    const before = bases.getY(0);
    zoom(0.205);
    expect(canopy.visible && grass.visible).toBe(true);
    expect(canopy.material.uniforms.fade.value).toBeGreaterThan(0.5);
    expect(grass.material.uniforms.growth.value).toBeGreaterThan(0.5);
    zoom(1);
    expect(canopy.visible).toBe(false);
    expect(grass.visible).toBe(true);
    const near = grass.geometry.getAttribute("root");
    const sameRoot = Array.from({ length: bases.count }, (_, i) => i).some(
      (i) => bases.getX(i) === near.getX(0) && bases.getZ(i) === near.getZ(0),
    );
    expect(sameRoot).toBe(true);
    const { pos } = surfaceSampler(geometry, 1);
    for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) + 0.08);
    pos.needsUpdate = true;
    zoom(0.06);
    expect(bases.getY(0)).toBeCloseTo(before + 0.08, 5);
  });

  it("shares the simulation clock and pulse during the canopy to blade transition", () => {
    const { reef } = build(4);
    const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 120);
    camera.position.set(9, 9, 7.5);
    camera.lookAt(9, 0, 7);
    camera.zoom = 0.205;
    camera.updateProjectionMatrix();
    const age = vibrationArrivalSec(1.6, fullPress.radius) + 0.09;
    const time = VIBRATION_PULSE.stompSec + age;
    reef.updateFlow(camera, time, age, fullPress);
    for (const name of [
      "meadow-canopy",
      "short-seagrass",
      "seagrass",
      "needle-grass",
    ]) {
      const plant = reef.getObjectByName(name) as T.Mesh<
        T.BufferGeometry,
        T.ShaderMaterial
      >;
      expect(plant.visible).toBe(true);
      expect(plant.material.uniforms.time.value).toBe(time);
      const pressure = plant.geometry.getAttribute("pressure");
      expect(pressure.array.every((v) => v >= 0 && v <= 1)).toBe(true);
      if (name === "meadow-canopy" || name === "short-seagrass")
        expect(pressure.array.some((v) => v > 0.2)).toBe(true);
    }
  });

  it("grows reef on the ledges and drifts dark and luminous fog along each exit", () => {
    const { reef, roots } = build(4);
    const camera = new T.OrthographicCamera(-14, 14, 14, -14);
    const growth = ["burrow-corals", "burrow-plates", "burrow-algae"];
    const plume = reef.getObjectByName("mineral-plumes") as T.Points<
      T.BufferGeometry,
      T.ShaderMaterial
    >;
    const stream = plume.geometry.getAttribute("stream");
    const puff = plume.geometry.getAttribute("puff");
    const origin = plume.geometry.getAttribute("position");
    for (const {
      position: [x, z],
      pathIds,
    } of doc.spawnPoints) {
      const [tx, tz] = doc.paths.find((p) => pathIds.includes(p.id))!
        .waypoints[1];
      const colors = new Set<number>();
      for (let i = 0; i < stream.count; i++) {
        if (
          puff.getW(i) < 2 ||
          Math.hypot(origin.getX(i) - x, origin.getZ(i) - z) > 1.2
        )
          continue;
        colors.add(puff.getW(i));
        expect(
          (tx - x) * stream.getX(i) + (tz - z) * stream.getZ(i),
        ).toBeGreaterThan(0);
      }
      expect(colors).toEqual(new Set([2, 3]));
    }
    reef.updateFlow(camera, 1);
    camera.zoom = 5;
    for (const name of growth) {
      expect(reef.getObjectByName(name)!.visible).toBe(false);
      const sites = roots(name);
      expect(sites.some((p) => p.y > 2)).toBe(true);
      expect(sites.some((p) => p.y < 1.45)).toBe(true);
    }
    reef.updateFlow(camera, 2);
    expect(plume.material.uniforms.time.value).toBe(2);
    for (const name of growth)
      expect(reef.getObjectByName(name)!.visible).toBe(true);
    reef.updateFlow(camera, 2, -1, fullPress, true);
    expect(plume.material.uniforms.cutaway.value).toBe(true);
    for (const name of growth)
      expect(reef.getObjectByName(name)!.visible).toBe(false);
  });

  it("keeps all three burrows open along the outgoing path and closed at the back", () => {
    const { reef, geometry } = build(4);
    const { height } = surfaceSampler(geometry, 1);
    const scale = field.w / field.h;
    const camera = new T.OrthographicCamera(-14, 14, 14, -14);
    reef.scale.z = scale;
    reef.updateMatrixWorld();
    for (const close of [false, true]) {
      camera.zoom = close ? 5 : 1;
      reef.updateFlow(camera);
      const shell = reef.getObjectByName(
        close ? "spawn-burrows" : "spawn-burrows-distant",
      )!;
      expect(shell.visible).toBe(true);
      expect(reef.getObjectByName("burrow-shadow")!.visible).toBe(close);
      for (const {
        position: [x, z],
        pathIds,
      } of doc.spawnPoints) {
        const [tx, tz] = doc.paths.find((p) => pathIds.includes(p.id))!
          .waypoints[1];
        const dir = new T.Vector3(tx - x, 0, (tz - z) * scale).normalize();
        for (const y of [0.09, 0.57, 0.83, 1.35, 1.7]) {
          const origin = new T.Vector3(x, height(x, z) + y, z * scale);
          const out = new T.Raycaster(origin.clone(), dir, 0, 2.3);
          const back = new T.Raycaster(origin, dir.clone().negate(), 0, 3);
          expect(out.intersectObject(shell)).toHaveLength(0);
          // Account for the pectoral fins, on both sides of the centreline.
          if (y === 1.35) {
            for (const side of [-0.5, 0.5]) {
              out.ray.origin.copy(origin);
              out.ray.origin.x += dir.z * side;
              out.ray.origin.z -= dir.x * side;
              expect(out.intersectObject(shell)).toHaveLength(0);
            }
          }
          expect(back.intersectObject(shell).length).toBeGreaterThan(0);
        }
        expect(height(x - dir.x, z - dir.z / scale)).toBeLessThan(
          height(x, z) - 0.4,
        );
      }
    }
    reef.updateFlow(camera, 0, -1, fullPress, true);
    for (const name of [
      "spawn-burrows",
      "spawn-burrows-distant",
      "burrow-shadow",
    ])
      expect(reef.getObjectByName(name)!.visible).toBe(false);
  });

  it("stays inside the 4x overview draw and triangle budgets for seed 42", () => {
    const { geometry, reef } = build(4);
    reef.updateFlow(new T.OrthographicCamera(-14, 14, 14, -14));
    let triangles = geometry.index!.count / 3;
    for (const mesh of reef.children) {
      if (!mesh.visible || !(mesh instanceof T.Mesh)) continue;
      const count =
        mesh instanceof T.InstancedMesh
          ? mesh.count
          : mesh.geometry instanceof T.InstancedBufferGeometry
            ? mesh.geometry.instanceCount
            : 1;
      triangles +=
        (count *
          (mesh.geometry.index?.count ??
            mesh.geometry.getAttribute("position").count)) /
        3;
    }
    expect(
      reef.children.filter((mesh) => mesh.visible).length + 1,
    ).toBeLessThanOrEqual(20);
    expect(triangles).toBeLessThanOrEqual(100000);
  });
});
