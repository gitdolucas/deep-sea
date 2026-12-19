"""Stoneclaw • 38 m span, 8k triangles, one palette, lateral gait, Three.js.
blender -b --factory-startup --python-exit-code 1 -P scripts/build-stoneclaw-v2.py
"""

import math
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / ".agents/skills/blender-lpm-skill/scripts"))
import lpm

OUT = ROOT / "assets/enemies/versions/v2/stoneclaw"
OUT.mkdir(parents=True, exist_ok=True)
lpm.reset()
bpy.context.preferences.filepaths.save_version = 0
sin, cos, tau = math.sin, math.cos, math.tau
V = Vector
palette = lpm.Palette(
    [
        ("deep", "#201626"),
        ("joint", "#441f32"),
        ("oxblood", "#782837"),
        ("rust", "#bf4031"),
        ("coral", "#ed6638"),
        ("rim", "#ffa259"),
        ("horn", "#ffe1a0"),
        ("black", "#100f1c", 0.1, 0.2),
        ("slate", "#293445"),
        ("basalt", "#455466"),
        ("granite", "#697988"),
        ("lichen", "#94a298"),
        ("calcite", "#d5c29a"),
        ("amber", "#ff6a14", 0, 0.4, 1.1),
        ("fire", "#ffcd48", 0, 0.35, 2.4),
        ("glint", "#fff4bc", 0, 0.2, 1.4),
    ]
)
verts, faces, colors, weights = [], [], [], {}
joints = {}
legs, claws = [], []


def bone(name, a, b, parent="Thorax"):
    joints[name] = (V(a), V(b), parent)
    return name


def rings(owner, rows, shades):
    """Closed loft. The final section may collapse to a single tip."""
    tip = rows.pop()[0] if len(rows[-1]) == 1 else None
    start = len(verts)
    size = len(rows[0])
    for row in rows:
        verts.extend(row)
    weights.setdefault(owner, []).extend(range(start, len(verts)))
    faces.append(tuple(range(start, start + size))[::-1])
    colors.append(shades[0])
    for k in range(len(rows) - 1):
        for i in range(size):
            a = start + size * k + i
            b = start + size * k + (i + 1) % size
            faces.append((a, b, b + size, a + size))
            colors.append(shades[min(k, len(shades) - 1)])
    if tip is not None:
        idx = len(verts)
        verts.append(tip)
        weights[owner].append(idx)
        for i in range(size):
            faces.append((idx - size + i, idx - size + (i + 1) % size, idx))
            colors.append(shades[-1])
        return
    faces.append(tuple(range(len(verts) - size, len(verts))))
    colors.append(shades[-1])


def tube(owner, points, radii, shades, sides=7, flatten=1):
    path = list(map(V, points))
    axis = (path[-1] - path[0]).normalized()
    up = V((0, 0, 1)) if abs(axis.z) < 0.92 else V((0, 1, 0))
    u = axis.cross(up).normalized()
    v = axis.cross(u)
    rows = []
    for p, r in zip(path, radii, strict=True):
        if r == 0:
            rows.append([p])
            continue
        rows.append(
            [
                p + r * (u * cos(tau * i / sides) + v * flatten * sin(tau * i / sides))
                for i in range(sides)
            ]
        )
    rings(owner, rows, shades)


def shell(owner, center, dims, shades, n=10, serration=0):
    rows = []
    for k, (z, r) in enumerate(
        [(-0.86, 0.47), (-0.36, 0.91), (0.04, 1), (0.62, 0.79), (0.96, 0.39)]
    ):
        row = []
        for i in range(n):
            phi = tau * i / n
            scale = r * (1 + serration * ((i % 2) - 0.4)) if k == 2 else r
            row.append(
                V(center)
                + V(
                    (
                        dims[0] * cos(phi) * scale,
                        dims[1] * sin(phi) * scale,
                        dims[2] * z,
                    )
                )
            )
        rows.append(row)
    rings(owner, rows, shades)


def spike(owner, start, end, r, shades):
    tube(
        owner,
        [start, V(start).lerp(V(end), 0.43), end],
        [r, 0.69 * r, 0.008],
        shades,
        5,
    )


