"""Corsário V2. Run Blender 5.3 -b --factory-startup --python-exit-code 1 -P scripts/build-corsair-v2.py.

One textured skin per LOD. Dimensions in metres, -Y forward, rotated to +Z by glTF.
The rest pose is for authoring. Idle carries the asymmetric crouch of the concept.
"""

import runpy
import sys
from math import cos, pi, sin, tau
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Matrix
from mathutils import Quaternion as Q
from mathutils import Vector as V

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / ".agents/skills/blender-lpm-skill/scripts"))
import lpm

motion = runpy.run_path(str(ROOT / "scripts/rig-enemy-models.py"))
OUT = ROOT / "assets/enemies/versions/v2/skeleton-corsair"
OUT.mkdir(parents=True, exist_ok=True)
X, Y, Z = (V(axis) for axis in ((1, 0, 0), (0, 1, 0), (0, 0, 1)))
STRIDE = 0.64
# Base colour (sRGB), roughness, metallic. Each swatch is a textured UV island.
SURFACES = {
    "skin": ("94ad80", 0.63, 0),
    "moss": ("51694f", 0.72, 0),
    "ivory": ("dbce9a", 0.57, 0),
    "void": ("211622", 0.85, 0),
    "red": ("bb3532", 0.76, 0),
    "fold": ("7c2029", 0.8, 0),
    "flax": ("d7bc8c", 0.91, 0),
    "hem": ("9a754e", 0.83, 0),
    "navy": ("313751", 0.88, 0),
    "slate": ("505572", 0.82, 0),
    "leather": ("593329", 0.58, 0),
    "boot": ("2d2127", 0.56, 0),
    "wood": ("855132", 0.68, 0),
    "gold": ("edac4a", 0.34, 0.77),
    "bronze": ("ab682c", 0.48, 0.65),
    "steel": ("93a1b6", 0.4, 0.7),
    "edge": ("edf4f1", 0.24, 0.65),
    "eye": ("46ffed", 0.25, 0),
    "hair": ("302024", 0.62, 0),
    "locks": ("58352a", 0.61, 0),
}


