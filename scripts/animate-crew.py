"""Author the crew's idle actions and bake each character + rigid gear as one glTF clip.

blender -b --factory-startup --python-exit-code 1 -P scripts/animate-crew.py -- REST_DIR OUTPUT_DIR
"""
import sys
from math import cos, sin, tau
from pathlib import Path

import bpy
from mathutils import Euler, Matrix, Vector

SIDES = ((".L", 1), (".R", -1))


def axes(x, y):
    """Orient local X across the palm and Y toward the knuckles."""
    x = Vector(x).normalized()
    z = x.cross(Vector(y)).normalized()
    return Matrix((x, z.cross(x), z)).transposed()


def place(control, position, basis):
    world = basis.to_4x4()
    world.translation = Vector(position)
    # All IK controls are parented to the stationary Root.
    control.matrix_basis = control.bone.matrix_local.inverted() @ world


def gear(name, basis, contact, grip):
    obj = bpy.data.objects[name]
    obj.rotation_mode = 'QUATERNION'
    obj.rotation_quaternion = basis.to_quaternion()
    obj.location = Vector(contact) - basis @ Vector(grip)


def fingers(pb, side, sign, captain):
    # The barrel sits in cupped palms. The captain closes his fingers around
    # the hilt and the much thinner lantern ring.
    curl = (.45, .55, .38)
    if captain:
        curl = (1.08, 1.33, .90) if sign < 0 else (1.28, 1.46, .94)
    for finger in ("index", "middle", "ring", "pinky", "thumb"):
        for i, bend in enumerate(curl, 1):
            b = pb[f"{finger}.{i:02}{side}"]
            if finger == "thumb":
                b.rotation_quaternion = Euler((-.56, 0, sign * (.43 if captain else .13))).to_quaternion()
            else:
                b.rotation_quaternion = Euler((-bend, 0, 0)).to_quaternion()


def captain_pose(pb, t):
    # One slow lookout and two breaths. The ends of the beard lag the jaw.
    lift = sin(2*t - .5) - .18*cos(4*t)
    sway = sin(t)
    look = .23*sin(t - .6) + .055*sin(3*t + .2)
    pelvis(pb, (.039*sway, .016*cos(t), -.037 + .013*lift), .045*sway)
    rotate(pb, "Spine", .038 + .021*lift, -.045*sway, -.023*cos(t))
    rotate(pb, "Chest", -.044 - .033*lift, .032*cos(t), .028*sway)
    rotate(pb, "Neck", .059 + .045*cos(2*t), look*.32, .015*sway)
    rotate(pb, "Head", .055*sin(2*t-.9), look, .042*cos(t-.6))
    for side, sign in (*SIDES, (".C", 0)):
        rotate(pb, "Beard"+side, .056*sin(2*t-.9+sign), 0, .045*cos(t-.6))
        rotate(pb, "BeardTip"+side, .095*sin(2*t-1.6+sign), 0, .09*cos(t-1.1))

    # Saber, right hand. The knuckle bow passes in front of the fingers.
    blade = Vector((-.59 + .048*sway, -.51 + .04*cos(t), .66 + .105*sin(2*t-.84)))
    hand = axes(-blade, (-.1, -.8, -.58))
    wrist = Vector((-.59 + .032*sway, -.40 + .036*cos(t), 1.235 + .043*lift))
    place(pb["IK_Hand.R"], wrist, hand)
    sword = Matrix((-hand.col[0], -hand.col[2], -hand.col[1])).transposed()
    gear("Sabre", sword, wrist + hand @ Vector((0, .096, -.066)), (-.595, 0, .207))

    # Pendulum about the TOP of the handle, not the lantern's object origin.
    yaw = .24 + .1*cos(t)
    hand = Euler((.17 + .06*lift, 0, yaw)).to_matrix() @ axes((-1, 0, 0), (0, -1, 0))
    wrist = Vector((.582 + .041*sway, -.47 - .056*sin(t-.5), 1.45 + .066*sin(2*t-.23)))
    place(pb["IK_Hand.L"], wrist, hand)
    swing = Euler((.095*sin(2*t-1), .142*sin(2*t-.65), yaw)).to_matrix()
    gear("Lantern", swing, wrist + hand @ Vector((0, .09, -.045)), (-.01, -.009, .593))