body = bone("Thorax", (0, 0, 0.45), (0, -0.36, 0.45), None)
shell(body, (0, 0, 0.42), (0.64, 0.526, 0.295), [0, 2, 3, 4], 20)
shell(body, (0, 0.015, 0.565), (0.73, 0.565, 0.31), [2, 13, 8, 9], 24, 0.12)
# Overlapping mineral scutes, a central keystone and a luminous vent below the rim.
shell(body, (0, 0.055, 0.785), (0.325, 0.445, 0.184), [8, 9, 10, 11], 10)
for i in range(3):
    shell(
        body,
        (0, 0.26 - i * 0.18, 0.95 - abs(i - 1) * 0.033),
        (0.076, 0.095, 0.053),
        [9, 10, 12, 12],
        6,
    )
for sign in (-1, 1):
    side = "L" if sign < 0 else "R"

    def p(x, y, z):
        return V((sign * x, y, z))

    for i in range(3):
        y = -0.285 + i * 0.295
        x = 0.378 if i != 1 else 0.462
        shell(
            body,
            p(x, y, 0.731 - 0.045 * abs(i - 1)),
            (0.252, 0.218, 0.158),
            [8, 9, 10, 11],
            8,
            0.14,
        )
        spike(
            body,
            p(x + 0.04, y, 0.79),
            p(x + 0.184, y + 0.112, 1.045 - 0.056 * abs(i - 1)),
            0.088,
            [9, 12],
        )
        shell(
            body,
            p(x - 0.062, y - 0.09, 0.865 - 0.04 * abs(i - 1)),
            (0.052, 0.045, 0.038),
            [3, 13, 14, 14],
            5,
        )
    for i in range(5):
        y = -0.39 + 0.18 * i
        x = 0.68 - 0.13 * ((i - 2) / 2) ** 2
        spike(
            body, p(x - 0.08, y, 0.585), p(x + 0.145, y + 0.088, 0.707), 0.084, [8, 12]
        )
    # Eyes on armored peduncles, two mandibles and a fine feeler.
    tube(
        body,
        [p(0.196, -0.4, 0.486), p(0.24, -0.557, 0.602), p(0.263, -0.596, 0.666)],
        [0.09, 0.067, 0.055],
        [2, 5],
    )
    shell(body, p(0.263, -0.597, 0.667), (0.085, 0.078, 0.084), [0, 7, 7, 7], 8)
    shell(body, p(0.267, -0.654, 0.679), (0.061, 0.042, 0.041), [13, 14, 14, 15], 7)
    # A calcified brow frames the luminous lens from above.
    tube(
        body,
        [p(0.117, -0.519, 0.722), p(0.233, -0.585, 0.748), p(0.362, -0.55, 0.772)],
        [0.027, 0.046, 0.019],
        [9, 10],
        6,
        0.7,
    )
    tube(
        body,
        [p(0.06, -0.43, 0.46), p(0.128, -0.561, 0.409), p(0.069, -0.636, 0.355)],
        [0.08, 0.063, 0.014],
        [3, 6],
        6,
    )
    tube(
        body,
        [p(0.14, -0.48, 0.482), p(0.18, -0.698, 0.535), p(0.345, -0.98, 0.573)],
        [0.026, 0.016, 0.005],
        [4, 6],
        5,
    )
    # Four walking legs per side. The scythe-shaped tarsus ends at floor height.
    for i in range(4):
        a = p(0.41, -0.245 + 0.18 * i, 0.394)
        # A thorax-mounted coxa encloses the upper segment throughout its rotation.
        shell(
            body,
            p(0.542 - 0.028 * abs(i - 1.5), a.y, 0.377),
            (0.144, 0.117, 0.13),
            [1, 2, 2, 3],
            7,
        )
        b = p(
            [1.04, 1.186, 1.12, 0.877][i],
            [-0.44, 0.043, 0.529, 0.925][i],
            0.677 - 0.032 * i,
        )
        c = p([1.371, 1.48, 1.35, 0.97][i], [-0.59, 0.084, 0.752, 1.255][i], 0)
        upper = bone(f"Merus_{side}{i}", a, b)
        lower = bone(f"Tarsus_{side}{i}", b, c, upper)
        legs.append((upper, lower, sign, i))
        tube(
            upper,
            [a, a.lerp(b, 0.22), a.lerp(b, 0.36), a.lerp(b, 0.84), b],
            [0.087, 0.083, 0.118, 0.092, 0.072],
            [1, 2, 3, 4],
            7,
            0.82,
        )
        spike(
            upper, a.lerp(b, 0.75), a.lerp(b, 0.82) + p(0.04, 0.1, 0.155), 0.05, [3, 5]
        )
        shell(lower, b, (0.091, 0.083, 0.085), [1, 2, 4, 5], 6)
        tube(
            lower,
            [
                b,
                b.lerp(c, 0.15),
                b.lerp(c, 0.43) + p(0.055, 0, 0),
                b.lerp(c, 0.59) + p(0.067, 0, 0),
                b.lerp(c, 0.82) + p(0.06, 0, 0),
                c,
            ],
            [0.056, 0.089, 0.073, 0.045, 0.039, 0],
            [1, 3, 5, 2, 7],
            7,
            0.84,
        )
    # Calcareous nodules grow in small clusters along the leading edges.
    for i in range(3):
        x = 0.385 if i != 1 else 0.472
        y = -0.285 + i * 0.295
        for j in range(3):
            r = 0.026 + 0.014 * (j == 1)
            shell(
                body,
                p(
                    x + 0.061 * j,
                    y - 0.147 + 0.016 * j,
                    0.822 - 0.046 * abs(i - 1) - j * 0.008,
                ),
                (r, r, r * 0.8),
                [9, 10, 12, 12],
                5,
            )
    # Two opposed, toothed fingers. The movable finger pivots at the palm.
    shell(body, p(0.492, -0.353, 0.374), (0.186, 0.171, 0.168), [1, 2, 3, 4], 8)
    elbow = p(0.94, -0.5, 0.39)
    wrist = p(0.91, -0.854, 0.488)
    arm = bone("Cheliped_" + side, p(0.38, -0.253, 0.348), elbow)
    palm = bone("Propodus_" + side, wrist, p(0.75, -1.22, 0.54), arm)
    jaw = bone("Dactyl_" + side, p(0.758, -1.014, 0.525), p(0.54, -1.34, 0.57), palm)
    claws.append((arm, palm, jaw, sign))
    tube(
        arm,
        [
            p(0.38, -0.253, 0.348),
            p(0.641, -0.395, 0.315),
            elbow,
            p(1, -0.648, 0.405),
            wrist,
        ],
        [0.112, 0.131, 0.153, 0.14, 0.122],
        [1, 2, 3, 4],
        8,
    )
    shell(palm, p(0.91, -0.937, 0.505), (0.282, 0.314, 0.232), [2, 3, 4, 5], 12, 0.09)
    for i in range(5):
        shell(
            palm,
            p(0.923 + 0.11 * cos(i * 1.25), -0.96 + 0.139 * sin(i * 1.25), 0.704),
            (0.033, 0.035, 0.027),
            [3, 4, 5, 6],
            5,
        )
    for i in range(3):
        spike(
            palm,
            p(1.093, -0.766 - 0.142 * i, 0.564),
            p(1.236, -0.734 - 0.138 * i, 0.677),
            0.074,
            [3, 6],
        )
    tube(
        palm,
        [
            p(0.973, -1.056, 0.48),
            p(0.981, -1.247, 0.488),
            p(0.878, -1.409, 0.502),
            p(0.77, -1.488, 0.54),
            p(0.696, -1.578, 0.587),
        ],
        [0.167, 0.133, 0.084, 0.051, 0.007],
        [3, 4, 2, 6],
        8,
    )
    tube(
        jaw,
        [
            p(0.815, -0.967, 0.535),
            p(0.685, -1.095, 0.57),
            p(0.564, -1.195, 0.594),
            p(0.51, -1.32, 0.6),
            p(0.508, -1.513, 0.588),
        ],
        [0.129, 0.118, 0.088, 0.054, 0.007],
        [4, 3, 2, 6],
        8,
    )
    for i in range(3):
        spike(
            palm,
            p(0.896 - 0.056 * i, -1.235 - 0.074 * i, 0.514),
            p(0.798 - 0.056 * i, -1.22 - 0.074 * i, 0.532),
            0.038,
            [5, 6],
        )
        spike(
            jaw,
            p(0.64 - 0.038 * i, -1.176 - 0.061 * i, 0.581),
            p(0.709 - 0.038 * i, -1.243 - 0.061 * i, 0.556),
            0.035,
            [5, 6],
        )

