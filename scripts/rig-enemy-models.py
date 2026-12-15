"""Bake groundless, in-place enemy rigs from the editable Blender models.

Run with Blender: blender -b --python-exit-code 1 --python scripts/rig-enemy-models.py -- --output DIR

Uses the measured-part, planted-stance and baked-FK workflow from
https://github.com/apekshik/anymachine/blob/main/PIPELINE.md.
The crab uses two-link legs. The boss has rigid hip, knee, and foot pieces
with forward-facing hinges. The eel holds its head on axis and bends its
posterior spine in a traveling wave. Blender forward is -Y, except the crab
travels sideways along +X.
"""

import argparse
import json
import math
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Quaternion, Vector


X = Vector((1, 0, 0))
Y = Vector((0, 1, 0))
Z = Vector((0, 0, 1))
FPS = 24
EEL_HOVER_METERS = .41
DEATH_FRAMES = {"stoneclaw": 28, "razoreel": 30, "abyssal-colossus": 48}
SPECS = {
    "stoneclaw": ("STONECLAW", 700, "Walk", 24, .83, "side"),
    "razoreel": ("RAZOREEL", 700, "Swim", 30, 2.08, "forward"),
    "abyssal-colossus": ("ABYSSAL COLOSSUS", 1552, "Walk", 36, .92, "forward"),
}
ENRAGED_GAITS = {
    "stoneclaw": (18, .52),
    "razoreel": (20, 1.27),
    "abyssal-colossus": (24, .68),
}


def pivot(obj):
    return obj.matrix_world.translation.copy()


def rings(obj, sides):
    points = [obj.matrix_world @ vert.co for vert in obj.data.vertices]
    assert len(points) % sides == 0, obj.name
    return [sum(points[i:i+sides], Vector()) / sides for i in range(0, len(points), sides)]


def closest_station(point, path):
    best_distance = math.inf
    station = 0
    for index, (start, end) in enumerate(zip(path, path[1:])):
        edge = end - start
        t = min(1, max(0, (point - start).dot(edge) / edge.length_squared))
        distance = (point - start - t * edge).length_squared
        if distance < best_distance:
            best_distance = distance
            station = index + t
    return station


def chain_weights(path, joints, names):
    centers = [(a + b) * .5 for a, b in zip(joints, joints[1:])]

    def weights(point):
        station = closest_station(point, path)
        for i, (low, high) in enumerate(zip(centers, centers[1:])):
            if station <= high:
                mix = max(0, (station - low) / (high - low))
                return {names[i]: 1 - mix, names[i+1]: mix}
        return {names[-1]: 1}

    return weights


def pose_at(position, rotation):
    return Matrix.Translation(position) @ rotation.to_matrix().to_4x4()


def goal_knee(hip, knee_rest, foot, thigh, shin):
    """Circle intersection in the plane selected by the original bend."""
    axis = (foot - hip).normalized()
    distance = (foot - hip).length
    reached = min(thigh + shin - .0001, max(abs(thigh-shin) + .0001, distance))
    along = (thigh**2 - shin**2 + reached**2) / (2 * reached)
    height = math.sqrt(max(0, thigh**2 - along**2))
    hint = knee_rest - hip
    bend = (hint - axis * hint.dot(axis)).normalized()
    return hip + axis * along + bend * height, hip + axis * reached


def foot_target(center, direction, distance, phase, duty, lift):
    """A contact point travels opposite translation during stance."""
    if phase < duty:
        return center + direction * (distance * (duty / 2 - phase))
    swing = (phase - duty) / (1 - duty)
    eased = swing**2 * (3 - 2*swing)
    return (center + direction * (distance * duty * (eased - .5))
            + Z * (lift * math.sin(math.pi*swing)))


