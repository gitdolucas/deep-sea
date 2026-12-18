import * as THREE from "three";
import { applySpawnShaftMask } from "./spawn-shaft.js";

const OUTLINE_PIXELS = 1.8;
const MAX_OUTLINE_WIDTH = 0.075;
const WELD_PRECISION = 1e5;

const outlineWidth = /* glsl */ `
  uniform float outlineViewportHeight;

  float outlineWidth(vec4 viewPosition) {
    float clipW = projectionMatrix[2].w * viewPosition.z + projectionMatrix[3].w;
    return min(${MAX_OUTLINE_WIDTH}, ${2 * OUTLINE_PIXELS} * clipW /
      (projectionMatrix[1].y * outlineViewportHeight));
  }
`;

/** Weld the outline normals across hard shading edges without changing the lit mesh. */
function prepareOutlineNormals(geometry: THREE.BufferGeometry): void {
  if (geometry.hasAttribute("outlineNormal")) return;
  const positions = geometry.getAttribute("position");
  const normals = geometry.getAttribute("normal");
  const sums = new Map<string, THREE.Vector3>();
  const welded: THREE.Vector3[] = [];
  const normal = new THREE.Vector3();
  for (let i = 0; i < positions.count; i++) {
    const x = Math.round(positions.getX(i) * WELD_PRECISION);
    const y = Math.round(positions.getY(i) * WELD_PRECISION);
    const z = Math.round(positions.getZ(i) * WELD_PRECISION);
    const key = `${x},${y},${z}`;
    let sum = sums.get(key);
    if (!sum) {
      sum = new THREE.Vector3();
      sums.set(key, sum);
    }
    sum.add(normal.fromBufferAttribute(normals, i));
    welded.push(sum);
  }
  for (const sum of sums.values()) sum.normalize();
  const result = new Float32Array(positions.count * 3);
  welded.forEach((sum, i) => sum.toArray(result, i * 3));
  geometry.setAttribute("outlineNormal", new THREE.BufferAttribute(result, 3));
}

const spriteOutlineVaryings = /* glsl */ `
  varying vec2 outlineUv;
  varying vec2 outlinePadding;
`;

const spriteOutlineFragment = /* glsl */ `
  ${spriteOutlineVaryings}
  uniform mat3 mapTransform;
  #include <map_pars_fragment>

  vec4 sampleSprite(vec2 uv) {
    // Clip to the frame before applying the atlas transform (including flipped frames).
    if (any(lessThan(uv, vec2(0.0))) || any(greaterThanEqual(uv, vec2(1.0)))) return vec4(0.0);
    return texture2D(map, (mapTransform * vec3(uv, 1.0)).xy);
  }
`;

/** Adds a black outline to gameplay models and their sprite alternatives. */
export class CartoonOutline {
  private readonly outlinedMeshes = new WeakSet<THREE.Mesh>();
  private readonly viewportSize = new THREE.Vector2();
  private readonly viewportHeight = { value: 1 };
  private readonly hull = new THREE.ShaderMaterial({
    name: "Cartoon outline",
    side: THREE.BackSide,
    clipping: true,
    uniforms: { outlineViewportHeight: this.viewportHeight },
    vertexShader: /* glsl */ `
      #include <common>
      #include <morphtarget_pars_vertex>
      #include <skinning_pars_vertex>
      #include <clipping_planes_pars_vertex>
      ${outlineWidth}
      attribute vec3 outlineNormal;

      void main() {
        vec3 objectNormal = outlineNormal;
        #include <morphnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <morphtarget_vertex>
        #include <skinning_vertex>
        vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
        mvPosition.xyz += normalize(normalMatrix * objectNormal) * outlineWidth(mvPosition);
        gl_Position = projectionMatrix * mvPosition;
        #include <clipping_planes_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <clipping_planes_pars_fragment>
      void main() {
        #include <clipping_planes_fragment>
        gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
      }
    `,
  });
  private readonly spawnHull = this.hull.clone();
  private readonly shaft = new THREE.Vector4();

  constructor() {
    this.spawnHull.uniforms.outlineViewportHeight = this.viewportHeight;
    applySpawnShaftMask(this.spawnHull, this.shaft);
  }