# One indexed mesh with one rigid influence per vertex.
scale = 38 / (max(v.x for v in verts) - min(v.x for v in verts))
mesh = bpy.data.meshes.new("Stoneclaw")
mesh.from_pydata([v * scale for v in verts], [], faces)
obj = bpy.data.objects.new("Stoneclaw", mesh)
bpy.context.collection.objects.link(obj)
attr = mesh.attributes.new("lpm_color", "INT", "FACE")
attr.data.foreach_set("value", colors)
for name, ids in weights.items():
    obj.vertex_groups.new(name=name).add(ids, 1, "REPLACE")
obj = lpm.finish(
    "Stoneclaw",
    [obj],
    palette,
    budget=8000,
    ground=False,
    center=False,
    merge_distance=0,
)
assert lpm.tri_count(obj) <= 8000


# Project each facet into a mottled palette cell. Bake mineral pores and
# weathering into the GLB once, leaving the runtime with one standard material.
def mineral_atlas(mesh):
    size = 256
    rng = np.random.default_rng(71)
    y, x = np.indices((size, size))

    def noise(n):
        grid = rng.random((n + 1, n + 1))
        u, v = x * n / size, y * n / size
        i, j = u.astype(int), v.astype(int)
        row0 = grid[j, i] * (1 - u + i) + grid[j, i + 1] * (u - i)
        row1 = grid[j + 1, i] * (1 - u + i) + grid[j + 1, i + 1] * (u - i)
        return row0 * (1 - v + j) + row1 * (v - j)

    grain = rng.random((size, size))
    cloud = noise(21) * 0.35 + noise(61) * 0.34 + grain * 0.31
    vein = np.abs(noise(6) - 0.5 + 0.11 * (cloud - 0.5))
    atlas = np.ones((2 * size, 8 * size, 4), np.float32)
    for k, (_, color, *_) in enumerate(palette.entries):
        values = np.array([int(color[i : i + 2], 16) / 255 for i in (1, 3, 5)])
        tone = 1 + (cloud - 0.5) * (1.22 if 8 <= k <= 12 else 0.89)
        if 8 <= k <= 12:
            tone *= 0.46 + 0.54 * np.clip(vein * 32, 0, 1)
        if 2 <= k <= 5:
            tone *= np.where((grain > 0.91) & (cloud > 0.51), 0.5, 1.0)
        if k >= 13:
            tone = np.ones_like(tone)
        row, col = 1 - k // 8, k % 8
        tile = atlas[row * size : (row + 1) * size, col * size : (col + 1) * size, :3]
        tile[:] = np.clip(tone[:, :, None] * values, 0, 1)
    image = bpy.data.images.new("Weathered", 8 * size, 2 * size, alpha=False)
    image.pixels.foreach_set(atlas.ravel())
    image.pack()
    material = mesh.materials[0]
    for node in material.node_tree.nodes:
        if node.type == "TEX_IMAGE" and node.image.name == material["lpm_base_image"]:
            node.image = image
            node.interpolation = "Linear"
    material["lpm_base_image"] = image.name
    uv = mesh.uv_layers.active.data
    for face in mesh.polygons:
        axes = sorted(range(3), key=lambda i: abs(face.normal[i]))[:2]
        for li in face.loop_indices:
            v = mesh.vertices[mesh.loops[li].vertex_index].co
            uv[li].uv.x += v[axes[0]] / 360
            uv[li].uv.y += v[axes[1]] / 90


