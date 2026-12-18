import * as THREE from "three";
import { ACTOR_SEE_THROUGH as STYLE } from "./constants.js";
import type { CartoonOutline } from "./cartoon-outline.js";

export type SeeThroughTarget = { root: THREE.Object3D; protectedParts?: readonly THREE.Mesh[] };

type ActorDraw = {
  object: THREE.Mesh | THREE.Sprite;
  material: THREE.Material;
  group: THREE.GeometryGroup | null;
};

type ActorLayer = { draws: ActorDraw[]; bounds: THREE.Box2[]; protectedParts: THREE.Mesh[] };

function canDraw(material: THREE.Material): boolean {
  return material.visible && material.colorWrite && material.depthTest && material.opacity > 0;
}

/** Reveal the original shaded actors through a dither wherever scenery hides them. */
export class ActorSeeThrough {
  private readonly group = new THREE.Group();
  private readonly pass = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({
    transparent: true, depthWrite: false, depthTest: false, colorWrite: false,
  }));
  private readonly composite = new THREE.ShaderMaterial({
    name: "Dithered actor color",
    transparent: true,
    depthWrite: false,
    depthFunc: THREE.GreaterDepth,
    stencilWrite: true,
    stencilFunc: THREE.NotEqualStencilFunc,
    toneMapped: false,
    uniforms: { actorColor: { value: null }, actorDepth: { value: null } },
    vertexShader: /* glsl */ `
      varying vec2 actorUv;
      void main() {
        actorUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D actorColor;
      uniform sampler2D actorDepth;
      varying vec2 actorUv;

      void main() {
        vec4 art = texture2D(actorColor, actorUv);
        float depth = texture2D(actorDepth, actorUv).r;
        if (art.a <= 0.001 || depth >= 1.0) discard;

        // Compare the actual front surface of the actor against the main scene depth.
        gl_FragDepth = max(0.0, depth - ${STYLE.depthBias});
        vec2 cell = floor(gl_FragCoord.xy / ${STYLE.ditherPixelSize.toFixed(1)});
        float reveal = mod(cell.x + cell.y, 2.0);
        float coverage = mix(${STYLE.ditherLowAlpha}, 1.0, reveal);
        gl_FragColor = vec4(art.rgb / art.a, art.a * coverage);
        #include <colorspace_fragment>
      }
    `,
  });
  private target?: THREE.WebGLRenderTarget;
  private readonly viewport = new THREE.Vector4();
  private readonly clearColor = new THREE.Color();
  private readonly frustum = new THREE.Frustum();
  private readonly projection = new THREE.Matrix4();
  private readonly worldBounds = new THREE.Box3();
  private readonly corner = new THREE.Vector3();
  private readonly boundsSize = new THREE.Vector3();
  private readonly projectedCorner = new THREE.Vector2();

  constructor(scene: THREE.Scene, targets: () => Iterable<SeeThroughTarget>, private readonly outline: CartoonOutline) {
    // After opaque scenery and level-marker masks, before HUD bars and attack effects.
    this.group.renderOrder = -Infinity;
    this.pass.name = "Actor see-through pass";
    this.pass.renderOrder = 1;
    this.pass.frustumCulled = false;
    this.pass.raycast = () => {};
    this.pass.onBeforeRender = (renderer, currentScene, camera) => this.render(renderer, currentScene, camera, targets());
    this.group.add(this.pass);
    scene.add(this.group);
  }

  private collect(root: THREE.Object3D, camera: THREE.Camera): ActorDraw[] {
    const draws: ActorDraw[] = [];
    root.traverseVisible((object) => {
      if (!object.layers.test(camera.layers)) return;
      if (object instanceof THREE.Sprite) {
        if (canDraw(object.material) && (!object.frustumCulled || this.frustum.intersectsSprite(object))) {
          draws.push({ object, material: object.material, group: null });
        }
      } else if (object instanceof THREE.Mesh) {
        if (object.frustumCulled && !this.frustum.intersectsObject(object)) return;
        const add = (material: THREE.Material, group: THREE.GeometryGroup | null) => {
          // Solid actor geometry only. Rings, glows and other transparent FX stay in the main scene.
          if (canDraw(material) && material.depthWrite && material.opacity >= 1) {
            draws.push({ object, material, group });
          }
        };
        if (Array.isArray(object.material)) {
          for (const group of object.geometry.groups) {
            const material = object.material[group.materialIndex ?? 0];
            if (material) add(material, group);
          }
        } else add(object.material, null);
      }
    });
    return draws;
  }

  private screenBounds(root: THREE.Object3D, camera: THREE.Camera): THREE.Box2 {
    const box = this.worldBounds.setFromObject(root);
    // Allow for animated limbs, billboard rotation and the expanded cartoon hull.
    box.expandByScalar(STYLE.boundsPadding + box.getSize(this.boundsSize).length() * 0.25);
    const bounds = new THREE.Box2();
    for (const x of [box.min.x, box.max.x]) {
      for (const y of [box.min.y, box.max.y]) {
        for (const z of [box.min.z, box.max.z]) {
          const point = this.corner.set(x, y, z).project(camera);
          if (!Number.isFinite(point.x) || !Number.isFinite(point.y) || point.z < -1) {
            return bounds.set(new THREE.Vector2(-1, -1), new THREE.Vector2(1, 1));
          }
          bounds.expandByPoint(this.projectedCorner.set(point.x, point.y));
        }
      }
    }
    return bounds;
  }

  private buildLayers(targets: Iterable<SeeThroughTarget>, camera: THREE.Camera): ActorLayer[] {
    const layers: ActorLayer[] = [];
    for (const { root, protectedParts = [] } of targets) {
      const draws = this.collect(root, camera);
      if (!draws.length) continue;
      const bounds = this.screenBounds(root, camera);
      for (const part of protectedParts) bounds.union(this.screenBounds(part, camera));
      // Non-overlapping actors can share a depth buffer. Give overlapping actors
      // separate layers so a defense can still reveal a mob behind it.
      let layer = layers.find((candidate) => candidate.bounds.every((other) => !other.intersectsBox(bounds)));
      if (!layer) {
        layer = { draws: [], bounds: [], protectedParts: [] };
        layers.push(layer);
      }
      layer.draws.push(...draws);
      layer.bounds.push(bounds);
      layer.protectedParts.push(...protectedParts);
    }
    return layers;
  }

  private surfaceTarget(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
    const { z: width, w: height } = renderer.getCurrentViewport(this.viewport);
    if (!this.target) {
      this.target = new THREE.WebGLRenderTarget(width, height, {
        type: renderer.extensions.has("EXT_color_buffer_float") ? THREE.HalfFloatType : THREE.UnsignedByteType,
        colorSpace: THREE.LinearSRGBColorSpace,
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
        depthTexture: new THREE.DepthTexture(width, height, THREE.UnsignedIntType),
      });
      this.composite.uniforms.actorColor!.value = this.target.texture;
      this.composite.uniforms.actorDepth!.value = this.target.depthTexture;
    } else if (this.target.width !== width || this.target.height !== height) {
      this.target.setSize(width, height);
    }
    return this.target;
  }

  private markVisible(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, draws: ActorDraw[], ref: number): void {
    // Protect already visible material and outline pixels, including MSAA samples.
    for (const { object, material, group } of draws) {
      object.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, object.matrixWorld);
      object.normalMatrix.getNormalMatrix(object.modelViewMatrix);
      const restore = {
        colorWrite: material.colorWrite, depthWrite: material.depthWrite, depthFunc: material.depthFunc,
        stencilWrite: material.stencilWrite, stencilRef: material.stencilRef, stencilFunc: material.stencilFunc,
        stencilZPass: material.stencilZPass, stencilZFail: material.stencilZFail, stencilFail: material.stencilFail,
      };
      try {
        Object.assign(material, {
          colorWrite: false, depthWrite: false, depthFunc: THREE.LessEqualDepth,
          stencilWrite: true, stencilRef: ref, stencilFunc: THREE.AlwaysStencilFunc,
          stencilZPass: THREE.ReplaceStencilOp, stencilZFail: THREE.KeepStencilOp, stencilFail: THREE.KeepStencilOp,
        });
        renderer.renderBufferDirect(camera, scene, object.geometry, material, object, group!);
      } finally {
        Object.assign(material, restore);
      }
      if (object instanceof THREE.Mesh) this.outline.maskVisibleHull(renderer, scene, camera, object, material, group, ref);
    }
  }

  /** Keep the owner's screen-space marker clear of its see-through composite. */
  private protectParts(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, parts: readonly THREE.Mesh[], ref: number): void {
    for (const part of parts) {
      if (!part.visible || Array.isArray(part.material)) continue;
      const material = part.material;
      part.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, part.matrixWorld);
      part.normalMatrix.getNormalMatrix(part.modelViewMatrix);
      const restore = {
        colorWrite: material.colorWrite, depthWrite: material.depthWrite, depthTest: material.depthTest,
        stencilWrite: material.stencilWrite, stencilRef: material.stencilRef, stencilFunc: material.stencilFunc,
        stencilZPass: material.stencilZPass, stencilZFail: material.stencilZFail, stencilFail: material.stencilFail,
      };
      try {
        Object.assign(material, {
          colorWrite: false, depthWrite: false, depthTest: false,
          stencilWrite: true, stencilRef: ref, stencilFunc: THREE.AlwaysStencilFunc,
          stencilZPass: THREE.ReplaceStencilOp, stencilZFail: THREE.KeepStencilOp, stencilFail: THREE.KeepStencilOp,
        });
        renderer.renderBufferDirect(camera, scene, part.geometry, material, part, null!);
      } finally {
        Object.assign(material, restore);
      }
    }
  }

  private drawOriginalActors(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, draws: ActorDraw[]): void {
    renderer.setClearColor(0x000000, 0);
    renderer.state.buffers.color.setMask(true);
    renderer.state.buffers.depth.setMask(true);
    renderer.clear(true, true, false);
    for (const { object, material, group } of draws) {
      const depthWrite = material.depthWrite;
      try {
        // The sprite fallback is transparent in the main scene, but the atlas's
        // alpha-tested fragments must supply depth to this isolated surface pass.
        material.depthWrite = true;
        renderer.renderBufferDirect(camera, scene, object.geometry, material, object, group!);
      } finally {
        material.depthWrite = depthWrite;
      }
      if (object instanceof THREE.Mesh) this.outline.drawHull(renderer, scene, camera, object, material, group);
    }
  }

  private render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, targets: Iterable<SeeThroughTarget>): void {
    this.frustum.setFromProjectionMatrix(this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const layers = this.buildLayers(targets, camera);
    if (!layers.length) return;
    const target = this.surfaceTarget(renderer);
    const main = renderer.getRenderTarget();
    const cubeFace = renderer.getActiveCubeFace();
    const mipLevel = renderer.getActiveMipmapLevel();
    const clearAlpha = renderer.getClearAlpha();
    renderer.getClearColor(this.clearColor);
    let ref = 0;
    try {
      for (const { draws, protectedParts } of layers) {
        if (ref === 0 || ref === 255) {
          // Level totems also use stencil references.
          renderer.clearStencil();
          ref = 0;
        }
        ref++;
        this.markVisible(renderer, scene, camera, draws, ref);
        this.protectParts(renderer, scene, camera, protectedParts, ref);

        // Shade the real materials with normal depth ordering inside an isolated target.
        renderer.setRenderTarget(target);
        this.drawOriginalActors(renderer, scene, camera, draws);
        renderer.setRenderTarget(main, cubeFace, mipLevel);

        this.composite.stencilRef = ref;
        renderer.renderBufferDirect(camera, scene, this.pass.geometry, this.composite, this.pass, null!);
      }
    } finally {
      renderer.setRenderTarget(main, cubeFace, mipLevel);
      renderer.setClearColor(this.clearColor, clearAlpha);
    }
  }

  dispose(): void {
    this.group.removeFromParent();
    this.pass.geometry.dispose();
    this.pass.material.dispose();
    this.composite.dispose();
    this.target?.dispose();
  }
}