class EnemyRig:
    def __init__(self, collection, title, stride, axis):
        self.collection = collection
        self.meshes = {obj.name: obj for obj in collection.objects if obj.type == "MESH"}
        self.parents = {
            name: obj.get("rig_source_parent", obj.parent.name if obj.parent else "")
            for name, obj in self.meshes.items()
        }
        # Rest geometry and original object parenting metadata survive rebakes.
        existing = [obj for obj in collection.objects if obj.type == "ARMATURE"]
        transforms = {obj: obj.matrix_world.copy() for obj in self.meshes.values()}
        for obj, transform in transforms.items():
            obj.parent = None
            obj.matrix_world = transform
            for modifier in list(obj.modifiers):
                if modifier.type == "ARMATURE":
                    obj.modifiers.remove(modifier)
            obj.vertex_groups.clear()
            obj["rig_source_parent"] = self.parents[obj.name]
        for old in existing:
            bpy.data.objects.remove(old, do_unlink=True)
        for name in ("Walk", "Swim", "Enraged", "Idle", "Death"):
            action = bpy.data.actions.get(name)
            if action:
                bpy.data.actions.remove(action, do_unlink=True)

        deform = bpy.data.armatures.new(f"{title} skeleton")
        self.armature = bpy.data.objects.new(f"{title} rig", deform)
        collection.objects.link(self.armature)
        self.armature.show_in_front = True
        deform.display_type = "STICK"
        self.armature["strideMeters"] = stride
        self.armature["locomotionAxis"] = axis
        self.armature["rigWorkflow"] = "AnyMachine measured joints and baked FK"
        self.parts = {}
        self.bones = {}
        self.skin_points = []
        self.foot_error = 0

    def bone(self, name, head, tail, parent=None):
        self.bones[name] = (Vector(head), Vector(tail), parent)
        return name

    def part(self, name, bone):
        self.parts[name] = bone

    def finish_binding(self, default_bone):
        armature = self.armature
        bpy.ops.object.select_all(action="DESELECT")
        armature.select_set(True)
        bpy.context.view_layer.objects.active = armature
        bpy.ops.object.mode_set(mode="EDIT")
        for name, (head, tail, parent) in self.bones.items():
            bone = armature.data.edit_bones.new(name)
            bone.head, bone.tail = head, tail
            if parent:
                bone.parent = armature.data.edit_bones[parent]
        bpy.ops.object.mode_set(mode="OBJECT")
        self.rest = {bone.name: bone.matrix_local.copy() for bone in armature.data.bones}
        self.inverse_rest = {name: matrix.inverted() for name, matrix in self.rest.items()}
        self.offsets = {}
        for name, rest in self.rest.items():
            parent = self.bones[name][2]
            self.offsets[name] = self.rest[parent].inverted() @ rest if parent else rest
        for name, obj in self.meshes.items():
            source = name
            while source in self.meshes and source not in self.parts:
                source = self.parents[source]
            binding = self.parts.get(source, default_bone)
            world = obj.matrix_world.copy()
            obj.parent = armature
            obj.matrix_world = world
            deform = obj.modifiers.new("Skeleton", "ARMATURE")
            deform.object = armature
            groups = {}
            for vert in obj.data.vertices:
                point = world @ vert.co
                weights = binding(point) if callable(binding) else {binding: 1}
                assert abs(sum(weights.values()) - 1) < 1e-5, name
                self.skin_points.append((point, weights))
                for bone, weight in weights.items():
                    if weight < 1e-7:
                        continue
                    if bone not in groups:
                        groups[bone] = obj.vertex_groups.new(name=bone)
                    groups[bone].add([vert.index], weight, "REPLACE")

    def frame(self):
        self.posed = {}
        self.local = {}

    def base(self, name):
        parent = self.bones[name][2]
        return self.world(parent) @ self.offsets[name] if parent else self.rest[name]

    def world(self, name):
        if name not in self.posed:
            base = self.base(name)
            self.posed[name] = base @ self.local[name] if name in self.local else base
        return self.posed[name]

    def set_pose(self, name, matrix):
        self.posed[name] = matrix
        self.local[name] = self.base(name).inverted() @ matrix

    def rotate(self, name, axis, angle, position=None):
        base = self.base(name)
        rotation = Quaternion(axis, angle) @ base.to_quaternion()
        self.set_pose(name, pose_at(base.translation if position is None else position, rotation))

    def aim(self, name, start, end):
        rest = self.base(name).to_quaternion()
        aim = (rest @ Y).rotation_difference((end - start).normalized())
        self.set_pose(name, pose_at(start, aim @ rest))

    def plant(self, names, goal, foot_pitch=None):
        thigh, shin = names[:2]
        start, knee, _ = self.bones[thigh]
        knee, end, _ = self.bones[shin]
        hip = self.base(thigh).translation
        hint = self.base(thigh) @ (self.rest[thigh].inverted() @ knee)
        solved_knee, reached = goal_knee(hip, hint, goal, (knee-start).length, (end-knee).length)
        self.foot_error = max(self.foot_error, (goal-reached).length)
        self.aim(thigh, hip, solved_knee)
        self.aim(shin, solved_knee, reached)
        if len(names) == 3:
            boot = names[2]
            rotation = Quaternion(X, foot_pitch or 0) @ self.rest[boot].to_quaternion()
            self.set_pose(boot, pose_at(reached, rotation))

    def move_root(self, name, transform):
        self.set_pose(name, transform @ self.world(name))
        self.posed.clear()

    def rotate_posed(self, name, rotation):
        pose = self.world(name)
        self.set_pose(name, pose_at(pose.translation, rotation @ pose.to_quaternion()))
        self.posed.clear()

    def land(self, root, height, *, only_if_below=False):
        deforms = {name: self.world(name) @ self.inverse_rest[name] for name in self.bones}
        bottom = min(
            sum((deforms[bone] @ point).z * weight for bone, weight in weights.items())
            for point, weights in self.skin_points
        )
        correction = height - bottom
        if not only_if_below or correction > 0:
            self.move_root(root, Matrix.Translation(Z * correction))

    def bake(self, name, frames, animate, scale_bone=None):
        armature = self.armature
        data = armature.animation_data_create()
        action = bpy.data.actions.new(name)
        action.use_fake_user = True
        data.action = action
        slot = action.slots.new("OBJECT", armature.name)
        data.action_slot = slot
        previous = {}
        for frame in range(frames + 1):
            self.frame()
            animate(frame / frames)
            for bone in armature.pose.bones:
                matrix = self.local.get(bone.name, Matrix.Identity(4))
                rotation = matrix.to_quaternion()
                if bone.name in previous:
                    rotation.make_compatible(previous[bone.name])
                previous[bone.name] = rotation.copy()
                bone.rotation_mode = "QUATERNION"
                bone.rotation_quaternion = rotation
                bone.location = matrix.translation
                bone.scale = matrix.to_scale()
                bone.keyframe_insert("rotation_quaternion", frame=frame + 1, group=bone.name)
                bone.keyframe_insert("location", frame=frame + 1, group=bone.name)
                if bone.name == scale_bone:
                    bone.keyframe_insert("scale", frame=frame + 1, group=bone.name)
        for layer in action.layers:
            for strip in layer.strips:
                for curve in strip.channelbag(slot).fcurves:
                    for key in curve.keyframe_points:
                        key.interpolation = "LINEAR"
        return action, slot


