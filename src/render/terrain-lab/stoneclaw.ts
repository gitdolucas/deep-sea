import * as T from "three";
import { createWalker } from "./stoneclaw-ik.js";
import { walkingSurface } from "./stoneclaw-ground.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import source from "../../../data/campaign/normal/map-10-drowned-terrace.json" with { type: "json" };
import type { MapDocument } from "../../game/map-types.js";
import { createField, makeSurface, MAP_METRES } from "./surface.js";
import { makeMaps, seabed } from "./seabed.js";
import { habitat } from "./habitat.js";
import { stoneclawTrack } from "./stoneclaw-track.js";

const doc = source as unknown as MapDocument;
const [width, depth] = doc.gridSize;
const model = new URL(
  "../../../assets/enemies/versions/v2/stoneclaw/stoneclaw.glb",
  import.meta.url,
);
const info = document.querySelector<HTMLElement>("#info")!;
const slider = document.querySelector<HTMLInputElement>("#phase")!;
const time = document.querySelector<HTMLOutputElement>("#time")!;
const pause = document.querySelector<HTMLButtonElement>("#pause")!;
const slow = document.querySelector<HTMLButtonElement>("#slow")!;
const swell = document.querySelector<HTMLButtonElement>("#swell")!;
const views = document.querySelectorAll<HTMLButtonElement>("[data-view]");

