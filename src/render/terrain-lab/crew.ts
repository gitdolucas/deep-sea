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
    scale: 0.54,
  },
  {
    url: new URL(
      "../../../assets/enemies/versions/v2/crew/gunner.glb",
      import.meta.url,
    ),
    x: 5.51,
    z: 13.76,
    scale: 0.46,
  },
];

export function crewDisplay(height: (x: number, z: number) => number) {
  const group = new T.Group();
  const key = new T.DirectionalLight(0xffe2be, 3.5);
  key.position.set(4, 7, 10);
  group.add(key);
  const displays = members.map(() => new T.Group());
  group.add(...displays);
  let requested = false;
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
        members.map((m) => loader.loadAsync(m.url.href)),
      );
      models.forEach(({ scene }, i) => {
        const { x, z, scale } = members[i];
        scene.scale.setScalar(scale);
        scene.position.set(x, height(x, z), z);
        // Each mesh has its own ground pivot, including the loose props.
        for (const mesh of scene.children) {
          const p = mesh.position;
          if (p.z > 0) p.z = 0.44 / scale;
          p.y =
            (height(x + p.x * scale, z + p.z * scale) - scene.position.y) /
            scale;
        }
        scene.updateMatrixWorld();
        displays[i].add(scene, ...scene.children.map(shadow));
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
      display.visible = !solo || members[i] === solo;
    });
    target.set(x, height(x, a.z) + (solo === b ? 0.26 : 0.3), a.z + 0.08);
    camera.position.copy(target).add(new T.Vector3(0, 11, 24));
    // Leave room for camera controls on short landscape displays.
    const clearance = camera.right / camera.top > 1.8 ? 1.07 : 1;
    camera.zoom = Math.min(
      camera.right / (solo ? solo.scale * 1.14 : 1.16),
      camera.top / (clearance * (solo === b ? 0.7 : 0.78)),
    );
  }
  return { group, show, frame };
}