def stoneclaw(rig, stride, enraged_stride):
    rig.bone("Shell", (0, 0, .33), (0, 0, .69))
    legs, pincers = [], []
    for side_index, side in enumerate(("L", "R")):
        for leg_id in range(1, 5):
            label = f"Leg {leg_id:02d}.{side}"
            upper = rig.meshes[f"{label} | upper"]
            lower = rig.meshes[f"{label} | lower"]
            hip, knee = rings(upper, 4)
            _, _, toe = rings(lower, 4)
            bones = (rig.bone(f"Hip {leg_id:02d}.{side}", hip, knee, "Shell"),
                     rig.bone(f"Shin {leg_id:02d}.{side}", knee, toe, f"Hip {leg_id:02d}.{side}"))
            rig.part(upper.name, bones[0])
            rig.part(lower.name, bones[1])
            contact = toe.copy()
            contact.x *= .84
            contact.z += .005
            legs.append((bones, contact, ((leg_id + side_index) % 2) * .5 + (leg_id-1) * .026))

        arm = rig.meshes[f"Pincer arm.{side}"]
        palm = rig.meshes[f"Pincer palm.{side}"]
        finger = rig.meshes[f"Pincer inner finger.{side}"]
        swing = rig.bone(f"Claw.{side}", pivot(arm), pivot(palm), "Shell")
        hinge = rig.bone(f"Thumb.{side}", pivot(finger), pivot(finger) - .18 * Y, swing)
        rig.part(arm.name, swing)
        rig.part(finger.name, hinge)
        pincers.append((swing, hinge, -1 if side == "L" else 1))

    rig.finish_binding("Shell")

    def motion(phase, moving, enraged=False):
        beat = math.tau * phase
        if enraged:
            bob = -.074 + .022 * math.cos(2*beat)
            sway = .084
        else:
            bob = -.057 + (.014 if moving else .006) * math.cos(2*beat)
            sway = .035 if moving else .014
        pelvis = rig.rest["Shell"].translation + Z * bob
        rig.rotate("Shell", Y, sway * math.sin(beat), pelvis)
        for bones, center, offset in legs:
            u = (phase + offset) % 1
            if enraged:
                target = foot_target(center, X, enraged_stride, u, .47, .176)
            else:
                target = foot_target(center, X, stride, u, .64, .112) if moving else center
            rig.plant(bones, target)
        for claw, thumb, side in pincers:
            swing = .18 + .23 * math.sin(beat) if enraged else (.14 if moving else .047) * math.sin(beat)
            spread = .16 if enraged else .065
            rig.rotate(claw, X, side * swing)
            rig.rotate(thumb, Z, side * (spread + .065 * math.cos(beat + side)))

    return motion