  apply(root: THREE.Object3D): void {
    root.traverse((object) => {
      // The body outlines the enemy. Expanding every plate and rivet obscures the armor at board scale.
      if (object.userData.kind === "enemy_armor") return;
      if (object instanceof THREE.Sprite && object.material.map) {
        this.applySprite(object.material);
      } else if (object instanceof THREE.Mesh && object.geometry.hasAttribute("normal")) {
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        if (!materials.some(hasSolidDepth)) return;
        prepareOutlineNormals(object.geometry);
        this.outlinedMeshes.add(object);
        // Redraw the same geometry so transforms, skinning and depth match the original.
        object.onAfterRender = (renderer, scene, camera, geometry, material, group) => {
          // Three passes a geometry draw group here, although the callback type declares Object3D.Group.
          this.drawHull(renderer, scene, camera, object, material, group as unknown as THREE.GeometryGroup);
        };
      }
    });
  }

  /** Redraw this mesh's original cartoon hull into the current color/depth target. */
  drawHull(
    renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera,
    object: THREE.Mesh, material: THREE.Material, group: THREE.GeometryGroup | null,
  ): void {
    if (!this.outlinedMeshes.has(object) || !hasSolidDepth(material)) return;
    renderer.renderBufferDirect(camera, scene, object.geometry, this.hullFor(material), object, group!);
  }

  /** Include visible outline pixels in the actor's stencil mask, preserving its own black hull. */
  maskVisibleHull(
    renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera,
    object: THREE.Mesh, material: THREE.Material, group: THREE.GeometryGroup | null, ref: number,
  ): void {
    if (!this.outlinedMeshes.has(object) || !hasSolidDepth(material)) return;
    const hull = this.hullFor(material);
    try {
      Object.assign(hull, {
        colorWrite: false, depthWrite: false, stencilWrite: true,
        stencilRef: ref, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp,
      });
      renderer.renderBufferDirect(camera, scene, object.geometry, hull, object, group!);
    } finally {
      Object.assign(hull, {
        colorWrite: true, depthWrite: true, stencilWrite: false,
        stencilRef: 0, stencilZPass: THREE.KeepStencilOp,
      });
    }
  }

  private hullFor(material: THREE.Material): THREE.ShaderMaterial {
    const shaft = material.userData.spawnShaft as THREE.Vector4 | undefined;
    const hull = shaft ? this.spawnHull : this.hull;
    if (shaft) {
      this.shaft.copy(shaft);
      hull.uniformsNeedUpdate = true;
    }
    hull.clippingPlanes = material.clippingPlanes;
    return hull;
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
    this.viewportHeight.value = Math.max(1, renderer.getSize(this.viewportSize).y);
    renderer.render(scene, camera);
  }

  dispose(): void {
    this.hull.dispose();
    this.spawnHull.dispose();
  }

  private applySprite(material: THREE.SpriteMaterial): void {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.outlineViewportHeight = this.viewportHeight;
      shader.vertexShader = `${outlineWidth}${spriteOutlineVaryings}${shader.vertexShader}`.replace(
        "vec2 alignedPosition = ( position.xy - ( center - vec2( 0.5 ) ) ) * scale;",
        /* glsl */ `
        float width = outlineWidth(mvPosition);
        outlinePadding = width / scale;
        outlineUv = uv + position.xy * (2.0 * outlinePadding);
        vec2 alignedPosition = (outlineUv - center) * scale;
        `,
      );
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <map_pars_fragment>", spriteOutlineFragment)
        .replace("#include <map_fragment>", /* glsl */ `
          vec4 art = sampleSprite(outlineUv);
          float coverage = art.a;
          if (coverage < 1.0) {
            for (int y = -1; y <= 1; y++) {
              for (int x = -1; x <= 1; x++) {
                vec2 direction = vec2(float(x), float(y));
                vec2 stepUv = direction * outlinePadding / max(1.0, length(direction));
                coverage = max(coverage, sampleSprite(outlineUv + stepUv).a);
              }
            }
          }
          diffuseColor.rgb *= art.rgb * (art.a / max(coverage, 0.0001));
          diffuseColor.a *= coverage;
        `);
    };
    material.customProgramCacheKey = () => "cartoon-sprite-outline";
    material.needsUpdate = true;
  }
}

function hasSolidDepth(material: THREE.Material): boolean {
  return material.opacity >= 1 && material.alphaTest === 0 && material.depthWrite;
}
