"""Build the V2 Blender rigs from the original split Meshy demo GLBs.

blender -b --factory-startup --python-exit-code 1 -P scripts/rig-crew.py -- INPUT_DIR OUTPUT_DIR
"""
import math
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector

SIDES = [(1, ".L"), (-1, ".R")]
FINGERS = ("thumb", "index", "middle", "ring", "pinky")


def smooth(a, b, x):
    t = max(0, min(1, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    return {k: a.get(k, 0) * (1 - t) + b.get(k, 0) * t for k in a.keys() | b.keys()}


def chain(x, names, transitions):
    for i, (start, end) in enumerate(transitions):
        if x < end:
            t = smooth(start, end, x)
            return {names[i]: 1 - t, names[i+1]: t}
    return {names[-1]: 1}


class Anatomy:
    """Landmarks measured in the split GLBs, in Blender axes before metric scaling."""

    def __init__(self, captain):
        self.captain = captain
        self.scale = 2.30 / 1.432 if captain else 2.18 / 1.583684
        self.levels = (
            [(0.022, .675), (.036, .789), (.047, .914), (.043, 1.025),
             (.028, 1.163), (-.005, 1.255), (-.025, 1.432)]
            if captain else
            [(.066, .692), (.067, .824), (.071, .966), (.083, 1.117),
             (.056, 1.304), (.008, 1.402), (-.019, 1.58)]
        )
        self.arm = (
            [(.224, .018, 1.151), (.502, .054, 1.141), (.761, .024, 1.142), (.836, .031, 1.14)]
            if captain else
            [(.271, .035, 1.312), (.489, .017, 1.31), (.707, -.076, 1.313), (.821, -.138, 1.309)]
        )
        self.leg = (
            [(.113, .018, .687), (.127, -.023, .385), (.131, .022, .12),
             (.134, -.118, .047), (.135, -.205, .044)]
            if captain else
            [(.154, .06, .702), (.184, .018, .39), (.201, .076, .135),
             (.21, -.074, .058), (.22, -.175, .054)]
        )
        self.digits = []
        for i in range(5):
            if i == 0:
                start, end = (((.776, .002, 1.136), (.844, -.05, 1.107))
                              if captain else ((.745, -.133, 1.315), (.831, -.231, 1.28)))
            elif captain:
                y = -.002 + (i-1)*.026
                start = (.834, y, 1.143)
                end = ((.935, .948, .939, .909)[i-1], y+.006, 1.132)
            else:
                y = -.181 + (i-1)*.033
                start = (.816, y, 1.309)
                end = ((.932, .951, .943, .907)[i-1], y-.035, 1.29)
            self.digits.append([Vector(start).lerp(Vector(end), t) for t in (0, .42, .74, 1)])

    def skeleton(self, rig):
        bones = rig.data.edit_bones

        def add(name, a, b, parent=None, connected=False):
            bone = bones.new(name)
            bone.head, bone.tail = Vector(a)*self.scale, Vector(b)*self.scale
            if parent:
                bone.parent = bones[parent]
                bone.use_connect = connected
            # Keep local axes predictable when rotating corresponding bones.
            bone.align_roll(Vector((0, 0, 1) if abs(bone.vector.normalized().z) < .85 else (0, -1, 0)))

        add("Root", (0, 0, 0), (0, 0, .13))
        parent = "Root"
        for i, name in enumerate(("Hips", "Spine", "Spine1", "Chest", "Neck", "Head")):
            add(name, (0, *self.levels[i]), (0, *self.levels[i+1]), parent, i > 0)
            parent = name
        for sign, suffix in SIDES:
            def mirror(pt):
                return (pt[0]*sign, pt[1], pt[2])

            arm = list(map(mirror, self.arm))
            leg = list(map(mirror, self.leg))
            add("Clavicle"+suffix, (.033*sign, arm[0][1], arm[0][2]-.032), arm[0], "Chest")
            for points, names, start in [
                (arm, ("UpperArm", "Forearm", "Hand"), "Clavicle"+suffix),
                (leg, ("Thigh", "Shin", "Foot", "Toe"), "Hips"),
            ]:
                parent = start
                for i, name in enumerate(names):
                    add(name+suffix, points[i], points[i+1], parent, parent != "Hips")
                    parent = name+suffix
            add("ForearmTwist"+suffix, Vector(arm[1]).lerp(Vector(arm[2]), .52),
                arm[2], "Forearm"+suffix)
            for finger, joints in zip(FINGERS, self.digits):
                parent = "Hand"+suffix
                for i in range(3):
                    name = f"{finger}.{i+1:02}{suffix}"
                    add(name, mirror(joints[i]), mirror(joints[i+1]), parent, i != 0)
                    parent = name
        if self.captain:
            for sign, suffix in [*SIDES, (0, ".C")]:
                add("Beard"+suffix, (.052*sign, -.126, 1.29), (.095*sign, -.18, 1.16), "Head")
                add("BeardTip"+suffix, (.095*sign, -.18, 1.16),
                    (.121*sign, -.195, .94 + .083*abs(sign)), "Beard"+suffix, True)

    def fingers(self, x, y, z, side):
        # The scan bridges some adjacent fingers. Blend across those seams.
        w = {}
        for name, points in zip(FINGERS, self.digits):
            a, b, c, d = points
            t = max(0, min(1, (x-a.x)/(d.x-a.x)))
            dy = y - (a.y + t*(d.y-a.y))
            dz = z - (a.z + t*(d.z-a.z))
            dx = max(0, a.x-x, x-d.x)
            affinity = math.exp(-((dy*dy + dz*dz*.28 + dx*dx) / (.016 if self.captain else .020)**2))
            names = ["Hand"+side]+[f"{name}.{i:02}{side}" for i in (1, 2, 3)]
            bend = chain(x, names, [(a.x-.018, a.x+.017), (b.x-.012, b.x+.012), (c.x-.011, c.x+.011)])
            for k, v in bend.items():
                w[k] = w.get(k, 0) + affinity*v
        total = sum(w.values())
        return {k: v/total for k, v in w.items()}

    def weights(self, p):
        x, y, z = p
        side = ".L" if x >= 0 else ".R"
        x = abs(x)
        cap = self.captain
        spine = chain(z, ("Hips", "Spine", "Spine1", "Chest", "Neck", "Head"),
                      [(h-.063, h+.063) for _, h in self.levels[1:-1]])
        # Shoulders follow the collar, not the neck. Keep the hat on the skull.
        shoulder, elbow, wrist, _ = self.arm
        sx, _, sz = shoulder
        if z > sz-.19:
            neck = smooth(.09, sx, x) * smooth(sz-.07, sz+.02, z)
            if cap:
                neck *= 1-smooth(1.32, 1.382, z)
            spine = mix(spine, {"Chest": 1}, neck)
            arm = chain(x, [k+side for k in ("Clavicle", "UpperArm", "Forearm", "ForearmTwist", "Hand")],
                        [(sx-.02, sx+.109), (elbow[0]-.074, elbow[0]+.073),
                         (elbow[0]+.082, wrist[0]-.052), (wrist[0]-.026, wrist[0]+.028)])
            if x >= wrist[0]:
                arm = mix(arm, self.fingers(x, y, z, side), smooth(wrist[0], wrist[0]+.042, x))
            factor = (smooth(.072, sx+.043, x) * smooth(sz-.161, sz-.058, z)
                      * (1-smooth(sz+.137, sz+.227, z)))
            if cap and side == ".R" and z > sz:
                # Protect the coral epaulette while lowering the arm.
                arm = mix(arm, {"Clavicle.R": 1}, smooth(sz, sz+.094, z)*smooth(.47, .33, x))
                factor = max(factor, smooth(.13, .24, x)*smooth(1.43, 1.35, z),
                             smooth(.245, .315, x))
            # Cuffs hang below the armpit mask. Never pin them to the ribs.
            factor = max(factor, smooth(.315, .425, x))
            spine = mix(spine, arm, factor)
        if cap and z > .88 and y < -.10 and x < .19:
            mask = (smooth(.13, .184, -y)*smooth(.895, .98, z) *
                    smooth(1.31, 1.245, z) * smooth(.19, .139, x))
            def strand(end):
                return chain(z, ["BeardTip"+end, "Beard"+end], [(1.095, 1.207)])
            spine = mix(spine, mix(strand(".C"), strand(side), smooth(.025, .079, x)), mask)
        if z >= .78:
            return spine
        leg = chain(z, ["Foot"+side, "Shin"+side, "Thigh"+side], [(.083, .184), (.303, .47)])
        if z < .17:
            toe = smooth(.042, .142, -y) if cap else smooth(.013, .114, -y)
            leg = mix(leg, {"Toe"+side: 1}, toe*smooth(.17, .08, z))
        # Blend across the hanging coat and crotch, without coupling the boots.
        if x < .085 and z > .21:
            other = ".R" if side == ".L" else ".L"
            seam = .5*smooth(.085, 0, x)*smooth(.21, .46, z)
            leg = mix(leg, {k[:-2]+other: v for k, v in leg.items()}, seam)
        return mix(leg, spine, smooth(.525, .76, z))

def bind(body, rig, anatomy):
    names = [b.name for b in rig.data.bones if b.name != "Root"]
    groups = [body.vertex_groups.new(name=k) for k in names]
    ids = {name: i for i, name in enumerate(names)}
    mesh = body.data
    n = len(mesh.vertices)
    # Smooth on welded adjacency, so duplicate vertices along UV cuts move together.
    coords = np.empty(n*3, dtype=np.float32)
    mesh.vertices.foreach_get("co", coords)
    points, remap = np.unique(coords.reshape(-1, 3), axis=0, return_inverse=True)
    remap = remap.ravel()
    weights = np.zeros((len(points), len(groups)), dtype=np.float32)
    for i, point in enumerate(points):
        for k, value in anatomy.weights(point.tolist()).items():
            weights[i, ids[k]] = value
    edges = np.empty(len(mesh.edges)*2, dtype=np.int32)
    mesh.edges.foreach_get("vertices", edges)
    u, v = remap[edges.reshape(-1, 2)].T
    count = np.maximum(1, np.bincount(np.concatenate((u, v)), minlength=len(points)))[:, None]
    for _ in range(3):
        neighbors = np.zeros_like(weights)
        np.add.at(neighbors, u, weights[v])
        np.add.at(neighbors, v, weights[u])
        weights = .55*weights + .45*neighbors/count
    top = np.argsort(-weights, axis=1)[:, :4]
    values = np.take_along_axis(weights, top, axis=1)
    values[values < .001] = 0
    values /= values.sum(axis=1, keepdims=True)
    assert np.isfinite(values).all()
    for index, row in enumerate(remap):
        for group, value in zip(top[row], values[row]):
            if value > 0:
                groups[group].add([index], float(value), 'REPLACE')
    used = {g.group for v in mesh.vertices for g in v.groups}
    assert len(used) == len(names), [k for k in names if ids[k] not in used]
    body.parent = rig
    body.modifiers.new("Skin", 'ARMATURE').object = rig


def shapes():
    widgets = {}
    for kind in ("IK", "Pole", "Root"):
        mesh = bpy.data.meshes.new("WGT_"+kind)
        if kind == "Pole":
            verts = [(1,0,0), (0,1,0), (-1,0,0), (0,-1,0), (0,0,1), (0,0,-1)]
            edges = [(i, j) for i in range(4) for j in ((i+1)%4,4,5)]
        else:
            verts, edges = [], []
            for axis in range(3 if kind == "IK" else 1):
                for i in range(32):
                    angle = i*math.pi/16
                    p = [math.cos(angle), math.sin(angle), 0]
                    verts.append(p[axis:]+p[:axis])
                    edges.append((axis*32+i, axis*32+(i+1)%32))
        mesh.from_pydata(verts, edges, [])
        widgets[kind] = bpy.data.objects.new(mesh.name, mesh)
    return widgets


def controls(rig, scale):
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    bones = rig.data.edit_bones
    for _, side in SIDES:
        for end, pole in [("Foot", "Knee"), ("Hand", "Elbow")]:
            tip = bones[end+side]
            target = bones.new("IK_"+end+side)
            target.head, target.tail, target.roll = tip.head, tip.tail, tip.roll
            target.parent = bones["Root"]
            target.use_deform = False
            # Construct pole in the original bend plane. No knee or elbow snap.
            joint = tip.parent.head
            origin = tip.parent.parent.head
            axis = (tip.head-origin).normalized()
            normal = (joint-origin) - axis*(joint-origin).dot(axis)
            guide = bones.new("Pole_"+pole+side)
            guide.head = joint + normal.normalized()*(.42*scale)
            guide.tail = guide.head + Vector((0, 0, .09*scale))
            guide.parent = bones["Root"]
            guide.use_deform = False
    bpy.ops.object.mode_set(mode='POSE')
    widgets = shapes()
    categories = {k: rig.data.collections.new(k) for k in ("Corpo", "IK", "Dedos", "Detalhes")}
    pb = rig.pose.bones
    for bone in pb:
        name = bone.name
        kind = name.split("_")[0]
        control = kind in widgets
        extra = name.startswith(("Beard", "ForearmTwist"))
        category = "IK" if control else "Dedos" if name.startswith(FINGERS) else "Detalhes" if extra else "Corpo"
        for collection in list(bone.bone.collections):
            collection.unassign(bone.bone)
        categories[category].assign(bone.bone)
        bone.bone.color.palette = ("THEME09" if control else "THEME04" if name.endswith(".L")
                                   else "THEME01" if name.endswith(".R") else "THEME03")
        bone.lock_scale = (True,)*3
        bone.lock_location = (not control and name != "Hips",)*3
        if control:
            bone.custom_shape = widgets[kind]
            bone.use_custom_shape_bone_size = False
            bone.custom_shape_scale_xyz = ({"Root": .53, "IK": .104, "Pole": .068}[kind],)*3
    for _, side in SIDES:
        twist = pb["ForearmTwist"+side].constraints.new("COPY_ROTATION")
        twist.target, twist.subtarget = rig, "Hand"+side
        twist.owner_space = twist.target_space = "LOCAL"
        twist.use_x = twist.use_z = False
        twist.influence = .55
        for end, pole in [("Foot", "Knee"), ("Hand", "Elbow")]:
            tip = pb[end+side]
            target = pb["IK_"+end+side]
            target["IK"] = 1.0 if end == "Foot" else 0.0
            target.id_properties_ui("IK").update(min=0., max=1., description="0 = FK, 1 = IK")
            ik = tip.parent.constraints.new("IK")
            ik.target = ik.pole_target = rig
            ik.subtarget, ik.pole_subtarget = target.name, "Pole_"+pole+side
            ik.chain_count, ik.use_stretch = 2, False
            # Calibrate Blender's pole roll against the actual rest matrices.
            first = tip.parent.parent
            bpy.context.view_layer.update()
            axis = (tip.bone.head_local - first.bone.head_local).normalized()
            def offset():
                bpy.context.view_layer.update()
                current = first.tail-first.head
                desired = first.bone.tail_local-first.bone.head_local
                a = current - axis*axis.dot(current)
                b = desired - axis*axis.dot(desired)
                return math.atan2(axis.dot(a.cross(b)), a.dot(b))
            angle = offset()
            for _ in range(10):
                diff = offset()
                if abs(diff) < .00001:
                    break
                ik.pole_angle = math.remainder(ik.pole_angle + diff, 2*math.pi)
            print("pole", end, side, angle, ik.pole_angle, offset(), (first.tail - first.bone.tail_local).length)
            assert abs(offset()) < .005, (end, side, angle, offset())
            orient = tip.constraints.new("COPY_ROTATION")
            orient.target, orient.subtarget = rig, target.name
            for con in (ik, orient):
                driver = con.driver_add("influence").driver
                driver.type = "AVERAGE"
                var = driver.variables.new()
                var.name = "blend"
                var.targets[0].id = rig
                var.targets[0].data_path = target.path_from_id('["IK"]')
    bpy.context.view_layer.update()
    bpy.ops.pose.select_all(action='DESELECT')
    rig.data.bones.active = rig.data.bones["Hips"]
    pb["Hips"].select = True


def build(slug, source, out):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    cap = slug == "captain"
    anatomy = Anatomy(cap)
    bpy.ops.import_scene.gltf(filepath=str(source / (slug+".glb")))
    body = bpy.data.objects[slug.title()]
    rig = bpy.data.objects.new("ARM_"+body.name, bpy.data.armatures.new("Rig_"+body.name))
    scene = bpy.context.scene
    scene.unit_settings.system = 'METRIC'
    scene.render.fps = 30
    for obj in scene.objects:
        if obj == body:
            continue
        obj.data.transform(Matrix.Scale(anatomy.scale, 4))
        obj.location *= anatomy.scale
    scene.collection.objects.link(rig)
    rig.show_in_front = True
    rig.data.display_type = 'OCTAHEDRAL'
    bpy.ops.object.select_all(action='DESELECT')
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    anatomy.skeleton(rig)
    bpy.ops.object.mode_set(mode='OBJECT')
    # Weights use the original landmarks.
    bind(body, rig, anatomy)
    body.data.transform(Matrix.Scale(anatomy.scale, 4))
    bpy.context.view_layer.update()
    bpy.ops.export_scene.gltf(filepath=str(out / (slug+".glb")), export_format='GLB',
                              export_animations=False, export_rest_position_armature=True,
                              export_def_bones=True, export_image_format='AUTO')
    controls(rig, anatomy.scale)
    for area in bpy.context.screen.areas:
        if area.type == 'VIEW_3D':
            space = area.spaces.active
            space.overlay.show_floor = False
            space.shading.color_type = 'TEXTURE'
            space.region_3d.view_rotation = (math.sqrt(.5), math.sqrt(.5), 0, 0)
            space.region_3d.view_distance = 4.35
            space.region_3d.view_location = (0, 0, 1.13)
            space.region_3d.view_perspective = 'ORTHO'
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(out / (slug+".blend")), compress=True)


if __name__ == "__main__":
    src, dst = [Path(p).resolve() for p in sys.argv[sys.argv.index("--")+1:]]
    if src == dst:
        raise ValueError("Keep the original GLBs separate")
    dst.mkdir(parents=True, exist_ok=True)
    for character in ("captain", "gunner"):
        build(character, src, dst)