def razoreel(rig, _stride, _enraged_stride):
    skin = rig.meshes["Body | continuous shell"]
    path = rings(skin, 10)
    if not skin.get("straightSwimBind"):
        # Unbend the original posed mesh around its cross sections, retaining
        # each section's size, elevation, palette UVs, fins and markings.
        distance = [0.0]
        for start, end in zip(path, path[1:]):
            distance.append(distance[-1] + math.hypot(end.x-start.x, end.y-start.y))
        directions = []
        for i in range(len(path)):
            tangent = path[min(i+1, len(path)-1)] - path[max(i-1, 0)]
            directions.append(Vector((tangent.x, tangent.y, 0)).normalized())
        for obj in rig.meshes.values():
            matrix = obj.matrix_world.copy()
            inverse = matrix.inverted()
            for vert in obj.data.vertices:
                point = matrix @ vert.co
                station = vert.index // 10 if obj == skin else closest_station(point, path)
                i = min(int(station), len(path)-2)
                mix = station - i
                center = path[i].lerp(path[i+1], mix)
                tangent = directions[i].lerp(directions[i+1], mix).normalized()
                right = tangent.cross(Z)
                offset = point - center
                y = distance[i] + (distance[i+1]-distance[i])*mix - distance[-1]/2
                vert.co = inverse @ Vector((right.dot(offset), y + tangent.dot(offset), point.z))
            obj.data.update()
        skin["straightSwimBind"] = True
        path = rings(skin, 10)

    joints = [0, 5, 7, 9, 11, 13, 15, 16]
    rig.bone("Swim root", (0, 0, .14), (0, 0, .38))
    spine = []
    for index, (a, b) in enumerate(zip(joints, joints[1:])):
        name = "Head" if index == 0 else f"Spine {index:02d}"
        spine.append(rig.bone(name, path[a], path[b],
                              spine[-1] if spine else "Swim root"))
    flexible_weights = chain_weights(path, joints, spine)
    wave_start = path[joints[1]].y
    transition = path[joints[1]+1].y - wave_start

    def weights(point):
        flex = min(1, max(0, (point.y-wave_start) / transition))
        if flex == 0:
            return {spine[0]: 1}
        result = {name: weight * flex for name, weight in flexible_weights(point).items()}
        result[spine[0]] = result.get(spine[0], 0) + 1 - flex
        return result

    for name in rig.meshes:
        rig.part(name, spine[0] if name.startswith(("Iris", "Pupil", "Mouth")) else weights)
    rig.finish_binding(spine[0])

    centers = [path[i] for i in joints]
    wave_end = centers[-1].y

    def motion(phase, moving, enraged=False):
        beat = math.tau * phase
        bob = Z * ((.034 if enraged else .012) * math.sin(beat))
        root = rig.rest["Swim root"].translation + bob
        rig.rotate("Swim root", Y, 0, root)
        amplitude = .53 if enraged else (.34 if moving else .11)
        wave_cycles = .98 if enraged else .88
        offsets = [0, 0]
        for center in centers[2:]:
            u = (center.y - wave_start) / (wave_end - wave_start)
            envelope = u*u*(3-2*u)
            offsets.append(amplitude * envelope * math.sin(beat - wave_cycles*math.tau*u))
        start = centers[1] + bob
        # Nod around the neck so the snout rises and falls without steering
        # the head off-axis or moving the first flexible spine joint.
        nod = math.radians(5.5 + 7 * math.sin(beat + .65) if enraged
                           else (4.4 if moving else 2) * math.sin(beat + .65))
        nose = start + Quaternion(X, nod) @ (centers[0] - centers[1])
        rig.aim(spine[0], nose, start)
        for index, name in enumerate(spine[1:], 1):
            delta = centers[index+1] - centers[index]
            maximum = .86 * delta.y
            dx = max(-maximum, min(maximum, offsets[index+1] - offsets[index]))
            # Maintain link lengths as the tail bends rather than stretching it.
            dy = math.sqrt(max(0, delta.length_squared - dx*dx - delta.z*delta.z))
            end = start + Vector((dx, dy, delta.z))
            rig.aim(name, start, end)
            start = end

    return motion


