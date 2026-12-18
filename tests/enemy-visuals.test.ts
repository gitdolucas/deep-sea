import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { clone as cloneSkeleton } from "three/addons/utils/SkeletonUtils.js";
import { describe, expect, it } from "vitest";
import type { EnemyTypeKey } from "../src/game/types.js";
import {
  attachEnemyArmor,
  faceEnemyModel,
  finishEnemyModelEntrance,
  poseEnemyModelEntrance,
  seekEnemyModelMotion,
  startEnemyModelDeath,
  startEnemyModelEntrance,
  stepEnemyModelDeath,
  stepEnemyModelMotion,
} from "../src/render/enemy-models.js";
import { EnemyArmorBreakFx } from "../src/render/enemy-armor-break-fx.js";
import { EnemyDazeFx } from "../src/render/enemy-daze-fx.js";
import { createEnemyVisual, enemyAnimationState, poseEnemyCannonDaze, poseEnemyFloat, poseEnemyIceStun } from "../src/render/enemy-visuals.js";
import { stoneclawStunTuning } from "../src/render/stoneclaw-stun-tuning.js";

const ALL_ENEMY_TYPES: EnemyTypeKey[] = [
  "stoneclaw",
  "razoreel",
  "abyssal_colossus",
];

it("keeps the highest-priority enemy animation active when states overlap", () => {
  const flags = { spawning: true, dying: true, frost: true, air: true, slip: true, stunned: true, enraged: true };
  for (const [state, flag] of [
    ["spawning", "spawning"], ["dying", "dying"], ["frost", "frost"], ["air", "air"],
    ["slip", "slip"], ["stun", "stunned"], ["run", "enraged"],
  ] as const) {
    expect(enemyAnimationState(flags)).toBe(state);
    flags[flag] = false;
  }
  expect(enemyAnimationState(flags)).toBe("walk");
});

describe("EnemyArmorBreakFx", () => {
  it("drops posed armor parts once and releases the debris after it settles", () => {
    const scene = new THREE.Scene();
    const root = new THREE.Group();
    scene.add(root);

    const left = new THREE.BoxGeometry(0.2, 0.1, 0.3).translate(-0.25, 0, 0);
    const right = new THREE.BoxGeometry(0.2, 0.1, 0.3).translate(0.25, 0, 0);
    const geometry = mergeGeometries([left, right])!;
    const count = geometry.getAttribute("position").count;
    const weights = new Float32Array(count * 4);
    for (let index = 0; index < count; index++) weights[index * 4] = 1;
    geometry.setAttribute("skinIndex", new THREE.BufferAttribute(new Uint16Array(count * 4), 4));
    geometry.setAttribute("skinWeight", new THREE.BufferAttribute(weights, 4));

    const material = new THREE.MeshBasicMaterial();
    const armor = new THREE.SkinnedMesh(geometry, material);
    const bone = new THREE.Bone();
    armor.add(bone);
    root.add(armor);
    armor.bind(new THREE.Skeleton([bone]));
    bone.position.y = 0.65;
    root.position.x = 2;
    root.rotation.y = Math.PI / 2;

    const fx = new EnemyArmorBreakFx(scene);
    fx.shatter(root, armor, "stoneclaw", 0);
    fx.shatter(root, armor, "stoneclaw", 0);
    const debris = scene.children.filter((object): object is THREE.Mesh => object instanceof THREE.Mesh);
    expect(armor.visible).toBe(false);
    expect(debris).toHaveLength(2);
    for (const piece of debris) {
      expect(piece.position.x).toBeCloseTo(2);
      expect(piece.position.y).toBeCloseTo(0.65);
      expect(Math.abs(piece.position.z)).toBeCloseTo(0.25);
      expect(piece.material).toBe(material);
    }

    fx.update(0.1);
    expect(debris.every((piece) => piece.position.y > 0.65)).toBe(true);
    fx.update(0.8);
    for (const piece of debris) {
      const bounds = new THREE.Box3().setFromObject(piece, true);
      expect(bounds.min.y).toBeCloseTo(0.012, 3);
      expect(piece.scale.x).toBe(1);
    }

    let disposedParts = 0;
    for (const piece of debris) piece.geometry.addEventListener("dispose", () => disposedParts++);
    fx.update(1.5);
    expect(disposedParts).toBe(2);
    expect(scene.children).toEqual([root]);
  });
});

