"""Inspect the authored poses with Blender and the three standalone GLB exports."""
from pathlib import Path
import json
import bpy
from mathutils import Vector

root = Path("assets/enemies/versions/v2/harpooner").resolve()
bpy.ops.wm.open_mainfile(filepath=str(root/"harpooner.blend"))
rig = bpy.data.objects["Harpooner"]
scene = bpy.context.scene
clips = {"Ability","Attack","Death","Enraged","Float","Hit","Idle","Spawn","Stun","Unarmed","Walk"}
assert {a.name for a in bpy.data.actions} == clips
bones = rig.pose.bones
for action in bpy.data.actions:
    rig.animation_data.action = action
    count = int(action.frame_range[1])
    scene.frame_set(0)
    first = [bone.head.copy() for bone in bones]
    grip = 0
    drift = 0
    for frame in range(count+1):
        scene.frame_set(frame)
        shaft = bones["Spear"]
        axis = (shaft.tail-shaft.head).normalized()
        for side, sign in [(".L",1),(".R",-1)]:
            if action.name in ("Walk","Idle","Enraged","Ability","Attack") and (action.name!="Attack" or frame<30):
                target = shaft.head + axis*(sign*.137)
                grip = max(grip,(bones["Hand"+side].tail-target).length)
            if action.name in ("Walk","Enraged","Unarmed"):
                phase = (frame/count + (0 if sign>0 else .5)) % 1
                if phase <= .5:
                    foot = bones["Foot"+side]
                    contact = foot.bone.head_local + Vector((0,(phase-.25)*rig["strideMeters"],0))
                    drift = max(drift, (foot.head-contact).length)
    if action.name in ("Idle","Walk","Enraged","Float","Stun","Unarmed"):
        assert max((b.head-f).length for b,f in zip(bones,first)) < .0001
    assert grip < .055 and drift < .001, (action.name,grip,drift)
    print(action.name,"grip/stance (mm)",round(grip*1000,1),round(drift*1000,1))
    if action.name=="Attack":
        assert (shaft.head.y < -3)
for lod,limit in enumerate([9000,4500,1600]):
    data = (root/f"harpooner-{lod}.glb").read_bytes()
    doc = json.loads(data[20:20+int.from_bytes(data[12:16],"little")])
    assert {a["name"] for a in doc["animations"]} == clips
    assert len(doc["skins"][0]["joints"]) >= 50
    assert {"Arpoeiro","DoubleBarb","Shaft"} <= {node.get("name") for node in doc["nodes"]}
    body = next(m for m in doc["materials"] if "normalTexture" in m)
    assert {"baseColorTexture","metallicRoughnessTexture"} <= body["pbrMetallicRoughness"].keys()
    tris = sum(doc["accessors"][p["indices"]]["count"]//3 for m in doc["meshes"] for p in m["primitives"])
    print("LOD",lod,tris,"triangles")
    assert 0 < tris <= limit
