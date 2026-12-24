"""Build the Arpoeiro in Blender 5.3 from T-pose geometry. Run at repository root."""
import bpy
import sys
from pathlib import Path
from mathutils import Vector as V, Matrix
import math
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from harpooner_motion import animate, SIDES
from harpooner_weapon import weapon

out = Path("assets/enemies/versions/v2/harpooner").resolve()
out.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene.render.fps = 30
rig = bpy.data.objects.new("Harpooner", bpy.data.armatures.new("Drowned"))
scene.collection.objects.link(rig)
rig.show_in_front = True
rig.data.display_type = 'STICK'
rig.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")
bones = rig.data.edit_bones


def add(name, a, b, parent=None, deform=True):
    bone = bones.new(name)
    bone.head, bone.tail = a, b
    if parent:
        bone.parent = bones[parent]
    bone.use_deform = deform
    bone.align_roll(V((0,0,1) if abs(bone.vector.normalized().z) < .85 else (0,-1,0)))
    return bone


def chain(names, points, parent):
    for i,name in enumerate(names):
        add(name,points[i],points[i+1],parent)
        parent = name


add("Root",(0,0,0),(0,0,.12))
chain(["Hips","Spine","Chest","Neck","Head"],
      [(0,0,1.16),(0,0,1.34),(0,0,1.52),(0,0,1.77),(0,-.02,1.86),(0,-.02,2.05)],"Root")
add("Jaw",(0,-.06,1.91),(0,-.12,1.86),"Head")
chain(["Kelp","Fronds"],[(0,.071,1.93),(0,.12,1.68),(0,.17,1.48)],"Head")
chain(["Net","Floats"],[(-.21,-.068,1.70),(-.29,-.106,1.48),(-.32,-.11,1.14)],"Chest")
add("Sash",(.106,0,1.33),(.16,0,.94),"Hips")
chain(["Spear","Barb"],[(.45,-.44,1),(.45,-.44,1.86),(.45,-.44,2.25)],"Root")
digits = ["Thumb","Index","Middle","Ring","Pinky"]
for sign, side in SIDES:
    def mirror(points):
        return [V((x*sign,y,z)) for x,y,z in points]
    chain([k+side for k in ["Clavicle","UpperArm","Forearm","Hand"]],
          mirror([(.04,0,1.68),(.20,0,1.69),(.56,.025,1.68),(.906,-.04,1.67),(1.015,-.04,1.67)]),"Chest")
    chain([k+side for k in ["Thigh","Shin","Foot","Toe"]],
          mirror([(.098,0,1.16),(.123,-.03,.64),(.124,-.02,.117),(.145,-.139,.041),(.15,-.217,.035)]),"Hips")
    for i,digit in enumerate(digits):
        y = -.045+(i-2.5)*.027
        x = 1.016 if i else .95
        end = [1.077,1.175,1.194,1.17,1.13][i]
        chain([digit+side,digit+"Tip"+side],
              mirror([(x,y,1.67),((x+end)/2,y-.023*(i==0),1.67),(end,y-.055*(i==0),1.66)]),"Hand"+side)
    add("Sleeve"+side, (sign*.53,.02,1.665), (sign*.53,.02,1.44), "UpperArm"+side)
    for tip, joint, bend in [("Hand","Forearm",(sign*.2,.6,-.18)),("Foot","Shin",(0,-.55,0))]:
        source = bones[tip+side]
        control = add("IK_"+tip+side,source.head,source.tail,"Root",False)
        control.roll = source.roll
        loc = bones[joint+side].head + V(bend)
        add("Pole_"+tip+side,loc,loc+V((0,0,.09)),"Root",False)
bones["Net"].parent = bones["Clavicle.R"]
bpy.ops.object.mode_set(mode="OBJECT")


def ramp(x, a, b):
    t = min(1,max(0,(x-a)/(b-a)))
    return t*t*(3-2*t)


def skin(v):
    x,y,z = v
    side = ".L" if x>0 else ".R"
    u = abs(x)
    def blend(a,b,f):
        return {a:1-f,b:f}
    if y>.14 and z>1.40 and u<.168:
        return blend("Kelp","Fronds",ramp(z,1.78,1.58))
    if -.45<x<-.205 and 1.015<z<1.585:
        return blend("Net","Floats",ramp(z,1.55,1.38))
    if .445<u<.68 and z<1.61:
        return {"Sleeve"+side:1}
    if x>.155 and .90<z<1.35:
        return {"Sash":1}
    if -.45<x<-.21 and 1.585<=z<1.695:
        return blend("Net","UpperArm.R",ramp(z,1.578,1.672))
    if (z>1.45 or u>.43) and u>.165 and z<1.84:
        if u>1.008:
            digit = digits[min(4,max(0,round((y+.045)/.029+2.5)))]
            return blend(digit+side,digit+"Tip"+side,ramp(u,1.048,1.11))
        if u>.81:
            return blend("Forearm"+side,"Hand"+side,ramp(u,.86,.95))
        if u>.36:
            return blend("UpperArm"+side,"Forearm"+side,ramp(u,.49,.62))
        return blend("Clavicle"+side,"UpperArm"+side,ramp(u,.19,.33))
    if z<1.26:
        if z<.08:
            return blend("Foot"+side,"Toe"+side,ramp(-y,.11,.18))
        if z<.28:
            return blend("Foot"+side,"Shin"+side,ramp(z,.09,.17))
        if z<.94:
            return blend("Shin"+side,"Thigh"+side,ramp(z,.58,.72))
        return blend("Thigh"+side,"Hips",ramp(z,1.07,1.23))
    if z<1.4: return blend("Hips","Spine",ramp(z,1.29,1.39))
    if z<1.62: return blend("Spine","Chest",ramp(z,1.44,1.59))
    if z<1.79: return blend("Chest","Neck",ramp(z,1.72,1.79))
    if z<1.90 and z>1.815 and y<-.09 and u<.065: return {"Jaw":1}
    return blend("Neck","Head",ramp(z,1.80,1.89))


