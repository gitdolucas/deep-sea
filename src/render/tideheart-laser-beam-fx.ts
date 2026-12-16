import * as THREE from "three";
import type { DefenseLevel } from "../game/types.js";

const beamVertexShader = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const beamFragmentShader = `
uniform float uTime;
uniform float uFade;
uniform vec3 uHaloColor;
uniform vec3 uCoreColor;
varying vec2 vUv;

void main() {
  float crossDist = abs(vUv.y - 0.5) * 2.0;
  float core = 1.0 - smoothstep(0.025, 0.13, crossDist);
  float halo = 1.0 - smoothstep(0.08, 0.73, crossDist);
  float flow = 0.90 + 0.10 * sin(27.0 * vUv.x - 24.0 * uTime);
  float muzzle = exp(-vUv.x * 46.0) * (1.0 - smoothstep(0.1, 0.92, crossDist));
  float tip = 1.0 - smoothstep(0.985, 1.0, vUv.x);
  vec3 color = mix(uHaloColor, uCoreColor, core);
  float alpha = (halo * 0.42 + core * 0.52 + muzzle * 0.36) * flow * tip;
  gl_FragColor = vec4(color, min(alpha, 1.0) * uFade);
}
`;

const widths = { 1: 0.24, 2: 0.29, 3: 0.34 };
const direction = new THREE.Vector3();
const cameraDirection = new THREE.Vector3();
const across = new THREE.Vector3();
const normal = new THREE.Vector3();
const up = new THREE.Vector3(0, 1, 0);
const basis = new THREE.Matrix4();

/** Camera-facing ribbon. The left edge is pinned to the animated crystal tip. */
export class TideheartLaserBeam extends THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  private readonly width: number;

  constructor(level: DefenseLevel, palette: "active" | "blocked" = "active") {
    const blocked = palette === "blocked";
    super(
      new THREE.PlaneGeometry(1, 1),
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uFade: { value: 0 },
          uHaloColor: { value: blocked ? new THREE.Vector3(1, 0.045, 0.10) : new THREE.Vector3(0.05, 0.80, 1) },
          uCoreColor: { value: blocked ? new THREE.Vector3(1, 0.27, 0.32) : new THREE.Vector3(0.93, 1, 1) },
        },
        vertexShader: beamVertexShader,
        fragmentShader: beamFragmentShader,
        transparent: true,
        depthWrite: false,
        blending: blocked ? THREE.NormalBlending : THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    this.name = "Tideheart laser beam";
    this.width = widths[level];
    this.renderOrder = 3;
    this.visible = false;
    this.raycast = () => {};
  }

  update(start: THREE.Vector3, end: THREE.Vector3, camera: THREE.Camera, time: number, fade: number): void {
    const length = direction.subVectors(end, start).length();
    this.visible = fade > 0 && length > 1e-5;
    if (!this.visible) return;
    this.position.copy(start).addScaledVector(direction, 0.5);
    direction.divideScalar(length);
    if (camera instanceof THREE.OrthographicCamera) {
      camera.getWorldDirection(cameraDirection).negate();
    } else {
      camera.getWorldPosition(cameraDirection).sub(this.position);
    }
    across.crossVectors(direction, cameraDirection);
    if (across.lengthSq() < 1e-8) across.crossVectors(direction, up);
    if (across.lengthSq() < 1e-8) across.set(1, 0, 0);
    across.normalize();
    normal.crossVectors(direction, across);
    this.quaternion.setFromRotationMatrix(basis.makeBasis(direction, across, normal));
    this.scale.set(length, this.width, 1);
    this.material.uniforms.uTime.value = time;
    this.material.uniforms.uFade.value = fade;
  }

  dispose(): void {
    this.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}
