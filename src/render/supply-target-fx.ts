import * as THREE from "three";
import type { AreaSupplyCardId } from "../game/supply-cards.js";

export type TargetFxCard = Exclude<AreaSupplyCardId, "freeze">;

const TARGET_RING_RADIUS = 0.46;
const FLAME_HEIGHT = 0.34;
const ORBIT_SPEED = 2.4;
const ORBIT_PARTICLES = 13;
const ORBIT_COLORS = [0x5dff90, 0xceff80, 0xb8ffdb].map((color) => new THREE.Color(color));

function flameMaterial(time: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      time,
      baseColor: { value: new THREE.Color(0xffec85) },
      flameColor: { value: new THREE.Color(0xff6e2c) },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    vertexShader: /* glsl */ `
      varying vec2 flameUv;

      void main() {
        flameUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float time;
      uniform vec3 baseColor;
      uniform vec3 flameColor;
      varying vec2 flameUv;

      void main() {
        float angle = flameUv.x * 6.283185;
        float height = flameUv.y;
        float sway = sin(angle * 5.0 - time * 4.0 + height * 5.0);
        float peaks = 0.5 + 0.5 * sin(angle * 12.0 + height * 2.2 + sway * 0.7);
        float flicker = 0.75 + 0.25 * sin(angle * 7.0 - time * 6.0);
        float tip = 0.13 + (0.22 + 0.64 * pow(peaks, 2.2)) * flicker;
        float alpha = (1.0 - smoothstep(tip - 0.12, tip, height)) * smoothstep(0.0, 0.09, height);
        vec3 color = mix(baseColor, flameColor, smoothstep(0.08, 0.54, height));
        gl_FragColor = vec4(color, alpha * 0.92);
        #include <colorspace_fragment>
      }
    `,
  });
}

/** Follows affected entities while keeping the ring and orbit upright. */
export class SupplyTargetFx {
  private readonly root = new THREE.Group();
  private readonly ring = new THREE.RingGeometry(TARGET_RING_RADIUS - 0.032, TARGET_RING_RADIUS, 48).rotateX(-Math.PI / 2);
  private readonly ringMaterial: THREE.MeshBasicMaterial;
  private readonly detailGeometry: THREE.BufferGeometry;
  private readonly detailMaterial: THREE.Material;
  private readonly time = { value: 0 };
  private targets: readonly THREE.Object3D[] = [];
  private heightOffset = 0;

  constructor(parent: THREE.Group, readonly card: TargetFxCard) {
    this.root.name = `supply-target-fx-${card}`;
    this.root.visible = false;
    parent.add(this.root);
    const armor = card === "armorBreak";
    this.ringMaterial = new THREE.MeshBasicMaterial({
      color: armor ? 0xffab53 : 0x69f9a1,
      depthWrite: false,
      transparent: true,
      opacity: 0.86,
      toneMapped: false,
    });
    this.detailGeometry = armor
      ? new THREE.CylinderGeometry(TARGET_RING_RADIUS, TARGET_RING_RADIUS - 0.025, FLAME_HEIGHT, 48, 1, true)
        .translate(0, FLAME_HEIGHT / 2, 0)
      : new THREE.OctahedronGeometry(1);
    this.detailMaterial = armor ? flameMaterial(this.time) : new THREE.MeshBasicMaterial({
      color: 0xffffff,
      depthWrite: false,
      transparent: true,
      blending: THREE.AdditiveBlending,
      opacity: 0.92,
      toneMapped: false,
    });
  }

  setTargets(targets: readonly THREE.Object3D[], heightOffset = 0): void {
    this.targets = targets;
    this.heightOffset = heightOffset;
    this.root.visible = targets.length > 0;
    for (let i = targets.length; i < this.root.children.length; i++) this.root.children[i]!.visible = false;
  }

  update(dt: number): void {
    if (!this.root.visible) return;
    this.time.value += dt;
    for (let i = 0; i < this.targets.length; i++) {
      const marker = this.root.children[i] ?? this.addMarker();
      this.targets[i]!.getWorldPosition(marker.position);
      marker.position.y += this.heightOffset;
      marker.visible = true;
      if (this.card === "defenseBoost") {
        marker.rotation.y = this.time.value * ORBIT_SPEED + marker.position.x + marker.position.z;
      }
    }
  }

  dispose(): void {
    this.root.removeFromParent();
    this.root.traverse((object) => {
      if (object instanceof THREE.InstancedMesh) object.dispose();
    });
    this.ring.dispose();
    this.ringMaterial.dispose();
    this.detailGeometry.dispose();
    this.detailMaterial.dispose();
  }

  private addMarker(): THREE.Group {
    const marker = new THREE.Group();
    const ring = new THREE.Mesh(this.ring, this.ringMaterial);
    const detail = this.card === "armorBreak"
      ? new THREE.Mesh(this.detailGeometry, this.detailMaterial)
      : this.createOrbit();
    ring.renderOrder = 8;
    detail.renderOrder = 9;
    marker.add(ring, detail);
    this.root.add(marker);
    return marker;
  }

  private createOrbit(): THREE.InstancedMesh {
    const orbit = new THREE.InstancedMesh(this.detailGeometry, this.detailMaterial, ORBIT_PARTICLES);
    const particle = new THREE.Object3D();
    for (let i = 0; i < ORBIT_PARTICLES; i++) {
      const angle = i * Math.PI * 2 / ORBIT_PARTICLES;
      const radius = TARGET_RING_RADIUS + (i % 2) * 0.075;
      const size = i % 3 === 0 ? 0.053 : 0.033;
      particle.position.set(Math.cos(angle) * radius, 0.11 + (i % 5) * 0.084, Math.sin(angle) * radius);
      particle.rotation.y = angle;
      particle.scale.set(size, size * 1.55, size);
      particle.updateMatrix();
      orbit.setMatrixAt(i, particle.matrix);
      orbit.setColorAt(i, ORBIT_COLORS[i % ORBIT_COLORS.length]!);
    }
    orbit.instanceMatrix.needsUpdate = true;
    orbit.instanceColor!.needsUpdate = true;
    return orbit;
  }
}
