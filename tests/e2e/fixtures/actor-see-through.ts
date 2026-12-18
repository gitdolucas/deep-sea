import * as THREE from "three";
import { ActorSeeThrough, type SeeThroughTarget } from "../../../src/render/actor-see-through.js";
import { CartoonOutline } from "../../../src/render/cartoon-outline.js";
import { createEnemyVisual } from "../../../src/render/enemy-visuals.js";
import { loadEnemyModels } from "../../../src/render/enemy-models.js";
import { loadCitadelModels } from "../../../src/render/citadel-models.js";
import { loadBubbleShotgunModels } from "../../../src/render/bubble-shotgun-models.js";
import { BubbleShotgunTower } from "../../../src/render/bubble-shotgun-tower.js";

export function sampleSeeThrough() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, stencil: true });
  renderer.setSize(256, 128);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x121212);
  const camera = new THREE.OrthographicCamera(-4, 4, 2, -2, 0.1, 10);
  camera.position.z = 5;
  camera.lookAt(0, 0, 0);
  const outline = new CartoonOutline();
  const targets: SeeThroughTarget[] = [];
  let enabled = false;
  const pass = new ActorSeeThrough(scene, () => enabled ? targets : [], outline);
  const actorTexture = new THREE.DataTexture(new Uint8Array([
    42, 198, 152, 255, 246, 120, 42, 255,
    76, 103, 234, 255, 245, 221, 86, 255,
  ]), 2, 2);
  actorTexture.colorSpace = THREE.SRGBColorSpace;
  actorTexture.needsUpdate = true;
  const actorMaterial = new THREE.MeshBasicMaterial({ map: actorTexture, side: THREE.DoubleSide });
  const backMaterial = new THREE.MeshBasicMaterial({ color: 0xff22a9, side: THREE.DoubleSide });
  const wallMaterial = new THREE.MeshBasicMaterial({ color: 0x555555 });
  const box = (width: number, height: number, depth: number, material: THREE.Material) =>
    new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);

  for (const x of [-2, 0]) {
    const actor = new THREE.Group();
    const body = box(1.4, 1.4, 0.6, actorMaterial);
    const back = box(1.2, 1.2, 0.6, backMaterial);
    back.position.z = -0.3;
    actor.add(body, back);
    actor.position.x = x;
    scene.add(actor);
    outline.apply(actor);
    targets.push({ root: actor });
  }

  const pixels = new Uint8Array([
    255, 255, 255, 255, 255, 255, 255, 255,
    255, 255, 255, 0, 255, 255, 255, 255,
  ]);
  const texture = new THREE.DataTexture(pixels, 2, 2);
  texture.needsUpdate = true;
  const billboard = new THREE.Sprite(new THREE.SpriteMaterial({
    map: texture, alphaTest: 0.01, transparent: true, depthWrite: false,
  }));
  billboard.position.x = 2;
  billboard.scale.set(1.4, 1.4, 1);
  scene.add(billboard);
  targets.push({ root: billboard });

  const walls = [-2, 0, 2].map((x) => {
    const wall = box(0.75, 1.8, 0.5, wallMaterial);
    wall.position.set(x - 0.4, 0, 1);
    scene.add(wall);
    return wall;
  });
  // A gameplay asset can itself occlude another gameplay asset.
  targets.unshift({ root: walls[1]! });

  const gl = renderer.getContext();
  const samples = [
    [-2.35, -0.3], [-1.6, -0.3], [-0.35, -0.3], [0.4, -0.3],
    [1.65, -0.3], [1.65, 0.3], [2.4, -0.3], [-2.35, 0.3],
  ];
  function capture() {
    outline.render(renderer, scene, camera);
    return samples.map(([x, y]) => {
      const rgba = new Uint8Array(8 * 8 * 4);
      gl.readPixels(Math.round((x! + 4) * 32) - 4, Math.round((y! + 2) * 32) - 4, 8, 8, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
      return [0, 1, 2].map((channel) => {
        let sum = 0;
        for (let pixel = 0; pixel < 64; pixel++) sum += rgba[pixel * 4 + channel]!;
        return sum / 64;
      });
    });
  }

  const baseline = capture();
  enabled = true;
  const occluded = capture();
  for (const wall of walls) wall.visible = false;
  const visible = capture();
  enabled = false;
  const visibleBaseline = capture();
  pass.dispose();
  outline.dispose();
  renderer.dispose();
  return { baseline, occluded, visible, visibleBaseline };
}

export async function sampleLoadedModels() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, stencil: true });
  renderer.setSize(256, 256);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x121212);
  scene.add(new THREE.AmbientLight(0xffffff, 2));
  const camera = new THREE.OrthographicCamera(-1.5, 1.5, 1.5, -1.5, 0.1, 100);
  camera.position.set(6, 14, 12);
  camera.lookAt(0, 0.4, 0);
  const outline = new CartoonOutline();
  let target: SeeThroughTarget | undefined;
  const pass = new ActorSeeThrough(scene, () => target ? [target] : [], outline);
  const [citadel, enemies, towers] = await Promise.all([
    loadCitadelModels(), loadEnemyModels(new Set(["stoneclaw"]), ["stoneclaw"]),
    loadBubbleShotgunModels(),
  ]);
  const models = [
    citadel!.get(100)!.clone(true),
    createEnemyVisual("stoneclaw", null, null, null, enemies, true).root,
    new BubbleShotgunTower(towers[3]!, 3),
  ];
  const blocker = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 3), new THREE.MeshBasicMaterial({ color: 0x555555 }));
  blocker.quaternion.copy(camera.quaternion);
  blocker.position.set(0, 0.4, 0).addScaledVector(camera.getWorldDirection(new THREE.Vector3()), -3);
  blocker.position.addScaledVector(new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion), -0.5);
  scene.add(blocker);
  const gl = renderer.getContext();
  const capture = () => {
    outline.render(renderer, scene, camera);
    const rgba = new Uint8Array(256 * 256 * 4);
    gl.readPixels(0, 0, 256, 256, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
    return rgba;
  };
  const changedPixels = models.map((model) => {
    scene.add(model);
    outline.apply(model);
    blocker.visible = false;
    target = undefined;
    const baseline = capture();
    target = { root: model };
    const next = capture();
    const count = (a: Uint8Array, b: Uint8Array) => {
      let changed = 0;
      for (let i = 0; i < a.length; i += 4) {
        if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) changed++;
      }
      return changed;
    };
    blocker.visible = true;
    target = undefined;
    const blocked = capture();
    target = { root: model };
    const revealed = capture();
    model.removeFromParent();
    return { visible: count(baseline, next), hidden: count(blocked, revealed) };
  });
  pass.dispose();
  outline.dispose();
  renderer.dispose();
  return changedPixels;
}
