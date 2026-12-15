import * as THREE from "three";
import { clone as cloneSkeleton } from "three/addons/utils/SkeletonUtils.js";
import { describe, expect, it } from "vitest";
import type { EnemyTypeKey } from "../src/game/types.js";
import {
  attachEnemyArmor,
  faceEnemyModel,
  startEnemyModelDeath,
  stepEnemyModelDeath,
  stepEnemyModelMotion,
} from "../src/render/enemy-models.js";
import { createEnemyVisual } from "../src/render/enemy-visuals.js";

const ALL_ENEMY_TYPES: EnemyTypeKey[] = [
  "stoneclaw",
  "razoreel",
  "abyssal_colossus",
];

describe("createEnemyVisual", () => {
  it.each(ALL_ENEMY_TYPES)("builds a non-empty group for %s", (enemyType) => {
    const { root, hpBarY } = createEnemyVisual(enemyType);
    expect(root.children.length).toBeGreaterThan(0);
    expect(hpBarY).toBeGreaterThan(0);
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
    expect(first.root.children).toEqual([first.model]);
    expect(first.model).not.toBe(second.model);
    const mesh = first.model!.children[0] as THREE.Mesh;
    expect(mesh.geometry).toBe(geometry);
    expect(mesh.material).toBe(material);

    faceEnemyModel(first.model!, { dx: -1, dz: 0 });
    expect(first.model!.rotation.y).toBeCloseTo(-Math.PI / 2);
    expect(second.model!.rotation.y).toBe(0);
    expect(template.rotation.y).toBe(0);
  });

  it("moves armor with its owner's walk and death poses on independent skeletons", () => {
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

    stepEnemyModelMotion(first.motion!, 0.25, 0.2);
    expect(first.motion!.move.time).toBe(0.5);
    expect(firstFoot.position.y).toBeCloseTo(0.2);
    expect(armorHeight()).toBeCloseTo(0.2);
    expect(secondSkin.skeleton.bones[0]!.position.y).toBe(0);
    expect(foot.position.y).toBe(0);

    stepEnemyModelMotion(first.motion!, 0, 0.2);
    expect(first.motion!.move.time).toBe(0.5);
    expect(firstFoot.position.y).toBeCloseTo(0);

    const death = startEnemyModelDeath(first.motion!)!;
    expect(stepEnemyModelDeath(first.motion!, death, 0.5)).toBe(false);
    expect(firstFoot.position.y).toBeCloseTo(-0.5);
    expect(armorHeight()).toBeCloseTo(-0.5);
    expect(stepEnemyModelDeath(first.motion!, death, 1.2)).toBe(true);
    expect(firstFoot.position.y).toBeCloseTo(-1);
    expect(secondSkin.skeleton.bones[0]!.position.y).toBe(0);
  });
});
