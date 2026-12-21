"""Exercise the saved Blender controllers and the exported crew skins in isolation."""
from pathlib import Path
import sys

import bpy
import numpy as np
from mathutils import Vector


def positions(body):
    deps = bpy.context.evaluated_depsgraph_get()
    evaluated = body.evaluated_get(deps)
    coords = np.empty(len(body.data.vertices)*3, dtype=np.float32)
    evaluated.data.vertices.foreach_get("co", coords)
    return coords.reshape(-1, 3)


def inspect(slug, src, editable):
    title = slug.title()
    if editable:
        bpy.ops.wm.open_mainfile(filepath=str(src/(slug+".blend")))
    else:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=str(src/(slug+".glb")))
    bpy.context.view_layer.update()
    rig, = [o for o in bpy.context.scene.objects if o.type == "ARMATURE"]
    body = bpy.data.objects[title]
    assert body.find_armature() == rig
    assert not bpy.data.actions
    assert body.data.uv_layers.active
    props = [bpy.data.objects[n] for n in (("Sabre", "Lantern") if slug == "captain" else ("Cannon",))]
    assert all(not o.vertex_groups and not o.parent and not o.find_armature() for o in props)
    fixed = [o.matrix_world.copy() for o in props]
    pb = rig.pose.bones
    assert sum(b.bone.use_deform for b in pb) == (61 if slug == "captain" else 55)
    for v in body.data.vertices:
        assert 1 <= len(v.groups) <= 4 and abs(sum(g.weight for g in v.groups)-1) < .0001
    orig = np.empty(len(body.data.vertices)*3, dtype=np.float32)
    body.data.vertices.foreach_get("co", orig)
    rest = positions(body)
    deviation = np.abs(rest - orig.reshape(-1,3)).max()
    print("REST", title, editable, len(pb), len(rest), deviation)
    assert deviation < .0005
    # Lowering either arm must move the entire cuff, including its underside.
    for v in body.data.vertices:
        if abs(v.co.x) > .85 and v.co.z > 1.25:
            side = ".L" if v.co.x > 0 else ".R"
            groups = [body.vertex_groups[g.group].name for g in v.groups]
            assert all(name.endswith(side) and not name.startswith("Clavicle") for name in groups), groups
    if editable:
        for suffix in (".L", ".R"):
            for part in ("Hand", "Foot"):
                ctrl = pb["IK_"+part+suffix]
                ctrl["IK"] = 1.
                rig.update_tag()
                bpy.context.view_layer.update()
                assert np.abs(positions(body)-rest).max() < .0005
                old = ctrl.matrix.copy()
                target = old.copy()
                dx = -.22 if suffix == ".L" else .22
                target.translation += Vector((dx,-.24,-.17) if part=="Hand" else (0,-.17,.16))
                ctrl.matrix = target
                bpy.context.view_layer.update()
                distance = (pb[part+suffix].head-target.translation).length
                print("IK", part, suffix, distance)
                assert distance < .002
                moved = np.linalg.norm(positions(body)-rest, axis=1)
                assert np.isfinite(moved).all() and np.count_nonzero(moved > .07) > 150
                ctrl.matrix = old
                bpy.context.view_layer.update()
        assert all(len(b.constraints) == 0 for b in pb if b.name.startswith("IK_"))
    else:
        for bone in ("UpperArm.L", "Forearm.R", "Hand.L", "Head", "Chest", "Shin.R", "Foot.L", "Thigh.L", "index.01.L"):
            part = pb[bone]
            part.rotation_mode = "XYZ"
            part.rotation_euler.x = .65
            bpy.context.view_layer.update()
            change = np.linalg.norm(positions(body)-rest, axis=1)
            print("FK", bone, change.max())
            assert np.isfinite(change).all() and change.max() > .008
            part.rotation_euler.x = 0
            bpy.context.view_layer.update()
    assert all(o.matrix_world == old for o, old in zip(props, fixed))
    print("PASS", slug, editable)


if __name__ == "__main__":
    directory = Path(sys.argv[-1]).resolve()
    for slug in ["captain", "gunner"]:
        for editable in [True, False]:
            inspect(slug, directory, editable)