mineral_atlas(obj.data)

# Author the walk in place. The renderer supplies root motion in metres of surface.
rig = bpy.data.objects.new("StoneclawRig", bpy.data.armatures.new("Carapace"))
bpy.context.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
rig.select_set(True)
bpy.ops.object.mode_set(mode="EDIT")
for name, (a, b, parent) in joints.items():
    bone = rig.data.edit_bones.new(name)
    bone.head, bone.tail = a * scale, b * scale
    if parent:
        bone.parent = rig.data.edit_bones[parent]
bpy.ops.object.mode_set(mode="OBJECT")
obj.modifiers.new("Rig", "ARMATURE").object = rig
obj.parent = rig
scene = bpy.context.scene
scene.render.fps = 24
scene.frame_start, scene.frame_end = 1, 25
stride = 0.51
rig["strideMeters"] = stride * scale
# Bind-space foot tips in glTF axes. Runtime legs use only joint rotations.
for _, lower, _, _ in legs:
    toe = joints[lower][1] * scale
    rig[lower] = [toe.x, toe.z, -toe.y]
parent_space = {name: b.matrix_local.copy() for name, b in rig.data.bones.items()}


def turn(pivot, axis, angle):
    center = Matrix.Translation(pivot)
    return center @ Matrix.Rotation(angle, 4, axis) @ center.inverted()