def split_boss_leg(rig, side, hip_center_y):
    hip_name = f"Leg | hip.{side}"
    knee_name = f"Leg | knee.{side}"
    hip_part = rig.meshes.get(hip_name)
    if hip_part:
        bind = hip_part["legJointPositions"]
        return (hip_name, knee_name,
                Vector(bind[:3]), Vector(bind[3:6]), Vector(bind[6:9]))

    original = rig.meshes.pop(f"Leg.{side}")
    hip, _, knee, ankle = rings(original, 6)
    shift = Y * (hip_center_y - hip.y)
    hip, knee, ankle = hip + shift, knee + shift, ankle + shift
    for name in (f"Foot.{side}", f"Knee | armor.{side}"):
        obj = rig.meshes[name]
        obj.location += shift
    positions = [original.matrix_world @ vert.co + shift for vert in original.data.vertices]
    texcoords = original.data.uv_layers.active.data
    dark_uv = texcoords[original.data.polygons[0].loop_start].uv.copy()
    source_polys = list(original.data.polygons)
    overlap = .045
    for name, start, end, origin, capped_ring, tip_shift in (
        (hip_name, 0, 18, hip, range(12, 18), (knee-hip).normalized()*overlap),
        (knee_name, 12, 24, knee, reversed(range(6)), (knee-ankle).normalized()*overlap),
    ):
        vertices = [point-origin for point in positions[start:end]]
        edge = range(12, 18) if start == 0 else range(6)
        for index in edge:
            vertices[index] += tip_shift
        faces, palette = [], []
        for poly in source_polys:
            if all(start <= vi < end for vi in poly.vertices):
                faces.append(tuple(vi-start for vi in poly.vertices))
                palette.append(texcoords[poly.loop_start].uv.copy())
        faces.append(tuple(capped_ring))
        palette.append(dark_uv)
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(vertices, [], faces)
        mesh.materials.append(original.data.materials[0])
        uv = mesh.uv_layers.new(name="Palette")
        for poly, value in zip(mesh.polygons, palette):
            for loop in poly.loop_indices:
                uv.data[loop].uv = value
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        bm.to_mesh(mesh)
        bm.free()
        obj = bpy.data.objects.new(name, mesh)
        rig.collection.objects.link(obj)
        obj.location = origin
        rig.meshes[name] = obj
        rig.parents[name] = ""
    rig.meshes[hip_name]["legJointPositions"] = [*hip, *knee, *ankle]
    bpy.data.objects.remove(original, do_unlink=True)
    bpy.context.view_layer.update()
    return hip_name, knee_name, hip, knee, ankle


def boss_foot_pose(ankle, heel, toe, stride, phase, moving, enraged):
    if not moving:
        return ankle, 0.0
    stance_end = .43 if enraged else .63
    heel_down = .08 if enraged else .10
    toe_up = .29 if enraged else .49
    toe_pitch = .35 if enraged else .20
    target = foot_target(ankle, -Y, stride, phase, stance_end, .29 if enraged else .162)
    if phase < heel_down:
        pitch = -.15 * (1 - phase/heel_down)**2
    elif phase < toe_up:
        pitch = 0
    elif phase < stance_end:
        pitch = toe_pitch * ((phase-toe_up)/(stance_end-toe_up))**2
    else:
        swing = (phase-stance_end)/(1-stance_end)
        pitch = toe_pitch - (toe_pitch + .15) * swing

    # Rock around the contact edge, keeping the heel or toe on the board.
    return target + rock_foot(heel, toe, pitch), pitch


def rock_foot(heel, toe, pitch):
    support = toe if pitch >= 0 else heel
    return support - Quaternion(X, pitch) @ support


def boss_sole(boot, ankle):
    sole = [(boot.matrix_world @ v.co) - ankle for v in list(boot.data.vertices)[:6]]
    return max(sole, key=lambda point: point.y), min(sole, key=lambda point: point.y)


def plant_boss_leg(rig, bones, goal, foot_pitch, bend_forward=-Y):
    hip, knee, foot = bones
    hip_rest, knee_rest, _ = rig.bones[hip]
    _, ankle_rest, _ = rig.bones[knee]
    hip_point = rig.base(hip).translation
    thigh_vec = knee_rest - hip_rest
    shin_vec = ankle_rest - knee_rest
    start = Vector((0, hip_point.y, hip_point.z))
    end = Vector((0, goal.y, goal.z))
    solved, reached = goal_knee(start, start + bend_forward, end,
                               math.hypot(thigh_vec.y, thigh_vec.z),
                               math.hypot(shin_vec.y, shin_vec.z))
    solved.x = knee_rest.x
    reached.x = ankle_rest.x
    rig.foot_error = max(rig.foot_error, (goal-reached).length)
    for name, a, b, rest in ((hip, hip_point, solved, thigh_vec), (knee, solved, reached, shin_vec)):
        delta = b-a
        angle = math.atan2(rest.y*delta.z - rest.z*delta.y, rest.y*delta.y + rest.z*delta.z)
        rotation = Quaternion(X, angle) @ rig.rest[name].to_quaternion()
        rig.set_pose(name, pose_at(a, rotation))
    rotation = Quaternion(X, foot_pitch) @ rig.rest[foot].to_quaternion()
    rig.set_pose(foot, pose_at(reached, rotation))


