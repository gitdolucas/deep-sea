import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { beforeAll, describe, expect, it, vi } from "vitest";
import body from "../assets/enemies/abyssal-colossus/abyssal-colossus.glb?url&inline";
import armor from "../assets/enemies/armor/medieval/abyssal-colossus-armor.glb?url&inline";
import { ENEMY_ENTRANCE_SECONDS } from "../src/game/enemy-stats.js";
import { EnemyArmorBreakFx } from "../src/render/enemy-armor-break-fx.js";
import { GUARD_STRIDE } from "../src/render/colossus-guard.js";
import {
  createEnemyModel, faceEnemyModel, finishEnemyModelEntrance, loadEnemyModels, poseEnemyModelEntrance,
  startEnemyModelDeath, startEnemyModelEntrance, stepEnemyModelDeath, stepEnemyModelMotion, type EnemyModels,
} from "../src/render/enemy-models.js";
import { poseEnemyCannonDaze, poseEnemyIceStun } from "../src/render/enemy-visuals.js";

let models: EnemyModels;
beforeAll(async () => {
  // Use the actual GLBs and skin bindings without needing a browser image decoder.
  const loader = new GLTFLoader().register(() => ({
    name: "headless", loadMaterial: async () => new THREE.MeshBasicMaterial(),
  }));
  const load = vi.spyOn(GLTFLoader.prototype, "loadAsync").mockImplementation(async (url) => {
    const data = await fetch(url.includes("armor") ? armor : body);
    return loader.parseAsync(await data.arrayBuffer(), "");
  });
  try {
    models = await loadEnemyModels(new Set(["abyssal_colossus"]), ["abyssal_colossus"]);
  } finally {
    load.mockRestore();
  }
});

function actor(armored = true) {
  const { model, motion } = createEnemyModel(models.abyssal_colossus!, armored);
  const joint = (name: string) => model.getObjectByName(name)!;
  let plate: THREE.SkinnedMesh | undefined;
  model.traverse((part) => {
    if (part instanceof THREE.SkinnedMesh && part.userData.kind === "enemy_armor") plate = part;
  });
  return { model, motion: motion!, joint, plate };
}

