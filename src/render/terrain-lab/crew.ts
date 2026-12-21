import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const members = [
  {
    url: new URL(
      "../../../assets/enemies/versions/v2/crew/captain.glb",
      import.meta.url,
    ),
    x: 4.39,
    z: 13.76,
    scale: 0.54 / (2.3 / 1.432),
    halfWidth: 0.615,
  },
  {
    url: new URL(
      "../../../assets/enemies/versions/v2/crew/gunner.glb",
      import.meta.url,
    ),
    x: 5.51,
    z: 13.76,
    scale: 0.46 / (2.18 / 1.583684),
    halfWidth: 0.525,
  },
];

type CrewMode = "idle" | "rest" | "pose";

// A reversible inspection pose. Keep the GLB rest matrices intact for animation.
function inspectRig(
  scene: T.Group,
  clip: T.AnimationClip,
  gearShadows: T.Mesh[],
) {
  const mixer = new T.AnimationMixer(scene);
  const idle = mixer.clipAction(clip);
  const helper = new T.SkeletonHelper(scene);
  // The helper is a sibling of the model inside its movable display.
  helper.matrix = scene.matrix;
  helper.setColors(new T.Color(0x36fff0), new T.Color(0xffe69a));
  // Skip the Root-to-Hips link down to the ground.
  helper.geometry.setDrawRange(2, Infinity);
  helper.renderOrder = 10;
  helper.frustumCulled = false;
  const joints = new T.Points(
    helper.geometry,
    new T.PointsMaterial({
      size: 4,
      sizeAttenuation: false,
      color: 0xffe89c,
      depthTest: false,
      depthWrite: false,
      transparent: true,
    }),
  );
  joints.frustumCulled = false;
  joints.renderOrder = 11;
  helper.add(joints);

  const rotations = helper.bones.map((bone) => {
    const rest = bone.quaternion.clone();
    const pose = rest.clone();
    const name = bone.userData.name ?? bone.name;
    const sign = name.endsWith(".L") ? 1 : -1;
    // Express the test rotations in the model's bind-space axes.
    const basis = bone.parent!.getWorldQuaternion(new T.Quaternion());
    const turn = (x: number, y: number, z: number) => {
      const q = new T.Quaternion().setFromEuler(new T.Euler(x, y, z, "ZYX"));
      pose.premultiply(basis.clone().invert().multiply(q).multiply(basis));
    };
    if (name.startsWith("Clavicle")) turn(0, 0, -sign * 0.09);
    if (name.startsWith("UpperArm")) turn(0, -sign * 0.16, -sign * 1.03);
    if (name.startsWith("Forearm."))
      turn(0, -sign * (sign > 0 ? 0.68 : 1.15), 0);
    if (name === "Head") turn(0, 0.22, 0);
    return { bone, rest, pose };
  });
  return {
    helper,
    sample(time: number) {
      mixer.setTime(time % clip.duration);
    },
    update(visible: boolean, mode: CrewMode) {
      helper.visible = visible;
      for (const mesh of gearShadows) mesh.visible = mode !== "idle";
      // stop() restores the original floor transforms of all three props.
      idle.stop();
      for (const { bone, rest, pose } of rotations)
        bone.quaternion.copy(mode === "pose" ? pose : rest);
      if (mode === "idle") idle.play();
    },
  };
}

