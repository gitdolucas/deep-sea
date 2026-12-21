import { describe, expect, it } from "vitest";
import * as T from "three";
import source from "../data/campaign/normal/map-10-drowned-terrace.json" with { type: "json" };
import type { MapDocument } from "../src/game/map-types.js";
import { siegeTerrace } from "../src/render/terrain-lab/citadel-siege.js";
import { mutations } from "../src/render/terrain-lab/mob-mutations.js";
import {
  draggingFeet,
  stagger,
  stumblePeriod,
} from "../src/render/terrain-lab/zombie-motion.js";
import { shedding } from "../src/render/terrain-lab/zombie-shedding.js";
import { sharkModel } from "../src/render/terrain-lab/shark-model.js";
import { school } from "../src/render/terrain-lab/shark-school.js";

describe("Zombie motion", () => {
  it.each(mutations)(
    "drags two toes over the support plane and recovers after the level $level stumble",
    (m) => {
      const root = new T.Matrix4(),
        scratch = new T.Matrix4();
      const height = (x: number, z: number) => 0.1 * x + 0.04 * z;
      const drag = draggingFeet();
      const shift = {
        x: 0,
        z: 0,
        elevation: 0.4,
        centerX: 0,
        centerZ: 0,
        slopeX: 0,
        slopeZ: 0,
      };
      const toe = new T.Vector3(-17, 0, 4),
        p = new T.Vector3();
      const period = stumblePeriod(m.level);
      const place = drag(
        root.clone().makeScale(0.01, 0.01, 0.01),
        (_i, _c, _o, _t, _h, out) => out.set(0, 5, 0),
        m,
        0.8,
        0.01,
        shift,
      );
      stagger(root, scratch, period * 0.25, m.level);
      expect(root.elements[13]).toBeLessThan(-0.5);
      const low = root.clone();
      stagger(root.identity(), scratch, period * 1.25, m.level);
      root.elements.forEach((x, i) =>
        expect(x).toBeCloseTo(low.elements[i], 6),
      );
      for (let frame = 0; frame < 48; frame++) {
        let dragging = 0;
        for (let i = 0; i < 8; i++) {
          toe.x = i < 4 ? -17 : 17;
          place(i, frame / 48, 0, toe, height, p);
          if (p.y === 5) continue;
          dragging++;
          const gap = p.y - height(p.x, p.z) - shift.elevation;
          expect(gap).toBeGreaterThanOrEqual(-1e-6);
          expect(gap).toBeLessThan(0.00131);
          expect(p.x).toBeLessThan(toe.x * 0.8 * 0.01);
        }
        expect(dragging).toBe(2);
      }
    },
  );

  it("releases once, stays in world space during pause and clears on restart or FX off", () => {
    const fx = shedding(() => 0);
    const root = new T.Matrix4().makeScale(0.01, 0.01, 0.01);
    const step = (time: number, active = true) => {
      fx.begin(time, active);
      fx.crab(root, 3, 0, 0.01);
      fx.end();
      return fx.mesh.instanceMatrix.array.slice(0, fx.mesh.count * 16);
    };
    expect(step(0.5)).toHaveLength(16);
    const released = step(0.57);
    expect(released).toHaveLength(32);
    root.setPosition(50, 0, 0);
    expect(step(0.57)).toEqual(released);
    const settled = step(1.41);
    expect(settled[12]).toBeLessThan(released[12]);
    expect(settled[13]).toBeLessThan(released[13]);
    expect(settled[13]).toBeGreaterThan(0);
    expect(step(0.1)).toHaveLength(16);
    step(0.57);
    expect(step(0.58, false)).toHaveLength(0);
    expect(step(0.59)).toHaveLength(0);
    expect(fx.mesh.visible).toBe(false);
  });

  it("bounds the fragment pool during simultaneous releases", () => {
    const fx = shedding(() => 0),
      root = new T.Matrix4();
    for (const t of [0.5, 0.58]) {
      fx.begin(t, true);
      for (let i = 0; i < 2000; i++) fx.crab(root, 2, 0, 1);
      fx.end();
      expect(fx.mesh.count).toBeLessThanOrEqual(fx.mesh.instanceMatrix.count);
      expect(fx.mesh.instanceMatrix.array.every(Number.isFinite)).toBe(true);
    }
    fx.begin(2, true);
    fx.end();
    expect(fx.mesh.count).toBe(0);
  });

  it("bends all three shark spines, sheds tissue and restores the exact living pose", () => {
    const doc = siegeTerrace(source as unknown as MapDocument);
    const sharks = school(doc, () => 0);
    const model = sharkModel(sharks);
    const camera = new T.OrthographicCamera();
    const fx = shedding(() => 0);
    const batch = model.mesh.children[0] as T.InstancedMesh<
      T.BufferGeometry,
      T.ShaderMaterial
    >;
    const data = batch.material.uniforms.spine.value.image.data as Float32Array;
    for (const m of mutations) {
      const fish = sharks.find((s) => s.mutation === m)!;
      const run = (time: number) => {
        fx.begin(time, true);
        model.update(time, true, camera, undefined, fish, fx);
        fx.end();
        return data.slice(0, 19 * 4);
      };
      const normal = run(0);
      model.setZombie(true);
      expect(run(0)).not.toEqual(normal);
      let detached = false;
      for (let i = 1; i <= 60; i++) {
        expect(run(i / 30).every(Number.isFinite)).toBe(true);
        if (fx.mesh.count >= 2) detached = true;
      }
      expect(detached).toBe(true);
      model.setZombie(false);
      expect(run(0)).toEqual(normal);
      expect(fx.mesh.count).toBe(0);
    }
  });
});
