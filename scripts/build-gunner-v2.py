"""Canhoneiro V2. Run Blender 5.3 -b --factory-startup --python-exit-code 1 -P scripts/build-gunner-v2.py.

One textured skin per LOD. Dimensions in metres, -Y forward, rotated to +Z by glTF.
The rest pose is for authoring. Idle shows the gun resting across the right shoulder.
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
OUT = ROOT / "assets/enemies/versions/v2/zombie-gunner"
OUT.mkdir(parents=True, exist_ok=True)
X, Y, Z = (V(axis) for axis in ((1, 0, 0), (0, 1, 0), (0, 0, 1)))
STRIDE = 0.82
# Base colour (sRGB), roughness, metallic. Each swatch is a textured UV island.
SURFACES = {
    "skin": ("799b80", 0.63, 0),
    "moss": ("425d4d", 0.72, 0),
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
    "steel": ("303746", 0.67, 0.51),
    "edge": ("edf4f1", 0.24, 0.65),
    "eye": ("46ffed", 0.25, 0),
    "hair": ("141924", 0.62, 0),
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
        if key in ("steel", "bronze", "skin"):
            salt = noise(39) + 0.59 * noise(82)
            pits = np.maximum(pits, np.clip((salt - 1.06) * 1.6, 0, 1))
            grain += 0.086 * salt + 0.065 * noise(93)
        if key in ("eye", "void", "edge"):
            grain *= 0.12
            pits *= 0
        color[:] = np.array(list(bytes.fromhex(hexcolor))) / 255 * (1 + grain[:, :, None])
        color[:] *= 1 - pits[:, :, None] * 0.36
        if key in ("steel", "bronze", "gold", "skin", "flax"):
            color[:] += pits[:, :, None] * [0.26, 0.075, 0.036]
        if key == "steel":
            color[:] += np.clip((fine - 1.06) * 1.65, 0, 1)[:, :, None] * [0.28, 0.23, 0.175]
        orm[:, :, 0] = np.clip(0.96 + grain * 0.23 - 0.22 * pits, 0.35, 1)
        orm[:, :, 1] = np.clip(rough + grain * 0.5 + 0.26 * pits, 0.1, 1)
        orm[:, :, 2] = metal * (1 - pits)
        dy, dx = np.gradient(grain - 0.18 * pits)
        normal[:, :, 0], normal[:, :, 1], normal[:, :, 2] = 0.5 - dx * 0.48, 0.5 - dy * 0.48, 1
        glow[:] = [0.14, 1, 0.93] if key == "eye" else 0
    mat = bpy.data.materials.new("Canhoneiro • naufrágio")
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
        return (max(4, round(n * 0.76)), max(3, round(n * 0.49)), max(3, round(n * 0.24)))[self.lod]

    def loft(self, bone, color, rings, smooth=True, trim=None, closed=False):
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

        spans = m if closed else m - 1
        for i in range(spans):
            for j in range(n):
                a, b = i * n + j, i * n + (j + 1) % n
                face(
                    [a, b, (b + n) % (m * n), (a + n) % (m * n)],
                    [
                        (j / n, i / spans),
                        ((j + 1) / n, i / spans),
                        ((j + 1) / n, (i + 1) / spans),
                        (j / n, (i + 1) / spans),
                    ],
                    trim(i, j) if trim else color,
                    smooth,
                )
        if closed:
            return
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
        me = bpy.data.meshes.new("Gunner LOD " + str(self.lod))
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


# Weapon coordinates are measured from the balance point. The muzzle points down -Y.
ORIGIN = V((-0.456, -0.024, 1.948))
MUZZLE = V((0, -0.818, 0))
GRIPS = {"R": V((-0.174, -0.208, 0.012)), "L": V((0.167, 0.135, -0.092))}
PELVIS = V((0, 0, 0.973))
HEAD = V((0.028, -0.083, 1.848))


def barnacles(s, bone, at, normal, radius):
    """Conical shells with recessed mouths and irregular lips."""
    if not s.detail:
        return
    axis = V(normal).normalized()
    tangent = axis.orthogonal().normalized()
    up = axis.cross(tangent)
    for i, (x, y, r) in enumerate([(0, 0, 1), (0.91, 1.02, 0.66), (-0.54, 1.29, 0.51)]):
        if not s.high and i > 0:
            break
        p = V(at) + radius * (tangent * x + up * y)
        r *= radius
        n = 6 if s.high else 4
        rings = []
        for h, w in [(-0.42, 1), (0.58, 0.76), (0.81, 0.49), (0.54, 0.32)]:
            rings.append(
                [
                    p
                    + r
                    * (
                        axis * (h + 0.116 * sin(j * 4 + i))
                        + w * (tangent * sin(tau * j / n) + up * cos(tau * j / n))
                    )
                    for j in range(n)
                ]
            )
        s.loft(bone, "void", rings, False, lambda k, j: ("hem", "ivory", "leather")[k])


def gun(s, rig):
    b = rig.bone("Cannon", ORIGIN, ORIGIN - Y * 0.4, "Chest")
    rig.bone("Muzzle", ORIGIN + MUZZLE, ORIGIN + MUZZLE - Y * 0.07, b)
    rig.bone("GripSocket", ORIGIN + GRIPS["L"], ORIGIN + GRIPS["L"] - Z * 0.06, b)
    # The bore returns down inside the barrel. Its dark throat is a recessed cap.
    n = (22, 16, 9)[s.lod]

    def lathe(profile, colors, sides=n, hoop=False):
        if hoop:
            colors = [*colors, "steel"]
        rings = [
            [ORIGIN + V((r * cos(tau * j / sides), y, r * sin(tau * j / sides))) for j in range(sides)]
            for y, r in profile
        ]
        s.loft(b, colors[-1], rings, True, lambda i, j: colors[i], closed=hoop)

    lathe(
        [
            (0.678, 0.046),
            (0.624, 0.137),
            (0.549, 0.174),
            (0.386, 0.18),
            (-0.447, 0.141),
            (-0.681, 0.153),
            (-0.739, 0.173),
            (-0.796, 0.172),
            (-0.818, 0.151),
            (-0.818, 0.118),
            (-0.789, 0.108),
            (-0.456, 0.103),
            (0.195, 0.093),
        ],
        ["steel"] * 6 + ["bronze", "steel", "bronze", "steel", "hair", "void"],
    )
    # Broad cast hoops and inset bronze lips, deliberately asymmetric.
    for k, (y, r, w) in enumerate(
        [(-0.704, 0.169, 0.026), (-0.416, 0.164, 0.041), (0.063, 0.184, 0.046), (0.482, 0.2, 0.044)]
    ):
        if s.detail:
            lathe(
                [(y + w, r - 0.019), (y + w * 0.82, r), (y - w * 0.82, r), (y - w, r - 0.019)],
                ["leather", "bronze", "gold"],
                18 if s.high else 12,
                hoop=True,
            )
            if s.high and k == 1:
                lathe(
                    [
                        (y - 0.01, r - 0.005),
                        (y - 0.007, r + 0.003),
                        (y + 0.009, r + 0.003),
                        (y + 0.012, r - 0.005),
                    ],
                    ["bronze", "gold", "bronze"],
                    16,
                    hoop=True,
                )
            count = 5 if s.high else 3
            for i in range(count):
                axis = V((cos(tau * i / count), 0, sin(tau * i / count)))
                p = ORIGIN + Y * y + axis * r
                s.tube(b, "gold", [p - axis * 0.006, p + axis * 0.011], [0.015, 0.011], 5, smooth=False)
        else:
            lathe(
                [(y - w, r - 0.023), (y, r + 0.006), (y + w, r - 0.023)], ["bronze", "bronze"], 8, hoop=True
            )
        if s.detail and k in (0, 2, 3):
            barnacles(s, b, ORIGIN + V((-0.69 * r, y, 0.716 * r)), (-0.69, 0, 0.716), 0.021)
    # Rounded breech button, trunnions and grip bar.
    s.tube(b, "bronze", [ORIGIN + Y * 0.617, ORIGIN + Y * 0.717], [0.059, 0.049], 12)
    s.bead(b, "steel", ORIGIN + Y * 0.718, (0.073, 0.058, 0.073), 12)
    if s.detail:
        for side in (1, -1):
            s.tube(b, "steel", [ORIGIN + X * 0.132 * side, ORIGIN + X * 0.206 * side], [0.054, 0.053], 12)
            s.tube(b, "bronze", [ORIGIN + X * 0.2 * side, ORIGIN + X * 0.216 * side], [0.046, 0.043], 12)
        s.tube(
            b,
            "leather",
            [
                ORIGIN + V((0.127, 0.238, -0.069)),
                ORIGIN + V((0.15, 0.22, -0.13)),
                ORIGIN + V((0.15, 0.037, -0.13)),
                ORIGIN + V((0.12, 0.027, -0.064)),
            ],
            [0.02] * 4,
            8,
        )


def head(s):
    b = "Head"

    def point(x, y, z):
        return HEAD + V((x, y, z))

    def sections(key, levels, n=16):
        s.body(b, key, [(*point(0, y, z), a, d) for z, y, a, d in levels], n)

    # Blunt bald crown, low ears, heavy masseter and a jutting lower jaw.
    sections(
        "skin",
        [
            (-0.041, 0, 0.122, 0.109),
            (0.037, -0.015, 0.15, 0.152),
            (0.103, -0.034, 0.174, 0.16),
            (0.174, -0.023, 0.158, 0.18),
            (0.225, -0.012, 0.163, 0.16),
            (0.274, 0, 0.142, 0.139),
            (0.311, 0.011, 0.096, 0.1),
            (0.332, 0.013, 0.039, 0.058),
        ],
        20,
    )
    sections(
        "skin",
        [
            (-0.045, -0.147, 0.067, 0.068),
            (-0.017, -0.149, 0.13, 0.108),
            (0.023, -0.147, 0.153, 0.119),
            (0.067, -0.126, 0.145, 0.111),
            (0.1, -0.101, 0.119, 0.103),
        ],
    )
    sections(
        "void",
        [
            (0.029, -0.193, 0.085, 0.051),
            (0.054, -0.195, 0.116, 0.057),
            (0.102, -0.19, 0.116, 0.061),
            (0.141, -0.174, 0.075, 0.053),
        ],
    )
    for side in (-1, 1):

        def p(x, y, z, d=side):
            return point(x * d, -y, z)

        s.bead(b, "skin", p(0.154, 0.026, 0.133), (0.04, 0.035, 0.069), 9)
        s.tube(
            b,
            "moss",
            [p(0.009, 0.193, 0.159), p(0.074, 0.181, 0.183), p(0.136, 0.132, 0.205)],
            [0.016, 0.052, 0.012],
            10,
        )
        s.tube(
            b,
            "void",
            [p(0.021, 0.215, 0.165), p(0.076, 0.204, 0.18), p(0.117, 0.177, 0.201)],
            [0.012, 0.034, 0.013],
            9,
        )
        s.bead(b, "eye", p(0.071, 0.232, 0.18), (0.018, 0.01, 0.013), 9)
        s.tube(
            b,
            "skin",
            [p(0.003, 0.202, 0.189), p(0.054, 0.212, 0.213), p(0.131, 0.151, 0.231), p(0.146, 0.093, 0.222)],
            [0.025, 0.033, 0.029, 0.012],
            9,
        )
        s.tube(
            b,
            "skin",
            [p(0.042, 0.201, 0.142), p(0.114, 0.174, 0.148), p(0.146, 0.112, 0.142)],
            [0.016, 0.036, 0.027],
            8,
        )
        s.tube(
            b,
            "skin",
            [p(0.108, 0.187, 0.133), p(0.135, 0.193, 0.065), p(0.11, 0.218, 0.018)],
            [0.022, 0.029, 0.021],
            9,
        )
        if s.detail:
            s.tube(
                b,
                "moss",
                [p(0.012, 0.241, 0.142), p(0.065, 0.23, 0.131), p(0.116, 0.195, 0.086)],
                [0.014, 0.021, 0.008],
                7,
            )
            s.tube(
                b,
                "moss",
                [p(0.003, 0.256, 0.039), p(0.087, 0.239, 0.04), p(0.117, 0.213, 0.067)],
                [0.009, 0.014, 0.009],
                7,
            )
            for i in range(4):
                x = 0.015 + i * 0.026
                y = 0.246 - 0.029 * (i / 3) ** 2
                z = 0.131 - 0.026 * (i / 3) ** 2
                if side < 0 and i == 1:
                    continue
                s.tube(
                    b,
                    "ivory",
                    [
                        p(x, y - 0.012, z + 0.009),
                        p(x, y, z - 0.009),
                        p(x + 0.003, y + 0.002, z - 0.034 - 0.013 * (i % 2)),
                    ],
                    [0.015, 0.014, 0.004],
                    6,
                    smooth=False,
                )
                if s.high or i == 3:
                    fang = 0.053 if i == 3 else 0.022 + 0.006 * sin(i * 2 + side)
                    s.tube(
                        b,
                        "ivory",
                        [p(x, y, 0.033), p(x, y + 0.012, 0.051), p(x - 0.007, y + 0.015, 0.044 + fang)],
                        [0.016, 0.013, 0.003],
                        6,
                        smooth=False,
                    )
        else:
            s.tube(b, "ivory", [p(0.004, 0.244, 0.114), p(0.084, 0.218, 0.103)], [0.016, 0.013], 5)
        if s.high:
            s.bead(b, "moss", p(0.175, 0.05, 0.132), (0.018, 0.014, 0.033))
            s.tube(
                b,
                "skin",
                [p(0.004, 0.193, 0.241), p(0.055, 0.174, 0.252), p(0.107, 0.113, 0.268)],
                [0.007, 0.01, 0.004],
                5,
            )
    s.tube(
        b,
        "skin",
        [point(0, -0.174, 0.205), point(0, -0.214, 0.166), point(0, -0.221, 0.147)],
        [0.019, 0.036, 0.028],
        9,
    )
    if s.detail:
        for x in (-0.019, 0.019):
            s.bead(b, "void", point(x, -0.249, 0.147), (0.009, 0.005, 0.006), 6)
        barnacles(s, b, point(0.129, -0.079, 0.276), (0.7, -0.42, 0.54), 0.017)
        barnacles(s, b, point(-0.129, 0.058, 0.232), (-0.8, 0.25, 0.27), 0.018)


def buckle(s, b, p, w, h):
    p = V(p)
    corners = [p + X * x * w + Z * z * h for x, z in [(-1, -1), (1, -1), (1, 1), (-1, 1), (-1, -1)]]
    s.tube(b, "gold", corners, [h * 0.21] * 5, 6, smooth=False)
    s.tube(b, "bronze", [p - X * w, p + X * w * 0.18 - Y * 0.01], [h * 0.14, h * 0.11], 6)


def costume(s):
    b, p = "Chest", "Pelvis"
    # Tensioned sailcloth with longitudinal navy stripes and a torn side panel.
    s.body(p, "navy", [(0, 0, 0.8, 0.26, 0.193), (0, 0, 0.91, 0.353, 0.265), (0, 0, 1.11, 0.321, 0.226)], 16)
    s.body(
        b,
        "skin",
        [
            (0, 0, 1.45, 0.343, 0.249),
            (0, 0.013, 1.61, 0.448, 0.263),
            (0, 0.023, 1.716, 0.408, 0.231),
            (0, 0.015, 1.81, 0.222, 0.172),
            (0, -0.023, 1.924, 0.143, 0.14),
        ],
        18,
    )
    n = (26, 20, 12)[s.lod]
    levels = [
        (1.069, -0.013, 0.327, 0.258),
        (1.145, -0.037, 0.383, 0.292),
        (1.229, -0.064, 0.405, 0.321),
        (1.337, -0.049, 0.416, 0.318),
        (1.49, -0.017, 0.421, 0.281),
        (1.638, 0.002, 0.455, 0.268),
        (1.733, 0.026, 0.411, 0.204),
        (1.783, 0.017, 0.288, 0.169),
        (1.789, -0.014, 0.179, 0.133),
    ]
    if not s.detail:
        levels = levels[::2]
    rings = []
    for i, (z, y, w, d) in enumerate(levels):
        ring = []
        for j in range(n):
            t = tau * j / n
            wrinkle = 0.009 * sin(t * 9 + i * 0.84)
            ring.append(
                (
                    (w + wrinkle) * sin(t),
                    y + (d + wrinkle) * cos(t),
                    z + 0.011 * sin(3 * t + i) + (0.095 * min(0, cos(t)) if i == len(levels) - 1 else 0),
                )
            )
        rings.append(ring)

    def stripe(i, j):
        if s.detail and j in (n // 2 - 4, n // 2 - 5) and i in (2, 3, 4):
            return "hair"
        return "flax" if j % 2 else "navy"

    s.loft(b, "navy", rings, True, stripe)
    if s.detail:
        s.tube(b, "hem", rings[-1] + [rings[-1][0]], [0.014] * (n + 1), 5)
    if s.detail:
        for i in range(3):
            z = 1.29 + 0.073 * i
            s.tube(
                b,
                "hem",
                [(0.268, -0.275, z), (0.318, -0.226, z + 0.01), (0.373, -0.16, z + 0.034)],
                [0.014, 0.018, 0.008],
                6,
            )
        for j in range(7 if s.high else 4):
            t = 0.76 + 0.127 * j
            s.ribbon(
                b,
                "flax" if j % 2 else "navy",
                [
                    (0.418 * sin(t), -0.298 * cos(t) - 0.01, 1.544),
                    (0.434 * sin(t), -0.309 * cos(t) - 0.02, 1.481),
                    (0.451 * sin(t), -0.321 * cos(t), 1.421 + 0.055 * sin(j * 3)),
                ],
                [0.032, 0.029, 0.002],
                V((cos(t), sin(t), 0)),
            )
        path = [
            (0.382 * sin(t), -0.035 + 0.301 * cos(t), 1.155 + 0.014 * sin(t * 3))
            for t in (tau * j / 24 for j in range(25))
        ]
        s.tube(b, "hem", path, [0.012] * 25, 5)
    # Diagonal leather baldric and spiral insignia shared by the crew.
    s.ribbon(
        b,
        "leather",
        [
            (-0.319, 0.012, 1.77),
            (-0.252, -0.217, 1.68),
            (-0.145, -0.277, 1.592),
            (0.038, -0.332, 1.475),
            (0.189, -0.337, 1.354),
            (0.322, -0.254, 1.227),
            (0.37, -0.074, 1.157),
            (0.343, 0.134, 1.206),
            (0.199, 0.242, 1.361),
            (-0.071, 0.285, 1.56),
            (-0.266, 0.226, 1.698),
            (-0.319, 0.012, 1.77),
        ],
        [0.054] * 12,
        X,
        0.024,
    )
    center = V((-0.122, -0.309, 1.58))
    s.bead(b, "bronze", center, (0.082, 0.034, 0.082), 14)
    if s.detail:
        coil = [
            center + V((r * cos(a), -0.032, r * sin(a)))
            for r, a in [(0.008 + 0.062 * i / 24, 1.82 * tau * i / 24) for i in range(25)]
        ]
        s.tube(b, "gold", coil, [0.009 + i * 0.00032 for i in range(25)], 6)
        if s.high:
            for i in range(4):
                s.bead(b, "gold", (0.031 + i * 0.038, -0.356, 1.48 - i * 0.031), (0.009, 0.008, 0.009), 6)
    s.body(
        p,
        "red",
        [
            (0, 0, 0.978, 0.344, 0.279),
            (0, -0.01, 1.045, 0.37, 0.293),
            (0, -0.025, 1.116, 0.367, 0.295),
            (0, -0.025, 1.144, 0.363, 0.291),
        ],
        22,
    )
    s.body(
        p,
        "leather",
        [
            (0, 0, 0.891, 0.343, 0.272),
            (0, 0, 0.898, 0.373, 0.285),
            (0, -0.007, 1.02, 0.378, 0.293),
            (0, -0.007, 1.037, 0.364, 0.28),
        ],
        24,
        trim=lambda i, j: "boot" if i != 1 else "leather",
    )
    buckle(s, p, (0.042, -0.312, 0.964), 0.101, 0.069)
    if s.detail:
        s.tube(
            p,
            "fold",
            [
                (0.369 * sin(t), -0.024 + 0.299 * cos(t), 1.076 + 0.016 * cos(3 * t))
                for t in (j * tau / 22 for j in range(23))
            ],
            [0.014] * 23,
            6,
        )
        for side in (-1, 1):
            s.tube(
                p,
                "boot",
                [(side * 0.221, -0.228, 0.871), (side * 0.226, -0.253, 0.96), (side * 0.236, -0.239, 1.05)],
                [0.031, 0.028, 0.03],
                7,
            )
            for j in range(2):
                s.bead(
                    p,
                    "bronze",
                    (side * (0.146 + 0.028 * j), -0.278 + j * 0.007, 0.962),
                    (0.011, 0.011, 0.011),
                    6,
                )
    s.bead(p, "red", (-0.299, -0.212, 1.053), (0.092, 0.079, 0.08), 10)
    for i in range(3 if s.detail else 2):
        s.ribbon(
            "Sash",
            "fold" if i == 1 else "red",
            [
                (-0.31, -0.224, 1.072),
                (-0.38 + i * 0.049, -0.284, 0.932),
                (-0.403 + i * 0.072, -0.307, 0.815),
                (-0.434 + i * 0.106, -0.323, 0.679 + 0.072 * i),
                (-0.395 + i * 0.069, -0.339, 0.562 + 0.074 * i),
            ],
            [0.038, 0.069, 0.062, 0.051, 0.003],
            X,
            0.014,
        )


def legs(s, rig):
    for side, key in [(-1, "R"), (1, "L")]:
        hip = V((side * 0.172, 0, 0.973))
        knee = V((side * 0.255, -0.097, 0.525))
        ankle = V((side * 0.313, 0, 0.117))
        b = rig.bone("Thigh." + key, hip, knee, "Pelvis")
        shin = rig.bone("Shin." + key, knee, ankle, b)
        foot = rig.bone("Boot." + key, ankle, ankle - Y * 0.237, shin)
        s.tube(
            b,
            "navy",
            [hip + Z * 0.032, hip.lerp(knee, 0.21), hip.lerp(knee, 0.54), hip.lerp(knee, 0.87), knee],
            [0.173, 0.195, 0.185, 0.158, 0.126],
            15,
        )
        s.tube(shin, "skin", [knee + Z * 0.101, knee, knee.lerp(ankle, 0.43)], [0.122, 0.138, 0.099], 13)
        if s.detail:
            for i in range(2 if s.high else 1):
                t = 0.284 + i * 0.186
                s.tube(
                    b,
                    "navy",
                    [hip.lerp(knee, t), hip.lerp(knee, t + 0.09), hip.lerp(knee, t + 0.159)],
                    [0.179 - 0.013 * i, 0.201 - 0.01 * i, 0.174 - 0.013 * i],
                    12,
                )
            barnacles(s, shin, knee + V((0.044 * side, -0.129, -0.046)), (side * 0.24, -1, 0.12), 0.026)
        count = (10, 6, 2)[s.lod]
        for j in range(count):
            a = tau * j / count
            out = V((cos(a), sin(a), 0))
            height = 0.082 + 0.104 * cos(j * 4 + side)
            s.ribbon(
                b,
                "slate" if j % 4 == 1 else "navy",
                [
                    knee + Z * 0.159 + out * 0.145,
                    knee + out * 0.166 + Z * 0.047,
                    knee + out * 0.18 - Z * height,
                ],
                [0.057, 0.055, 0.003],
                out.cross(Z),
                0.012,
            )
        s.tube(
            shin,
            "boot",
            [knee.lerp(ankle, 0.303), knee.lerp(ankle, 0.556), ankle + Z * 0.061, ankle],
            [0.134, 0.128, 0.105, 0.128],
            14,
        )
        for t, r in [(0.283, 0.158), (0.39, 0.148), (0.788, 0.13)]:
            if not s.detail and t != 0.283:
                continue
            s.tube(shin, "leather", [knee.lerp(ankle, t), knee.lerp(ankle, t + 0.094)], [r, r - 0.009], 13)
        x = ankle.x
        s.body(
            foot,
            "boot",
            [
                (x, -0.081, 0, 0.135, 0.229),
                (x, -0.081, 0.047, 0.144, 0.233),
                (x, -0.081, 0.101, 0.142, 0.228),
                (x, -0.062, 0.132, 0.134, 0.204),
                (x, 0.002, 0.18, 0.111, 0.123),
            ],
            15,
            trim=lambda i, j: "leather" if i == 1 else "boot",
        )
        if s.detail:
            buckle(s, shin, (x, -0.169, 0.208), 0.056, 0.037)
            s.tube(
                foot,
                "leather",
                [(x - 0.116, -0.153, 0.074), (x, -0.177, 0.129), (x + 0.116, -0.153, 0.074)],
                [0.021, 0.024, 0.021],
                7,
            )


def arms(s, rig):
    for side, key in [(-1, "R"), (1, "L")]:
        shoulder = V((side * 0.408, -0.014, 1.633))
        elbow = V((side * 0.573, -0.014, 1.231))
        wrist = V((side * 0.586, -0.135, 0.793))
        upper = rig.bone("Arm." + key, shoulder, elbow, "Chest")
        fore = rig.bone("Forearm." + key, elbow, wrist, upper)
        hand = rig.bone("Hand." + key, wrist, wrist - Z * 0.155, fore)
        s.bead(upper, "skin", shoulder, (0.177, 0.162, 0.173), 13)
        s.tube(
            upper,
            "skin",
            [
                shoulder + Z * 0.093,
                shoulder.lerp(elbow, 0.19),
                shoulder.lerp(elbow, 0.51),
                shoulder.lerp(elbow, 0.723),
                elbow,
                elbow - Z * 0.042,
            ],
            [0.116, 0.166, 0.162, 0.129, 0.113, 0.062],
            15,
        )
        s.tube(
            fore,
            "skin",
            [
                elbow + Z * 0.067,
                elbow,
                elbow.lerp(wrist, 0.32),
                elbow.lerp(wrist, 0.57),
                wrist + Z * 0.051,
                wrist,
            ],
            [0.085, 0.124, 0.148, 0.121, 0.087, 0.086],
            15,
        )
        if s.detail:
            s.bead(fore, "skin", elbow, (0.125, 0.121, 0.122), 10)
        if s.detail:
            s.tube(
                fore,
                "moss",
                [
                    elbow + X * 0.095 * side,
                    elbow.lerp(wrist, 0.33) + X * 0.139 * side,
                    wrist + X * 0.067 * side,
                ],
                [0.022, 0.021, 0.013],
                7,
            )
            for t in [0.763, 0.909]:
                if side > 0:
                    s.tube(
                        fore,
                        "leather" if t < 0.8 else "bronze",
                        [elbow.lerp(wrist, t), elbow.lerp(wrist, t + 0.078)],
                        [0.126, 0.112],
                        11,
                    )
        barnacles(s, upper, shoulder + V((0.116 * side, -0.103, 0.045)), (side, -0.91, 0.39), 0.041)
        barnacles(
            s, fore, elbow.lerp(wrist, 0.28) + V((side * 0.102, -0.086, 0.031)), (side, -0.91, 0.28), 0.033
        )
        barnacles(
            s, fore, elbow.lerp(wrist, 0.52) + V((side * 0.117, 0.021, 0.017)), (side, 0.18, 0.1), 0.022
        )
        if s.high:
            barnacles(
                s,
                upper,
                shoulder.lerp(elbow, 0.62) + V((0.13 * side, 0.01, 0.023)),
                (side, 0.06, 0.24),
                0.025,
            )
        # A closed palm with fingers curved around the barrel or lower handle.
        s.bead(hand, "skin", wrist + V((0, 0, -0.066)), (0.066, 0.104, 0.114), 12)
        if s.detail:
            for j in range(4):
                a = wrist + V((0, (j - 1.5) * 0.047, -0.119))
                s.tube(
                    hand,
                    "skin",
                    [
                        a,
                        a + V((-0.004 * side, 0, -0.048)),
                        a + V((-0.078 * side, 0, -0.086)),
                        a + V((-0.145 * side, 0, -0.081 + 0.009 * j)),
                    ],
                    [0.029, 0.03, 0.028, 0.021],
                    8,
                )

            s.tube(
                hand,
                "skin",
                [
                    wrist + V((0, -0.071, -0.018)),
                    wrist + V((-0.052 * side, -0.109, -0.067)),
                    wrist + V((-0.103 * side, -0.087, -0.112)),
                ],
                [0.039, 0.035, 0.025],
                8,
            )
        else:
            s.bead(hand, "skin", wrist + V((-0.042 * side, 0, -0.143)), (0.093, 0.094, 0.061))
        # Frayed openings of the sleeveless striped shirt.
        count = (6, 4, 2)[s.lod]
        for j in range(count):
            a = j * tau / count
            r = V((0, cos(a), sin(a)))
            s.ribbon(
                "Chest",
                "flax" if j % 2 else "navy",
                [
                    shoulder - X * 0.135 * side + r * 0.16,
                    shoulder - X * 0.044 * side + r * 0.182,
                    shoulder + X * (0.056 + 0.072 * cos(4 * j)) * side + r * 0.174 - Z * 0.043,
                ],
                [0.059, 0.061, 0.003],
                r.cross(X),
            )


def ease(t):
    x = max(0, min(1, t))
    return x * x * (3 - 2 * x)


def animate(rig):
    # Contact correction applies independently to the dropped gun and the body.
    barrel = [p for p, weights in rig.skin_points if "Cannon" in weights]
    rig.skin_points = [(p, weights) for p, weights in rig.skin_points if "Cannon" not in weights]

    def pose(t, walk=0, duck=0, hit=0, aim=0, kick=0, fall=0, drop=0, adjust=0):
        beat = t * tau
        root = PELVIS + V(
            (
                0.027 * sin(beat) * walk,
                0,
                -0.092
                + 0.009 * sin(beat)
                + 0.027 * walk * cos(2 * beat)
                - 0.134 * duck
                - 0.108 * hit
                - 0.084 * aim,
            )
        )
        rig.rotate("Pelvis", Z, 0.042 * walk * sin(beat), root)
        rig.rotate("Chest", X, 0.026 + 0.046 * duck - 0.093 * hit - 0.09 * kick + 0.075 * aim)
        rig.rotate_posed("Chest", Q(Y, -0.054 + 0.028 * sin(beat) + 0.051 * aim))
        rig.rotate("Head", X, -0.16 + 0.041 * cos(beat) + 0.12 * aim)
        rig.rotate_posed("Head", Q(Z, 0.17 + 0.061 * sin(beat) - 0.35 * aim))
        rig.rotate("Sash", X, 0.09 * sin(beat) + 0.26 * walk * cos(beat))
        for side, key in [(-1, "R"), (1, "L")]:
            center = V((side * 0.341, side * 0.071, 0.117))
            phase = (t + (0.5 if side < 0 else 0)) % 1
            goal = motion["foot_target"](center, -Y, STRIDE * walk, phase, 0.62, 0.112 * walk)
            leg = ["Thigh." + key, "Shin." + key, "Boot." + key]
            hip = rig.base(leg[0]).translation
            a, b, _ = rig.bones[leg[0]]
            _, c, _ = rig.bones[leg[1]]
            if fall:
                goal = goal.lerp(hip + V((side * 0.294, 0.047, -0.809)), fall)
            pole = hip + V((side * 0.53, -1, 0.06))
            knee, end = motion["goal_knee"](hip, pole, goal, (b - a).length, (c - b).length)
            rig.foot_error = max(rig.foot_error, (goal - end).length)
            rig.aim(leg[0], hip, knee)
            rig.aim(leg[1], knee, end)
            rig.set_pose(
                leg[2],
                motion["pose_at"](end, Q(Z, side * (0.215 + 0.68 * fall)) @ rig.rest[leg[2]].to_quaternion()),
            )
        if fall:
            pivot = rig.world("Pelvis").translation
            rig.rotate_posed("Head", Q(X, 0.23 * fall))
            rig.move_root(
                "Pelvis",
                Matrix.Translation(pivot + Y * 0.34 * fall - Z * 0.59 * fall)
                @ Matrix.Rotation(-1.49 * fall, 4, "X")
                @ Matrix.Translation(-pivot),
            )
        # Sweep the breech around the outside of the head before lowering it.
        carry = rig.world("Chest") @ rig.inverse_rest["Chest"] @ (ORIGIN + V((-0.045, 0.066, 0.0)))
        center = carry.lerp(V((-0.385, -0.616, 1.334)), aim)
        center.x -= 0.22 * sin(pi * aim)
        yaw = -0.936 + 0.026 * sin(beat) + 1.245 * aim
        tilt = 0.094 + 0.012 * cos(beat) - 0.132 * aim
        rotation = Q(Z, yaw) @ Q(X, tilt)
        center += rotation @ Y * (kick * 0.132)
        if drop:
            center = V((-0.54 - 0.83 * drop, 0.017 - 0.28 * drop, 1.82 - 1.62 * min(1, drop * 1.48) ** 2))
            center.z += 0.094 * max(0, sin((drop - 0.676) * pi * 5)) * (drop > 0.676)
            rotation = (
                Q(Z, -0.936 + 0.716 * (1 - (1 - drop) ** 2))
                @ Q(X, 0.106 * (1 - drop) + 0.024 * drop)
                @ Q(Y, -5.87 * drop)
            )
            height = -min((rotation @ (p - ORIGIN)).z for p in barrel)
            center.z += height - 0.20 if drop >= 0.676 else (height - 0.20) * (drop / 0.676) ** 2
        rig.set_pose("Cannon", motion["pose_at"](center, rotation @ rig.rest["Cannon"].to_quaternion()))
        for side, key in [(-1, "R"), (1, "L")]:
            upper, fore, hand = "Arm." + key, "Forearm." + key, "Hand." + key
            shoulder = rig.base(upper).translation
            origin = rig.world("Pelvis") @ rig.inverse_rest["Pelvis"]
            free = origin @ V(
                (
                    side * (0.613 + 0.29 * fall),
                    -0.21 - 0.138 * cos(beat) * walk + 0.278 * fall,
                    0.912 + 0.051 * sin(beat) + 0.195 * fall,
                )
            )
            weight = 1 - ease(drop * 3) if side < 0 else ease((aim - 0.34) / 0.66)
            grasp = center + rotation @ (GRIPS[key] + Y * (adjust * 0.045 if side < 0 else 0))
            target = free.lerp(grasp, weight)
            a, b, _ = rig.bones[upper]
            _, c, _ = rig.bones[fore]
            pole = shoulder + V((side * 0.47, 0.178, -0.31)).lerp(V((side * 0.45, 0.04, -0.5)), weight)
            pole.z += 0.44 * fall
            elbow, wrist = motion["goal_knee"](shoulder, pole, target, (b - a).length, (c - b).length)
            rig.aim(upper, shoulder, elbow)
            rig.aim(fore, elbow, wrist)
            grip = rotation @ (Q(Y, -2.68) @ Q(Z, pi) if side < 0 else Q(Y, 1.14))
            relax = Q(X, -1.32 * fall)
            rig.set_pose(
                hand, motion["pose_at"](wrist, relax.slerp(grip, weight) @ rig.rest[hand].to_quaternion())
            )

        if fall:
            rig.land("Pelvis", 0)
            # Preserve the independent world-space roll after lowering the hips.
            rig.set_pose("Cannon", motion["pose_at"](center, rotation @ rig.rest["Cannon"].to_quaternion()))

    def fire(t):
        seconds = t * 2.4
        aim = ease(seconds / 0.94) * (1 - ease((seconds - 1.57) / 0.83))
        kick = ease((seconds - 1.2) / 0.08) * (1 - ease((seconds - 1.28) / 0.29))
        pose(0, aim=aim, kick=kick)

    rig.bake("Spawn", 45, lambda t: pose(0, duck=1 - ease(t)))
    rig.bake("Walk", 38, lambda t: pose(t, walk=1))
    rig.bake("Hit", 16, lambda t: pose(0, hit=sin(pi * t) ** 2))
    rig.bake("Ability", 72, fire)
    rig.bake(
        "Death", 54, lambda t: pose(0, duck=sin(pi * t), fall=ease((t - 0.18) * 1.42), drop=ease(t * 1.09))
    )
    return rig.bake("Idle", 75, lambda t: pose(t, adjust=max(0, sin(t * tau)) ** 3))


def build(lod):
    lpm.reset()
    collection = bpy.data.collections["COL_LowPoly"]
    rig = motion["EnemyRig"](collection, "Canhoneiro V2", STRIDE, "forward")
    rig.bone("Pelvis", PELVIS, (0, 0, 1.123))
    rig.bone("Chest", (0, 0, 1.123), (0, 0, 1.741), "Pelvis")
    rig.bone("Head", HEAD, HEAD + Z * 0.332, "Chest")
    rig.bone("Sash", (-0.31, -0.224, 1.072), (-0.387, -0.32, 0.663), "Pelvis")
    skin = Skin(lod)
    head(skin)
    costume(skin)
    legs(skin, rig)
    arms(skin, rig)
    gun(skin, rig)
    rig.armature["shotSeconds"] = 1.2

    obj = skin.mesh(collection, material(lod))
    rig.meshes[obj.name] = obj
    rig.part(obj.name, skin.weights)
    rig.finish_binding("Pelvis")
    idle, slot = animate(rig)
    tris = lpm.tri_count(obj)
    print("LOD", lod, tris, "tris", len(rig.bones), "bones", rig.foot_error, "m")
    assert tris <= (12000, 6000, 2000)[lod]
    assert rig.foot_error < 0.0001
    scene = bpy.context.scene
    scene.render.fps = 30
    scene.frame_start, scene.frame_end = 1, 76
    scene.frame_set(1)
    arm = rig.armature
    arm.animation_data.action = None
    for bone in arm.pose.bones:
        bone.matrix_basis = Matrix.Identity(4)
    target = OUT / ("zombie-gunner" + ("" if lod == 0 else "-lod" + str(lod)))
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
                view.region_3d.view_location = (-0.15, 0, 1.05)
                view.region_3d.view_rotation = Q(X, 1.44)
                view.region_3d.view_distance = 4.25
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