describe("Colossus skeletal motion", () => {
  const gaits = ["march", "guard", "rage"] as const;
  const grades = gaits.flatMap(gait => [-0.45, 0, 0.45].map(grade => ({ gait, grade })));
  it.each(grades)("keeps a boot on grade $grade throughout a full stride in $gait", ({ gait, grade }) => {
    const { model, motion, joint } = actor(gait === "guard");
    const stride = gait === "guard" ? GUARD_STRIDE : gait === "rage" ? motion.enraged!.stride : motion.stride;
    expect(motion.colossus).toBeDefined();
    const mesh = model.getObjectByProperty("isSkinnedMesh", true) as THREE.SkinnedMesh;
    const boots = new Set(["FootL", "FootR"].map((name) => mesh.skeleton.bones.indexOf(joint(name) as THREE.Bone)));
    const weights = mesh.geometry.getAttribute("skinIndex");
    const vertices = Array.from({ length: weights.count }, (_, i) => i).filter((i) => boots.has(weights.getX(i)));
    const p = new THREE.Vector3();
    const ground = (z: number) => grade * z;
    for (let frame = 0; frame < 120; frame++) {
      stepEnemyModelMotion(motion, stride / 60, 1 / 60, gait === "rage" ? "run" : "walk", undefined, ground);
      if (frame < 60) continue; // Allow the idle-to-walk blend to finish.
      model.updateMatrixWorld(true);
      let clearance = Infinity;
      for (const i of vertices) {
        mesh.getVertexPosition(i, p).applyMatrix4(mesh.matrixWorld);
        clearance = Math.min(clearance, p.y - ground(p.z));
      }
      expect(Math.abs(clearance)).toBeLessThan(0.001);
    }
    expect(model.rotation.x).toBeCloseTo(0);
    expect(model.rotation.z).toBeCloseTo(0);
  });

  it("projects the lead forearm forward, clear of the opposite shoulder and breastplate", () => {
    const { model, motion, joint, plate } = actor();
    const mesh = plate!;
    const skin = mesh.geometry.getAttribute("skinIndex");
    const names = Array.from({ length: skin.count }, (_, i) => mesh.skeleton.bones[skin.getX(i)]!.name);
    const chest = joint("Chest");
    const wrist = joint("HandL");
    const farShoulder = joint("ShoulderR");
    const local = new THREE.Matrix4();
    const p = new THREE.Vector3();
    for (let frame = 0; frame < 90; frame++) {
      stepEnemyModelMotion(motion, GUARD_STRIDE / 60, 1 / 60, "walk");
      if (frame < 30) continue;
      model.updateMatrixWorld(true);
      local.copy(chest.matrixWorld).invert();
      joint("ElbowL").getWorldPosition(p).applyMatrix4(local);
      expect(p.y * model.scale.x).toBeGreaterThan(.17);
      const elbowZ = p.z;
      wrist.getWorldPosition(p).applyMatrix4(local);
      expect((p.z - elbowZ) * model.scale.x).toBeGreaterThan(.14);
      expect(p.distanceTo(farShoulder.position) * model.scale.x).toBeGreaterThan(.72);
      local.multiply(mesh.matrixWorld);
      let front = -Infinity, back = Infinity;
      for (let i = 0; i < names.length; i++) {
        if (names[i] !== "ElbowL" && names[i] !== "Chest") continue;
        mesh.getVertexPosition(i, p).applyMatrix4(local);
        if (names[i] === "ElbowL") back = Math.min(back, p.z);
        else front = Math.max(front, p.z);
      }
      expect((back - front) * model.scale.x).toBeGreaterThan(.04);
    }
  });

  it.each([false, true])("borrows Float on ice with three grounded kick cycles, armored = %s", (armored) => {
    const { model, motion, joint } = actor(armored);
    const ankle = joint("FootL");
    const other = joint("FootR");
    const position = new THREE.Vector3();
    const mesh = model.getObjectByProperty("isSkinnedMesh", true) as THREE.SkinnedMesh;
    const skin = mesh.geometry.getAttribute("skinIndex");
    const feet = [ankle, other].map(foot => {
      const id = mesh.skeleton.bones.indexOf(foot as THREE.Bone);
      // Classify in bind space. When toes point up, the heel can swing ahead of the ankle.
      const ankleZ = mesh.skeleton.boneInverses[id]!.clone().invert().elements[14]!;
      const rest = mesh.geometry.getAttribute("position");
      const vertices = Array.from({ length: skin.count }, (_, i) => i).filter(i => skin.getX(i) === id);
      const heels = vertices.filter(i => rest.getZ(i) < ankleZ);
      const toes = vertices.filter(i => rest.getZ(i) > ankleZ + .30);
      expect(heels.length).toBeGreaterThan(0);
      expect(toes.length).toBeGreaterThan(0);
      return { foot, vertices, heels, toes, extended: false };
    });
    const dt = 1 / 60;
    const step = (state: "slip" | "walk") => stepEnemyModelMotion(motion, .35 * dt, dt, state);
    for (let i = 0; i < 60; i++) step("walk");
    for (let i = 0; i < 30; i++) step("slip");
    const duration = motion.float!.action.getClip().duration;
    const shoulder = joint("ShoulderL").quaternion.clone();
    const z = () => ankle.getWorldPosition(position).z - other.getWorldPosition(new THREE.Vector3()).z;
    let previous = z(), crossings = 0;
    for (let frame = 0; frame < Math.round(duration / dt); frame++) {
      step("slip");
      if (frame === Math.floor(duration / dt / 4)) {
        expect(joint("ShoulderL").quaternion.angleTo(shoulder)).toBeGreaterThan(.01);
      }
      const offset = z();
      if (previous < 0 && offset >= 0) crossings++;
      previous = offset;
      expect(motion.float!.action.getEffectiveWeight()).toBeCloseTo(1);
      expect(motion.float!.blend).toBe(0);
      expect(model.position.y).toBe(0);
      // Test the skinned boot, since the ankle moves vertically as the sole rolls.
      model.updateMatrixWorld(true);
      let support = Infinity;
      for (const boot of feet) {
        const ankleZ = boot.foot.getWorldPosition(position).z;
        expect(ankleZ).toBeGreaterThan(joint("Pelvis").getWorldPosition(position).z);
        const height = (i: number) => mesh.getVertexPosition(i, position).applyMatrix4(mesh.matrixWorld).y;
        const heel = Math.min(...boot.heels.map(height));
        const toe = Math.min(...boot.toes.map(height));
        expect(Math.min(...boot.vertices.map(height))).toBeCloseTo(heel, 4);
        expect(toe - heel).toBeGreaterThan(.06);
        if (ankleZ > .50) {
          boot.extended = true;
          expect(heel).toBeGreaterThan(.07);
        }
        support = Math.min(support, heel);
      }
      expect(Math.abs(support)).toBeLessThan(.001);
    }
    expect(feet.every(boot => boot.extended)).toBe(true);
    expect(crossings).toBe(3);
    // Five arm circles and three kick cycles share one Float loop.
    expect(joint("ShoulderL").quaternion.angleTo(shoulder)).toBeLessThan(1e-5);
    const still = ankle.getWorldPosition(position).clone();
    stepEnemyModelMotion(motion, 0, 0, "slip");
    expect(ankle.getWorldPosition(position).distanceTo(still)).toBeLessThan(1e-5);
    for (let i = 0; i < 36; i++) step("walk");
    expect(motion.float!.action.getEffectiveWeight()).toBe(0);
    expect(motion.move.getEffectiveWeight()).toBe(1);
  });

  it.each([30, 60])("circles the arms twice per second, half a turn apart, at %i fps on ice", fps => {
    const { model, motion, joint } = actor();
    const chest = joint("Chest");
    const wrist = (side: string) => {
      const hand = joint("Hand" + side).getWorldPosition(new THREE.Vector3());
      const offset = chest.worldToLocal(hand).sub(joint("Shoulder" + side).position).multiplyScalar(model.scale.x);
      if (side === "L") offset.x *= -1;
      return offset;
    };
    // Measure in mirrored shoulder space to exclude the shake and the motion down the lane.
    const step = () => stepEnemyModelMotion(motion, 0, 1 / fps, "slip");
    for (let i = 0; i < fps / 2; i++) step();
    const center = wrist("R").lerp(wrist("L"), .5);
    const start = wrist("R").sub(center);
    const radius = start.length();
    expect(radius).toBeGreaterThan(.3);
    for (let i = 1; i <= fps; i++) {
      step();
      const phase = 4 * Math.PI * i / fps;
      const right = wrist("R").sub(center);
      const left = wrist("L").sub(center);
      expect(left.clone().add(right).length()).toBeLessThan(1e-5);
      expect(right.length()).toBeCloseTo(radius, 5);
      expect(right.dot(start) / radius ** 2).toBeCloseTo(Math.cos(phase), 5);
      expect(right.y / radius).toBeCloseTo(Math.sin(phase), 5);
    }
  });

  it("keeps facing down the lane as both knees and the chest shake faster than the skid", () => {
    const { model, motion, joint } = actor();
    const chest = joint("Chest"), pelvis = joint("Pelvis");
    const heading = { dx: .6, dz: .8 };
    const dt = 1 / 120;
    const pitch: number[] = [], drift: number[] = [];
    const legs = ["L", "R"].map(side => ({
      hip: joint("Hip" + side), knee: joint("Knee" + side), foot: joint("Foot" + side), swings: [] as number[],
    }));
    const p = new THREE.Vector3();
    const sideways = (bone: THREE.Object3D) => model.worldToLocal(bone.getWorldPosition(p)).x * model.scale.x;
    for (let frame = -60; frame < 480; frame++) {
      faceEnemyModel(model, heading);
      stepEnemyModelMotion(motion, .35 * dt, dt, "slip");
      if (frame < 0) continue;
      expect(model.rotation.y).toBeCloseTo(Math.atan2(heading.dx, heading.dz), 5);
      pitch.push(chest.rotation.x);
      drift.push(pelvis.position.x * model.scale.x);
      for (const { hip, knee, foot, swings } of legs) {
        // Measure the bend independently of the lateral translation of the body.
        swings.push(sideways(knee) - (sideways(hip) + sideways(foot)) / 2);
      }
    }
    const reversals = (values: number[]) => values.filter((v, i) =>
      i > 0 && i + 1 < values.length && (v - values[i - 1]!) * (values[i + 1]! - v) < 0,
    ).length;
    // Four seconds of 2.75 Hz shake and 1.1 Hz side-to-side drift, two reversals per cycle.
    expect(Math.abs(reversals(pitch) - 22)).toBeLessThanOrEqual(1);
    expect(Math.abs(reversals(drift) - 9)).toBeLessThanOrEqual(1);
    for (const { swings } of legs) {
      expect(Math.abs(reversals(swings) - 22)).toBeLessThanOrEqual(1);
      expect(Math.max(...swings) - Math.min(...swings)).toBeGreaterThan(.06);
    }
  });

  it.each([false, true])("keeps both knees stable entering and leaving ice, armored = %s", (armored) => {
    const { motion, joint } = actor(armored);
    const knees = ["L", "R"].map(side => {
      const knee = joint("Knee" + side);
      return { knee, last: new THREE.Vector3() };
    });
    const dt = 1 / 120;
    const p = new THREE.Vector3();
    let maxStep = 0;
    for (let frame = -60; frame <= 550; frame++) {
      const state = frame >= 0 && frame < 504 ? "slip" : "walk";
      stepEnemyModelMotion(motion, .35 * dt, dt, state);
      for (const { knee, last } of knees) {
        knee.getWorldPosition(p);
        if (frame >= 0) maxStep = Math.max(maxStep, p.distanceTo(last));
        last.copy(p);
      }
    }
    expect(maxStep).toBeLessThan(.04);
  });

  it("holds a wide guard, sheds all 18 plates and accelerates the grounded march", () => {
    const { model, motion, joint, plate } = actor();
    const at = (name: string) => joint(name).getWorldPosition(new THREE.Vector3());
    const facing = (name: string) => joint(name).getWorldDirection(new THREE.Vector3()).x;
    const phase = () => motion.move.time / motion.move.getClip().duration;
    const stride = (state: "walk" | "run") => {
      const before = phase();
      stepEnemyModelMotion(motion, .01, 1 / 35, state);
      return .01 / THREE.MathUtils.euclideanModulo(phase() - before, 1);
    };
    for (let i = 0; i < 45; i++) stepEnemyModelMotion(motion, .35 / 60, 1 / 60, "walk");
    let reach = 0;
    for (let i = 0; i < 80; i++) {
      expect(stride("walk")).toBeCloseTo(GUARD_STRIDE);
      expect(facing("Chest")).toBeGreaterThan(.42);
      expect(Math.abs(facing("Mantle"))).toBeLessThan(.05);
      expect(at("HandL").x).toBeGreaterThan(at("Chest").x + .22);
      expect(at("HandL").y).toBeGreaterThan(at("ElbowL").y);
      expect(at("HandR").z).toBeLessThan(at("Pelvis").z - .2);
      expect(at("ElbowR").z).toBeLessThan(at("HandR").z);
      reach = Math.max(reach, at("FootL").z - at("FootR").z);
    }
    expect(reach).toBeGreaterThan(.46);
    const scene = new THREE.Scene();
    const fx = new EnemyArmorBreakFx(scene);
    const before = at("HandL");
    fx.shatter(model, plate!, "abyssal_colossus", 0);
    expect(plate!.visible).toBe(false);
    expect(scene.children).toHaveLength(18);
    const shards = scene.children as THREE.Mesh[];
    const count = shards.reduce((sum, mesh) => sum + mesh.geometry.getAttribute("position").count, 0);
    expect(count).toBe(plate!.geometry.index!.count);
    stepEnemyModelMotion(motion, .35 / 60, 1 / 60, "run");
    expect(before.distanceTo(at("HandL"))).toBeLessThan(.05);
    for (let i = 0; i < 45; i++) stepEnemyModelMotion(motion, .35 / 60, 1 / 60, "run");
    expect(motion.stride / stride("run")).toBeCloseTo(1.35);
    expect(motion.move.getEffectiveWeight()).toBe(1);
    expect(motion.enraged!.action.getEffectiveWeight()).toBe(0);
    expect(Math.abs(facing("Chest"))).toBeLessThan(.25);
    expect(at("HandL").y).toBeLessThan(at("ElbowL").y);
    fx.update(3);
    expect(scene.children).toHaveLength(0);
    for (let i = 0; i < 45; i++) stepEnemyModelMotion(motion, .35 / 60, 1 / 60, "walk");
    expect(stride("walk")).toBeCloseTo(motion.stride);
  });

  it("turns by the short arc and propagates the turn from curl base to tip", () => {
    const turning = actor();
    const straight = actor();
    const difference = (name: string) => turning.joint(name).quaternion.angleTo(straight.joint(name).quaternion);
    for (let frame = 0; frame < 32; frame++) {
      for (const a of [turning, straight]) {
        faceEnemyModel(a.model, { dx: a === turning && frame > 0 ? -0.25 : 0.25, dz: -1 });
        stepEnemyModelMotion(a.motion, a.motion.stride / 90, 1 / 60, "walk");
      }
      if (frame === 1) {
        expect(Math.sin(turning.model.rotation.y)).toBeGreaterThan(0);
        expect(difference("Mantle")).toBeGreaterThan(0.02);
        expect(difference("Crown_curlL_1")).toBeGreaterThan(0.001);
        expect(difference("Crown_curlL_8")).toBeLessThan(0.001);
      }
    }
    expect(Math.sin(turning.model.rotation.y)).toBeLessThan(0);
    expect(difference("Crown_curlL_8")).toBeGreaterThan(0.01);
  });

  it("pulls one tile up and forward on fixed grips, then transfers weight to the leading boot", () => {
    const { motion, joint } = actor();
    const spawn = startEnemyModelEntrance(motion)!;
    const pose = (t: number) => poseEnemyModelEntrance(motion, spawn, t);
    const at = (name: string) => joint(name).getWorldPosition(new THREE.Vector3());
    pose(0);
    const step = new THREE.Vector3(0, 1, 1);
    const upperLeft = at("FootL").add(step);
    const upperRight = at("FootR").add(step);
    pose(0.13);
    const left = at("HandL");
    expect(at("HandR").y).toBeLessThan(left.y);
    pose(0.185);
    const right = at("HandR");
    const start = at("Chest");
    for (let i = 19; i <= 46; i++) {
      pose(i / 100);
      if (i <= 36) expect(at("HandL").distanceTo(left)).toBeLessThan(1e-5);
      expect(at("HandR").distanceTo(right)).toBeLessThan(1e-5);
    }
    expect(at("Chest").y - start.y).toBeGreaterThan(0.5);
    expect(at("FootR").y).toBeLessThan(0);
    expect(at("FootL").distanceTo(upperLeft)).toBeLessThan(0.001);
    pose(0.61);
    expect(at("FootR").distanceTo(upperRight)).toBeLessThan(0.001);
    pose(1);
    expect(at("FootL").distanceTo(upperLeft)).toBeLessThan(0.001);
    expect(at("FootR").distanceTo(upperRight)).toBeLessThan(0.001);
    finishEnemyModelEntrance(motion, spawn);
  });

  it("looks to both sides with chin up, palms up and a smaller chest turn over planted feet", () => {
    const { model, motion, joint } = actor();
    expect(ENEMY_ENTRANCE_SECONDS.abyssal_colossus).toBe(5);
    const spawn = startEnemyModelEntrance(motion)!;
    const pose = (t: number) => poseEnemyModelEntrance(motion, spawn, t);
    const at = (name: string) => joint(name).getWorldPosition(new THREE.Vector3());
    const facing = (name: string) => joint(name).getWorldDirection(new THREE.Vector3());
    const shoulderDepth = () => (at("ShoulderL").z + at("ShoulderR").z) / 2;
    pose(1);
    const neutralHips = at("Pelvis").z;
    const neutralShoulders = shoulderDepth();
    pose(0.63);
    const shoulderHeight = joint("ShoulderL").position.y;
    const stance = [at("FootL"), at("FootR")];
    for (const side of [-1, 1]) {
      pose(side < 0 ? 0.756 : 0.89);
      const face = facing("Mantle");
      const chest = facing("Chest");
      expect(face.x * side).toBeGreaterThan(0.6);
      expect(face.y).toBeGreaterThan(0.15);
      expect(chest.y).toBeGreaterThan(0.12);
      expect(chest.x * side).toBeGreaterThan(0.1);
      expect(Math.abs(chest.x)).toBeLessThan(0.25);
      expect(at("Pelvis").z).toBeGreaterThan(neutralHips + 0.08);
      expect(shoulderDepth()).toBeLessThan(neutralShoulders - 0.08);
      expect(model.rotation.y).toBeCloseTo(0);
      expect(at("FootL").distanceTo(stance[0]!)).toBeLessThan(1e-5);
      expect(at("FootR").distanceTo(stance[1]!)).toBeLessThan(1e-5);
      expect(at("HandL").distanceTo(at("HandR"))).toBeGreaterThan(1.65);
      for (const suffix of ["L", "R"]) {
        expect(joint("Shoulder" + suffix).position.y).toBeLessThan(shoulderHeight - 0.1);
        const hand = joint("Hand" + suffix);
        const palm = at("Knuckle" + suffix).sub(at("Thumb" + suffix))
          .cross(new THREE.Vector3(0, 1, 0).applyQuaternion(hand.getWorldQuaternion(new THREE.Quaternion())))
          .normalize();
        expect(palm.y * (suffix === "L" ? 1 : -1)).toBeGreaterThan(0.94);
      }
    }
    pose(1);
    const relaxed = at("HandL");
    finishEnemyModelEntrance(motion, spawn);
    expect(at("HandL").distanceTo(relaxed)).toBeLessThan(1e-5);
    expect(joint("ShoulderL").position.y).toBeCloseTo(shoulderHeight, 6);
    expect(shoulderDepth()).toBeCloseTo(neutralShoulders, 6);
    stepEnemyModelMotion(motion, motion.stride / 60, 1 / 60, "walk");
    expect(motion.move.time).toBeGreaterThan(0);
  });

  it("keeps all eight tentacles down the back until both feet land, then fans them out", () => {
    const { motion, joint } = actor();
    const spawn = startEnemyModelEntrance(motion)!;
    const pose = (t: number) => poseEnemyModelEntrance(motion, spawn, t);
    const at = (name: string) => joint(name).getWorldPosition(new THREE.Vector3());
    const pairs = ["Crown", "Flank", "Lower", "Rear_mantle"];
    for (const t of [0, 0.2, 0.4, 0.58, 0.61]) {
      pose(t);
      const chest = at("Chest");
      for (const pair of pairs) {
        for (const side of ["L", "R"]) {
          const stem = pair + "_curl" + side;
          const root = at(stem + "_1");
          const tip = at(stem + "_8");
          expect(tip.y).toBeLessThan(root.y - 0.34);
          expect(tip.z).toBeLessThan(chest.z);
          expect(Math.abs(tip.x - root.x)).toBeLessThan(0.23);
        }
      }
    }
    pose(0.84);
    for (const side of ["L", "R"]) {
      const crown = at("Crown_curl" + side + "_8");
      const flank = at("Flank_curl" + side + "_8");
      const lower = at("Lower_curl" + side + "_8");
      const rear = at("Rear_mantle_curl" + side + "_8");
      expect(crown.y).toBeGreaterThan(flank.y + 0.15);
      expect(flank.y).toBeGreaterThan(at("Shoulder" + side).y);
      expect(Math.abs(flank.x)).toBeGreaterThan(0.65);
      expect(Math.abs(lower.x)).toBeGreaterThan(0.95);
      expect(Math.abs(rear.x)).toBeGreaterThan(0.55);
      expect(lower.y).toBeGreaterThan(rear.y + 0.3);
    }
    finishEnemyModelEntrance(motion, spawn);
  });

  it("poses deterministically and keeps the plate rig bound", () => {
    const { motion, joint, plate } = actor();
    const spawn = startEnemyModelEntrance(motion)!;
    poseEnemyModelEntrance(motion, spawn, 0.31);
    const thumb = joint("ThumbL").quaternion.clone();
    const tip = joint("Lower_curlR_8").quaternion.clone();
    poseEnemyModelEntrance(motion, spawn, 0.82);
    expect(joint("ThumbL").quaternion.angleTo(thumb)).toBeGreaterThan(0.35);
    poseEnemyModelEntrance(motion, spawn, 0.31);
    expect(joint("ThumbL").quaternion.angleTo(thumb)).toBeLessThan(0.001);
    expect(joint("Lower_curlR_8").quaternion.angleTo(tip)).toBeLessThan(0.001);
    finishEnemyModelEntrance(motion, spawn);
    expect(plate?.skeleton.getBoneByName("Chest")).toBe(joint("Chest"));
  });

  it.each([true, false])("lands on both knees and then the chest, armored = %s", (armored) => {
    const { model, motion, joint, plate } = actor(armored);
    const at = (name: string) => joint(name).getWorldPosition(new THREE.Vector3());
    const body = model.getObjectByProperty("isSkinnedMesh", true) as THREE.SkinnedMesh;
    const p = new THREE.Vector3();
    const floor = () => {
      model.updateMatrixWorld(true);
      const heights = new Map<string, number>();
      for (const mesh of plate ? [body, plate] : [body]) {
        const indices = mesh.geometry.getAttribute("skinIndex");
        for (let v = 0; v < indices.count; v++) {
          const name = mesh.skeleton.bones[indices.getX(v)]!.name;
          mesh.getVertexPosition(v, p).applyMatrix4(mesh.matrixWorld);
          heights.set(name, Math.min(heights.get(name) ?? Infinity, p.y));
        }
      }
      expect(Math.min(...heights.values())).toBeGreaterThan(-0.006);
      return heights;
    };
    for (let i = 0; i < 17; i++) stepEnemyModelMotion(motion, motion.stride / 60, 1 / 60, "walk");
    const hit = at("HandL");
    const action = startEnemyModelDeath(motion)!;
    const pose = (seconds: number) => stepEnemyModelDeath(motion, action, seconds);
    expect(pose(0)).toBe(false);
    expect(at("HandL").distanceTo(hit)).toBeLessThan(1e-5);
    pose(0.8);
    const kneeling = floor();
    expect(kneeling.get("KneeL")).toBeLessThan(0.012);
    expect(kneeling.get("KneeR")).toBeLessThan(0.012);
    expect(kneeling.get("Chest")).toBeGreaterThan(0.2);
    const knee = at("KneeL");
    pose(1.4);
    expect(at("KneeL").distanceTo(knee)).toBeLessThan(0.016);
    expect(at("HandL").z).toBeGreaterThan(knee.z + 0.45);
    expect(pose(1.56)).toBe(false);
    expect(floor().get("Chest")).toBeLessThan(0.01);
    const raised = at("Crown_curlL_8");
    expect(pose(2)).toBe(true);
    const prone = floor();
    expect(prone.get("Chest")).toBeLessThan(0.01);
    expect(prone.get("Mantle")).toBeLessThan(0.01);
    expect(at("Mantle").z).toBeGreaterThan(knee.z + 0.65);
    expect(at("Crown_curlL_8").y).toBeLessThan(raised.y - 0.2);
    expect(model.rotation.x).toBeCloseTo(0);
    const end = at("Mantle");
    pose(2.5);
    expect(at("Mantle").distanceTo(end)).toBeLessThan(1e-5);
  });

  it("staggers through joints, preserves a still frame and blends into suspension", () => {
    const { model, motion, joint } = actor();
    const visual = { model, motion, body: new THREE.Group(), root: new THREE.Group(), hpBarY: 1 };
    const before = joint("Chest").quaternion.clone();
    poseEnemyIceStun(visual, 0.2, 0, 0.2);
    stepEnemyModelMotion(motion, 0, 0.2, "stun");
    const stagger = joint("Chest").quaternion.clone();
    expect(stagger.angleTo(before)).toBeGreaterThan(0.1);
    stepEnemyModelMotion(motion, 0, 0, "stun");
    expect(joint("Chest").quaternion.angleTo(stagger)).toBeLessThan(0.001);
    poseEnemyCannonDaze(visual, 0.5, 0.45);
    stepEnemyModelMotion(motion, 0, 0.1, "air", undefined, 0, 0.45);
    expect(motion.float?.blend).toBeCloseTo(0.5);
    expect(visual.body.quaternion.angleTo(new THREE.Quaternion())).toBeCloseTo(0);
  });

  it.each(gaits)("keeps lower tentacles clear while crossing a downhill crest in %s", (gait) => {
    const { model, motion } = actor(gait === "guard");
    const mesh = model.getObjectByProperty("isSkinnedMesh", true) as THREE.SkinnedMesh;
    const indices = mesh.geometry.getAttribute("skinIndex");
    const vertices = Array.from({ length: indices.count }, (_, i) => i).filter((i) =>
      /^(Lower|Rear_mantle)_curl/.test(mesh.skeleton.bones[indices.getX(i)]!.name),
    );
    expect(vertices.length).toBeGreaterThan(0);
    const p = new THREE.Vector3();
    const height = (z: number) => -0.45 * Math.max(0, z);
    for (let frame = 0; frame <= 180; frame++) {
      const z = -0.6 + frame * 0.35 / 30;
      const ground = (dz: number) => height(z + dz) - height(z);
      stepEnemyModelMotion(motion, 0.35 / 30, 1 / 30, gait === "rage" ? "run" : "walk", undefined, ground);
      if (frame % 6) continue;
      model.updateMatrixWorld(true);
      let clearance = Infinity;
      for (const i of vertices) {
        mesh.getVertexPosition(i, p).applyMatrix4(mesh.matrixWorld);
        clearance = Math.min(clearance, p.y - ground(p.z));
      }
      expect(clearance).toBeGreaterThan(0);
    }
  });
});