export function crewDisplay(height: (x: number, z: number) => number) {
  const group = new T.Group();
  const key = new T.DirectionalLight(0xffe2be, 3.5);
  key.position.set(4, 7, 10);
  group.add(key);
  const displays = members.map(() => new T.Group());
  group.add(...displays);
  let requested = false;
  let skeleton = false;
  let mode: CrewMode = "idle";
  let time = 0;
  const rigs: ReturnType<typeof inspectRig>[] = [];
  function advance(seconds: number) {
    time = seconds;
    if (group.visible && mode === "idle")
      for (const rig of rigs) rig.sample(time);
  }
  function inspect(showBones: boolean, next: CrewMode) {
    skeleton = showBones;
    mode = next;
    for (const rig of rigs) rig.update(skeleton, mode);
    advance(time);
  }
  const shadowMaterial = new T.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
  });

  // Soft contact shadows follow the seabed under each separate piece.
  function shadow(mesh: T.Object3D) {
    const bounds = new T.Box3().setFromObject(mesh);
    const { x, z } = bounds.getCenter(new T.Vector3());
    const size = bounds.getSize(new T.Vector3());
    const width =
      mesh.name === "Captain" || mesh.name === "Gunner"
        ? size.x * 0.64
        : size.x * 1.4;
    const geo = new T.PlaneGeometry(width, size.z * 1.85, 16, 12);
    geo.rotateX(-Math.PI / 2);
    const p = geo.getAttribute("position");
    const colors = [];
    for (let i = 0; i < p.count; i++) {
      const dx = p.getX(i),
        dz = p.getZ(i);
      const r = Math.hypot(dx / width, dz / (size.z * 1.85));
      colors.push(
        0.004,
        0.02,
        0.035,
        0.83 * (1 - T.MathUtils.smoothstep(r, 0, 0.5)),
      );
      p.setXYZ(i, x + dx, height(x + dx, z + dz) + 0.003, z + dz);
    }
    geo.setAttribute("color", new T.Float32BufferAttribute(colors, 4));
    return new T.Mesh(geo, shadowMaterial);
  }

  async function show(visible: boolean, status: HTMLElement) {
    group.visible = visible;
    if (!visible || requested) return;
    requested = true;
    status.textContent = "Carregando tripulação…";
    const loader = new GLTFLoader();
    try {
      const models = await Promise.all(
        members.map(async (m) => {
          const { scene, animations } = await loader.loadAsync(m.url.href);
          const clip = T.AnimationClip.findByName(animations, "Idle");
          if (!clip)
            throw new Error(`Missing Idle animation in ${m.url.pathname}`);
          return { scene, clip };
        }),
      );
      models.forEach(({ scene, clip }, i) => {
        const { x, z, scale } = members[i];
        scene.scale.setScalar(scale);
        scene.position.set(x, height(x, z), z);
        // Each mesh has its own ground pivot, including the loose props.
        for (const mesh of scene.children) {
          const p = mesh.position;
          if (mesh instanceof T.Mesh) {
            p.set(mesh.userData.groundX, 0, 0.44 / scale);
            mesh.quaternion.identity();
          }
          p.y =
            (height(x + p.x * scale, z + p.z * scale) - scene.position.y) /
            scale;
        }
        scene.updateMatrixWorld();
        const gearShadows = scene.children
          .filter((obj) => obj instanceof T.Mesh)
          .map(shadow);
        const rig = inspectRig(scene, clip, gearShadows);
        rigs.push(rig);
        scene.traverse((obj) => {
          if (obj instanceof T.SkinnedMesh) displays[i].add(shadow(obj));
        });
        displays[i].add(scene, ...gearShadows, rig.helper);
        rig.update(skeleton, mode);
        if (mode === "idle") rig.sample(time);
      });
      status.textContent = "";
    } catch (error) {
      requested = false;
      status.textContent =
        "Falha ao carregar. Clique em Tripulação para tentar novamente.";
      console.error(error);
    }
  }

  function frame(
    camera: T.OrthographicCamera,
    target: T.Vector3,
    choice: number,
  ) {
    const [a, b] = members;
    const solo = members[choice - 1];
    const x = solo?.x ?? (a.x + b.x) / 2;
    displays.forEach((display, i) => {
      const member = members[i];
      display.visible = !solo || member === solo;
      // The armed poses need less clearance than outstretched arms.
      const dx = mode === "idle" && !solo ? (i === 0 ? 0.235 : -0.235) : 0;
      display.position.set(
        dx,
        height(member.x + dx, member.z) - height(member.x, member.z),
        0,
      );
    });
    if (mode === "idle") {
      // Include the outstretched sword and remove the empty foreground.
      target.set(
        x - (solo === b ? 0 : 0.104),
        height(x, a.z) + (solo === b ? 0.352 : 0.43),
        a.z,
      );
      camera.position.copy(target).add(new T.Vector3(0, 6, 24));
      camera.zoom = Math.min(
        camera.right / (solo === a ? 0.49 : solo === b ? 0.385 : 0.79),
        camera.top / (solo === b ? 0.57 : 0.675),
      );
      return;
    }
    target.set(x, height(x, a.z) + (solo === b ? 0.26 : 0.3), a.z + 0.08);
    camera.position.copy(target).add(new T.Vector3(0, 11, 24));
    // Leave room for camera controls on short landscape displays.
    const clearance = camera.right / camera.top > 1.8 ? 1.07 : 1;
    camera.zoom = Math.min(
      camera.right / (solo ? solo.halfWidth : 1.16),
      camera.top / (clearance * (solo === b ? 0.7 : 0.78)),
    );
  }
  return { group, show, frame, inspect, advance };
}