def material(lod):
    """Shared weathering, fabric weave, salt, wood grain and pitted metal."""
    size = (128, 64, 32)[lod]
    rng = np.random.default_rng(174)
    v, u = np.mgrid[0:size, 0:size] / size
    maps = np.ones((4, 4 * size, 5 * size, 4), np.float32)

    def noise(n):
        # Smoothly interpolated fields, with independent octaves per swatch.
        a = rng.normal(size=(n + 1, n + 1))
        i, j = (u * n).astype(int), (v * n).astype(int)
        x, y = u * n - i, v * n - j
        return (1 - y) * ((1 - x) * a[j, i] + x * a[j, i + 1]) + y * (
            (1 - x) * a[j + 1, i] + x * a[j + 1, i + 1]
        )

    for k, (key, (hexcolor, rough, metal)) in enumerate(SURFACES.items()):
        row, col = divmod(k, 5)
        color, orm, normal, glow = maps[:, row * size : (row + 1) * size, col * size : (col + 1) * size, :3]
        coarse, mid, fine = noise(5), noise(16), noise(62)
        grain = 0.075 * coarse + 0.055 * mid + 0.045 * fine
        pits = np.clip((-mid - 0.65 * fine - 1.1) * 1.6, 0, 1)
        if key in ("wood", "hair", "locks"):
            grain += 0.17 * np.sin(108 * u + coarse + mid * 0.3) + 0.09 * np.sin(243 * u + coarse * 2)
        if key in ("flax", "hem", "navy", "slate", "red", "fold"):
            grain += 0.04 * (np.sin(245 * v) + np.sin(226 * u)) + 0.08 * np.sin(28 * v + coarse)
        if key in ("eye", "void", "edge"):
            grain *= 0.12
            pits *= 0
        color[:] = np.array(list(bytes.fromhex(hexcolor))) / 255 * (1 + grain[:, :, None])
        color[:] *= 1 - pits[:, :, None] * 0.36
        if key in ("steel", "bronze", "gold", "skin", "flax"):
            color[:] += pits[:, :, None] * [0.24, 0.052, 0.012]
        orm[:, :, 0] = np.clip(0.96 + grain * 0.23 - 0.22 * pits, 0.35, 1)
        orm[:, :, 1] = np.clip(rough + grain * 0.5 + 0.26 * pits, 0.1, 1)
        orm[:, :, 2] = metal * (1 - pits)
        dy, dx = np.gradient(grain - 0.18 * pits)
        normal[:, :, 0], normal[:, :, 1], normal[:, :, 2] = 0.5 - dx * 0.48, 0.5 - dy * 0.48, 1
        glow[:] = [0.14, 1, 0.93] if key == "eye" else 0
    mat = bpy.data.materials.new("Corsário • naufrágio")
    mat.use_nodes = True
    mat.use_backface_culling = True
    nodes = mat.node_tree.nodes
    link = mat.node_tree.links.new
    bsdf = nodes.get("Principled BSDF")

    def connect(a, out, b, inp):
        link(a.outputs[out], b.inputs[inp])

    for i, name in enumerate(("BaseColor", "ORM", "Normal", "Emission")):
        im = bpy.data.images.new(name, width=5 * size, height=4 * size, alpha=False)
        im.colorspace_settings.name = "Non-Color" if i in (1, 2) else "sRGB"
        im.pixels.foreach_set(np.clip(maps[i], 0, 1).ravel())
        im.pack()
        texture = nodes.new("ShaderNodeTexImage")
        texture.image = im
        texture.location = (-840, 480 - i * 340)
        if i == 0:
            connect(texture, 0, bsdf, "Base Color")
        if i == 1:
            separate = nodes.new("ShaderNodeSeparateColor")
            separate.location = (-505, 20)
            connect(texture, 0, separate, 0)
            connect(separate, 1, bsdf, "Roughness")
            connect(separate, 2, bsdf, "Metallic")
            group = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
            group.interface.new_socket(name="Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
            ao = nodes.new("ShaderNodeGroup")
            ao.node_tree = group
            ao.location = (-270, -550)
            connect(separate, 0, ao, "Occlusion")
        if i == 2:
            normal_map = nodes.new("ShaderNodeNormalMap")
            normal_map.location = (-485, -200)
            connect(texture, 0, normal_map, "Color")
            connect(normal_map, 0, bsdf, "Normal")
        if i == 3:
            connect(texture, 0, bsdf, "Emission Color")
            bsdf.inputs["Emission Strength"].default_value = 2.4
    return mat


class Skin:
    """Loft closed sections, keeping longitudinal UV seams and joint assignments."""

    def __init__(self, lod):
        self.lod = lod
        self.verts, self.faces, self.uv, self.weights, self.smooth = [], [], [], [], []
        self.high = lod == 0
        self.detail = lod < 2

    def sides(self, n):
        return (max(4, round(n * 0.94)), max(3, round(n * 0.59)), max(3, round(n * 0.32)))[self.lod]

    def loft(self, bone, color, rings, smooth=True, trim=None):
        n = len(rings[0])
        m = len(rings)
        off = len(self.verts)
        for ring in rings:
            for point in ring:
                self.verts.append(tuple(point))
                self.weights.append(bone(V(point)) if callable(bone) else {bone: 1.0})

        def face(ids, uv, key, soft):
            row, col = divmod(list(SURFACES).index(key), 5)
            self.faces.append([off + j for j in ids])
            self.uv.append([((col + 0.065 + 0.87 * u) / 5, (row + 0.065 + 0.87 * v) / 4) for u, v in uv])
            self.smooth.append(soft)

        for i in range(m - 1):
            for j in range(n):
                a, b = i * n + j, i * n + (j + 1) % n
                face(
                    [a, b, b + n, a + n],
                    [
                        (j / n, i / (m - 1)),
                        ((j + 1) / n, i / (m - 1)),
                        ((j + 1) / n, (i + 1) / (m - 1)),
                        (j / n, (i + 1) / (m - 1)),
                    ],
                    trim(i, j) if trim else color,
                    smooth,
                )
        circle = [(0.5 + 0.5 * cos(tau * j / n), 0.5 + 0.5 * sin(tau * j / n)) for j in range(n)]
        face(list(reversed(range(n))), circle[::-1], color, False)
        face(list(range(n * (m - 1), n * m)), circle, color, False)

    def body(self, b, c, levels, n=12, **kw):
        if not self.detail and len(levels) >= 4 and c not in ("skin", "red", "boot"):
            levels = [levels[0], levels[len(levels) // 2], levels[-1]]
        n = self.sides(n)
        self.loft(
            b,
            c,
            [
                [(x + rx * sin(t), y + ry * cos(t), z) for t in (tau * j / n for j in range(n))]
                for x, y, z, rx, ry in levels
            ],
            **kw,
        )

    def tube(self, b, c, path, radii, n=7, **kw):
        if not self.detail and len(path) == 4:
            path, radii = [path[0], path[1], path[-1]], [radii[0], radii[1], radii[-1]]
        n = self.sides(n)
        path = list(map(V, path))
        rings = []
        right = None
        for i, (p, r) in enumerate(zip(path, radii, strict=True)):
            axis = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
            if right is None:
                right = X if abs(axis.x) < 0.89 else Y
            up = axis.cross(right).normalized()
            right = up.cross(axis)
            rings.append([p + r * (right * cos(tau * j / n) + up * sin(tau * j / n)) for j in range(n)])
        self.loft(b, c, rings, **kw)

    def bead(self, b, c, pos, s, n=8):
        x, y, z = pos
        a, d, h = s
        profile = (
            [(-1, 0.42), (0, 1), (1, 0.42)]
            if not self.high
            else [(-1, 0.38), (-0.26, 1), (0.53, 0.89), (1, 0.36)]
        )
        self.body(b, c, [(x, y, z + h * t, a * r, d * r) for t, r in profile], n)

    def ribbon(self, b, c, path, widths, across=Z, depth=0.006):
        points = list(map(V, path))
        rings = []
        for i, (p, w) in enumerate(zip(points, widths, strict=True)):
            axis = (points[min(i + 1, len(points) - 1)] - points[max(0, i - 1)]).normalized()
            d = axis.cross(across).normalized() * depth
            a = d.cross(axis).normalized() * w
            rings.append([p + a, p + d, p - a, p - d])
        self.loft(b, c, rings, False)

    def mesh(self, collection, mat):
        me = bpy.data.meshes.new("Corsair LOD " + str(self.lod))
        me.from_pydata(self.verts, [], self.faces)
        me.materials.append(mat)
        uv = me.uv_layers.new()
        for poly, coords, soft in zip(me.polygons, self.uv, self.smooth, strict=True):
            poly.use_smooth = soft
            for i, co in zip(poly.loop_indices, coords):
                uv.data[i].uv = co
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        bm.to_mesh(me)
        bm.free()
        me.update()
        obj = bpy.data.objects.new(me.name, me)
        collection.objects.link(obj)
        return obj


def skull(s):
    h = "Head"
    # Broad temples, hollow cheeks, a forward lower jaw and chipped grin.
    s.body(
        h,
        "skin",
        [
            (0, -0.160, 1.467, 0.068, 0.067),
            (0, -0.156, 1.522, 0.086, 0.087),
            (0, -0.144, 1.575, 0.117, 0.111),
            (0, -0.136, 1.644, 0.123, 0.132),
            (0, -0.132, 1.701, 0.102, 0.098),
            (0, -0.132, 1.740, 0.049, 0.053),
        ],
        16,
    )
    s.body(
        h,
        "skin",
        [
            (0, -0.195, 1.427, 0.036, 0.047),
            (0, -0.195, 1.445, 0.068, 0.069),
            (0, -0.185, 1.48, 0.083, 0.08),
            (0, -0.167, 1.51, 0.082, 0.073),
        ],
        12,
    )
    s.bead(h, "void", (0, -0.224, 1.494), (0.087, 0.048, 0.049), 12)
    s.bead(h, "ivory", (0, -0.232, 1.535), (0.073, 0.044, 0.024), 10)
    for side in (-1, 1):

        def pos(x, y, z, side=side):
            return (side * x, -y, z)

        s.tube(
            h,
            "void",
            [pos(0.008, 0.252, 1.579), pos(0.053, 0.246, 1.588), pos(0.097, 0.216, 1.602)],
            [0.014, 0.043, 0.013],
            10,
        )
        s.bead(h, "eye", pos(0.052, 0.286, 1.585), (0.018, 0.008, 0.014), 9)
        s.tube(
            h,
            "skin",
            [pos(0.004, 0.272, 1.597), pos(0.049, 0.264, 1.62), pos(0.104, 0.209, 1.634)],
            [0.014, 0.026, 0.014],
            8,
        )
        s.tube(
            h,
            "skin",
            [pos(0.058, 0.246, 1.54), pos(0.093, 0.224, 1.554), pos(0.111, 0.183, 1.559)],
            [0.012, 0.026, 0.019],
        )
        if s.detail:
            s.tube(h, "void", [pos(0.009, 0.28, 1.54), pos(0.009, 0.268, 1.568)], [0.012, 0.003], 5)
            s.tube(
                h,
                "moss",
                [pos(0.081, 0.227, 1.526), pos(0.078, 0.222, 1.487), pos(0.05, 0.243, 1.45)],
                [0.015, 0.009, 0.012],
                6,
            )
            for i in range(4):
                x = 0.009 + 0.018 * i
                y = 0.272 - 0.027 * (i / 3) ** 2
                z = 1.502 + 0.012 * (i / 3) ** 2
                s.tube(
                    h,
                    "ivory",
                    [pos(x, y, z - 0.006 * (i % 2)), pos(x, y - 0.004, z + 0.022)],
                    [0.008, 0.011],
                    5,
                    smooth=False,
                )
                if s.high:
                    s.tube(
                        h,
                        "ivory",
                        [pos(x, y - 0.007, z - 0.033), pos(x, y, z - 0.012 + 0.005 * sin(i))],
                        [0.010, 0.006],
                        5,
                        smooth=False,
                    )
        else:
            s.tube(h, "ivory", [pos(0, 0.272, 1.514), pos(0.064, 0.247, 1.523)], [0.012, 0.008], 4)
            s.tube(h, "ivory", [pos(0.002, 0.273, 1.48), pos(0.064, 0.246, 1.492)], [0.011, 0.009], 4)
        # Strands sweep backwards behind the ears. Leave the eyes clear.
        for i in range((6, 3, 2)[s.lod]):
            a = i / (6 if s.high else 3 if s.detail else 1) * 1.27
            x = 0.126 * cos(a)
            y = 0.202 - 0.17 * sin(a)
            s.tube(
                h,
                "hair" if i % 2 == 0 else "locks",
                [
                    pos(0.81 * x, y, 1.655),
                    pos(x, y - 0.006, 1.578),
                    pos(1.07 * x, y - 0.046, 1.472),
                    pos(x + 0.023 * sin(i), y - 0.105, 1.354 + 0.056 * cos(4 * i)),
                ],
                [0.027, 0.035, 0.027, 0.002],
                6,
            )
        if s.detail:
            s.bead(h, "skin", pos(0.124, 0.162, 1.54), (0.022, 0.026, 0.042))
            ring = [
                pos(0.135 + 0.029 * cos(tau * i / 12), 0.187, 1.493 + 0.041 * sin(tau * i / 12))
                for i in range(13)
            ]
            s.tube(h, "gold", ring, [0.0055] * 13, 5)
    if s.detail:
        s.body(
            h,
            "hair",
            [
                (0, 0.015, 1.381, 0.068, 0.017),
                (0, -0.005, 1.481, 0.115, 0.064),
                (0, -0.047, 1.613, 0.124, 0.086),
                (0, -0.081, 1.668, 0.104, 0.095),
            ],
            10,
        )
    if s.high:
        for j in range(5):
            x = (j - 2) * 0.039
            s.tube(
                h,
                "locks" if j % 2 else "hair",
                [
                    (x, -0.003, 1.619),
                    (x * 1.15, 0.047, 1.502),
                    (x * 1.27 - 0.044, 0.103, 1.367 + 0.023 * sin(j * 4)),
                ],
                [0.026, 0.026, 0.002],
                5,
            )
        for side in (-1, 1):
            s.tube(
                h,
                "moss",
                [(0.096 * side, -0.216, 1.535), (0.082 * side, -0.241, 1.491), (0.061 * side, -0.243, 1.461)],
                [0.012, 0.013, 0.009],
            )
            s.tube(
                h,
                "ivory",
                [(0.08 * side, -0.226, 1.541), (0.095 * side, -0.246, 1.552), (0.096 * side, -0.223, 1.565)],
                [0.008, 0.012, 0.006],
            )
    s.body(
        h,
        "red",
        [
            (0, -0.131, 1.628, 0.128, 0.146),
            (0, -0.13, 1.644, 0.149, 0.153),
            (0, -0.124, 1.682, 0.147, 0.15),
            (-0.008, -0.123, 1.732, 0.119, 0.119),
            (-0.02, -0.106, 1.754, 0.065, 0.068),
        ],
        18,
    )
    if s.detail:
        for i in range(2 if s.high else 1):
            z = 1.64 + i * 0.023
            s.tube(
                h,
                "fold" if i != 1 else "red",
                [
                    (0.149 * sin(t), -0.128 + 0.151 * cos(t), z + 0.012 * sin(t + i))
                    for t in (tau * j / 18 for j in range(19))
                ],
                [0.007] * 19,
                4,
            )
    s.bead(h, "fold", (-0.116, -0.03, 1.658), (0.054, 0.057, 0.046))
    for i in range((4, 2, 1)[s.lod]):
        x = -0.09 + 0.023 * i
        s.tube(
            h,
            "locks" if i % 2 else "hair",
            [
                (x, -0.037, 1.68),
                (x - 0.035, 0.058, 1.77),
                (x - 0.115, 0.139, 1.777 + i * 0.012),
                (x - 0.212, 0.215, 1.657 + 0.033 * i),
            ],
            [0.028, 0.032, 0.023, 0.002],
            6,
        )
    if s.high:
        for j in range(2):
            s.ribbon(
                "Tie" + str(j),
                "fold",
                [
                    (-0.285, 0.069, 1.716 - j * 0.14),
                    (-0.378, 0.12, 1.653 - j * 0.14),
                    (-0.443, 0.172, 1.639 - j * 0.18),
                ],
                [0.012, 0.017, 0.002],
            )
    for j in range(2):
        s.ribbon(
            "Tie" + str(j),
            "red",
            [
                (-0.116, -0.03, 1.658),
                (-0.205, 0.028, 1.67 - j * 0.061),
                (-0.29, 0.07, 1.72 - j * 0.14),
                (-0.406, 0.124, 1.68 - j * 0.137),
                (-0.504 + j * 0.047, 0.184, 1.72 - j * 0.22),
            ],
            [0.019, 0.037, 0.029, 0.022, 0.002],
        )


def costume(s):
    b = "Chest"
    p = "Pelvis"
    s.body(p, "navy", [(0, 0, 0.797, 0.126, 0.092), (0, 0, 0.877, 0.175, 0.124), (0, 0, 0.983, 0.14, 0.104)])
    s.body(
        b,
        "boot",
        [
            (0, 0, 0.923, 0.129, 0.098),
            (0, 0, 1.125, 0.131, 0.092),
            (0, -0.026, 1.246, 0.182, 0.122),
            (0, -0.046, 1.349, 0.208, 0.109),
            (0, -0.052, 1.391, 0.07, 0.07),
        ],
    )
    s.tube(b, "moss", [(0, -0.058, 1.327), (0, -0.087, 1.411), (0, -0.135, 1.516)], [0.083, 0.062, 0.07], 10)
    for side in (-1, 1):
        # Open shirt with a shadowed rib cage between the lapels.
        if s.detail:
            for j in range(4 if s.high else 2):
                z = 1.27 - 0.046 * j
                s.tube(
                    b,
                    "hem",
                    [
                        (side * 0.011, -0.145 + j * 0.014, z),
                        (side * 0.067, -0.145 + j * 0.014, z + 0.009),
                        (side * 0.12, -0.103 + j * 0.01, z - 0.013),
                    ],
                    [0.009, 0.014, 0.009],
                    6,
                )
        s.ribbon(
            b,
            "flax",
            [
                (side * 0.06, -0.072, 0.974),
                (side * 0.094, -0.093, 1.149),
                (side * 0.134, -0.126, 1.28),
                (side * 0.146, -0.059, 1.355),
                (side * 0.138, 0.031, 1.366),
                (side * 0.101, 0.08, 1.154),
                (side * 0.072, 0.068, 0.969),
            ],
            [0.083, 0.078, 0.077, 0.093, 0.079, 0.074, 0.073],
            X,
            0.041,
        )
        if s.detail:
            s.ribbon(
                b,
                "flax",
                [(side * 0.073, -0.047, 1.404), (side * 0.13, -0.152, 1.337), (side * 0.047, -0.163, 1.215)],
                [0.031, 0.056, 0.004],
                X,
                0.014,
            )
            for i in range(3):
                s.ribbon(
                    p,
                    "hem",
                    [
                        (side * 0.127, 0.03 + i * 0.027, 0.999),
                        (side * 0.175, 0.03 + i * 0.027, 0.902),
                        (side * (0.195 + i * 0.013), 0.066 + i * 0.021, 0.848 - i * 0.043),
                    ],
                    [0.045, 0.041, 0.002],
                    Y,
                )
    if s.detail:
        s.ribbon(
            b,
            "hem",
            [(0, 0.057, 0.946), (0, 0.083, 1.14), (0, 0.065, 1.31), (0, 0.03, 1.377)],
            [0.115, 0.142, 0.169, 0.075],
            X,
            0.035,
        )
    s.ribbon(
        b,
        "leather",
        [
            (-0.173, -0.012, 1.378),
            (-0.139, -0.155, 1.301),
            (-0.086, -0.178, 1.241),
            (0.105, -0.126, 1.036),
            (0.133, -0.024, 1.012),
            (0.103, 0.12, 1.068),
            (-0.111, 0.11, 1.317),
            (-0.173, -0.012, 1.378),
        ],
        [0.038] * 8,
        X,
        0.015,
    )
    s.bead(b, "bronze", (-0.081, -0.189, 1.245), (0.062, 0.025, 0.061), 12)
    if s.detail:
        spiral = []
        for i in range(19):
            a = 1.8 * tau * i / 18
            r = 0.004 + 0.045 * i / 18
            spiral.append((-0.081 + r * cos(a), -0.216, 1.245 + r * sin(a)))
        s.tube(b, "gold", spiral, [0.006 + i * 0.00023 for i in range(19)], 4)
    s.body(
        p,
        "red",
        [
            (0, 0, 0.923, 0.181, 0.136),
            (0, 0, 0.961, 0.182, 0.139),
            (0, 0, 0.998, 0.158, 0.13),
            (0, 0, 1.023, 0.154, 0.118),
        ],
        16,
    )
    if s.high:
        for side in (-1, 1):
            s.ribbon(
                p,
                "red",
                [
                    (0.04 * side, -0.142, 0.97),
                    (0.18 * side, -0.034, 0.937),
                    (0.21 * side, 0.074, 0.882),
                    (0.294 * side, 0.21, 0.84),
                ],
                [0.022, 0.042, 0.038, 0.002],
            )
    if s.detail:
        for i in range(2 if s.high else 1):
            z = 0.942 + 0.038 * i
            s.tube(
                p,
                "fold",
                [
                    (0.18 * sin(t), 0.137 * cos(t), z + 0.022 * sin(t + i))
                    for t in (j * tau / 18 for j in range(19))
                ],
                [0.011] * 19,
                5,
            )
    s.bead(p, "red", (0.048, -0.139, 0.962), (0.053, 0.047, 0.054))
    for j in range(2):
        s.ribbon(
            "Sash",
            "red" if j else "fold",
            [
                (0.05, -0.141, 0.962),
                (0.052 - j * 0.06, -0.182, 0.839),
                (0.029 - j * 0.087, -0.197, 0.71),
                (0.065 - j * 0.163, -0.215, 0.553 + j * 0.071),
                (0.026 - j * 0.128, -0.236, 0.463 + j * 0.094),
            ],
            [0.032, 0.056, 0.044, 0.035, 0.002],
            X,
            0.012,
        )


def cutlass(s, wrist):
    b = "Grip.R"
    w = V(wrist)
    axis = V((0.83, -0.28, -0.56)).normalized()
    s.tube(b, "boot", [w - 0.131 * axis, w + 0.093 * axis], [0.022, 0.018], 10)
    s.bead(b, "gold", w - 0.131 * axis, (0.032, 0.032, 0.032))
    g = w + 0.094 * axis
    s.tube(b, "gold", [g - 0.012 * axis, g + 0.013 * axis], [0.096, 0.078], 12)
    if s.detail:
        s.tube(
            b,
            "bronze",
            [
                w - 0.125 * axis,
                w + V((-0.117, -0.05, -0.026)),
                w + V((-0.059, -0.075, -0.09)),
                g + V((-0.044, -0.018, -0.073)),
            ],
            [0.013, 0.012, 0.01, 0.017],
            7,
        )
    # Diamond cross-section, swept tip and a separate honed edge on both sides.
    rings = []
    count = (14, 9, 4)[s.lod]
    for i in range(count + 1):
        t = i / count
        center = g + V((0.537 * t, -0.165 * t, -0.464 * t + 0.153 * t * t + 0.057 * t**5))
        across = V((0.464 - 0.306 * t - 0.285 * t**4, 0, 0.636)).normalized()
        width = 0.037 * (1 + 0.24 * t) * max(0.036, 1 - t**6)
        thick = V((0.29, 1, 0)) * 0.012 * (1 - 0.88 * t)
        rings.append(
            [
                center + width * across,
                center + thick,
                center - 0.62 * width * across + 0.54 * thick,
                center - width * across,
                center - 0.62 * width * across - 0.54 * thick,
                center - thick,
            ]
        )
    s.loft(b, "steel", rings, False, lambda i, j: "edge" if j in (2, 3) else "steel")


def limbs(s, rig):
    for side, key in [(-1, "R"), (1, "L")]:
        hip = V((side * 0.088, 0, 0.883))
        knee = V((side * 0.153, -0.092, 0.473))
        end = V((side * 0.217, 0.013, 0.095 if side < 0 else 0))
        thigh = rig.bone("Thigh." + key, hip, knee, "Pelvis")
        shin = rig.bone("Shin." + key, knee, end, thigh)
        s.tube(
            thigh,
            "navy",
            [hip + Z * 0.044, hip.lerp(knee, 0.36), hip.lerp(knee, 0.83), knee],
            [0.102, 0.114, 0.106, 0.076],
            12,
        )
        if s.detail:
            for j in range(2 if s.high else 1):
                t = 0.29 + 0.215 * j
                s.tube(
                    thigh,
                    "slate",
                    [hip.lerp(knee, t), hip.lerp(knee, t + 0.055), hip.lerp(knee, t + 0.12)],
                    [0.102, 0.117, 0.095],
                    9,
                )
        # Split, uneven trouser hem, with the knee exposed underneath.
        for j in range((8, 4, 2)[s.lod]):
            a = tau * j / (9 if s.high else 6 if s.detail else 3)
            radial = V((cos(a), sin(a), 0))
            s.ribbon(
                thigh,
                "navy" if j % 3 else "slate",
                [
                    knee + Z * 0.109 + radial * 0.094,
                    knee + radial * 0.102,
                    knee + radial * 0.118 - Z * (0.039 + 0.085 * (0.5 + 0.5 * cos(2.9 * j))),
                ],
                [0.053, 0.049, 0.002],
                radial.cross(Z),
            )
        s.tube(shin, "skin", [knee + Z * 0.035, knee, knee.lerp(end, 0.38)], [0.058, 0.068, 0.042], 9)
        if side == 1:
            socket = knee.lerp(end, 0.308)
            # The point of the peg is the last joint's tail, not an ankle.
            s.tube(
                shin,
                "wood",
                [socket, knee.lerp(end, 0.51), end + Z * 0.018, end],
                [0.054, 0.041, 0.026, 0.005],
                10,
            )
            for t, rad in [(0.265, 0.069), (0.333, 0.062), (0.412, 0.054)]:
                if s.detail or t == 0.333:
                    s.tube(
                        shin,
                        "bronze" if t != 0.333 else "gold",
                        [knee.lerp(end, t), knee.lerp(end, t + 0.049)],
                        [rad, rad - 0.003],
                        10,
                        smooth=False,
                    )
            if s.high:
                for j in range(4):
                    a = tau * j / 4
                    s.bead(
                        shin,
                        "gold",
                        socket + V((0.066 * cos(a), 0.066 * sin(a), 0.012)),
                        (0.009, 0.009, 0.009),
                        5,
                    )
        else:
            foot = rig.bone("Boot.R", end, end - Y * 0.19, shin)
            s.tube(
                shin,
                "boot",
                [knee.lerp(end, 0.28), knee.lerp(end, 0.45), knee.lerp(end, 0.91), end],
                [0.081, 0.089, 0.062, 0.081],
                10,
            )
            for t in [0.28, 0.4, 0.72, 0.89] if s.detail else [0.28]:
                s.tube(
                    shin,
                    "leather",
                    [knee.lerp(end, t), knee.lerp(end, t + 0.074)],
                    [0.101 - 0.022 * t, 0.104 - 0.022 * t],
                    10,
                )
            x = end.x
            s.body(
                foot,
                "boot",
                [
                    (x, -0.058, 0, 0.093, 0.164),
                    (x, -0.06, 0.036, 0.096, 0.166),
                    (x, -0.062, 0.081, 0.093, 0.161),
                    (x, -0.042, 0.10, 0.08, 0.136),
                    (x, 0.008, 0.139, 0.066, 0.07),
                ],
                12,
                trim=lambda i, j: "leather" if i == 1 else "boot",
            )
            if s.detail:
                s.tube(
                    foot,
                    "bronze",
                    [(x - 0.071, -0.063, 0.08), (x, -0.089, 0.121), (x + 0.071, -0.063, 0.08)],
                    [0.012, 0.012, 0.012],
                )
        shoulder = V((side * 0.198, -0.047, 1.328))
        elbow = V((side * 0.363, -0.066, 1.055))
        wrist = V((side * 0.354, -0.295, 0.817))
        upper = rig.bone("Arm." + key, shoulder, elbow, "Chest")
        fore = rig.bone("Forearm." + key, elbow, wrist, upper)
        hand = rig.bone("Grip." + key, wrist, wrist - Z * 0.1, fore)
        s.tube(upper, "skin", [shoulder, shoulder.lerp(elbow, 0.57), elbow], [0.062, 0.058, 0.04], 9)
        s.tube(
            upper,
            "flax",
            [
                shoulder.lerp(elbow, -0.13),
                shoulder.lerp(elbow, 0.15),
                shoulder.lerp(elbow, 0.33),
                shoulder.lerp(elbow, 0.56),
            ],
            [0.068, 0.102, 0.098, 0.085],
            12,
        )
        for j in range((7, 4, 2)[s.lod]):
            a = tau * j / (8 if s.high else 5 if s.detail else 3)
            radial = V((cos(a), sin(a), side * 0.55 * cos(a))).normalized()
            s.ribbon(
                upper,
                "hem" if j % 4 == 0 else "flax",
                [
                    shoulder.lerp(elbow, 0.32) + radial * 0.086,
                    shoulder.lerp(elbow, 0.54) + radial * 0.088,
                    shoulder.lerp(elbow, 0.73 + 0.186 * sin(j * 4)) + radial * 0.10,
                ],
                [0.042, 0.041, 0.002],
                radial.cross(elbow - shoulder),
            )
        s.tube(
            fore,
            "skin",
            [elbow + Z * 0.027, elbow, elbow.lerp(wrist, 0.28), elbow.lerp(wrist, 0.77), wrist],
            [0.031, 0.043, 0.054, 0.03, 0.034],
            10,
        )
        if s.detail:
            s.tube(
                fore,
                "ivory",
                [
                    elbow + X * side * 0.028,
                    elbow.lerp(wrist, 0.33) + X * side * 0.047,
                    wrist + X * side * 0.022,
                ],
                [0.013, 0.012, 0.008],
                6,
            )
            s.tube(fore, "leather", [elbow.lerp(wrist, 0.78), elbow.lerp(wrist, 0.89)], [0.038, 0.039], 9)
        if side < 0:
            s.bead(hand, "skin", wrist, (0.059, 0.051, 0.058))
            cutlass(s, wrist)
        else:
            s.bead(hand, "skin", wrist + V((0, -0.032, -0.019)), (0.059, 0.066, 0.032))
        if not s.detail and side > 0:
            s.tube(
                hand,
                "skin",
                [wrist, wrist + V((0, -0.082, -0.043)), wrist + V((0, -0.096, -0.122))],
                [0.048, 0.047, 0.032],
                8,
            )
        if s.detail:
            for j in range(4):
                x = (j - 1.5) * 0.026
                if side < 0:
                    a = wrist + V((x, -0.036, -x * 0.5))
                    path = [a + Z * 0.034, a - Y * 0.016, a - Z * 0.033 + Y * 0.021]
                else:
                    a = wrist + V((x, -0.072, -0.017))
                    path = [
                        a,
                        a + V((x * 0.4, -0.046, -0.035)),
                        a + V((x * 0.5, -0.038, -0.099 + 0.014 * abs(j - 1))),
                    ]
                s.tube(hand, "skin", path, [0.017, 0.014, 0.009], 6)
            s.tube(
                hand,
                "skin",
                [
                    wrist + V((-0.035, -0.012, 0.008)),
                    wrist + V((-0.07, -0.047, -0.003)),
                    wrist + V((-0.065, -0.067, -0.043)),
                ],
                [0.02, 0.018, 0.011],
                6,
            )


def animate(rig):
    def pose(t, walk=False, duck=0, hit=0, rush=0, draw=0, tap=0):
        beat = t * tau
        bob = sin(beat * 2) * 0.024 if walk else 0.01 * sin(beat)
        root = V(
            (
                -0.03 + 0.025 * sin(beat),
                0.041,
                0.638 + bob + 0.075 * walk - 0.105 * duck - 0.065 * draw + 0.073 * hit,
            )
        )
        rig.rotate("Pelvis", Z, 0.035 * sin(beat), root)
        lean = 0.55 + 0.12 * duck + 0.15 * rush - 0.31 * hit + 0.04 * sin(beat)
        tilt = 0.4 + 0.05 * sin(beat + 0.5) - 0.15 * hit
        rig.rotate("Chest", X, lean)
        rig.rotate_posed("Chest", Q(Y, tilt))
        rig.rotate("Head", X, -lean + 0.05 + 0.055 * cos(beat))
        rig.rotate_posed("Head", Q(Y, -tilt * 0.8))
        rig.rotate_posed("Head", Q(Z, 0.095 + 0.065 * sin(beat)))
        for j in range(2):
            rig.rotate("Tie" + str(j), Y, 0.105 * sin(beat + j) + 0.18 * rush)
        rig.rotate("Sash", X, 0.15 * sin(beat) + 0.25 * rush)
        for key, side in [("R", -1), ("L", 1)]:
            leg = ["Thigh." + key, "Shin." + key]
            if key == "R":
                leg.append("Boot.R")
                goal = V((-0.381, 0.168, 0.095))
            else:
                goal = V((0.463, -0.21, 0.0))
            if walk:
                # Longer push on the boot, short support on the peg.
                center = V((side * 0.22, 0.035, goal.z))
                phase = t if side < 0 else (t + 0.42) % 1
                goal = goal.lerp(
                    motion["foot_target"](center, -Y, STRIDE, phase, 0.62 if side < 0 else 0.46, 0.136), walk
                )
            elif side > 0:
                goal += Z * tap
            # A pole outside each hip keeps the knees apart in a deep crouch.
            hip = rig.base(leg[0]).translation
            pole = hip + V((side * (0.92 - 0.69 * walk), -1, 0.15))
            a, b, _ = rig.bones[leg[0]]
            _, c, _ = rig.bones[leg[1]]
            knee, end = motion["goal_knee"](hip, pole, goal, (b - a).length, (c - b).length)
            rig.foot_error = max(rig.foot_error, (goal - end).length)
            rig.aim(leg[0], hip, knee)
            rig.aim(leg[1], knee, end)
            if side < 0:
                rig.set_pose(
                    "Boot.R",
                    motion["pose_at"](end, Q(Z, -0.26 + 0.20 * walk) @ rig.rest["Boot.R"].to_quaternion()),
                )
            upper, fore, hand = "Arm." + key, "Forearm." + key, "Grip." + key
            shoulder = rig.base(upper).translation
            if side < 0:
                target = V((-0.44, -0.545 + 0.075 * draw, 0.396 + bob + 0.136 * draw + 0.115 * hit))
                if walk:
                    target += V((0.026 * sin(beat), 0.107 * cos(beat), 0.073 + 0.049 * sin(beat))) * walk
                hint = shoulder + V((-0.305, 0.035, -0.195))
                rot = Q(Y, -0.19 * draw + 0.014 * rush - 0.14 * hit)
            else:
                target = (knee + V((0, -0.016, 0.123))).lerp(
                    V((0.379, -0.354 - 0.183 * cos(beat), 0.767 + 0.078 * sin(beat))), walk
                )
                hint = shoulder + V((0.344, 0.048, -0.118))
                rot = Q(X, 0.55 * walk)
            a, b, _ = rig.bones[upper]
            _, c, _ = rig.bones[fore]
            elbow, grip = motion["goal_knee"](shoulder, hint, target, (b - a).length, (c - b).length)
            rig.aim(upper, shoulder, elbow)
            rig.aim(fore, elbow, grip)
            rig.set_pose(hand, motion["pose_at"](grip, rot @ rig.rest[hand].to_quaternion()))

    def death(t):
        fall = sin(0.5 * pi * min(1, t / 0.82)) ** 2
        pose(0, duck=sin(t * pi), hit=sin(min(1, t * 2) * pi))
        # The peg buckles first. Uncurl the spine and bring the sword arm out
        # as the back settles, so neither the blade nor the elbow props it up.
        settle = sin(0.5 * pi * min(1, max(0, (t - 0.14) / 0.86))) ** 2
        rig.rotate_posed("Chest", Q(X, -0.5 * fall) @ Q(Y, -0.36 * fall))
        rig.rotate_posed("Head", Q(X, 0.48 * fall) @ Q(Y, 0.16 * fall))
        for side, key in [(-1, "R"), (1, "L")]:
            # Interpolate targets, never bone lengths. The separated palm and
            # boot orientations keep the blade and the sole out of the deck.
            for upper, lower, dest, pole in [
                ("Arm.", "Forearm.", V((side * 0.64, 0.10, 0.505)), V((side, -0.05, -0.1))),
                (
                    "Thigh.",
                    "Shin.",
                    V((side * 0.39, 0.095, -0.707 if side < 0 else -0.787)),
                    V((side, -0.3, -0.2)),
                ),
            ]:
                root = rig.world(upper + key).translation
                a, b, _ = rig.bones[upper + key]
                _, c, _ = rig.bones[lower + key]
                current = rig.world(lower + key)
                hint = current.translation.lerp(root + pole, settle)
                end = current @ rig.inverse_rest[lower + key] @ c
                mid, target = motion["goal_knee"](
                    root, hint, end.lerp(root + dest, settle), (b - a).length, (c - b).length
                )
                rig.aim(upper + key, root, mid)
                rig.aim(lower + key, mid, target)
                if upper == "Arm.":
                    name = "Grip." + key
                    orientation = (
                        Q(Y, 1.13 * settle) @ Q(Z, 0.29 * settle) if side < 0 else Q(X, -0.61 * settle)
                    )
                elif side < 0:
                    name = "Boot.R"
                    orientation = Q(Z, -0.26 - 0.84 * settle)
                else:
                    continue
                rig.set_pose(name, motion["pose_at"](target, orientation @ rig.rest[name].to_quaternion()))
        rig.rotate_posed("Sash", Q(X, -0.34 * settle))
        pivot = rig.world("Pelvis").translation
        lean = Q(Z, -0.61 * fall) @ Q(X, -1.56 * fall) @ Q(Y, 0.39 * sin(pi * fall))
        rig.move_root(
            "Pelvis",
            Matrix.Translation(pivot + X * 0.045 * fall - Y * 0.052 * fall)
            @ lean.to_matrix().to_4x4()
            @ Matrix.Translation(-pivot),
        )
        rig.land("Pelvis", 0)

    def dash(t):
        draw = sin(pi * 0.5 * min(1, 3 * t)) ** 2
        release = min(1, max(0, (t - 1 / 3) * 8))
        speed = release * min(1, (1 - t) * 9)
        pose(max(0, (t - 1 / 3) * 3) % 1, walk=speed, draw=draw * (1 - release), rush=speed)

    rig.bake("Spawn", 32, lambda t: pose(t, duck=(1 - t) ** 2))
    rig.bake("Walk", 22, lambda t: pose(t, walk=True))
    rig.bake("Hit", 12, lambda t: pose(0, hit=sin(pi * t) ** 2))
    rig.bake("Ability", 36, dash)
    rig.bake("Death", 32, death)
    return rig.bake("Idle", 54, lambda t: pose(t, tap=0.044 * max(0, sin(tau * t)) ** 4))


def build(lod):
    lpm.reset()
    collection = bpy.data.collections["COL_LowPoly"]
    rig = motion["EnemyRig"](collection, "Corsário V2", STRIDE, "forward")
    rig.bone("Pelvis", (0, 0, 0.883), (0, 0, 0.996))
    rig.bone("Chest", (0, 0, 0.996), (0, -0.057, 1.387), "Pelvis")
    rig.bone("Head", (0, -0.123, 1.475), (0, -0.131, 1.74), "Chest")
    for i in range(2):
        rig.bone("Tie" + str(i), (-0.116, -0.03, 1.658), (-0.42, 0.14, 1.691 - i * 0.18), "Head")
    rig.bone("Sash", (0.05, -0.141, 0.962), (0.03, -0.197, 0.616), "Pelvis")
    skin = Skin(lod)
    for fn in (skull, costume):
        fn(skin)

    limbs(skin, rig)
    obj = skin.mesh(collection, material(lod))
    rig.meshes[obj.name] = obj
    rig.part(obj.name, skin.weights)
    rig.finish_binding("Pelvis")
    idle, slot = animate(rig)
    tris = lpm.tri_count(obj)
    print("LOD", lod, tris, "tris", len(rig.bones), "bones", rig.foot_error, "m")
    assert tris <= (8000, 4000, 1500)[lod]
    assert rig.foot_error < 0.0001
    scene = bpy.context.scene
    scene.render.fps = 24
    scene.frame_start, scene.frame_end = 1, 55
    scene.frame_set(1)
    arm = rig.armature
    arm.animation_data.action = None
    for bone in arm.pose.bones:
        bone.matrix_basis = Matrix.Identity(4)
    target = OUT / ("skeleton-corsair" + ("" if lod == 0 else "-lod" + str(lod)))
    bpy.ops.export_scene.gltf(
        filepath=str(target) + ".glb",
        export_format="GLB",
        export_animation_mode="ACTIONS",
        export_extras=True,
        export_frame_range=False,
        export_anim_slide_to_zero=True,
        export_optimize_animation_keep_anim_armature=False,
    )
    if lod == 0:
        # Keep a useful opening view for artists inspecting the source.
        for area in bpy.context.screen.areas:
            if area.type == "VIEW_3D":
                view = area.spaces.active
                view.region_3d.view_location = (0, -0.13, 0.71)
                view.region_3d.view_rotation = Q(X, 1.44)
                view.region_3d.view_distance = 2.8
                view.region_3d.view_perspective = "ORTHO"
                view.overlay.show_overlays = False
                view.shading.color_type = "TEXTURE"
        arm.animation_data.action = idle
        arm.animation_data.action_slot = slot
        arm.show_in_front = False
        scene.frame_set(1)
        bpy.context.preferences.filepaths.save_version = 0
        bpy.ops.wm.save_as_mainfile(filepath=str(target) + ".blend", compress=True)


for level in range(3):
    build(level)