def colossus(rig, stride, enraged_stride):
    core = rig.meshes["Torso | armored core"]
    rig.bone("Pelvis", (0, .06, 1.18), (0, .06, 1.57))
    rig.bone("Chest", (0, .06, 1.57), (0, .06, 2.20), "Pelvis")
    rig.part(core.name, "Chest")
    head = rig.meshes["Head | fractured mantle"]
    rig.part(head.name, rig.bone("Mantle", pivot(head), pivot(head) + .46*Z, "Chest"))
    legs, arms, tentacles = [], [], []
    if "Leg.L" in rig.meshes:
        hip_center_y = sum(rings(rig.meshes[f"Leg.{side}"], 6)[0].y for side in ("L","R")) / 2
    else:
        hip_center_y = 0
    for side in ("L", "R"):
        hip_name, knee_name, hip, knee, ankle = split_boss_leg(rig, side, hip_center_y)
        boot = rig.meshes[f"Foot.{side}"]
        thigh = rig.bone(f"Hip.{side}", hip, knee, "Pelvis")
        shin = rig.bone(f"Knee.{side}", knee, ankle, thigh)
        foot = rig.bone(f"Foot.{side}", ankle, ankle - .26 * Y, shin)
        rig.part(hip_name, thigh)
        rig.part(knee_name, shin)
        rig.part(boot.name, foot)
        rig.part(f"Knee | armor.{side}", shin)
        heel, toe = boss_sole(boot, ankle)
        legs.append(((thigh, shin, foot), ankle, heel, toe, 0 if side == "L" else .5))

        upper = rig.meshes[f"Upper arm.{side}"]
        lower = rig.meshes[f"Forearm.{side}"]
        wrist = rings(lower, 6)[-1]
        shoulder = rig.bone(f"Shoulder.{side}", pivot(upper), pivot(lower), "Chest")
        elbow = rig.bone(f"Elbow.{side}", pivot(lower), wrist, shoulder)
        rig.part(upper.name, shoulder)
        rig.part(lower.name, elbow)
        arms.append((shoulder, elbow, 1 if side == "L" else -1))

    for name, obj in rig.meshes.items():
        if "curl." not in name:
            continue
        path = rings(obj, 5)
        joints = [0, 2, 4, len(path) - 1]
        names = []
        for index, (a, b) in enumerate(zip(joints, joints[1:])):
            names.append(rig.bone(f"{name} {index+1}", path[a], path[b],
                                  names[-1] if names else "Chest"))
        rig.part(name, chain_weights(path, joints, names))
        tentacles.append(names)

    rig.finish_binding("Chest")

    def motion(phase, moving, enraged=False):
        beat = math.tau * phase
        if enraged:
            z = -.065 + .036 * math.cos(2*beat + .65)
        elif moving:
            z = -.060 + .020 * (1 - math.cos(2*beat))
        else:
            z = -.027 + .006 * math.sin(beat)
        root = rig.rest["Pelvis"].translation + z * Z
        rig.rotate("Pelvis", X, 0, root)
        # Load the torso over the planted foot shortly after heel contact.
        # The pelvis and the single-plane leg hinges retain their V1 solve.
        support_lean = -.061 * math.cos(beat - math.tau * .17) if moving else 0
        if enraged:
            forward_lean = .21 + .032 * math.sin(2*beat)
            turn = .10
        else:
            forward_lean = .058 + .008 * math.sin(2*beat) if moving else .042
            turn = .047 if moving else .015
        chest_turn = turn * math.sin(beat + .4)
        chest = rig.base("Chest")
        lean = Quaternion(Y, support_lean) @ Quaternion(X, forward_lean) @ Quaternion(Z, chest_turn)
        rig.set_pose("Chest", pose_at(chest.translation, lean @ chest.to_quaternion()))
        rig.rotate("Mantle", X, .029 * math.sin(beat - .6))
        gait_stride = enraged_stride if enraged else stride
        for bones, center, heel, toe, offset in legs:
            u = (phase + offset) % 1
            target, pitch = boss_foot_pose(center, heel, toe, gait_stride, u, moving, enraged)
            plant_boss_leg(rig, bones, target, pitch)
        for shoulder, elbow, side in arms:
            swing = .52 if enraged else (.24 if moving else .054)
            rig.rotate(shoulder, X, side * swing * math.cos(beat + .45))
            rig.rotate(elbow, X, (.25 if enraged else .055) + .075 * math.sin(beat * 2 + side))
        for i, chain in enumerate(tentacles):
            for j, name in enumerate(chain):
                strength = (.030 + .052*j) * (1.4 if enraged else (1 if moving else .75))
                angle = strength * math.sin(beat - .62*j + .81*i)
                axis = Z if j == 0 else X
                if j == 0 and name.startswith("Lower curl"):
                    base = rig.base(name)
                    rest = base.to_quaternion()
                    lift_axis = (rest @ Y).cross(Z).normalized()
                    rear_sweep = Quaternion(Z, .035 if ".R" in name else -.035)
                    rotation = rear_sweep @ Quaternion(lift_axis, angle + .14) @ rest
                    rig.set_pose(name, pose_at(base.translation, rotation))
                else:
                    rig.rotate(name, axis, angle)

    return motion


