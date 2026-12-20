"""Canhoneiro V2 • high resolution modelling master in the reference T pose.

blender -b --factory-startup --python-exit-code 1 -P scripts/sculpt-gunner-v2.py
Coordinates in the pattern pieces are (horizontal offset, image row, depth toward viewer)
on the 1254 px frontal plate. The ground and crown calibrate the whole workshop.
"""

from math import cos, exp, pi, sin, sqrt, tau
from pathlib import Path
from random import Random

import bmesh
import bpy
import numpy as np
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
MEDIA = ROOT / "docs/enemies/media/canhoneiro"
DEST = ROOT / "assets/enemies/versions/v2/zombie-gunner"
DEST.mkdir(parents=True, exist_ok=True)
K = 2.18 / (1035 - 8)
rng = Random(141)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"


def plate(name, dims):
    img = bpy.data.images.load(str(MEDIA / name))
    w, h = img.size
    assert (w, h) == dims
    img.colorspace_settings.name = "Non-Color"
    a = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    bpy.data.images.remove(img)
    return a.reshape(h, w, 4)[::-1, :, :3].copy()


front = plate("t-pose-front.png", (1254, 1254))
turn = plate("t-pose-turnaround.png", (1774, 887))
# Horizontal and vertical samples on an actual surface. Only sample the appropriate
# side of the pattern. Fallback dyes cover silhouettes, undercuts and occlusions.
dyes = {
    "skin": ("708673", 0.60, 0),
    "ear": ("596455", 0.65, 0),
    "lip": ("485640", 0.64, 0),
    "vest": ("81796b", 0.87, 0),
    "cloth": ("383744", 0.88, 0),
    "scarf": ("982931", 0.76, 0),
    "boot": ("3f302d", 0.58, 0),
    "hide": ("3b2822", 0.64, 0),
    "strap": ("493129", 0.66, 0),
    "sole": ("241c1a", 0.81, 0),
    "shadow": ("1d1416", 0.87, 0),
    "gum": ("603334", 0.64, 0),
    "brass": ("c18a45", 0.37, 0.76),
    "gold": ("dfaa58", 0.32, 0.79),
    "steel": ("373848", 0.58, 0.62),
    "barnacle": ("c2a989", 0.82, 0),
    "ivory": ("ddc89d", 0.44, 0),
    "patina": ("774734", 0.72, 0.08),
    "thread": ("be925c", 0.69, 0),
    "iris": ("63fafa", 0.23, 0),
    "navy": ("383645", 0.86, 0),
}


def rgb(mat):
    return np.array(bytes_to_rgb(dyes[mat][0])) / 255


def bytes_to_rgb(value):
    return list(bytes.fromhex(value))


def sample(image, x, y, default):
    h, w = image.shape[:2]
    ix, iy = np.clip(x, 0, w - 2).astype(int), np.clip(y, 0, h - 2).astype(int)
    u, v = (x - ix)[..., None], (y - iy)[..., None]
    c = ((1 - u) * image[iy, ix] + u * image[iy, ix + 1]) * (1 - v) + (
        (1 - u) * image[iy + 1, ix] + u * image[iy + 1, ix + 1]
    ) * v
    mask = np.clip((0.91 - c.min(axis=-1)) / 0.29, 0, 1)[..., None]
    return default + (c - default) * mask