def gunner_pose(pb, t):
    # A short heave on the second exhale, then settle the weight back down.
    heave = ((1 + cos(t-4.2))*.5)**8
    breath = sin(2*t+.4)
    roll = sin(t+.5)
    lift = .017*breath + .043*heave
    pelvis(pb, (.045*roll, .02*sin(t), -.105 + lift), -.085 + .055*roll)
    rotate(pb, "Spine", .095 - .047*heave, .035*roll, .055*roll)
    rotate(pb, "Chest", .078 - .033*breath, .084 + .04*roll, -.042*roll)
    rotate(pb, "Neck", -.115 + .06*cos(2*t-.3), -.06*roll, .025*sin(t))
    rotate(pb, "Head", -.09 + .09*heave, -.18*sin(t-.9), -.035*roll)

    # The asset is yawed by 0.145 rad in its own mesh. Use one barrel frame
    # for both wrists so they stay the same distance apart during the heave.
    barrel = Euler((0, .19 + .052*breath + .09*heave, .26 + .075*roll)).to_matrix()
    center = Vector((.018*roll, -.522 + .019*cos(2*t), 1.422 + 1.54*lift))
    gear("Cannon", barrel @ Matrix.Rotation(-.145, 3, 'Z'), center, (0, 0, .17))
    for side, sign in SIDES:
        wrist = center + barrel @ Vector((.314*sign, .137, -.139))
        hand = barrel @ axes((1, 0, 0), (0, -1, -.19))
        place(pb["IK_Hand"+side], wrist, hand)


def pelvis(pb, displacement, yaw):
    b = pb["Hips"]
    b.location = b.bone.matrix_local.to_3x3().inverted() @ Vector(displacement)
    rotate(pb, "Hips", 0, yaw, 0)


def rotate(pb, name, x, y, z):
    pb[name].rotation_quaternion = Euler((x, y, z)).to_quaternion()


def build(slug, source, out):
    bpy.ops.wm.open_mainfile(filepath=str(source / f"{slug}.blend"))
    scene = bpy.context.scene
    scene.name = "Idle"
    rig = bpy.context.object
    pb = rig.pose.bones
    captain = slug == "captain"
    items = [o for o in scene.objects if o.type == 'MESH' and o.parent is None]
    assert not bpy.data.actions, "Start with the unanimated rigs"
    frames = (8 if captain else 6) * scene.render.fps
    scene.frame_start, scene.frame_end = 0, frames
    for item in items:
        item["groundX"] = item.location.x
    for side, sign in SIDES:
        pb["IK_Hand"+side]["IK"] = 1.
        pole = pb["Pole_Elbow"+side]
        place(pole, (.92*sign, .32, 1.18 if captain else .86), pole.bone.matrix_local.to_3x3())
        fingers(pb, side, sign, captain)
    rig.update_tag()
    worst = 0.
    for frame in range(0, frames+1, 5):
        scene.frame_set(frame)
        t = tau * frame / frames
        (captain_pose if captain else gunner_pose)(pb, t)
        for b in pb:
            if b.name.startswith(("IK_Hand", "Hips")):
                b.keyframe_insert("location")
            if b.name.startswith(("Hips", "Spine", "Chest", "Neck", "Head", "Beard", "IK_Hand")):
                b.keyframe_insert("rotation_quaternion")
            if frame == 0:
                if b.name.startswith(("index", "middle", "ring", "pinky", "thumb")):
                    b.keyframe_insert("rotation_quaternion")
                if b.name.startswith("Pole_Elbow"):
                    b.keyframe_insert("location")
                if b.name.startswith("IK_Hand"):
                    b.keyframe_insert('["IK"]')
        for obj in items:
            obj.keyframe_insert("location")
            obj.keyframe_insert("rotation_quaternion")
    for frame in range(0, frames+1):
        scene.frame_set(frame)
        for side, _ in SIDES:
            worst = max(worst, (pb["Hand"+side].head - pb["IK_Hand"+side].head).length)
    print("Max wrist error", slug, worst)
    assert worst < .001
    scene.frame_set(0)
    for obj in [rig, *items]:
        obj.animation_data.action.name = "Idle" if obj == rig else "Idle_" + obj.name
    bpy.ops.export_scene.gltf(
        filepath=str(out / f"{slug}.glb"), export_format="GLB",
        export_animations=True, export_rest_position_armature=True, export_extras=True,
        export_def_bones=True, export_animation_mode="SCENE", export_anim_scene_split_object=False,
        export_frame_range=True, export_force_sampling=True, export_nla_strips_merged_animation_name="Idle")
    # The file includes the closing key. Skip the duplicate frame in Blender playback.
    scene.frame_end = frames-1
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(out / f"{slug}.blend"), compress=True)


if __name__ == "__main__":
    source, out = [Path(p).resolve() for p in sys.argv[sys.argv.index("--")+1:]]
    if source == out:
        raise ValueError("Use a separate output directory")
    out.mkdir(parents=True, exist_ok=True)
    for slug in ("captain", "gunner"):
        build(slug, source, out)