def triangle_count(meshes):
    for obj in meshes:
        obj.data.calc_loop_triangles()
    return sum(len(obj.data.loop_triangles) for obj in meshes)


def ease(phase, begin, end):
    u = min(1, max(0, (phase - begin) / (end - begin)))
    return u*u*(3-2*u)


def boss_death_pose(rig, phase):
    root = "Pelvis"
    step = ease(phase, .08, .35)
    fall = ease(phase, .33, .72)
    impact = math.sin(math.pi * ease(phase, .72, .89))
    reach = ease(phase, .07, .34) * (1 - .88 * ease(phase, .57, .94))
    brace = ease(phase, .02, .23) - ease(phase, .25, .44)
    transfer = ease(phase, .24, .40) - ease(phase, .47, .70)

    # Load the right foot, reach forward with the right arm, then load the
    # left heel as the step fails to catch the pelvis.
    rig.rotate_posed("Chest", Quaternion(Y, .14 * brace - .17 * transfer)
                     @ Quaternion(X, .18 * brace - .08 * fall + .06 * impact))
    rig.rotate_posed("Mantle", Quaternion(X, .16 * fall - .17 * impact))
    rig.rotate_posed("Shoulder.R", Quaternion(X, -1.43 * reach + .12 * impact))
    rig.rotate_posed("Elbow.R", Quaternion(X, -.39 * reach))
    rig.rotate_posed("Shoulder.L", Quaternion(Y, .43 * fall) @ Quaternion(X, .21 * brace))
    rig.rotate_posed("Elbow.L", Quaternion(X, -.25 * fall + .12 * impact))

    # Pull the hanging tentacles clear of the step, then fold the rest around
    # the sides so the back plate can take the impact.
    directions = {
        name: rig.world(name).to_quaternion() @ Y
        for name in rig.bones if "curl." in name
    }
    for name, direction in directions.items():
        hangs_low = name.startswith(("Lower curl", "Rear mantle curl"))
        tuck = ease(phase, .08 if hangs_low else .31, .40 if hangs_low else .66)
        folded = Vector((direction.x, -.62, max(.16, direction.z) if hangs_low else direction.z))
        start = rig.base(name).translation
        rig.aim(name, start, start + direction.lerp(folded.normalized(), tuck))

    center = rig.world(root).translation
    rotation = Quaternion(X, -.25 * step - 1.28 * fall + .043 * impact)
    travel = Y * (.19 * step + .47 * fall) - Z * (.079 * step + .77 * fall)
    rig.move_root(root, pose_at(center + travel, rotation) @ Matrix.Translation(-center))
    pelvis = rig.world(root) @ rig.inverse_rest[root]

    # World-space foot guides keep the support sole fixed until it releases.
    # The free goals follow the pelvis so the knees fold during the fall.
    for side, release, ankle_height, tuck_back in (
        ("L", ease(phase, .52, .73), .25, .18),
        ("R", ease(phase, .38, .63), .14, .22),
    ):
        foot = f"Foot.{side}"
        ankle = rig.bones[foot][0]
        heel, toe = boss_sole(rig.meshes[foot], ankle)
        planted = ankle.copy()
        pitch = 0
        if side == "L":
            pitch = -.32 * (ease(phase, .12, .29) - ease(phase, .35, .43))
            planted += .45 * step * Y + .19 * math.sin(math.pi * step) * Z
        planted += rock_foot(heel, toe, pitch)
        loose = pelvis @ (ankle + tuck_back * Y + ankle_height * Z)
        loose += Z * (.14 + .045 * impact)
        goal = planted.lerp(loose, release)
        foot_pitch = pitch * (1 - release) + (-.78 + .18 * impact) * release
        plant_boss_leg(rig, (f"Hip.{side}", f"Knee.{side}", foot),
                       goal, foot_pitch, rotation @ -Y)

    rig.land(root, .003, only_if_below=True)


