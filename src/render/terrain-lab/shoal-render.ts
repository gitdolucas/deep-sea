import type { Shedding } from "./zombie-shedding.js";
import {
  bakeStagger,
  draggingFeet,
  stagger,
  stumblePeriod,
} from "./zombie-motion.js";
import { zombieShell, distantZombieFace } from "./zombie-stoneclaw.js";
import { carapace, chela, shellMaterial } from "./mutation-shell.js";
import { mutations } from "./mob-mutations.js";
import * as T from "three";
import type { MapDocument } from "../../game/map-types.js";
import type { EnemyDazeFx } from "../enemy-daze-fx.js";
import { airHeight, stunWeight } from "./seismic-combat.js";
import { simulate } from "./shoal-simulation.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { createWalker } from "./stoneclaw-ik.js";
import {
  distribute,
  frame,
  point,
  footholds,
  gait,
  type Shift,
  type channels,
  type Height,
} from "./shoal-paths.js";
import { rigData, distantMesh, POSES } from "./shoal-rig.js";

export type Mode = "ik" | "baked" | "skeleton";
const skinOf = (object: T.Group) =>
  object.getObjectByProperty("isSkinnedMesh", true) as T.SkinnedMesh;
function posed(material: T.Material, texture: T.DataTexture) {
  const copy = material.clone();
  copy.onBeforeCompile = (shader) => {
    shader.uniforms.poses = { value: texture };
    shader.vertexShader =
      `
      uniform highp sampler2D poses;
      attribute vec4 skinIndex;
      attribute float poseRow;
      mat4 segment(){
        ivec2 p=ivec2(int(skinIndex.x)*4,int(poseRow));
        return mat4(texelFetch(poses,p,0),texelFetch(poses,p+ivec2(1,0),0),
          texelFetch(poses,p+ivec2(2,0),0),texelFetch(poses,p+ivec2(3,0),0));
      }
    ` +
      shader.vertexShader
        .replace(
          "#include <beginnormal_vertex>",
          "#include <beginnormal_vertex>\n mat4 jointPose=segment(); objectNormal=mat3(jointPose)*objectNormal;",
        )
        .replace(
          "#include <begin_vertex>",
          "vec3 transformed=(jointPose*vec4(position,1.)).xyz;",
        );
  };
  return copy;
}
export function shoalSource(gltf: GLTF) {
  const actor = gltf.scene,
    skin = skinOf(actor);
  const clip = T.AnimationClip.findByName(gltf.animations, "Walk")!;
  const rig = rigData(actor, skin, clip);
  const low = distantMesh(rig);
  const thorax = rig.index("Thorax");
  const chitin = shellMaterial();
  const smallFace = distantZombieFace();
  const plates = [
    ...mutations.map(({ level }) => ({
      geo: level === 1 ? undefined : carapace(level),
      undead: zombieShell(level),
      bone: thorax,
      level,
    })),
    ...[-1, 1].flatMap((s) =>
      [false, true].map((finger) => ({
        geo: chela(s, finger),
        undead: chela(s, finger, true),
        bone: rig.index(
          (finger ? "Dactyl_" : "Propodus_") + (s === 1 ? "R" : "L"),
        ),
        level: 3,
      })),
    ),
  ];
  const far = new T.MeshLambertMaterial({
    vertexColors: true,
    side: T.DoubleSide,
  });
  const high = skin.geometry;
  const near = skin.material as T.MeshStandardMaterial;
  const shellTint = [
    new T.Color(0.69, 0.68, 0.6),
    new T.Color(0.61, 0.57, 0.39),
    new T.Color(0.34, 0.38, 0.31),
  ];
  // Remap the GLB atlas and distant vertex colors after sampling so both
  // animation paths retain the original weathering, joints and highlights.
  const infection = { value: false };
  function tint(material: T.Material) {
    const compile = material.onBeforeCompile;
    material.onBeforeCompile = function (shader, renderer) {
      compile.call(this, shader, renderer);
      shader.uniforms.infected = infection;
      shader.fragmentShader =
        "uniform bool infected;\n" +
        shader.fragmentShader.replace(
          "#include <emissivemap_fragment>",
          `
        #include <emissivemap_fragment>
        if(infected){
          vec3 original=diffuseColor.rgb;
          float light=max(original.r,max(original.g,original.b));
          vec3 rot=mix(vec3(.19,.38,.23),vec3(.62,.71,.29),smoothstep(.06,.52,light));
          if(original.g>original.r) rot=vec3(.25,.53,.42);
          if(original.g>.19 && original.r>original.g) rot=vec3(.96,.84,.55);
          diffuseColor.rgb=light*rot;
          totalEmissiveRadiance=vec3(.16,.4,.018)*min(totalEmissiveRadiance.r,1.);
        }`,
        );
    };
    // Posed materials also inject the joint texture lookup.
    material.customProgramCacheKey = () => "infected:" + compile.toString();
    return material;
  }
  const skeletonMaterials = mutations.map(({ level }) => {
    const close = near.clone(),
      distant = far.clone();
    close.color.multiply(shellTint[level - 1]);
    distant.color.multiply(shellTint[level - 1]);
    return [tint(distant), tint(close)];
  });

  function create(
    paths: ReturnType<typeof channels>,
    count: number,
    span: number,
    mode: Mode,
    doc?: MapDocument,
    combat = false,
  ) {
    const group = new T.Group();
    const seeds = distribute(paths, count, span);
    const simulation = doc ? simulate(doc, seeds, combat) : undefined;
    const armor = plates.map(({ geo, undead, level, bone }) => {
      const mesh = new T.InstancedMesh(
        geo ?? undead,
        chitin,
        seeds.filter((a) => a.route.mutation.level === level).length,
      );
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      group.add(mesh);
      return { mesh, level, bone, geo, undead };
    });
    const attachments = mutations.map((m) =>
      armor.filter((p) => p.level === m.level),
    );
    const joint = new T.Matrix4();
    const agents = seeds.map((a) => {
      const shift: Shift | undefined = simulation ? { x: 0, z: 0 } : undefined;
      return {
        ...a,
        shift,
        motion: gait(a, rig.stride, shift),
        place: footholds(a, rig.stride, shift),
      };
    });
    function distanceAt(i: number, time: number) {
      const a = agents[i];
      return simulation
        ? simulation.pose(i, a.shift!)
        : (a.start + time * a.speed) % a.route.length;
    }
    const skeleton = mode === "skeleton",
      baked = mode === "baked";
    const fast = baked && agents.find((a) => a.motion.fast);
    const regular = baked
      ? fast
        ? rig.bakeFast(fast.motion.step / fast.scale, fast.motion.spread)
        : rig.cache
      : new Float32Array(skeleton ? 0 : count * rig.width);
    let rowCount = regular.length / rig.width;
    const firstPose = mutations.map((m) => {
      const first = rowCount;
      rowCount += POSES * stumblePeriod(m.level);
      return first;
    });
    const data = baked ? new Float32Array(rowCount * rig.width) : regular;
    if (baked) {
      data.set(regular);
      for (const m of mutations) {
        const a = agents.find((agent) => agent.route.mutation === m);
        if (a)
          bakeStagger(
            rig,
            data,
            firstPose[m.level - 1],
            m.level,
            a.motion.step / a.scale,
            a.motion.spread,
          );
      }
    }
    const drag = draggingFeet();
    // Three.js pads a skeleton to a square RGBA32F texture in multiples
    // of four pixels. Count only pose storage, separately from the JS heap.
    const side = Math.ceil(Math.sqrt(rig.width / 4) / 4) * 4;
    const poses = new T.DataTexture(
      data,
      rig.width / 4,
      baked ? data.length / rig.width : count,
      T.RGBAFormat,
      T.FloatType,
    );
    const rows = new T.InstancedBufferAttribute(
      new Float32Array(count),
      1,
    ).setUsage(T.DynamicDrawUsage);
    const geom = [low, high].map((source) => {
      const geo = new T.BufferGeometry();
      geo.setIndex(source.index);
      for (const [name, attr] of Object.entries(source.attributes))
        geo.setAttribute(name, attr);
      return geo.setAttribute("poseRow", rows);
    });
    const mats = [tint(posed(far, poses)), tint(posed(near, poses))];
    const batch = new T.InstancedMesh(geom[0], mats[0], count);
    batch.frustumCulled = false;
    batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
    if (!skeleton) group.add(batch);
    const individuals = skeleton
      ? agents.map((a) => {
          const model = clone(actor) as T.Group;
          const mesh = skinOf(model);
          const walker = createWalker(model, mesh, clip);
          mesh.frustumCulled = false;
          group.add(model);
          return {
            model,
            mesh,
            walker,
            materials: skeletonMaterials[a.route.mutation.level - 1],
          };
        })
      : [];
    const shadow = new T.InstancedMesh(
      new T.PlaneGeometry(35, 33).rotateX(-Math.PI / 2),
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
        vertexShader: `varying vec2 q;void main(){q=uv-.5; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
        fragmentShader: `varying vec2 q;void main(){gl_FragColor=vec4(.004,.012,.025,.64*(1.-smoothstep(.08,.5,length(q))));}`,
      }),
      count,
    );
    shadow.frustumCulled = false;
    shadow.instanceMatrix.setUsage(T.DynamicDrawUsage);
    group.add(shadow);
    const root = new T.Matrix4(),
      projection = new T.Matrix4(),
      frustum = new T.Frustum(),
      bounds = new T.Sphere();
    const tilt = new T.Matrix4(),
      anchor = new T.Vector3();
    let lod = -1;
    function update(
      time: number,
      height: Height,
      camera: T.OrthographicCamera,
      pixels: number,
      stars?: EnemyDazeFx,
      solo = false,
      flakes?: Shedding,
    ) {
      const level = Number(solo || pixels * span > 57);
      if (level !== lod) {
        lod = level;
        batch.geometry = geom[lod];
        batch.material = mats[lod];
        for (const { mesh, materials } of individuals) {
          mesh.geometry = lod ? high : low;
          mesh.material = materials[lod];
        }
      }
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(
        projection.multiplyMatrices(
          camera.projectionMatrix,
          camera.matrixWorldInverse,
        ),
      );
      for (const { mesh, geo, undead } of armor) {
        mesh.count = 0;
        mesh.visible = !!geo || infection.value;
        const infectedMesh = !geo && !lod ? smallFace : undead;
        mesh.geometry = geo && !infection.value ? geo : infectedMesh;
      }
      let visible = 0;
      for (let i = 0; i < count; i++) {
        const a = agents[i];
        if (
          (solo && i !== tracked) ||
          (simulation && !simulation.targets[i].hp)
        ) {
          if (skeleton) individuals[i].model.visible = false;
          continue;
        }
        const distance = distanceAt(i, time);
        // In the isolated preview there is no shell under the walker.
        // Only adjust its render pose. The simulation keeps the actual stack.
        if (solo && a.shift)
          a.shift.elevation = a.shift.slopeX = a.shift.slopeZ = 0;
        frame(a.route, distance, a.scale, height, root, a.shift);
        const t = simulation?.targets[i];
        const daze = t ? stunWeight(t.daze, time) : 0;
        const lift = t ? airHeight(t.daze, time) : 0;
        bounds.center.setFromMatrixPosition(root);
        bounds.center.y += lift;
        bounds.radius = a.scale * 28;
        const show = frustum.intersectsSphere(bounds);
        if (skeleton) individuals[i].model.visible = show;
        if (!show) continue;
        const cycle = a.motion.cycle(distance);
        if (a.shift?.elevation) {
          joint.copy(root);
          joint.elements[13] -= a.shift.elevation;
          shadow.setMatrixAt(visible, joint);
        } else shadow.setMatrixAt(visible, root);
        let place = a.place;
        const mutation = a.route.mutation;
        if (infection.value) {
          if (!baked)
            place = drag(
              root,
              a.place,
              mutation,
              a.motion.spread,
              a.scale,
              a.shift,
            );
          stagger(root, tilt, cycle, mutation.level);
        }
        if (daze && t) {
          // The campaign stagger, remapped to this rig's local +X heading.
          // Rotate before solving planted feet, lift the entire rig afterwards.
          const elapsed = time - t.daze.start;
          const phase = elapsed * 2.2 * Math.PI * 2 + a.phase * Math.PI * 2;
          root.multiply(tilt.makeRotationX(daze * 0.48 * Math.cos(phase)));
          root.multiply(
            tilt.makeRotationZ(daze * (-0.2 + 0.12 * Math.sin(phase * 2))),
          );
          if (stars) {
            anchor.copy(bounds.center);
            anchor.y += a.scale * 23;
            stars.recordAt(
              anchor,
              "stoneclaw",
              elapsed,
              a.scale * 49,
              t.id,
              daze,
            );
          }
        }
        if (skeleton) {
          const { model, walker } = individuals[i];
          root.decompose(model.position, model.quaternion, model.scale);
          walker.update(cycle, height, place);
          model.position.y += lift;
        } else {
          if (!baked) rig.solve(data, visible, root, cycle, height, place);
          let row = visible;
          if (baked) {
            const first = infection.value
              ? firstPose[mutation.level - 1]
              : Number(a.motion.fast) * POSES;
            const period = infection.value ? stumblePeriod(mutation.level) : 1;
            row = first + Math.floor((cycle % period) * POSES);
          }
          rows.setX(visible, row);
          root.elements[13] += lift;
          batch.setMatrixAt(visible, root);
          batch.setColorAt(visible, shellTint[a.route.mutation.level - 1]);
        }
        const parts = attachments[a.route.mutation.level - 1];
        if (skeleton && parts[0].mesh.visible)
          individuals[i].model.updateMatrixWorld(true);
        for (const { mesh: shell, bone } of parts) {
          if (!shell.visible) continue;
          if (skeleton) {
            const { mesh } = individuals[i];
            joint.multiplyMatrices(
              mesh.skeleton.bones[bone].matrixWorld,
              mesh.skeleton.boneInverses[bone],
            );
          } else {
            joint
              .fromArray(data, rig.width * rows.getX(visible) + 16 * bone)
              .premultiply(root);
          }
          shell.setMatrixAt(shell.count++, joint);
          if (
            infection.value &&
            flakes &&
            bone === thorax &&
            pixels * a.scale * 40 > 24
          )
            flakes.crab(joint, mutation.level, a.phase, a.scale);
        }
        visible++;
      }
      for (const { mesh } of armor) mesh.instanceMatrix.needsUpdate = true;
      shadow.count = visible;
      shadow.instanceMatrix.needsUpdate = true;
      if (!skeleton) {
        batch.count = visible;
        batch.instanceMatrix.needsUpdate = true;
        if (batch.instanceColor) batch.instanceColor.needsUpdate = true;
        rows.needsUpdate = true;
        if (!baked || poses.version === 0) poses.needsUpdate = true;
      }
      return visible;
    }
    function dispose() {
      group.removeFromParent();
      for (const { mesh } of individuals) mesh.skeleton.dispose();
      batch.dispose();
      poses.dispose();
      for (const mat of mats) mat.dispose();
      for (const geo of geom) geo.dispose();
      for (const { mesh } of armor) mesh.dispose();
      shadow.dispose();
      shadow.geometry.dispose();
      shadow.material.dispose();
    }
    let tracked = 0;
    const center = point();
    function location(i: number, time: number) {
      const a = agents[i];
      a.route.at(distanceAt(i, time), center);
      center.x += a.shift?.x ?? 0;
      center.z += a.shift?.z ?? 0;
    }
    function follow(
      time: number,
      out: T.Vector3,
      pick: boolean,
      level: number,
      solo = false,
    ) {
      if (
        pick ||
        agents[tracked].route.mutation.level !== level ||
        (simulation && !simulation.targets[tracked].hp)
      ) {
        let best = Infinity;
        for (let i = 0; i < count; i++) {
          if (simulation && !simulation.targets[i].hp) continue;
          if (agents[i].route.mutation.level !== level) continue;
          location(i, time);
          const d = (center.x - 4) ** 2 + (center.z - 6) ** 2;
          if (d < best) {
            best = d;
            tracked = i;
          }
        }
      }
      location(tracked, time);
      out.set(
        center.x,
        solo ? 0 : (agents[tracked].shift?.elevation ?? 0),
        center.z,
      );
      return center;
    }
    return {
      group,
      simulation,
      update,
      dispose,
      follow,
      get tracked() {
        return tracked;
      },
      poseBytes: skeleton ? count * side * side * 16 : data.byteLength,
    };
  }
  return {
    create,
    zombieParts(level: number) {
      return [
        low,
        ...plates.filter((p) => p.level === level).map((p) => p.undead),
      ];
    },
    setZombie(enabled: boolean) {
      infection.value = enabled;
    },
  };
}