describe("EnemyDazeFx", () => {
  it("tracks the posed head and drops particles when the enemy is gone", () => {
    const scene = new THREE.Scene();
    const fx = new EnemyDazeFx(scene);
    const template = new THREE.Group();
    const head = new THREE.Bone();
    head.name = "Head";
    template.add(head);
    const visual = createEnemyVisual("razoreel", null, null, null, { razoreel: { template, hpBarY: 0.6 } });
    const anchor = visual.headAnchor!;
    const joint = visual.model!.getObjectByName("Head")!;
    expect(anchor.parent).toBe(joint);
    scene.add(visual.root);
    const mesh = scene.children[0] as THREE.Mesh<THREE.InstancedBufferGeometry>;
    const data = mesh.geometry.getAttribute("aAnchorRadius");

    fx.record(visual, "razoreel", 0);
    fx.commit();
    expect(mesh.visible).toBe(true);
    expect(mesh.geometry.instanceCount).toBe(1);
    const initial = new THREE.Vector3(data.getX(0), data.getY(0), data.getZ(0));

    visual.root.position.set(2, 1, -3);
    joint.rotation.z = Math.PI / 2;
    fx.record(visual, "razoreel", 0.5);
    fx.commit();
    const next = new THREE.Vector3(data.getX(0), data.getY(0), data.getZ(0));
    expect(next.distanceTo(initial)).toBeGreaterThan(1);
    expect(next.distanceTo(anchor.getWorldPosition(new THREE.Vector3()))).toBeLessThan(1e-6);

    fx.commit();
    expect(mesh.visible).toBe(false);
    expect(mesh.geometry.instanceCount).toBe(0);
    fx.dispose();
    expect(scene.children).toEqual([visual.root]);
  });
});

