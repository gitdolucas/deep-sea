import * as THREE from "three";

export const ARMOR_DURATION_SEC = 5;
const RESPAWN_SEC = 8;
export const PICKUP_RADIUS = 0.22;
const MARKERS = [[-1.86, 0.42], [1.72, -0.30], [0.31, 1.92], [0.35, -2.15]] as const;

export function createArmorPickups(scene: THREE.Scene, groundY: number) {
  const shield = new THREE.Shape();
  shield.moveTo(0, 0.22);
  shield.lineTo(0.17, 0.13);
  shield.lineTo(0.145, -0.05);
  shield.lineTo(0, -0.22);
  shield.lineTo(-0.145, -0.05);
  shield.lineTo(-0.17, 0.13);
  shield.closePath();
  const geometry = new THREE.ExtrudeGeometry(shield, { depth: 0.038, bevelEnabled: false });
  geometry.translate(0, 0, -0.019);
  const material = new THREE.MeshStandardMaterial({
    color: 0x67ddff, emissive: 0x0a77b6, emissiveIntensity: 1.7, metalness: 0.3, roughness: 0.36,
  });
  const rimGeometry = new THREE.RingGeometry(0.24, 0.258, 26);
  const rimMaterial = new THREE.MeshBasicMaterial({ color: 0x8beaff, transparent: true, opacity: 0.77, depthWrite: false });
  const pickups = MARKERS.map(([x, z]) => {
    const root = new THREE.Group();
    root.position.set(x, groundY + 0.012, z);
    const icon = new THREE.Mesh(geometry, material);
    const rim = new THREE.Mesh(rimGeometry, rimMaterial);
    rim.rotation.x = -Math.PI / 2;
    root.add(rim, icon);
    scene.add(root);
    return { x, z, root, icon, readyAt: 0 };
  });

  return {
    pickups,
    consume(pickup: (typeof pickups)[number], timestamp: number) {
      pickup.readyAt = timestamp + RESPAWN_SEC;
      pickup.root.visible = false;
    },
    draw(timestamp: number, animated: boolean) {
      pickups.forEach(({ root, icon, readyAt }, i) => {
        root.visible = readyAt <= timestamp;
        const time = animated ? timestamp : 0;
        icon.position.y = 0.56 + Math.sin(time * 2.8 + i * 1.3) * 0.085;
        icon.rotation.y = 0.34 + Math.sin(time * 1.8 + i * 0.32) * 0.45;
      });
    },
    dispose() {
      pickups.forEach(({ root }) => root.removeFromParent());
      geometry.dispose();
      material.dispose();
      rimGeometry.dispose();
      rimMaterial.dispose();
    },
  };
}
