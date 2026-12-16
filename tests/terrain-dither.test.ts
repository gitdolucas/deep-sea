import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { MapDocument } from "../src/game/map-types.js";
import { MAP_TILE_SURFACE_Y, type MapBoard } from "../src/render/board.js";
import { TerrainDither } from "../src/render/terrain-dither.js";

describe("terrain dither", () => {
  it("eases a circular mask in, tracks proximity, and closes on the upper level", () => {
    const doc: MapDocument = {
      id: "dither-test", name: "Dither", difficulty: "normal", gridSize: [5, 5],
      terrain: [{ position: [1, 3], size: [3, 1], height: 1 }],
      castle: { position: [4, 4], hp: 1, size: [1, 1] },
      spawnPoints: [], paths: [], defenses: [], waves: [], decorations: [],
    };
    const floor = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    const original = floor.material;
    const root = new THREE.Group().add(floor);
    const board = { root, citadel: { root: new THREE.Group() } } as MapBoard;
    const dither = new TerrainDither(board, doc);
    const shader = {
      uniforms: {},
      vertexShader: "#include <project_vertex>",
      fragmentShader: "#include <clipping_planes_fragment>",
    } as Parameters<THREE.Material["onBeforeCompile"]>[0];
    const renderer = {
      domElement: { getBoundingClientRect: () => ({ left: 0, top: 0, bottom: 400, width: 400, height: 400 }) },
      getDrawingBufferSize: (size: THREE.Vector2) => size.set(400, 400),
    } as unknown as THREE.WebGLRenderer;
    floor.material.onBeforeCompile(shader, renderer);

    const camera = new THREE.OrthographicCamera(-3, 3, 3, -3, 0.1, 30);
    camera.position.set(6, 14, 12);
    camera.lookAt(0, 0, 0);
    const target = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.45, 0.4), new THREE.MeshBasicMaterial());
    target.position.set(0, MAP_TILE_SURFACE_Y + 0.23, 0);
    const marker = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.11, 0.12), target.material);
    marker.position.set(0.31, MAP_TILE_SURFACE_Y + 0.083, 0.42);
    const pointer = new THREE.Vector2(200, 200);
    const state = shader.uniforms.terrainDitherParams!.value as THREE.Vector4;
    const circle = shader.uniforms.terrainDitherCircle!.value as THREE.Vector3;
    const reveal = shader.uniforms.terrainDitherReveal! as { value: number };
    const frame = (followPlacement = false, mouse = pointer) => {
      dither.beginFrame(renderer, camera, mouse);
      dither.consider(camera, target.position, [target, marker], followPlacement);
      dither.endFrame(1 / 60);
    };

    frame();
    expect(state.x).toBeGreaterThan(0);
    expect(reveal.value).toBeGreaterThan(0);
    expect(reveal.value).toBeLessThan(0.5);
    for (let i = 0; i < 30; i++) frame();
    expect(reveal.value).toBeGreaterThan(0.99);
    expect(circle.z).toBeLessThan(40);
    const markerPixel = marker.position.clone().project(camera).addScalar(1).multiplyScalar(200);
    expect(Math.hypot(markerPixel.x - circle.x, markerPixel.y - circle.y)).toBeLessThan(circle.z);
    expect(shader.fragmentShader).toContain("length(gl_FragCoord.xy - terrainDitherCircle.xy)");

    const rightmost = Math.max(...[target, marker].flatMap((mesh) => {
      const box = new THREE.Box3().setFromObject(mesh);
      return [box.min.x, box.max.x].flatMap((x) => [box.min.y, box.max.y].flatMap((y) =>
        [box.min.z, box.max.z].map((z) => new THREE.Vector3(x, y, z).project(camera).x),
      ));
    }));
    const edgePointer = new THREE.Vector2((1 + rightmost) * 200 + 16, 400 - circle.y);
    for (let i = 0; i < 30; i++) frame(false, edgePointer);
    expect(reveal.value).toBeCloseTo(0.5, 2);

    target.position.set(0, MAP_TILE_SURFACE_Y + 1.23, 1);
    const upperFrame = () => {
      dither.beginFrame(renderer, camera, pointer);
      dither.consider(camera, target.position, [target], true);
      dither.endFrame(1 / 60);
    };
    upperFrame();
    expect(reveal.value).toBeGreaterThan(0);
    expect(reveal.value).toBeLessThan(0.5);
    for (let i = 0; i < 30; i++) upperFrame();
    expect(state.x).toBe(-1);
    expect(reveal.value).toBe(0);

    dither.dispose();
    expect(floor.material).toBe(original);
    marker.geometry.dispose();
    target.geometry.dispose();
    target.material.dispose();
    floor.geometry.dispose();
    original.dispose();
  });
});