def death_pose(rig, slug, idle, phase):
    idle(0, False)
    if slug == "abyssal-colossus":
        boss_death_pose(rig, phase)
        return
    if slug == "stoneclaw":
        root = "Shell"
        turn = ease(phase, .06, .62)
        shrink = 1 - .99 * ease(phase, .77, 1)
        for sign, side in ((-1, "L"), (1, "R")):
            rig.rotate(f"Claw.{side}", X, sign * .25 * math.sin(math.pi * turn))
        rotation = Quaternion(Y, math.pi * turn)
        travel = X * (.33 * turn)
        clearance = .004 + .095 * math.sin(math.pi * turn)
    else:
        root = "Swim root"
        drop = min(1, phase / .52)
        settle = ease(phase, .38, .70)
        roll = 1.42 * ease(phase, .08, .62) - .09 * math.sin(math.pi * settle)
        pitch = .19 * math.sin(math.pi * drop)
        rotation = Quaternion(Y, roll) @ Quaternion(X, pitch)
        travel = -Y * (.21 * ease(phase, 0, .62))
        clearance = -EEL_HOVER_METERS * drop**2 + .011 * math.sin(math.pi * settle)
        shrink = 1
    center = rig.world(root).translation
    transform = (
        pose_at(center + travel, rotation)
        @ Matrix.Diagonal((shrink, shrink, shrink, 1))
        @ Matrix.Translation(-center)
    )
    rig.move_root(root, transform)
    rig.land(root, clearance)


def build(source, target, slug):
    title, expected, move, frames, stride, axis = SPECS[slug]
    enraged_frames, enraged_stride = ENRAGED_GAITS[slug]
    bpy.ops.wm.open_mainfile(filepath=str(source))
    scene = bpy.context.scene
    collection = bpy.data.collections[f"{title} | Model"]
    rig = EnemyRig(collection, title.title(), stride, axis)
    make_motion = {"stoneclaw": stoneclaw, "razoreel": razoreel, "abyssal-colossus": colossus}[slug]
    animate = make_motion(rig, stride, enraged_stride)
    armature = rig.armature
    armature["enragedStrideMeters"] = enraged_stride
    if slug == "razoreel":
        armature["hoverMeters"] = EEL_HOVER_METERS
    walk, walk_slot = rig.bake(move, frames, lambda u: animate(u, True))
    rig.bake("Enraged", enraged_frames, lambda u: animate(u, True, enraged=True))
    rig.bake("Idle", 60, lambda u: animate(u, False))
    rig.bake("Death", DEATH_FRAMES[slug],
             lambda u: death_pose(rig, slug, animate, u),
             scale_bone="Shell" if slug == "stoneclaw" else None)
    assert rig.foot_error < .008, f"{slug}: unreachable foot by {rig.foot_error:.4f}m"
    assert triangle_count(rig.meshes.values()) == expected
    assert all(obj in collection.objects[:] for obj in scene.objects if obj.type == "MESH")
    assert len({slot.material for obj in rig.meshes.values() for slot in obj.material_slots}) == 1
    animation = armature.animation_data
    animation.action = None
    for bone in armature.pose.bones:
        bone.matrix_basis = Matrix.Identity(4)
    scene.render.fps = FPS
    scene.frame_start, scene.frame_end = 1, frames + 1
    if slug == "razoreel" and scene.camera:
        scene.camera.data.ortho_scale = 3.95
    scene.frame_set(1)

    # The GLB has one skinned draw call; the Blend keeps its editable parts.
    bpy.ops.object.select_all(action="DESELECT")
    duplicates = []
    for obj in rig.meshes.values():
        clone = obj.copy()
        clone.data = obj.data.copy()
        collection.objects.link(clone)
        clone.select_set(True)
        duplicates.append(clone)
    bpy.context.view_layer.objects.active = duplicates[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.join()
    export = bpy.context.view_layer.objects.active
    export.name = f"{title.title()} skin"
    assert triangle_count([export]) == expected
    armature.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(target / f"{slug}.glb"), export_format="GLB",
        use_selection=True, export_animations=True, export_animation_mode="ACTIONS",
        export_extras=True, export_frame_range=False, export_anim_slide_to_zero=True,
        export_optimize_animation_keep_anim_armature=False,
    )
    bpy.data.objects.remove(export, do_unlink=True)
    animation.action = walk
    animation.action_slot = walk_slot
    scene.frame_set(1)
    bpy.context.view_layer.objects.active = armature
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(target / f"{slug}.blend"), compress=True)
    print(json.dumps({"enemy": slug, "triangles": expected, "bones": len(rig.bones),
                      "clips": [move, "Enraged", "Idle", "Death"], "max_foot_error_m": round(rig.foot_error, 5)}))


def main():
    arguments = argparse.ArgumentParser(description=__doc__)
    arguments.add_argument("--output", type=Path, required=True)
    arguments.add_argument("--enemy", choices=SPECS)
    args = arguments.parse_args(sys.argv[sys.argv.index("--")+1:])
    assets = Path(__file__).resolve().parents[1] / "assets" / "enemies"
    for slug in [args.enemy] if args.enemy else SPECS:
        target = args.output.resolve() / slug
        target.mkdir(parents=True, exist_ok=True)
        build(assets / slug / f"{slug}.blend", target, slug)


if __name__ == "__main__":
    main()