describe("createEnemyVisual", () => {
  it.each(ALL_ENEMY_TYPES)("floats the %s fallback around its path anchor", (enemyType) => {
    const visual = createEnemyVisual(enemyType);
    expect(visual.body.children.length).toBeGreaterThan(0);
    expect(visual.hpBarY).toBeGreaterThan(0);
    visual.root.position.set(2, 0.5, -3);
    visual.root.rotation.z = 0.2;

    poseEnemyFloat(visual, enemyType, 0);
    const firstOffset = visual.body.position.clone();
    poseEnemyFloat(visual, enemyType, 0.5);

    expect(visual.body.position.y).toBeGreaterThan(0);
    expect(visual.body.position.distanceTo(firstOffset)).toBeGreaterThan(0.04);
    expect(visual.root.position.toArray()).toEqual([2, 0.5, -3]);
    expect(visual.root.rotation.z).toBe(0.2);
  });

  it("rolls a billboard in screen space with the floating body", () => {
    const textures = { walk: new THREE.Texture(), death: new THREE.Texture(), dispose() {} };
    const visual = createEnemyVisual("razoreel", null, textures);
    const sprite = visual.spriteBillboard!;

    poseEnemyFloat(visual, "razoreel", 0);
    const firstRoll = sprite.material.rotation;
    poseEnemyFloat(visual, "razoreel", 0.5);

    expect(sprite.parent).toBe(visual.body);
    expect(sprite.material.rotation).toBe(visual.body.rotation.z);
    expect(sprite.material.rotation).not.toBe(firstRoll);
  });

  it("rocks the cannon-dazed silhouette in place and eases to neutral as the lift ends", () => {
    const visual = createEnemyVisual("abyssal_colossus");
    const rolls = Array.from({ length: 18 }, (_, frame) => {
      poseEnemyCannonDaze(visual, frame / 24, 1);
      return visual.body.rotation.z;
    });
    expect(Math.max(...rolls) - Math.min(...rolls)).toBeGreaterThan(.9);
    expect(visual.root.position.lengthSq()).toBe(0);
    expect(visual.root.quaternion.angleTo(new THREE.Quaternion())).toBe(0);

    poseEnemyCannonDaze(visual, .8, 0);
    expect(visual.body.position.lengthSq()).toBe(0);
    expect(visual.body.quaternion.angleTo(new THREE.Quaternion())).toBe(0);
  });

  it("layers the sliding stagger over the body and settles in simulation time", () => {
    const textures = { walk: new THREE.Texture(), death: new THREE.Texture(), dispose() {} };
    const visual = createEnemyVisual("razoreel", null, textures);
    const material = visual.spriteBillboard!.material;
    const yaw = Math.PI / 3;
    poseEnemyFloat(visual, "razoreel", 0.5);
    const base = visual.body.quaternion.clone();
    const baseRoll = material.rotation;
    const rootMatrix = visual.root.matrix.clone();
    const pose = (elapsedSec: number | undefined, simDt: number) => {
      poseEnemyFloat(visual, "razoreel", 0.5);
      poseEnemyIceStun(visual, elapsedSec, yaw, simDt);
    };

    pose(0, 0);
    expect(visual.body.quaternion.angleTo(base)).toBeCloseTo(0);
    pose(0.19, 0.19);
    const stagger = visual.body.quaternion.clone();
    expect(stagger.angleTo(base)).toBeGreaterThan(0.1);
    expect(material.rotation).not.toBeCloseTo(baseRoll);
    pose(0.36, 0.17);
    expect(visual.body.quaternion.angleTo(stagger)).toBeGreaterThan(0.2);
    const lastSlip = visual.body.quaternion.clone();
    pose(undefined, 0.05);
    expect(visual.body.quaternion.angleTo(lastSlip)).toBeCloseTo(0);
    pose(undefined, 0);
    expect(visual.body.quaternion.angleTo(lastSlip)).toBeCloseTo(0);
    pose(undefined, 0.15);
    expect(visual.body.quaternion.angleTo(base)).toBeLessThan(lastSlip.angleTo(base));
    pose(undefined, 0.1);
    expect(visual.iceStun).toBeUndefined();
    expect(visual.body.quaternion.angleTo(base)).toBeCloseTo(0);
    expect(material.rotation).toBe(baseRoll);
    visual.root.updateMatrix();
    expect(visual.root.matrix.equals(rootMatrix)).toBe(true);
  });

  it("floats the stunned Stoneclaw sideways with a small, rapid shake and settles back to its anchor", () => {
    const visual = createEnemyVisual("stoneclaw");
    const tuning = stoneclawStunTuning;
    const resetBody = () => {
      visual.body.position.set(0, 0, 0);
      visual.body.rotation.set(0, 0, 0);
    };
    const sideways: number[] = [];
    const rolls: number[] = [];
    for (let i = 15; i < 135; i++) {
      resetBody();
      poseEnemyIceStun(visual, i / 120, 0, 1 / 120, "stoneclawFloat");
      expect(visual.body.position.y).toBeGreaterThanOrEqual(Math.max(0, tuning.liftTiles - tuning.bobTiles));
      expect(visual.body.position.y).toBeLessThanOrEqual(tuning.liftTiles + tuning.bobTiles);
      const angleLimit = THREE.MathUtils.degToRad(tuning.pitchDegrees + tuning.rollDegrees);
      expect(visual.body.quaternion.angleTo(new THREE.Quaternion())).toBeLessThanOrEqual(angleLimit);
      sideways.push(visual.body.position.x);
      rolls.push(visual.body.rotation.z);
    }
    expect(Math.max(...sideways) - Math.min(...sideways)).toBeCloseTo(2 * tuning.lateralTiles, 2);
    const sidewaysReversals = sideways.filter((offset, i) => i > 0 && offset * sideways[i - 1]! < 0).length;
    expect(sidewaysReversals).toBeGreaterThanOrEqual(Math.floor(2 * tuning.lateralHz) - 1);
    const reversals = rolls.filter((roll, i) => i > 0 && roll * rolls[i - 1]! < 0).length;
    expect(reversals).toBeGreaterThanOrEqual(Math.floor(2 * tuning.shakeHz) - 1);
    expect(visual.root.position.lengthSq()).toBe(0);

    resetBody();
    poseEnemyIceStun(visual, undefined, 0, 0);
    resetBody();
    poseEnemyIceStun(visual, undefined, 0, 0.12);
    expect(visual.body.position.y).toBeGreaterThan(0);
    expect(visual.body.position.y).toBeLessThanOrEqual((tuning.liftTiles + tuning.bobTiles) / 2);
    resetBody();
    poseEnemyIceStun(visual, undefined, 0, 0.12);
    expect(visual.body.position.lengthSq()).toBe(0);
    expect(visual.iceStun).toBeUndefined();
  });

  it.each([
    ["standard", 1],
    ["swift", 0.93],
    ["guard", 1.03],
    ["heavy", 1.09],
  ] as const)("uses the %s skin's uniform scale on the visual root", (variant, size) => {
    const { root } = createEnemyVisual("stoneclaw", null, null, null, undefined, false, variant);
    expect(root.scale.toArray()).toEqual([size, size, size]);
  });

  it("gives each enemy its own heading and shares the model's mesh resources", () => {
    const geometry = new THREE.BoxGeometry();
    const material = new THREE.MeshBasicMaterial();
    const template = new THREE.Group();
    template.add(new THREE.Mesh(geometry, material));
    const models = { stoneclaw: { template, hpBarY: 0.45 } };
    const spawn = () =>
      createEnemyVisual("stoneclaw", null, null, null, models);

    const first = spawn();
    const second = spawn();
    expect(first.hpBarY).toBe(0.45);
    expect(first.spriteBillboard).toBeUndefined();
    expect(first.body.children).toEqual([first.model]);
    expect(first.model).not.toBe(second.model);
    const mesh = first.model!.children[0] as THREE.Mesh;
    expect(mesh.geometry).toBe(geometry);
    expect(mesh.material).toBe(material);

    faceEnemyModel(first.model!, { dx: -1, dz: 0 });
    poseEnemyFloat(first, "stoneclaw", 0.5);
    poseEnemyFloat(second, "stoneclaw", 0.5);
    expect(first.body.position.equals(second.body.position)).toBe(false);
    expect(first.model!.rotation.y).toBeCloseTo(-Math.PI / 2);
    expect(second.model!.rotation.y).toBe(0);
    expect(template.rotation.y).toBe(0);
  });

  it("uses the distance-driven gait after the entrance even when a float clip exists", () => {
    const template = new THREE.Group();
    const fin = new THREE.Bone();
    fin.name = "Fin";
    template.add(fin);
    const clip = (name: string, start: number, end = start) => new THREE.AnimationClip(name, 1, [
      new THREE.VectorKeyframeTrack("Fin.position", [0, 1], [0, start, 0, 0, end, 0]),
    ]);
    const { model, motion } = createEnemyVisual("razoreel", null, null, null, {
      razoreel: {
        template,
        hpBarY: 0.5,
        clips: {
          move: clip("Swim", 0.1, 0.5),
          idle: clip("Idle", 0),
          float: clip("Float", 0.5, 1.5),
          spawn: clip("Spawn", -1, 0),
          death: clip("Death", -1),
          stride: 0.5,
        },
      },
    });
    const bone = model!.getObjectByName("Fin")!;

    expect(bone.position.y).toBe(0);
    seekEnemyModelMotion(motion!, 0.25);
    expect(bone.position.y).toBeCloseTo(0.75);

    const spawn = startEnemyModelEntrance(motion!)!;
    poseEnemyModelEntrance(motion!, spawn, 0.4);
    expect(bone.position.y).toBeCloseTo(-0.6);
    finishEnemyModelEntrance(motion!, spawn);
    expect(bone.position.y).toBe(0);
    stepEnemyModelMotion(motion!, 0.125, 0.125, "walk");
    expect(bone.position.y).toBeCloseTo(0.2);
    expect(motion!.float!.action.getEffectiveWeight()).toBe(0);

    stepEnemyModelMotion(motion!, 0.125, 0.125, "slip");
    expect(bone.position.y).toBeCloseTo(0.1);
    stepEnemyModelMotion(motion!, 0, 0.125, "walk");
    expect(bone.position.y).toBeCloseTo(0);
    stepEnemyModelMotion(motion!, 0, 0.125, "air");
    expect(motion!.float!.action.getEffectiveWeight()).toBe(1);
    expect(motion!.move.getEffectiveWeight()).toBe(0);
    expect(motion!.idle.getEffectiveWeight()).toBe(0);
    const floatingHeight = bone.position.y;
    const airborneStride = motion!.move.time;
    stepEnemyModelMotion(motion!, 0.25, 0.125, "air");
    expect(bone.position.y - floatingHeight).toBeCloseTo(0.125);
    expect(motion!.move.time).toBe(airborneStride);
    stepEnemyModelMotion(motion!, 0.01, 0.016, "slip");
    expect(motion!.float!.action.getEffectiveWeight()).toBe(0);
    expect(motion!.move.time).toBeCloseTo(THREE.MathUtils.euclideanModulo(airborneStride - .02, 1));
    stepEnemyModelMotion(motion!, 0, 0.25, "walk");

    const death = startEnemyModelDeath(motion!)!;
    stepEnemyModelDeath(motion!, death, 0.05);
    expect(bone.position.y).toBeCloseTo(-0.5);
    stepEnemyModelDeath(motion!, death, 0.1);
    expect(bone.position.y).toBeCloseTo(-1);
  });

  it.each(["slip", "air", "stun"] as const)("samples the Razoreel's Float clip during %s", (state) => {
    const template = new THREE.Group();
    const head = new THREE.Bone();
    head.name = "Head";
    template.add(head);
    const clip = (name: string, end: number) => new THREE.AnimationClip(name, 1, [
      new THREE.NumberKeyframeTrack("Head.rotation[z]", [0, 1], [0, end]),
    ]);
    const { model, motion } = createEnemyVisual("razoreel", null, null, null, {
      razoreel: {
        template,
        hpBarY: 0.5,
        clips: {
          move: clip("Swim", 0.2),
          idle: clip("Idle", 0),
          float: clip("Float", 1),
          stride: 0.5,
        },
      },
    });
    const posedHead = model!.getObjectByName("Head")!;
    const { move, float } = motion!;

    stepEnemyModelMotion(motion!, 0.25, 0.125, state, 0.25);
    expect(posedHead.rotation.z).toBeCloseTo(0.25);
    expect(float!.action.getEffectiveWeight()).toBe(1);
    expect(move.getEffectiveWeight()).toBe(0);
    expect(move.time).toBe(0);

    stepEnemyModelMotion(motion!, 0, 0.125, state, 1.5);
    expect(posedHead.rotation.z).toBeCloseTo(0.5);
    stepEnemyModelMotion(motion!, 0, 0.125, state, 1.5);
    expect(posedHead.rotation.z).toBeCloseTo(0.5);

    stepEnemyModelMotion(motion!, 0.125, 0.125, "walk");
    expect(float!.action.getEffectiveWeight()).toBe(0);
    expect(posedHead.rotation.z).toBeCloseTo(0.05);
  });

  it("moves independent skeletons through armored, enraged, idle and death poses", () => {
    const template = new THREE.Group();
    const mesh = new THREE.SkinnedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
    const foot = new THREE.Bone();
    foot.name = "Foot";
    mesh.add(foot);
    mesh.bind(new THREE.Skeleton([foot]));
    template.add(mesh);

    const armorScene = new THREE.Group();
    const armorRig = foot.clone();
    armorScene.add(armorRig);
    const armorGeometry = new THREE.BufferGeometry();
    armorGeometry.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0], 3));
    armorGeometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute([0, 0, 0, 0], 4));
    armorGeometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute([1, 0, 0, 0], 4));
    const armorSource = new THREE.SkinnedMesh(armorGeometry, new THREE.MeshBasicMaterial());
    armorScene.add(armorSource);
    armorSource.bind(new THREE.Skeleton([armorRig]));
    const armoredTemplate = cloneSkeleton(template) as THREE.Group;
    attachEnemyArmor(armoredTemplate, armorScene);

    const track = (middleY: number) => new THREE.VectorKeyframeTrack(
      "Foot.position",
      [0, 0.5, 1],
      [0, 0, 0, 0, middleY, 0, 0, 0, 0],
    );
    const models = {
      stoneclaw: {
        template,
        hpBarY: 0.45,
        armored: { template: armoredTemplate, hpBarY: 0.6 },
        clips: {
          move: new THREE.AnimationClip("Walk", 1, [track(0.2)]),
          enraged: { clip: new THREE.AnimationClip("Enraged", 1, [track(0.6)]), stride: 0.25 },
          idle: new THREE.AnimationClip("Idle", 1, [track(0)]),
          death: new THREE.AnimationClip("Death", 1, [
            new THREE.VectorKeyframeTrack("Foot.position", [0, 1], [0, 0, 0, 0, -1, 0]),
          ]),
          stride: 0.5,
        },
      },
    };
    const first = createEnemyVisual("stoneclaw", null, null, null, models, true);
    const second = createEnemyVisual("stoneclaw", null, null, null, models, true);
    const plain = createEnemyVisual("stoneclaw", null, null, null, models);
    const firstSkin = first.model!.children[0] as THREE.SkinnedMesh;
    const secondSkin = second.model!.children[0] as THREE.SkinnedMesh;
    const firstFoot = firstSkin.skeleton.bones[0]!;
    const firstArmor = first.model!.children[1] as THREE.SkinnedMesh;
    const secondArmor = second.model!.children[1] as THREE.SkinnedMesh;
    expect(firstArmor.skeleton.bones[0]).toBe(firstFoot);
    expect(secondArmor.skeleton.bones[0]).toBe(secondSkin.skeleton.bones[0]);
    expect(firstArmor.geometry).toBe(secondArmor.geometry);
    expect(plain.model!.children).toHaveLength(1);
    expect(first.hpBarY).toBe(0.6);
    expect(plain.hpBarY).toBe(0.45);

    const armorHeight = () => {
      first.model!.updateMatrixWorld(true);
      return firstArmor.getVertexPosition(0, new THREE.Vector3()).y;
    };

    stepEnemyModelMotion(first.motion!, 0.25, 0.2, "walk");
    expect(first.motion!.move.time).toBe(0.5);
    expect(firstFoot.position.y).toBeCloseTo(0.2);
    expect(armorHeight()).toBeCloseTo(0.2);
    expect(secondSkin.skeleton.bones[0]!.position.y).toBe(0);
    expect(foot.position.y).toBe(0);

    stepEnemyModelMotion(plain.motion!, 0.25, 0.2, "walk");
    const plainFoot = (plain.model!.children[0] as THREE.SkinnedMesh).skeleton.bones[0]!;
    expect(plainFoot.position.y).toBeCloseTo(0.2);
    expect(plain.motion!.enraged!.action.getEffectiveWeight()).toBe(0);
    stepEnemyModelMotion(plain.motion!, 0.125, 0.2, "slip");
    expect(plain.motion!.move.time).toBeCloseTo(0.25);
    stepEnemyModelMotion(plain.motion!, 0.25, 0.2, "slip");
    expect(plain.motion!.move.time).toBeCloseTo(0.75);

    stepEnemyModelMotion(first.motion!, 0, 0.2, "walk");
    expect(first.motion!.move.time).toBe(0.5);
    expect(firstFoot.position.y).toBeCloseTo(0);

    stepEnemyModelMotion(first.motion!, 0.125, 0.0625, "run");
    expect(first.motion!.enraged!.action.getEffectiveWeight()).toBeCloseTo(0.25);
    expect(first.motion!.enraged!.action.time).toBeCloseTo(0.5 + 0.125 / 0.375);
    stepEnemyModelMotion(first.motion!, 0.25 * (1 - first.motion!.move.time + 0.5), 0.2, "run");
    expect(firstFoot.position.y).toBeCloseTo(0.6);

    const death = startEnemyModelDeath(first.motion!)!;
    expect(stepEnemyModelDeath(first.motion!, death, 0.05)).toBe(false);
    expect(firstFoot.position.y).toBeCloseTo(0.275);
    expect(stepEnemyModelDeath(first.motion!, death, 0.5)).toBe(false);
    expect(firstFoot.position.y).toBeCloseTo(-0.5);
    expect(armorHeight()).toBeCloseTo(-0.5);
    expect(stepEnemyModelDeath(first.motion!, death, 1.2)).toBe(true);
    expect(firstFoot.position.y).toBeCloseTo(-1);
    expect(secondSkin.skeleton.bones[0]!.position.y).toBe(0);
  });
});