def bind(obj):
    names = [b.name for b in rig.data.bones if b.use_deform]
    groups = [obj.vertex_groups.new(name=k) for k in names]
    mesh = obj.data
    coords, remap = np.unique([v.co[:] for v in mesh.vertices],axis=0,return_inverse=True)
    remap = remap.ravel()
    weights = np.zeros((len(coords),len(names)))
    for i,p in enumerate(coords):
        for k,w in skin(p).items():
            weights[i,names.index(k)] = w
    u,v = remap[np.array([e.vertices[:] for e in mesh.edges])].T
    count = np.maximum(1,np.bincount(np.r_[u,v],minlength=len(coords)))[:,None]
    for _ in range(6):
        nbr = np.zeros_like(weights)
        np.add.at(nbr,u,weights[v])
        np.add.at(nbr,v,weights[u])
        weights = .6*weights + .4*nbr/count
    for i,index in enumerate(remap):
        w = weights[index]
        top = np.argsort(-w)[:4]
        for j in top:
            if w[j]>.0001:
                groups[j].add([i],float(w[j]/w[top].sum()),'REPLACE')
    obj.parent = rig
    obj.modifiers.new("Skin","ARMATURE").object = rig


def import_body(path):
    bpy.ops.import_scene.gltf(filepath=str(path))
    meshes = [o for o in scene.objects if o.type=='MESH']
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.join()
    obj = bpy.context.object
    matrix = obj.matrix_world.copy()
    obj.parent = None
    obj.matrix_world = Matrix.Identity(4)
    obj.data.transform(matrix)
    points = np.array([v.co[:] for v in obj.data.vertices])
    low,high = points.min(axis=0),points.max(axis=0)
    offset = (low+high)/2
    offset[2] = low[2]
    offset[1] = 0
    obj.data.transform(Matrix.Scale(2.08/(high[2]-low[2]),4) @ Matrix.Translation(-V(offset)))
    obj.name = "Arpoeiro"
    for polygon in obj.data.polygons:
        polygon.use_smooth=True
    if obj.data.has_custom_normals:
        bpy.ops.mesh.customdata_custom_splitnormals_clear()

    bind(obj)
    return obj


body = import_body(Path("harpooner.local/body.glb").resolve())
props = weapon(rig)
rig["strideMeters"] = 1.26
rig["releaseSecond"] = 1.
animate(rig)
bpy.ops.file.pack_all()
bpy.context.preferences.filepaths.save_version = 0
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        view = area.spaces.active
        view.shading.color_type='TEXTURE'
        view.region_3d.view_rotation = (math.sqrt(.5), math.sqrt(.5), 0, 0)
        view.region_3d.view_location=(0,0,1.1)
        view.region_3d.view_distance=4.2
        view.region_3d.view_perspective='ORTHO'
for sign, side in SIDES:
    for tip in ["Hand","Foot"]:
        pb = rig.pose.bones[tip+side]
        ik = pb.parent.constraints.new("IK")
        ik.target = ik.pole_target = rig
        ik.subtarget, ik.pole_subtarget = "IK_"+tip+side,"Pole_"+tip+side
        ik.chain_count,ik.use_stretch,ik.influence = 2,False,0
        orient = pb.constraints.new("COPY_ROTATION")
        orient.target,orient.subtarget,orient.influence = rig,ik.subtarget,0
bpy.ops.object.select_all(action="DESELECT")
rig.select_set(True)
bpy.context.view_layer.objects.active=rig
bpy.ops.wm.save_as_mainfile(filepath=str(out/"harpooner.blend"),compress=True)
for level, budget in enumerate([9000,4500,1600]):
    if level==2:
        # Collapse material slots for distant actors without merging the detachable head.
        for obj, material in zip(props, ("Ash", "OxidizedIron")):
            obj.data.materials.clear()
            obj.data.materials.append(bpy.data.materials[material])
            for poly in obj.data.polygons:
                poly.material_index=0
    for obj in [body,*props]:
        bpy.context.view_layer.objects.active=obj
        obj.select_set(True)
        triangles = sum(len(p.vertices)-2 for p in obj.data.polygons)
        target = (budget - [710,395,182][level]) if obj==body else ([650,345,144][level] if obj==props[0] else 30)
        if triangles>target:
            mod = obj.modifiers.new("Reduce","DECIMATE")
            mod.ratio = target/triangles
            mod.use_collapse_triangulate=True
            bpy.ops.object.modifier_move_to_index(modifier=mod.name,index=0)
            bpy.ops.object.modifier_apply(modifier=mod.name)
        print("LOD",level,obj.name,sum(len(p.vertices)-2 for p in obj.data.polygons))
    bpy.context.view_layer.objects.active=body
    bpy.ops.object.select_all(action="DESELECT")
    body.select_set(True)
    bpy.ops.object.vertex_group_limit_total(limit=4)
    bpy.ops.object.vertex_group_normalize_all(lock_active=False)
    if level:
        for image in bpy.data.images:
            if image.size[0] > 0:
                size = 1024 if level == 1 else 512
                image.scale(size,size)
    bpy.ops.export_scene.gltf(filepath=str(out/f"harpooner-{level}.glb"),export_format="GLB",
        export_def_bones=True,export_extras=True,export_animation_mode="ACTIONS",
        export_force_sampling=True,export_rest_position_armature=True, export_frame_range=False,
        export_image_format="JPEG", export_jpeg_quality=90,export_optimize_animation_size=True)
