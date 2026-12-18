import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { VIBRATION_PULSE } from "../src/game/combat-balance.js";
import { VIBRATION_GONG_MOTION } from "../src/render/constants.js";
import { VIBRATION_GONG_ECHO_APEX_SEC, VIBRATION_GONG_IDLE_SEC, VIBRATION_GONG_STOMP_SEC } from "../src/render/vibration-gong-timing.js";
import { VibrationZoneTower } from "../src/render/vibration-zone-models.js";
import { sampleVibrationShake, VibrationZoneRipples } from "../src/render/vibration-zone-ripples.js";

describe("Vibration Zone gong movement", () => {
  it("raises a thick disc on a central piston and lands at both wave times", () => {
    const scene = new THREE.Group();
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.06), new THREE.MeshStandardMaterial());
    disc.name = "VibrationGongDisc";
    disc.position.y = 0.12;
    scene.add(disc);
    const idle = new THREE.AnimationClip("Idle", VIBRATION_GONG_IDLE_SEC, [new THREE.VectorKeyframeTrack(
      "VibrationGongDisc.position", [0, 1, 1.2, 1.4, VIBRATION_GONG_IDLE_SEC],
      [0, 0.12, 0, 0, 0.20, 0, 0, 0.12, 0, 0, 0.13, 0, 0, 0.12, 0],
    )]);
    const tower = new VibrationZoneTower({ scene, idle, height: 0.2 });
    const movingDisc = tower.getObjectByName("VibrationGongDisc")!;
    const piston = tower.getObjectByName("VibrationGongPiston")!;
    tower.updateMotion(0);
    const restY = movingDisc.position.y;

    tower.updateMotion(1);
    expect(movingDisc.position.y - restY).toBeCloseTo(VIBRATION_GONG_MOTION.firstLift);
    expect(movingDisc.scale.x).toBe(1);
    expect(movingDisc.scale.z).toBe(1);
    expect(movingDisc.scale.y).toBe(1);
    expect(movingDisc.getObjectByName("VibrationGongDiscBody")).toBeDefined();
    expect(new THREE.Box3().setFromObject(movingDisc).getSize(new THREE.Vector3()).y)
      .toBeCloseTo(VIBRATION_GONG_MOTION.discThickness);
    expect(tower.getCurrentTopY()).toBeCloseTo(0.12 + 0.03 * VIBRATION_GONG_MOTION.discTopHeightScale + VIBRATION_GONG_MOTION.firstLift);
    const firstHeight = movingDisc.position.y;
    tower.updateMotion(1);
    expect(movingDisc.position.y).toBe(firstHeight);
    tower.updateMotion(VIBRATION_GONG_STOMP_SEC);
    expect(movingDisc.position.y).toBeCloseTo(restY);
    expect(piston.visible).toBe(false);

    tower.updateMotion(VIBRATION_GONG_ECHO_APEX_SEC);
    expect(movingDisc.position.y - restY).toBeCloseTo(VIBRATION_GONG_MOTION.echoLift);
    expect(movingDisc.position.y).toBeLessThan(firstHeight);
    expect(piston.visible).toBe(true);
    tower.updateMotion(VIBRATION_GONG_STOMP_SEC + VIBRATION_PULSE.echoDelaySec / 4);
    const rising = movingDisc.position.y;
    tower.updateMotion(VIBRATION_GONG_STOMP_SEC + VIBRATION_PULSE.echoDelaySec * 3 / 4);
    expect(movingDisc.position.y).toBeCloseTo(rising);
    tower.updateMotion(VIBRATION_GONG_STOMP_SEC + VIBRATION_PULSE.echoDelaySec);
    expect(movingDisc.position.y).toBeCloseTo(restY);
    expect(piston.visible).toBe(false);
  });

  it("emits one strike per wave and makes the echo tremor stronger", () => {
    const ripples = new VibrationZoneRipples(new THREE.Scene());
    ripples.addEmitter(0, 0, 3);
    ripples.commitEmitters();
    const first = VIBRATION_GONG_STOMP_SEC + 0.03;
    expect(ripples.update(first)).toBe("primary");
    expect(ripples.update(first + 0.01)).toBeUndefined();
    expect(ripples.update(first + VIBRATION_PULSE.echoDelaySec)).toBe("echo");
    expect(ripples.update(first + VIBRATION_PULSE.echoDelaySec + 0.01)).toBeUndefined();
    expect(ripples.update(first + VIBRATION_PULSE.cycleSec)).toBe("primary");
    expect(sampleVibrationShake(VIBRATION_PULSE.echoDelaySec + 0.03, 0, 3))
      .toBeGreaterThan(sampleVibrationShake(0.03, 0, 3));
    ripples.dispose();
  });
});