async function start() {
  const renderer = new T.WebGLRenderer({
    canvas: document.querySelector("canvas")!,
    antialias: true,
  });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene();
  scene.background = new T.Color(0x061e35);
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 120);
  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.enablePan = false;
  orbit.minZoom = 0.72;
  orbit.maxZoom = 5;
  orbit.maxPolarAngle = Math.PI * 0.475;

  const gltf = await new GLTFLoader().loadAsync(model.href);
  const actor = gltf.scene;
  const skin = actor.getObjectByProperty(
    "isSkinnedMesh",
    true,
  ) as T.SkinnedMesh;
  skin.castShadow = skin.receiveShadow = true;
  const triangles = skin.geometry.index!.count / 3;
  const stride = actor.getObjectByName("StoneclawRig")!.userData.strideMeters;
  const track = stoneclawTrack(doc, stride);
  const walk = T.AnimationClip.findByName(gltf.animations, "Walk")!;
  const walker = createWalker(actor, skin, walk);
  const pivot = new T.Group();
  actor.scale.setScalar(width / MAP_METRES);
  pivot.add(actor);
  scene.add(pivot);

  const sky = new T.HemisphereLight(0xc7eaff, 0x435072, 1.12);
  const key = new T.DirectionalLight(0xffedd8, 2.65);
  const rim = new T.DirectionalLight(0x4de5ff, 2.9);
  rim.position.set(1, 1, -2);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, {
    left: -0.8,
    right: 0.8,
    top: 0.8,
    bottom: -0.8,
    near: 0.01,
    far: 8,
  });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias = 0.001;
  key.shadow.bias = -0.0003;
  scene.add(sky, key, key.target, rim);

  const field = createField(doc, 42);
  const maps = makeMaps(field, 42);
  const floor = new T.Mesh(makeSurface(field, 4), seabed(field, maps));
  const ground = walkingSurface(floor.geometry, track.scaleZ, track.at(0).x);
  const flat = () => 0;
  let moving = true;
  const landscape = new T.Group();
  landscape.scale.z = track.scaleZ;
  const reef = habitat(doc, field, 42, maps, floor.geometry);
  landscape.add(floor, reef);
  scene.add(landscape);

  const studio = new T.Mesh(
    new T.PlaneGeometry(40, 40),
    new T.ShaderMaterial({
      uniforms: { detail: { value: maps.detail } },
      vertexShader: `varying vec2 q; void main(){q=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `
      varying vec2 q;
      uniform sampler2D detail;
      void main(){
        vec3 grit=texture2D(detail,q*.68).rgb;
        float d=length(q*vec2(.96,1.18));
        float wash=exp(-d*d*1.65);
        float grain=texture2D(detail,q*2.8).a;
        vec3 c=vec3(.002,.011,.027)+vec3(.04,.135,.155)*wash*(.33+grit.r*.66+grain*.32);
        c*=.98-.42*exp(-d*d*19.);
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`,
    }),
  );
  studio.rotation.x = -Math.PI / 2;
  const contact = new T.Mesh(
    new T.PlaneGeometry(1.42, 1.42),
    new T.ShadowMaterial({ opacity: 0.64, depthWrite: false }),
  );
  contact.receiveShadow = true;
  contact.rotation.x = -Math.PI / 2;
  contact.position.y = 0.0006;
  pivot.add(contact);
  // Reuse the same vertex buffers for a small shadow receiver on uneven ground.
  const patch = new T.BufferGeometry();
  const positions = floor.geometry.getAttribute("position");
  patch.setAttribute("position", positions);
  patch.setAttribute("normal", floor.geometry.getAttribute("normal"));
  const indices = floor.geometry.index!.array;
  const laneX = track.at(0).x;
  const receiver: number[] = [];
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i];
    if (
      Math.abs(positions.getX(a) - laneX) < 1.2 &&
      Math.abs(positions.getZ(a) - 1.5) < 1.4
    )
      receiver.push(a, indices[i + 1], indices[i + 2]);
  }
  patch.setIndex(receiver);
  const rampShadow = new T.Mesh(
    patch,
    new T.ShadowMaterial({
      opacity: 0.6,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  rampShadow.receiveShadow = true;
  landscape.add(rampShadow);
  scene.add(studio);

  let view = "studio",
    playing = true,
    quarter = false,
    cycle = 0,
    waterTime = 0,
    direction = 1,
    last = 0,
    selectedCycle = 0;
  const position = new T.Vector3(),
    delta = new T.Vector3(),
    lightOffset = new T.Vector3(-1.5, 2, 1.35);
  function pose() {
    const phase = cycle % 1;
    ground.move(cycle, moving && view !== "studio");
    track.at(cycle, position);
    if (view === "studio") position.set(0, 0, 0);

    if (view === "ramp") {
      delta.subVectors(position, pivot.position);
      orbit.target.add(delta);
      camera.position.add(delta);
    }
    pivot.position.copy(position);
    walker.update(cycle, view === "studio" ? flat : ground.height);
    key.target.position.copy(position);
    key.position.copy(position).add(lightOffset);
    floor.material.uniforms.clock!.value = cycle * walk.duration;
    const ms = Math.round(phase * 1000);
    if (playing) slider.value = String(ms);
    const display =
      ((playing ? ms : Number(slider.value)) / 1000)
        .toFixed(2)
        .replace(".", ",") + " s";
    if (time.value !== display) time.value = display;
  }
  function resize() {
    const aspect = innerWidth / innerHeight;
    const half =
      view === "map"
        ? Math.max(13.8, 14.6 / aspect)
        : (view === "studio" ? 0.58 : 0.87) * Math.max(1.16, 1 / aspect);
    camera.left = -half * aspect;
    camera.right = -camera.left;
    camera.top = half;
    camera.bottom = -half;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight, false);
  }
  function select(mode: string) {
    view = mode;
    for (const button of views)
      button.setAttribute("aria-pressed", String(button.dataset.view === mode));
    const close = mode === "studio";
    if (close) direction = 1;
    studio.visible = close;
    landscape.visible = !close;
    pivot.rotation.set(
      close ? 0 : -track.angle,
      close ? 0 : -Math.PI / 2,
      0,
      "XYZ",
    );
    key.castShadow = mode !== "map";
    contact.visible = close;
    rampShadow.visible = mode === "ramp";
    swell.hidden = close;
    lightOffset.set(-1.5, 2, close ? 1.35 : -0.6);
    pose();
    camera.zoom = 1;
    if (mode === "map") {
      orbit.target.set((width - 1) / 2, 0.2, ((depth - 1) * track.scaleZ) / 2);
      camera.position.copy(orbit.target).add(new T.Vector3(-19, 42, -6));
    } else {
      orbit.target.copy(pivot.position).y += 0.125;
      camera.position
        .copy(orbit.target)
        .add(
          close
            ? new T.Vector3(1.04, 1.36, 2.15)
            : new T.Vector3(-2, 1.9, -0.48),
        );
    }
    resize();
    orbit.update();
    info.textContent =
      triangles.toLocaleString("pt-BR") +
      " tri · " +
      skin.skeleton.bones.length +
      " ossos\n" +
      (close
        ? "Passada " + stride.toFixed(2).replace(".", ",") + " m"
        : mode === "ramp"
          ? "Rampa norte · " + Math.round((track.angle * 180) / Math.PI) + "°"
          : "Drowned Terrace · 1 km²");
  }
  for (const button of views)
    button.onclick = () => select(button.dataset.view!);
  function play(value: boolean) {
    if (playing && !value)
      selectedCycle = Math.min(track.cycles - 1, Math.floor(cycle));
    playing = value;
    pause.textContent = playing ? "Pausar" : "Retomar";
  }
  swell.onclick = () => {
    moving = !moving;
    swell.setAttribute("aria-pressed", String(moving));
    pose();
  };
  pause.onclick = () => play(!playing);
  slow.onclick = () => {
    quarter = !quarter;
    slow.setAttribute("aria-pressed", String(quarter));
  };
  slider.oninput = () => {
    play(false);
    cycle = selectedCycle + Number(slider.value) / 1000;
    pose();
  };
  window.addEventListener("resize", resize);
  select(
    new URLSearchParams(location.search).get("view") === "ramp"
      ? "ramp"
      : "studio",
  );
  renderer.setAnimationLoop((now) => {
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;
    if (playing) {
      waterTime += dt * (quarter ? 0.25 : 1);
      cycle += (direction * dt * (quarter ? 0.25 : 1)) / walk.duration;
      if (view === "studio") cycle %= track.cycles;
      else if (cycle >= track.cycles) {
        cycle = 2 * track.cycles - cycle;
        direction = -1;
      } else if (cycle < 0) {
        cycle = -cycle;
        direction = 1;
      }
      pose();
    }
    if (landscape.visible)
      reef.updateFlow(camera, waterTime, -1, undefined, view === "ramp");
    renderer.render(scene, camera);
  });
}
start().catch((error) => {
  info.textContent = "Falha ao carregar Stoneclaw";
  console.error(error);
});