# Each loft has its own UV island. Bake reference pigments onto the curved panels,
# blend over flanks and modulate the surface with material-specific wear.
N = 4096
atlas = np.zeros((N, N, 4), np.float32)
atlas[:, :, 3] = 1
relief = np.zeros((N // 2, N // 2), np.float32)
shelves = []


def reserve(w, h):
    for row in shelves:
        if row[0] + w <= N and h <= row[2] and row[2] < h * 1.6:
            row[0] += w
            return row[0] - w, row[1]
    y = max([r[1] + r[2] for r in shelves] or [0])
    if y + h > N:
        raise RuntimeError(f"atlas full {w} {h} {y}")
    shelves.append([w, y, h])
    return 0, y


def pigment(grid, mat, mode, res):
    w, h = res
    ox, oy = reserve(w + 8, h + 8)
    v, u = np.mgrid[0:h, 0:w]
    f = u / (w - 1)
    g = v / (h - 1)
    u = f * (grid.shape[1] - 1)
    v = g * (grid.shape[0] - 1)
    i, j = np.minimum(u.astype(int), grid.shape[1] - 2), np.minimum(v.astype(int), grid.shape[0] - 2)
    u, v = (u - i)[..., None], (v - j)[..., None]
    p = ((1 - u) * grid[j, i] + u * grid[j, i + 1]) * (1 - v) + (
        (1 - u) * grid[j + 1, i] + u * grid[j + 1, i + 1]
    ) * v
    x, y, d = p.transpose(2, 0, 1)
    base = rgb(mat)
    if mode == "cannon":
        color = sample(front, x + 627, 1146 + (y - 1146) * 0.95, base)
    else:
        mix = np.clip(0.5 + np.cos(f * tau) * 2.8, 0, 1)[..., None]
        if mode == "face":
            mix = np.clip((d - 10) / 33, 0, 1)[..., None]
        if mode == "front":
            mix = 1
        face = sample(front, 627 + x, y, base)
        back = sample(turn, 1122 + x * 0.394, 9 + (y - 8) * 0.3935, base)
        if mode in ("face", "front"):
            back = base
        color = back + (face - back) * mix
        # Use the two independent profiles where frontal projection is grazing.
        # Exclude the forearms obscuring the upper chest in the side views.
        if mode in ("vest", "legs") or mat in ("hide", "scarf"):
            side_x = np.where(x > 0, 659 - 0.385 * d, 1556 + 0.385 * d)
            flank = sample(turn, side_x, 9 + (y - 8) * 0.3935, base)
            side = np.clip((0.66 - np.abs(np.cos(f * tau))) * 3, 0, 1)
            if mode == "vest":
                side *= np.clip((y - 230) / 50, 0, 1)
            if mode == "legs":
                side *= np.clip((np.abs(x) - 90) / 55, 0, 1)
            side = side[..., None]
            color = color * (1 - side) + flank * side
    noise = np.random.default_rng(ox + oy * 4096).normal(0, 0.017, x.shape)
    if mat in ("vest", "scarf", "cloth"):
        noise += 0.014 * np.cos(2.9 * x + 1.4 * d) * np.sin(2.7 * y)
    if mat == "vest":
        color = np.minimum(color * np.array([1.08, 1.14, 1.20]), 1)
    if mat == "scarf":
        color = color * 0.61 + base * 0.39
    if mat == "skin":
        color = color * 0.8 + base * 0.2
    if mode == "cannon" and mat == "steel":
        color = np.where(((x > -155) & (x < -129))[..., None], base * 0.68 + 0.32 * color, color)
    if mode == "cannon" and mat == "brass":
        color = color * 0.31 + base * 0.69
    color = np.clip(0.85 * color + 0.15 * base + noise[..., None], 0, 1)
    # Material-dependent tangent relief. Linen weave, pitted iron, hammered brass and pores.
    fine = np.random.default_rng(oy * 100 + ox).standard_normal((h // 2, w // 2)).astype(np.float32)
    if mat in ("vest", "scarf", "cloth"):
        yy, xx = np.mgrid[0 : h // 2, 0 : w // 2]
        fine = 0.35 * fine + np.cos(xx * 2.1) * np.sin(yy * 2.1)
    if mat in ("brass", "steel"):
        fine = np.where(fine < -1.4, fine, 0.1 * fine)
    relief[oy // 2 + 2 : oy // 2 + 2 + h // 2, ox // 2 + 2 : ox // 2 + 2 + w // 2] = fine * 0.082
    atlas[oy : oy + h + 8, ox : ox + w + 8, :3] = np.pad(color, ((4, 4), (4, 4), (0, 0)), mode="edge")
    return (ox + 4.5, oy + 4.5, w - 1, h - 1)


bake = bpy.data.images.new("Canhoneiro • tecidos e pigmentos", width=N, height=N, alpha=False)
normal = bpy.data.images.new("Canhoneiro • relevo", width=N // 2, height=N // 2, alpha=False)
normal.colorspace_settings.name = "Non-Color"
materials = {}


def material(mat, mapped):
    key = (mat, mapped)
    if key in materials:
        return materials[key]
    m = bpy.data.materials.new(mat + (" • UV" if mapped else ""))
    m.use_nodes = True
    tree = m.node_tree
    bs = tree.nodes.get("Principled BSDF")
    color = (*np.power(rgb(mat), 2.2), 1)
    m.diffuse_color = color
    bs.inputs["Base Color"].default_value = color
    bs.inputs["Roughness"].default_value = dyes[mat][1]
    bs.inputs["Metallic"].default_value = dyes[mat][2]
    if mat == "iris":
        bs.inputs["Emission Color"].default_value = (0.01, 0.8, 1, 1)
        bs.inputs["Emission Strength"].default_value = 3.0
    if mapped:
        tex = tree.nodes.new("ShaderNodeTexImage")
        tex.image = bake
        tex.location = (-440, 300)
        tree.links.new(tex.outputs["Color"], bs.inputs["Base Color"])
        micro = tree.nodes.new("ShaderNodeTexImage")
        micro.image = normal
        micro.location = (-610, -150)
        detail = tree.nodes.new("ShaderNodeNormalMap")
        detail.location = (-265, -150)
        tree.links.new(micro.outputs["Color"], detail.inputs["Color"])
        tree.links.new(detail.outputs["Normal"], bs.inputs["Normal"])
    materials[key] = m
    return m


def section(name):
    global group
    group = bpy.data.collections.new(name)
    scene.collection.children.link(group)


def xyz(p):
    x, y, d = p
    return (x * K, -d * K, (1035 - y) * K)


def surface(name, grid, mat, mode=None, res=None, caps=True, seam=True):
    # grid rows run along a swept section. Last column repeats the first.
    grid = np.array(grid, dtype=float)
    # Register the asymmetric stance to the knees and soles measured on the plate.
    if not group.name.startswith("07"):
        x, y = grid[:, :, 0], grid[:, :, 1]
        right = np.interp(y, [480, 620, 730, 830, 940, 1035], [0, -7, -9, -6, -9, -12])
        left = np.interp(y, [480, 620, 730, 830, 940, 1035], [0, -8, -19, -20, -15, -4])
        x += np.where(x < 0, right, left) * np.clip(np.abs(x) / 65, 0, 1)
        if name == "Ponta da faixa":
            x -= np.interp(y, [450, 550, 640, 730], [0, 12, 14, 23])

    h, w = grid.shape[:2]
    if mode:
        ox, oy, uw, vh = pigment(grid, mat, mode, res)
    else:
        ox, oy, uw, vh = 0, 0, N, N
    width = w - int(seam)
    verts = [xyz(p) for row in grid for p in row[:width]]
    faces = []
    for j in range(h - 1):
        for i in range(w - 1):
            a = j * width + i
            b = j * width + (i + 1) % width
            faces.append((a, b, b + width, a + width))
    if caps and seam:
        faces.extend([tuple(reversed(range(width))), tuple(range((h - 1) * width, h * width))])
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(material(mat, bool(mode)))
    mesh.update()
    uv = mesh.uv_layers.new()
    coords = np.empty((len(mesh.loops), 2), dtype=np.float32)
    ids = np.empty(len(mesh.loops), dtype=np.int32)
    mesh.loops.foreach_get("vertex_index", ids)
    a = ids % width
    if seam:
        quads = a[: (h - 1) * width * 4].reshape(-1, width, 4)
        quads[:, -1, 1:3] = width
    coords[:, 0] = (ox + uw * a / (w - 1)) / N
    coords[:, 1] = (oy + vh * (ids // width) / (h - 1)) / N
    uv.data.foreach_set("uv", coords.ravel())
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(mesh)
    bm.free()
    mesh.polygons.foreach_set("use_smooth", np.ones(len(mesh.polygons), dtype=bool))
    obj = bpy.data.objects.new(name, mesh)
    group.objects.link(obj)
    return obj


def curve(rows, n=4):
    # Catmull-Rom centreline and radii, with clamped endpoints.
    rows = np.asarray(rows, float)
    for i in range(len(rows) - 1):
        a, b, c, d = rows[max(0, i - 1)], rows[i], rows[i + 1], rows[min(len(rows) - 1, i + 2)]
        for k in range(n):
            t = k / n
            yield 0.5 * (
                2 * b
                + (c - a) * t
                + (2 * a - 5 * b + 4 * c - d) * t * t
                + (-a + 3 * b - 3 * c + d) * t**3
            )
    yield rows[-1]


def loft(name, rows, mat, mode=None, res=None, axis=1, fn=None, count=64, steps=4, power=1):
    def edge(row, a, t):
        x, y, d, r, s = row[:5]
        u, v = sin(a), cos(a)
        if power != 1:
            u, v = np.sign(u) * abs(u) ** power, np.sign(v) * abs(v) ** power
        if axis == 1:
            x += r * u
        else:
            y += r * u
        d += s * v
        return fn(x, y, d, a, t, row) if fn else (x, y, d)

    line = list(curve(rows, steps))
    grid = [
        [edge(row, tau * i / count, j / (len(line) - 1)) for i in range(count + 1)]
        for j, row in enumerate(line)
    ]
    return surface(name, grid, mat, mode, res)


def ball(name, p, r, mat, mode=None, angle=0, n=24, res=(100, 64)):
    x, y, d = p
    rx, ry, rd = r

    def point(a, b):
        h, v = rx * sin(a) * cos(b), ry * sin(b)
        return (
            x + h * cos(angle) - v * sin(angle),
            y + h * sin(angle) + v * cos(angle),
            d + rd * cos(a) * cos(b),
        )

    return surface(
        name,
        [
            [point(tau * i / n, 3.04 * (j / (n // 2) - 0.5)) for i in range(n + 1)]
            for j in range(n // 2 + 1)
        ],
        mat,
        mode,
        res,
    )


def tube(name, points, r, mat, n=10, steps=3):
    pts = list(curve(points, steps))
    last = None
    rings = []
    for i, p in enumerate(pts):
        tangent = Vector(pts[min(len(pts) - 1, i + 1)][:3] - pts[max(0, i - 1)][:3]).normalized()
        if last is None:
            last = tangent.orthogonal().normalized()
        side = tangent.cross(last).normalized()
        last = side.cross(tangent).normalized()
        size = float(p[3]) if len(p) > 3 else r
        rings.append(
            [
                Vector(p[:3]) + size * (last * cos(tau * k / n) + side * sin(tau * k / n))
                for k in range(n + 1)
            ]
        )
    if name in ("Polegar", "Costela à vista", "Pálpebra"):
        return surface(name, rings, mat, "front", (112, 90))
    return surface(name, rings, mat)


def ring(name, x, y, d, rx, ry, r, mat, tilt=0, n=40):
    tube(
        name,
        [(x + rx * cos(a), y + ry * sin(a), d + tilt * cos(a)) for a in np.linspace(0, tau, n + 1)],
        r,
        mat,
        12,
        1,
    )


def bump(x, m, w):
    return exp(-(((x - m) / w) ** 2))


section("01 • Pele e anatomia")


def chest(x, y, d, a, t, row):
    d += max(0, cos(a)) * (10 * bump(abs(x), 64, 54) * bump(y, 190, 33) - 5 * bump(x, 0, 6))
    return x, y, d


loft(
    "Pescoço, trapézio e tronco",
    [
        (0, 72, 43, 43, 48),
        (0, 112, 31, 72, 63),
        (0, 129, 12, 115, 84),
        (0, 155, 0, 151, 100),
        (0, 187, 0, 164, 117),
        (0, 212, 0, 155, 117),
        (0, 268, 2, 149, 123),
        (0, 332, 2, 174, 146),
        (0, 385, 8, 193, 150),
        (0, 435, 4, 165, 134),
        (0, 491, 0, 141, 118),
    ],
    "skin",
    "body",
    (1000, 488),
    fn=chest,
    count=120,
)
for side in (-1, 1):
    s = side

    def muscle(x, y, d, a, t, row):
        u = abs(x)
        # Deltoid, biceps, triceps, bony elbow and extensor ridges.
        b = bump(u, 210, 44)
        c = bump(u, 302, 45)
        f = bump(u, 400, 56)
        q = sin(a)
        d += cos(a) * (b * 10 + c * (8 - 5 * sin(3 * a)) + f * (3 * cos(5 * a) + 4 * sin(2 * a)))
        y += q * (b * 6 * cos(2 * a) + c * 3 * cos(3 * a) + f * 2 * cos(4 * a))
        return x, y, d

    arm = [
        (124, 173, 0, 41, 70),
        (156, 178, 0, 67, 69),
        (190, 179, 0, 72, 68),
        (222, 180, -1, 63, 67),
        (255, 190, 0, 48, 55),
        (281, 192, 0, 54, 60),
        (310, 193, 0, 51, 55),
        (333, 191, -2, 44, 45),
        (349, 189, -5, 47, 44),
        (367, 185, -2, 62, 49),
        (391, 181, 1, 53, 51),
        (422, 178, 1, 39, 39),
        (457, 175, 1, 26, 27),
        (473, 175, 2, 23, 28),
        (491, 175, 4, 23, 35),
        (515, 174, 4, 21, 43),
        (531, 174, 4, 17, 39),
        (542, 174, 4, 7, 32),
    ]
    loft(
        "Braço e palma " + ("D" if s < 0 else "E"),
        [(s * x, y, d, r, z) for x, y, d, r, z in arm],
        "skin",
        "body",
        (572, 376),
        axis=0,
        fn=muscle,
        count=84,
        steps=5,
    )
    for i, (length, dep, dy) in enumerate([(77, 32, 2), (88, 11, 0), (82, -10, -2), (67, -30, -4)]):
        x = 530
        w = 10.9 - i * 0.6
        rows = [
            (x - 11, 174 + dy, dep, 14, 12),
            (x + 5, 173 + dy, dep, 12, 11),
            (x + length * 0.39, 174 + dy, dep * 1.1, w, w),
            (x + length * 0.56, 178 + dy, dep * 1.13, w - 1, w),
            (x + length * 0.82, 182 + dy, dep * 1.18, 8, 8),
            (x + length - 4, 186 + dy, dep * 1.21, 6.6, 7),
            (x + length, 186 + dy, dep * 1.21, 1, 2),
        ]
        loft(
            "Dedo " + str(i + 1),
            [(s * x, y, d, r, z) for x, y, d, r, z in rows],
            "skin",
            "body",
            (128, 72),
            axis=0,
            count=24,
            steps=3,
        )
        ball(
            "Unha",
            (s * (x + length - 10), 178 + dy, dep * 1.2),
            (7.5, 2.1, 5.5),
            "ear",
            angle=0.23 * s,
            n=16,
        )
    tube(
        "Polegar",
        [
            (s * 484, 178, 24, 17),
            (s * 499, 180, 40, 16),
            (s * 512, 190, 59, 13),
            (s * 527, 192, 68, 11),
            (s * 536, 191, 69, 8),
            (s * 540, 191, 69, 2),
        ],
        1,
        "skin",
        24,
        4,
    )
    ball("Unha do polegar", (s * 529, 187, 76), (8, 5, 2), "ear", n=16)
    # Knees, exposed skin and shin
    loft(
        "Perna",
        [
            (s * x, y, d, w, h)
            for x, y, d, w, h in [
                (84, 460, 0, 74, 90),
                (94, 526, 0, 89, 102),
                (105, 625, 2, 82, 90),
                (115, 690, 7, 65, 72),
                (119, 737, 10, 60, 62),
                (119, 754, 12, 65, 69),
                (122, 775, 2, 65, 61),
                (123, 830, -5, 57, 65),
                (128, 921, -8, 41, 50),
            ]
        ],
        "skin",
        "legs",
        (482, 524),
        count=64,
    )

section("02 • Cabeça e expressão")


def face(x, y, d, a, t, row):
    k = max(cos(a), 0)
    d += k * (
        8 * bump(abs(x), 30, 12) * bump(y, 56, 11)
        - 10 * bump(abs(x), 18, 12) * bump(y, 44, 7)
        + 6 * bump(x, 0, 8) * bump(y, 36, 16)
        - 13 * bump(x, 0, 32) * bump(y, 76, 12)
    )
    return x, y, d


loft(
    "Crânio e maçãs do rosto",
    [
        (0, 8, 47, 2, 4),
        (0, 10, 47, 13, 18),
        (0, 17, 48, 24, 30),
        (0, 29, 47, 33, 39),
        (0, 39, 47, 37, 44),
        (0, 51, 48, 41, 45),
        (0, 60, 49, 43, 47),
        (0, 76, 49, 46, 42),
        (0, 92, 50, 49, 46),
        (0, 105, 56, 48, 46),
        (0, 116, 60, 32, 38),
        (0, 120, 57, 3, 5),
    ],
    "skin",
    "face",
    (488, 244),
    fn=face,
    count=96,
    steps=6,
)
loft(
    "Mandíbula projetada",
    [
        (0, 84, 94, 27, 13),
        (0, 89, 92, 39, 23),
        (0, 97, 87, 50, 34),
        (0, 108, 88, 52, 39),
        (0, 118, 88, 44, 37),
        (0, 126, 88, 28, 27),
        (0, 129, 90, 6, 11),
    ],
    "skin",
    "front",
    (276, 112),
    count=64,
)
for s in (-1, 1):
    ball("Queixo", (s * 11, 110, 116), (18, 14, 13), "skin", "front", n=32)
    ball("Orelha", (s * 44, 58, 46), (10, 16, 10), "skin", "front", s * 0.24, n=30)
    ball("Concha da orelha", (s * 46, 59, 55), (5, 10, 2), "ear", "front", angle=s * 0.25)
    ring("Argola de latão", s * 51, 73, 51, 6.5, 8, 1.65, "gold", s * 3)
    ball("Órbita", (s * 18.5, 44, 87), (11.7, 6.2, 5.5), "shadow", angle=-s * 0.23)
    ball("Olho bioluminescente", (s * 18, 44, 93), (5.1, 3.1, 2.8), "iris", angle=-s * 0.23)
    tube(
        "Supercílio",
        [
            (s * 2, 35, 87, 5),
            (s * 9, 37, 89, 6),
            (s * 20, 34, 84, 6),
            (s * 29, 31, 73, 5),
            (s * 34, 35, 64, 2),
        ],
        1,
        "ear",
        16,
    )
    tube(
        "Pálpebra",
        [(s * 6, 47, 91, 1), (s * 15, 49, 92, 1.35), (s * 26, 46, 88, 2.4), (s * 31, 42, 74, 1)],
        1,
        "skin",
    )
    tube(
        "Sulco nasolabial",
        [
            (s * 11, 55, 96, 5),
            (s * 21, 60, 95, 6),
            (s * 28, 70, 94, 8),
            (s * 37, 89, 97, 8),
            (s * 42, 102, 110, 3),
        ],
        1,
        "skin",
        20,
    )
    ball("Asa nasal", (s * 7, 54, 98), (7, 5.2, 7), "skin", "front", n=24)
    ball("Narina", (s * 6, 56, 104), (3, 1.8, 1.4), "shadow", angle=s * 0.33, n=16)
ball("Nariz", (0, 48, 98), (6, 10, 9), "skin", "front", n=26)
loft(
    "Boca aberta",
    [(0, 60, 98, 9, 3), (0, 64, 98, 17, 6), (0, 76, 99, 23, 7), (0, 86, 100, 26, 7), (0, 91, 100, 20, 8)],
    "shadow",
    count=40,
)
tube(
    "Gengiva superior",
    [(x, 62 + 0.021 * x * x, 105 - 0.014 * x * x, 4.1) for x in range(-21, 22, 3)],
    1,
    "gum",
    16,
    3,
)
for top in (True, False):
    sign = 1 if top else -1
    for i in range(-4, 5):
        x = i * (4.8 if top else 5.1)
        y = (63 + 8 * (i / 4) ** 2) if top else (84 + 3 * (i / 4) ** 2)
        depth = 108 - 0.012 * x * x
        length = (
            (8 if top else 6)
            + rng.uniform(-2, 2)
            + (4 if abs(i) == 3 else 0)
            - (2.7 if i in (-2, 1) else 0)
        )
        tube(
            "Presa",
            [
                (x, y - 2 * sign, depth, 2.25),
                (x, y + 2 * sign, depth + 1, 1.85),
                (x * 0.95 + rng.uniform(-1, 1), y + length * sign, depth + 2, 0.45),
            ],
            1,
            "ivory",
            12,
            3,
        )
tube(
    "Lábio inferior",
    [(-32, 96, 109, 3), (-24, 91, 113, 5), (0, 87, 115, 4), (24, 91, 113, 5), (32, 96, 109, 3)],
    1,
    "lip",
    16,
)


# Fuse the brows, bridge, zygomatic folds, ears and projecting jaw into one
# continuous sculpt. Resample the calibrated views on the new surface.
def fuse_head():
    parts = [
        o
        for o in group.objects
        if o.name.split(".")[0]
        in {
            "Crânio e maçãs do rosto",
            "Mandíbula projetada",
            "Queixo",
            "Orelha",
            "Supercílio",
            "Sulco nasolabial",
            "Asa nasal",
            "Nariz",
            "Lábio inferior",
        }
    ]
    bpy.ops.object.select_all(action="DESELECT")
    for ob in parts:
        ob.select_set(True)
    head = parts[0]
    bpy.context.view_layer.objects.active = head
    bpy.ops.object.join()
    head.name = "Cabeça • escultura"
    head.data.remesh_voxel_size = 1.15 * K
    bpy.ops.object.voxel_remesh()
    smooth = head.modifiers.new("Transições", "SMOOTH")
    smooth.factor = 0.68
    smooth.iterations = 6
    bpy.ops.object.modifier_apply(modifier=smooth.name)
    mesh = head.data
    mesh.materials.clear()
    mesh.materials.append(material("skin", True))
    mesh.polygons.foreach_set("use_smooth", np.ones(len(mesh.polygons), dtype=bool))
    # The reference is sharpest on the front. Force the rear to keep its own projection.
    while mesh.uv_layers:
        mesh.uv_layers.remove(mesh.uv_layers[0])
    uv = mesh.uv_layers.new()
    regions = []
    for rear in [False, True]:
        w, h = 480, 560
        ox, oy = reserve(w + 8, h + 8)
        regions.append((ox + 4, oy + 4))
        y, x = np.mgrid[0:h, 0:w]
        y = y / 4
        x = x / 4 - 60
        base = rgb("skin")
        if rear:
            c = sample(turn, 1122 + x * 0.394, 9 + (y - 8) * 0.3935, base)
        else:
            c = sample(front, x + 627, y, base)
        relief[oy // 2 + 2 : oy // 2 + 2 + h // 2, ox // 2 + 2 : ox // 2 + 2 + w // 2] = (
            np.random.default_rng(71).normal(0, 0.043, (h // 2, w // 2))
        )
        freckle = np.random.default_rng(27).normal(0, 0.022, x.shape)
        wear = 0.022 * np.cos(x * 0.87 + y * 0.45) * np.cos(y * 1.92 + x * 0.61)
        c = np.clip(c * 0.81 + base * 0.19 + (freckle + wear)[..., None], 0, 1)
        atlas[oy : oy + h + 8, ox : ox + w + 8, :3] = np.pad(c, ((4, 4), (4, 4), (0, 0)), mode="edge")
    for face in mesh.polygons:
        u, v = regions[int(face.center.y > -K * 44)]
        for li in face.loop_indices:
            co = mesh.vertices[mesh.loops[li].vertex_index].co
            uv.data[li].uv = ((u + (co.x / K + 60) * 4) / N, (v + (1035 - co.z / K) * 4) / N)
    head.select_set(False)


fuse_head()

section("03 • Cracas")


def shell(p, normal, r):
    # Hollow calcareous rims with a recessed opening.
    center = Vector(p)
    up = Vector(normal).normalized()
    x = up.orthogonal().normalized()
    y = up.cross(x)
    grid = []
    for height, radius in [
        (-0.45, 1.18),
        (0.16, 1),
        (0.65, 0.72),
        (0.78, 0.66),
        (0.81, 0.52),
        (0.68, 0.43),
        (0.17, 0.39),
    ]:
        ringpts = []
        for a in np.linspace(0, tau, 25):
            ringpts.append(
                center
                + r
                * (
                    (x * cos(a) + y * sin(a)) * (radius + 0.044 * cos(9 * a))
                    + up * (height + 0.07 * sin(4 * a))
                )
            )
        grid.append(ringpts)
    surface("Craca • borda", grid, "barnacle", caps=False)
    ball("Craca • miolo", center + up * (0.24 * r), (r * 0.39,) * 3, "shadow", n=12)


for x, y, d, n, r in [
    (-365, 174, 45, (0, -0.25, 1), 13),
    (-350, 160, 45, (0, -0.35, 1), 8),
    (-377, 161, 40, (0, -0.38, 1), 8),
    (-393, 188, 48, (0, 0.16, 1), 8),
    (-402, 214, 28, (0, 0.6, 0.7), 13),
    (-379, 226, 18, (0, 0.9, 0.5), 9),
    (-408, 151, 31, (0, -0.8, 0.55), 8),
    (-451, 149, 12, (0, -1, 0.3), 6),
    (-228, 125, 11, (0, -1, 0.2), 8),
    (-204, 124, 1, (0, -1, 0.3), 6),
    (-314, 189, 53, (0, 0, 1), 8),
    (-327, 197, 45, (0, 0.15, 1), 6),
    (-128, 726, 73, (0, -0.2, 1), 8),
    (-143, 733, 71, (-0.2, 0, 1), 6),
    (-113, 754, 80, (0, 0, 1), 5),
    (-350, 162, -43, (0, -0.2, -1), 9),
    (-281, 151, -40, (0, -0.4, -1), 8),
]:
    shell((x, y, d), n, r)
    for j in range(2):
        shell(
            (x + rng.choice([-1, 1]) * r, y + rng.uniform(-1, 1) * r, d - 1),
            n,
            r * rng.uniform(0.28, 0.48),
        )

section("04 • Tecido rasgado")


def jacket(x, y, d, a, t, row):
    # Front seam diverges to reveal the ribs on the character's left.
    frontness = max(cos(a), 0)
    opening = frontness * (0.08 + 0.25 * bump(y, 315, 73) + 0.72 * bump(y, 113, 66))
    angle = a + (opening if a < pi else -opening) + 0.26 * bump(y, 314, 105) * frontness
    r = row[3] + sin(12 * a + y * 0.014) * 4 + sin(25 * a - y * 0.021) * 2 + sin(47 * a + y * 0.04)
    depth = row[4] + (r - row[3]) * 0.8
    return r * sin(angle), y + sin(9 * a) * 3 + sin(17 * a + y * 0.04) * 2, depth * cos(angle)


vestrows = [
    (0, 108, 0, 103, 80),
    (0, 125, 0, 128, 100),
    (0, 153, 0, 142, 122),
    (0, 188, 0, 156, 135),
    (0, 229, 0, 175, 139),
    (0, 260, 0, 187, 144),
    (0, 300, 0, 191, 153),
    (0, 339, 0, 196, 162),
    (0, 372, 0, 203, 165),
    (0, 390, 0, 201, 158),
    (0, 406, 0, 188, 154),
    (0, 417, 0, 190, 152),
    (0, 431, 0, 169, 147),
]
grid = []
for row in curve(vestrows, 6):
    y = row[1]
    grid.append([jacket(0, y, 0, a, 0, row) for a in np.linspace(0, tau, 177)])
coat = surface("Camisa • listras verticais", grid, "vest", "vest", (1330, 500), False, False)
coat.modifiers.new("Espessura da lona", "SOLIDIFY").thickness = 0.005
for k in (0, -1):
    tube("Bainha aberta", [row[k] for row in grid], 2.2, "thread", 8, 1)
for y, x1, x2 in [(273, 31, 60), (294, 22, 77), (318, 15, 89), (340, 22, 84), (361, 33, 71)]:
    d = 139 + (y - 273) * 0.22
    tube(
        "Costela à vista",
        [
            (x1 - 15, y - 4, d - 5, 6),
            (x1 + 9, y, d + 1, 6),
            (x2 - 8, y + 3, d - 12, 5),
            (x2 + 11, y + 11, d - 25, 4),
        ],
        1,
        "skin",
        16,
    )
for s in (-1, 1):
    # The outer shoulders are exposed under a ragged strip of fabric.
    edge = [
        (s * 85, 119, 54),
        (s * 108, 135, 77),
        (s * 124, 158, 63),
        (s * 135, 207, 70),
        (s * 139, 245, 68),
        (s * 155, 280, 64),
        (s * 164, 297, 64),
    ]
    tube("Costura da cava", edge, 1.7, "thread", 10, 4)

    def hem(x, y, d, a, t, row):
        rag = 10 * sin(9 * a + 1.8) + 15 * cos(17 * a) + 7 * cos(28 * a) + 9 * cos(37 * a)
        return (
            x + sin(a * 18 + y * 0.025) * 2,
            y + rag * t**4 - bump(cos(a), 1, 0.48) * 43 * t**3,
            d + 3 * cos(17 * a + 0.015 * y),
        )

    loft(
        "Calça de lona",
        [
            (s * x, y, d, r, z)
            for x, y, d, r, z in [
                (82, 476, 0, 80, 110),
                (87, 513, 0, 92, 114),
                (94, 554, 0, 98, 118),
                (99, 600, -1, 111, 112),
                (105, 650, 2, 105, 96),
                (109, 698, 5, 88, 89),
                (111, 727, 6, 82, 86),
            ]
        ],
        "cloth",
        "legs",
        (646, 360),
        fn=hem,
        count=144,
        steps=6,
    )

    def boot(x, y, d, a, t, row):
        return x + 1.8 * sin(5 * a + y * 0.18), y + sin(4 * a) * 1.5, d

    bootrows = [
        (s * x, y, d, r, z)
        for x, y, d, r, z in [
            (122, 803, -1, 57, 67),
            (122, 822, -1, 70, 73),
            (124, 839, -1, 70, 71),
            (128, 866, -3, 58, 62),
            (127, 883, -2, 60, 64),
            (128, 905, 2, 54, 63),
            (128, 931, 17, 56, 82),
            (130, 953, 30, 63, 105),
            (132, 975, 33, 68, 120),
            (133, 1004, 32, 69, 124),
            (133, 1015, 32, 70, 124),
        ]
    ]
    loft("Bota de couro", bootrows, "boot", "legs", (606, 316), fn=boot, power=0.75)
    loft(
        "Cano dobrado",
        [
            (s * 123, 819, 0, 69, 74),
            (s * 124, 825, 0, 73, 77),
            (s * 126, 847, 0, 69, 75),
            (s * 129, 868, 0, 76, 77),
            (s * 129, 871, 0, 71, 74),
        ],
        "boot",
        "legs",
        (442, 84),
        fn=boot,
        power=0.86,
    )
    loft(
        "Solado",
        [
            (s * 133, 1006, 32, 69, 125),
            (s * 133, 1010, 32, 73, 127),
            (s * 133, 1028, 32, 74, 128),
            (s * 133, 1035, 32, 71, 124),
        ],
        "sole",
        "legs",
        (485, 56),
        power=0.71,
    )
    for i in range(5):
        y = 840 + i * 20
        p = 76 - 11 * sin(i * pi / 4)
        for j in (-1, 1):
            x = s * 125 + j * 25
            ring("Ilhós", x, y, p - 3, 4, 4, 1.7, "brass", 0, 16)
            if i < 4:
                tube(
                    "Cadarço",
                    [
                        (x, y, p, 2.6),
                        (s * 125, y + 10, p + 6, 2.7),
                        (s * 125 - j * 25, y + 21, 76 - 11 * sin((i + 1) * pi / 4), 2.7),
                    ],
                    1,
                    "thread",
                )
    tube(
        "Biqueira",
        [
            (s * 133 + 66 * sin(a), 970 + 14 * abs(sin(a)), 31 + 119 * cos(a))
            for a in np.linspace(-1.45, 1.45, 31)
        ],
        2,
        "hide",
        10,
        1,
    )

section("05 • Correias e insígnia")


def strap(name, points, width, mat, mode="front", res=(60, 340)):
    rows = []
    line = list(curve(points, 6))
    for i, p in enumerate(line):
        t = line[min(i + 1, len(line) - 1)] - line[max(i - 1, 0)]
        perp = np.array([t[1], -t[0], 0])
        perp = perp / np.linalg.norm(perp)
        rows.append(
            [
                p + perp * width * u + np.array([0, 0, 1 - u * u]) * np.sign(p[2]) * 3
                for u in np.linspace(-1, 1, 9)
            ]
        )
    ob = surface(name, rows, mat, mode, res, False, False)
    ob.modifiers.new("Couro", "SOLIDIFY").thickness = 0.009
    return rows


strap(
    "Correia diagonal",
    [
        (-126, 113, 61),
        (-105, 136, 94),
        (-89, 177, 125),
        (-73, 223, 145),
        (-30, 238, 153),
        (32, 253, 150),
        (76, 269, 141),
        (129, 302, 112),
        (164, 326, 80),
    ],
    10,
    "strap",
    res=(74, 455),
)
strap(
    "Tirante",
    [(-75, 218, 149), (-51, 267, 152), (-20, 316, 151), (5, 367, 163), (38, 425, 154)],
    11,
    "strap",
)
strap(
    "Correia dorsal",
    [
        (115, 158, -83),
        (87, 208, -118),
        (32, 263, -144),
        (-57, 319, -154),
        (-132, 363, -132),
        (-179, 386, -78),
    ],
    11,
    "strap",
    None,
)
# Logarithmic shell medallion with raised radial ribs
bx, by, bd = -72, 226, 160
ball("Broche", (bx, by, bd), (28, 27, 10), "brass", n=48)
ring("Aro do broche", bx, by, bd + 3, 26, 26, 2, "gold")
for i in range(15):
    a = i * tau / 15
    tube(
        "Nervura",
        [
            (
                bx + r * cos(a + r * 0.025),
                by + r * sin(a + r * 0.025),
                bd + 10 - (r / 26) ** 2 * 6,
                1.4 + r * 0.018,
            )
            for r in range(12, 27, 3)
        ],
        1,
        "gold",
        8,
        2,
    )
tube(
    "Espiral",
    [
        (bx + (0.8 + a * 1.56) * cos(a), by + (0.8 + a * 1.56) * sin(a), bd + 11, 2)
        for a in np.linspace(0, 10, 68)
    ],
    2,
    "gold",
    10,
    1,
)
for i in range(3):
    x, y, d = ((-9, 234, 155), (37, 252, 155), (-26, 305, 159))[i]
    ball("Rebite", (x, y, d), (4, 4, 6), "gold", n=14)
section("06 • Cinturão")


def sash(x, y, d, a, t, row):
    return x + sin(a) * 3 * sin(t * 19 + a * 5), y + 6 * sin(a * 3 + 1), d + 4 * cos(t * 21 + a * 6)


loft(
    "Faixa escarlate",
    [(0, 403, 0, 182, 150), (0, 417, 0, 195, 160), (0, 438, 0, 197, 162), (0, 458, 0, 189, 149)],
    "scarf",
    "body",
    (1150, 108),
    fn=sash,
    count=130,
    steps=7,
)
loft(
    "Cinto largo",
    [
        (0, 439, 0, 183, 157),
        (0, 441, 0, 192, 165),
        (0, 458, 0, 193, 167),
        (0, 496, 0, 191, 161),
        (0, 514, 0, 185, 153),
        (0, 520, 0, 176, 150),
    ],
    "hide",
    "body",
    (1200, 145),
    count=105,
)
for y, r, z in [(443, 193, 166), (508, 189, 158)]:
    tube("Debrum", [(r * sin(a), y, z * cos(a)) for a in np.linspace(0, tau, 100)], 1.9, "strap", 8, 1)
for x in (87, 119, 147):
    ring("Furo do cinto", x, 476, 168 * sqrt(1 - (x / 193) ** 2), 6, 6, 1.8, "brass", -4, 18)
tube(
    "Fivela",
    [
        (x, y, 171 - x * 0.08, 5.3)
        for x, y in [
            (-31, 477),
            (-29, 449),
            (-25, 441),
            (15, 442),
            (62, 445),
            (67, 451),
            (65, 485),
            (61, 515),
            (54, 520),
            (1, 517),
            (-32, 513),
            (-34, 508),
            (-31, 477),
        ]
    ],
    5,
    "brass",
    16,
    5,
)
tube("Pino", [(-41, 473, 176), (-21, 475, 178), (5, 475, 173)], 4, "gold", 14)
loft(
    "Bolsa",
    [
        (-109, 445, 137, 31, 15),
        (-111, 452, 137, 37, 21),
        (-114, 483, 137, 36, 24),
        (-119, 531, 136, 34, 24),
        (-121, 540, 137, 30, 16),
    ],
    "hide",
    "front",
    (220, 160),
    power=0.42,
    count=48,
)
loft(
    "Aba",
    [
        (-111, 447, 153, 38, 9),
        (-111, 469, 156, 38, 11),
        (-111, 482, 157, 32, 10),
        (-111, 492, 157, 12, 8),
    ],
    "strap",
    "front",
    (164, 90),
    power=0.65,
    count=48,
)
ball("Fecho", (-112, 482, 170), (7, 7, 4), "gold")
for i in range(10):
    ring("Elo", -143 + 8 * i, 542 + 15 * sin(i * pi / 9) - i, 132, 5, 7, 1.5, "brass", 3 * (-1) ** i, 16)
for i, (xx, end) in enumerate([(-187, 723), (-154, 662)]):
    loft(
        "Ponta da faixa",
        [
            (-155, 423, 94, 11, 10),
            (-175, 457, 104, 23, 18),
            (-190, 498, 104, 24, 17),
            (xx - 20, 562, 106, 17, 11),
            (xx - 25, 628, 99, 19, 10),
            (xx - 27, end, 90, 7, 4),
        ],
        "scarf",
        "front",
        (220, 370),
        fn=lambda x, y, d, a, t, row: (x, y + t**5 * 18 * cos(6 * a), d + sin(t * 12) * 6),
        count=44,
    )

section("07 • Canhão destacável")
# Hollow cast barrel. Cylinder axis follows the horizontal reference strip.
loft(
    "Canhão",
    [
        (x, 1146, 0, r, r)
        for x, r in [
            (-354, 74),
            (-331, 76),
            (-296, 73),
            (-258, 69),
            (-161, 64),
            (-80, 65),
            (69, 69),
            (198, 74),
            (289, 79),
            (310, 79),
            (328, 57),
            (337, 22),
            (335, 1),
        ]
    ],
    "steel",
    "cannon",
    (860, 474),
    axis=0,
    count=104,
)
barrel = bpy.data.objects["Canhão"].data
bm = bmesh.new()
bm.from_mesh(barrel)
bmesh.ops.delete(
    bm,
    geom=[f for f in bm.faces if len(f.verts) > 10 and f.calc_center_median().x < 0],
    context="FACES_ONLY",
)
bm.to_mesh(barrel)
bm.free()
loft(
    "Alma escura",
    [(-367, 1146, 0, 62, 62), (-351, 1146, 0, 61, 61), (-278, 1146, 0, 57, 57), (-220, 1146, 0, 2, 2)],
    "shadow",
    axis=0,
    count=104,
)
bore = bpy.data.objects["Alma escura"].data
bm = bmesh.new()
bm.from_mesh(bore)
bmesh.ops.delete(
    bm,
    geom=[f for f in bm.faces if len(f.verts) > 10 and f.calc_center_median().x < -360 * K],
    context="FACES_ONLY",
)
bmesh.ops.reverse_faces(bm, faces=list(bm.faces))
bm.to_mesh(bore)
bm.free()
for i, (x, r, w) in enumerate([(-358, 78, 18), (-116, 76, 32), (90, 77, 24), (283, 87, 24)]):
    rows = [
        [(x + a * w, 1146 + r * b * sin(t), r * b * cos(t)) for t in np.linspace(0, tau, 97)]
        for a, b in [
            (-0.45, 0.78),
            (-0.55, 0.87),
            (-0.48, 0.98),
            (-0.31, 1.015),
            (0.31, 1.015),
            (0.48, 0.98),
            (0.5, 0.85),
        ]
    ]
    surface("Abraçadeira", rows, "brass" if i else "steel", "cannon", (110, 510), caps=False)
    for a in np.linspace(0, tau, 13)[:-1]:
        ball("Rebite do canhão", (x, 1146 + r * sin(a), r * cos(a)), (4, 5, 5), "brass", n=14)
ball("Cascavel", (344, 1146, 0), (23, 24, 24), "brass", n=40)

# Texture storage is embedded in both deliverables. Keep the individual parts editable.
gy, gx = np.gradient(relief)
factor = 0.5 / np.sqrt(1 + gx * gx + gy * gy)
normals = np.stack([0.5 - gx * factor, 0.5 - gy * factor, 0.5 + factor, np.ones_like(gx)], axis=-1)
normal.pixels.foreach_set(normals.ravel())
normal.update()
normal.pack()
bake.colorspace_settings.name = "sRGB"
atlas[:, :, :3] = np.power(atlas[:, :, :3], 2.2)
bake.pixels.foreach_set(atlas.ravel())
bake.update()
bake.pack()
bpy.context.view_layer.update()
for o in scene.objects:
    if o.type == "MESH":
        center = sum((Vector(corner) for corner in o.bound_box), Vector()) / 8
        for v in o.data.vertices:
            v.co -= center
        o.location = center
holder = bpy.data.objects.new("Canhão • conjunto", None)
group.objects.link(holder)
holder.location = xyz((0, 1146, 0))
for ob in group.objects:
    if ob.type == "MESH":
        ob["detachable"] = True
        ob.parent = holder
        ob.location -= holder.location
bpy.context.view_layer.update()
for area in bpy.context.screen.areas:
    if area.type == "VIEW_3D":
        view = area.spaces.active
        view.overlay.show_overlays = False
        view.shading.type = "SOLID"
        view.shading.color_type = "TEXTURE"
        view.region_3d.view_rotation = Vector((0, 1, 0)).to_track_quat("-Z", "Y")
        view.region_3d.view_perspective = "ORTHO"
        view.region_3d.view_location = (0, 0, 0.87)
        view.region_3d.view_distance = 4.6
bpy.ops.object.select_all(action="DESELECT")
bpy.context.view_layer.objects.active = None
bpy.ops.wm.save_as_mainfile(filepath=str(DEST / "zombie-gunner.blend"), compress=True)
bpy.ops.export_scene.gltf(
    filepath=str(DEST / "zombie-gunner.glb"),
    export_format="GLB",
    export_extras=True,
    export_animations=False,
    export_yup=True,
    export_apply=True,
    export_image_format="AUTO",
)
print("Atlas height", max(r[1] + r[2] for r in shelves))
