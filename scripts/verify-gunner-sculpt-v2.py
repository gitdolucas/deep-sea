"""Check the standalone high-resolution T-pose after GLB round trip (Blender -b -P)."""

from pathlib import Path

import bpy
import numpy as np
from mathutils.bvhtree import BVHTree

root = Path(__file__).resolve().parents[1]
source = root / "assets/enemies/versions/v2/zombie-gunner/zombie-gunner.glb"
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(source))
bpy.context.view_layer.update()
meshes = [o for o in bpy.context.scene.objects if o.type == "MESH" and o.visible_get()]
body = [o for o in meshes if not o.get("detachable")]
cannon = [o for o in meshes if o.get("detachable")]
assert body and cannon, "Expected separate figure and cannon"
assert {(4096, 4096), (2048, 2048)} <= {tuple(i.size) for i in bpy.data.images}
trees = {}
positions = {}
for obj in meshes:
    mesh = obj.data
    points = [obj.matrix_world @ v.co for v in mesh.vertices]
    positions[obj] = np.array([v[:] for v in points])
    assert np.isfinite(positions[obj]).all(), obj.name
    assert mesh.uv_layers and mesh.materials, obj.name
    assert all(f.area > 1e-11 for f in mesh.polygons), obj.name
    trees[obj] = BVHTree.FromPolygons(points, [list(f.vertices) for f in mesh.polygons])

for parts in [body, cannon]:
    for obj in parts:
        assert any(trees[obj].overlap(trees[other]) for other in parts if other != obj), obj.name

figure = np.concatenate([positions[o] for o in body])
barrel = np.concatenate([positions[o] for o in cannon])
assert barrel[:, 2].max() < figure[:, 2].min(), "Prop overlaps the figure"
assert abs(figure[:, 2].min()) < 0.001
assert abs(figure[:, 2].max() - 2.18) < 0.002
assert abs(np.ptp(figure[:, 0]) - 2.18 * (1245 - 8) / (1035 - 8)) < 0.01
for sign in (-1, 1):
    half = figure[figure[:, 0] * sign > 0]
    assert abs(half[:, 2].min()) < 0.001, "Foot above ground"
    fingers = half[half[:, 0] * sign > 1.24]
    assert abs(fingers[:, 2].mean() - 1.81) < 0.03, "Check the hand plane"
for name, parts in [("Body", body), ("Cannon", cannon)]:
    print(name, len(parts), "meshes", sum(len(o.data.loop_triangles) for o in parts), "triangles")
print("Figure XYZ in metres", np.ptp(figure, axis=0))