def aim(start, end, new_start, new_end):
    rot = (end - start).rotation_difference(new_end - new_start)
    return (
        Matrix.Translation(new_start)
        @ rot.to_matrix().to_4x4()
        @ Matrix.Translation(-start)
    )


for frame in range(25):
    t = frame / 24
    angle = tau * t
    pose = {
        body: Matrix.Translation(
            V((0.012 * cos(angle), 0.012 * sin(angle), 0.023 * sin(2 * angle)))
        )
        @ turn(joints[body][0], "Y", 0.044 * sin(angle))
    }
    for upper, lower, sign, index in legs:
        a, b, _ = joints[upper]
        _, toe, _ = joints[lower]
        phase = (t + 0.5 * ((index + (sign > 0)) % 2) + index * 0.037) % 1
        # Stance covers 60% of the cycle. Match ground velocity at both ends.
        swing = max(0, (phase - 0.6) / 0.4)
        travel = stride * (0.3 - phase + swing * swing * (3 - 2 * swing))
        target = toe + V((travel, 0, 0.122 * sin(math.pi * swing) ** 2))
        hip = pose[body] @ a
        line = target - hip
        L = line.length
        axis = line.normalized()
        pole = V((0, 0, 1))
        bend = (pole - axis * pole.dot(axis)).normalized()
        along = ((b - a).length_squared - (toe - b).length_squared + L * L) / (2 * L)
        height = math.sqrt((b - a).length_squared - along**2)
        knee = hip + axis * along + bend * height
        pose[upper] = aim(a, b, hip, knee)
        pose[lower] = aim(b, toe, knee, target)
        assert (pose[lower] @ toe - target).length < 1e-5
    for arm, palm, jaw, sign in claws:
        wave = sin(angle + 0.9 * sign)
        pose[arm] = pose[body] @ turn(joints[arm][0], "X", 0.075 * wave)
        pose[palm] = pose[arm] @ turn(joints[palm][0], "Z", sign * 0.07 * wave)
        pose[jaw] = pose[palm] @ turn(joints[jaw][0], "Z", sign * (-0.21 + 0.19 * wave))
    for name, transform in pose.items():
        parent = joints[name][2]
        local = pose[parent].inverted() @ transform if parent else transform
        local.translation *= scale
        rest = parent_space[name]
        pb = rig.pose.bones[name]
        pb.matrix_basis = rest.inverted() @ local @ rest
        for channel in ("location", "rotation_quaternion"):
            pb.keyframe_insert(data_path=channel, frame=frame + 1)
rig.animation_data.action.name = "Walk"
scene.frame_set(1)
rig.show_in_front = True
rig.data.display_type = "STICK"
# Compact game export. Keep the editable skeleton and material in the Blend.
bpy.ops.object.select_all(action="DESELECT")
obj.select_set(True)
rig.select_set(True)
bpy.ops.export_scene.gltf(
    filepath=str(OUT / "stoneclaw.glb"),
    export_format="GLB",
    use_selection=True,
    export_animation_mode="ACTIONS",
    export_extras=True,
    export_frame_range=True,
    export_anim_slide_to_zero=True,
)
bpy.ops.wm.save_as_mainfile(filepath=str(OUT / "stoneclaw.blend"), compress=True)
print("Walk", obj.dimensions[:], len(joints), "joints", rig["strideMeters"], "m/cycle")
