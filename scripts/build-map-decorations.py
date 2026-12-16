"""Build the large map props. Run with Blender --background --python scripts/build-map-decorations.py."""
import math
from contextlib import contextmanager
from pathlib import Path
from random import Random

import bmesh
import bpy
from mathutils import Euler, Vector

OUT = Path(__file__).resolve().parents[1] / "assets" / "map-tiles"
PALETTE = {
    "rock": 0x3A5058, "sediment": 0x495A5A,
    "rust": 0xA45C49, "iron": 0x584945, "teal": 0x648580, "paint": 0xABB7AE,
    "navy": 0x334853, "glass": 0x3D7983, "black": 0x29363D,
    "wood": 0x88654F, "dark_wood": 0x593E38, "gold": 0xE8BA5C, "bronze": 0xA57940,
    "orange": 0xD89954, "red": 0xBF6050, "turquoise": 0x6BBFAD, "pink": 0xD88C9F,
    "lavender": 0x9989CA, "purple": 0x63558D, "bone": 0xC2B393, "ivory": 0xE7D8B5,
    "ruby": 0xCA6D78,
    "bag_black": 0x202629, "bag_fold": 0x333C40, "bag_crease": 0x49545B,
    "rubber": 0x292C2C, "dull_metal": 0x92958A,
    "olive_glass": 0x698351, "aqua_glass": 0x6E9F99, "amber_glass": 0xA67546,
    "tin": 0x8C9B98, "tin_dark": 0x687E7D, "tin_highlight": 0xA6AD9E,
    "container_red": 0xA65749, "container_ridge": 0xBD7560, "burial_sand": 0x6D7060,
}
TRIANGLE_BUDGET = 2400


class Prop:
    def __init__(self, large, seed):
        self.large = large
        self.rng = Random(seed)
        self.vertices = []
        self.faces = []
        self.colors = []

    def mesh(self, vertices, faces, colors):
        offset = len(self.vertices)
        self.vertices.extend(Vector(v) for v in vertices)
        self.faces.extend(tuple(offset + i for i in face) for face in faces)
        self.colors.extend([colors] * len(faces) if isinstance(colors, str) else colors)

    def rings(self, rings, color, cap=True, closed=False):
        width = len(rings[0])
        faces = []
        steps = len(rings) if closed else len(rings) - 1
        for row in range(steps):
            a, b = row * width, ((row + 1) % len(rings)) * width
            for i in range(width):
                j = (i + 1) % width
                faces.append((a + i, a + j, b + j, b + i))
        if cap and not closed:
            faces.extend([tuple(reversed(range(width))), tuple(range(steps * width, (steps + 1) * width))])
        self.mesh([v for ring in rings for v in ring], faces, color)

    def prism(self, outline, bottom, top, color):
        self.rings([[(x, y, height) for x, y in outline] for height in (bottom, top)], color)

    def box(self, at, dimensions, color, angles=(0, 0, 0)):
        x, y, z = (d / 2 for d in dimensions)
        matrix = Euler(angles).to_matrix()
        self.rings([
            [Vector(at) + matrix @ Vector(v) for v in [(-x, -y, h), (x, -y, h), (x, y, h), (-x, y, h)]]
            for h in (-z, z)
        ], color)

    def lathe(self, profile, at, color, sides=10, angles=(0, 0, 0), closed=False):
        matrix = Euler(angles).to_matrix()
        ticks = [i * math.tau / sides for i in range(sides)]
        self.rings([
            [Vector(at) + matrix @ Vector((radius * math.cos(a), radius * math.sin(a), z)) for a in ticks]
            for radius, z in profile
        ], color, closed=closed)

    def tube(self, points, radii, color, sides=6):
        points = list(map(Vector, points))
        rings = []
        for i, (point, radius) in enumerate(zip(points, radii)):
            axis = points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]
            frame = axis.to_track_quat("Z", "Y")
            rings.append([
                point + frame @ Vector((radius * math.cos(a), radius * math.sin(a), 0))
                for a in (j * math.tau / sides for j in range(sides))
            ])
        self.rings(rings, color)

    def blob(self, at, dimensions, color, yaw=0):
        matrix = Euler((0, 0, yaw)).to_matrix()
        x, y, z = (d / 2 for d in dimensions)
        self.rings([
            [Vector(at) + matrix @ Vector((r * x * math.cos(a), r * y * math.sin(a), t * z))
             for a in ((j + phase) * math.tau / 7 for j in range(7))]
            for t, r, phase in [(-1, .57, 0), (-.15, 1, 0), (.64, .8, .5), (1, .35, .5)]
        ], color)

    def body(self, profiles, color, sides=10):
        self.rings([
            [(width * math.cos(a), y, z + height * math.sin(a))
             for a in (i * math.tau / sides for i in range(sides))]
            for y, z, width, height in profiles
        ], color)

    @contextmanager
    def tilt(self, angles, pivot=(0, 0, 0), shift=(0, 0, 0)):
        start = len(self.vertices)
        frame = Euler(angles).to_matrix()
        pivot = Vector(pivot)
        offset = Vector(shift) + pivot
        yield
        self.vertices[start:] = [offset + frame @ (v - pivot) for v in self.vertices[start:]]

    def torn_tube(self, profiles, color, thickness=.026, sides=12, torn_start=True, torn_end=True):
        """Open, double-walled shell. The break uses the same tear on both sides of the metal."""
        ticks = [i * math.tau / sides for i in range(sides)]
        tears = [.035, -.045, .079, -.077, .028, -.025, .064, -.078, .032, -.02, .07, -.06]
        outer, inner = [], []
        for index, (y, z, width, height) in enumerate(profiles):
            torn = (index == 0 and torn_start) or (index == len(profiles)-1 and torn_end)
            edge = [y + tears[i % len(tears)] if torn else y for i in range(sides)]
            outer.append([(width*math.cos(a), b, z + height*math.sin(a)) for a, b in zip(ticks, edge)])
            inner.append([((width-thickness)*math.cos(a), b, z + (height-thickness)*math.sin(a))
                          for a, b in zip(ticks, edge)])
        rings = outer + list(reversed(inner))
        faces, colors = [], []
        for row in range(len(rings)):
            a, b = row*sides, ((row+1) % len(rings))*sides
            if row in (len(outer)-1, len(rings)-1):
                band_color = "rust"
            else:
                band_color = color if row < len(outer)-1 else "black"
            for i in range(sides):
                j = (i+1) % sides
                faces.append((a+j, a+i, b+i, b+j))
                colors.append(band_color)
        self.mesh([vertex for ring in rings for vertex in ring], faces, colors)

    def shard(self, at, length, width, color, angles=(0, 0, 0)):
        outline = [(-.49*width, -.46*length), (.36*width, -.50*length), (.51*width, .01*length),
                   (.14*width, .47*length), (-.11*width, .29*length), (-.48*width, .48*length)]
        with self.tilt(angles, shift=at):
            self.prism(outline, -.013, .03, color)

    def drift(self, at, length, width, height, yaw=0, color="sediment"):
        """Low, irregular sediment bank that can cover the downhill side of a wreck."""
        frame = Euler((0, 0, yaw)).to_matrix()
        shape = [(.54, -.16), (.39, .36), (.12, .48), (-.31, .41),
                 (-.52, .12), (-.37, -.39), (-.12, -.51), (.36, -.43)]
        face_levels = [(1, 0, -.012), (.81, .045, height*.57), (.38, .11, height)]
        self.rings([
            [Vector(at) + frame @ Vector(((r*x + dx)*length, r*y*width, z)) for x, y in shape]
            for r, dx, z in face_levels
        ], color)

    def rubble(self, spots):
        for x, y in spots:
            length = self.rng.uniform(.12, .26)
            self.blob((x, y, .06), (length, length * .75, .12), "rock", self.rng.random() * math.tau)


def ship_hull(p, outline, keel_z):
    # The open end is the break. Both rails taper into exposed framing there.
    lower = [(x*.70, y, keel_z) for x, y, _ in outline]
    outer = [(x, y, z) for x, y, z in outline]
    inside = [(x*.89, y, z-.029) for x, y, z in outline]
    bilge = [(x*.71, y, keel_z+.055) for x, y, _ in outline]
    for edge in range(len(outline) - 1):
        aft = edge + 1
        for low, high, color in [(lower, outer, "rust"), (outer, inside, "teal"), (inside, bilge, "dark_wood")]:
            p.mesh([low[edge], low[aft], high[aft], high[edge]], [(0, 1, 2, 3)], color)
    p.mesh(bilge, [tuple(range(len(outline)))], "wood")


def shipwreck(p):
    with p.tilt((.30, -.21, -.07), pivot=(0, -.26, .11), shift=(-.046, -.032, -.035)):
        bow = [(-.28, -.01, .25), (-.34, -.28, .37), (-.22, -.68, .40), (0, -.90, .38),
               (.23, -.68, .40), (.31, -.33, .35), (.29, -.20, .23), (.32, -.11, .31)]
        ship_hull(p, bow, .025)
        for y, span in [(-.62, .19), (-.49, .25), (-.36, .28), (-.21, .273)]:
            p.tube([(-span, y, .28), (-span*.78, y, .12), (0, y, .087),
                    (span*.76, y, .115), (span*.94, y, .22)], [.023] * 5, "wood", sides=5)
        for x, length, y in [(-.09, .41, -.46), (.01, .49, -.42), (.10, .30, -.5)]:
            p.shard((x, y, .167), length, .074, "wood", (.04, .06, .03))
        p.tube([(.048, -.30, .16), (-.049, -.26, .38), (-.14, -.32, .58)], [.034, .028, .017], "iron")
        p.tube([(-.17, -.36, .423), (.024, -.30, .425)], [.013, .018], "dark_wood")
    with p.tilt((-.17, .43, -.30), pivot=(.13, .42, .11), shift=(.075, .062, -.063)):
        stern = [(.36, .14, .24), (.39, .42, .31), (.37, .65, .31), (.27, .77, .29),
                 (-.15, .73, .27), (-.22, .53, .29), (-.14, .29, .17), (-.16, .21, .26)]
        ship_hull(p, stern, .05)
        p.shard((.06, .49, .188), .45, .46, "wood", (-.02, -.07, .15))
        p.shard((.21, .53, .39), .32, .40, "navy", (-.16, -.12, .07))
        p.box((.26, .60, .276), (.08, .24, .22), "paint", (.05, -.2, -.12))
        p.box((.05, .65, .294), (.36, .046, .17), "paint", (.1, 0, .04))
        for x in (-.034, .07, .179):
            p.box((x, .622, .317), (.067, .014, .068), "glass")
        p.tube([(.29, .56, .38), (.34, .57, .50), (.38, .52, .53)], [.046, .04, .035], "rust")
    p.shard((-.42, -.065, .051), .27, .13, "teal", (-.32, -.43, -.35))
    p.shard((.34, .025, .04), .22, .13, "wood", (.27, .26, -.89))
    if p.large:
        p.shard((-.49, .288, .045), .29, .085, "wood", (.1, .38, .96))
        p.shard((-.55, .08, .035), .19, .14, "rust", (.27, .22, .75))
        p.tube([(.28, -.10, .044), (.42, -.03, .07), (.48, .15, .05), (.42, .24, .038)], [.014]*4, "iron")
    p.drift((.02, -.70, 0), .72, .40, .11, -.25)
    p.drift((-.135, .61, 0), .52, .32, .13, -.36)
    p.rubble([(-.43, -.32), (.40, -.19), (-.31, .45)])


def plane_wreck(p):
    with p.tilt((.32, -.19, .06), pivot=(0, -.22, .18), shift=(.025, -.032, -.048)):
        p.body([(-.82, .16, .052, .058), (-.68, .203, .154, .12),
                (-.51, .23, .194, .155)], "paint")
        p.torn_tube([(-.54, .23, .194, .155), (-.30, .227, .203, .152), (.16, .222, .176, .141)],
                    "paint", torn_start=False)
        p.body([(-.696, .288, .096, .037), (-.565, .35, .122, .046),
                (-.41, .373, .130, .029), (-.349, .363, .086, .023)], "glass", sides=8)
        p.shard((.065, -.47, .398), .153, .037, "paint", (-.21, -.09, -.18))
        for side in (-1, 1):
            for y in (-.26, -.14, -.02):
                p.box((side*.162, y, .319), (.028, .063, .035), "navy", (0, -.44*side, 0))
        p.prism([(.13, -.229), (.59, -.104), (.526, -.04), (.63, .067), (.47, .106),
                 (.36, .067), (.13, .17)], .128, .187, "paint")
        p.prism([(-.13, -.20), (-.379, -.116), (-.29, -.051), (-.432, .018), (-.33, .10), (-.14, .18)],
                .13, .19, "paint")
        with p.tilt((0, -.14, -.06), shift=(.347, -.09, -.013)):
            p.torn_tube([(-.23, .175, .078, .07), (-.10, .177, .103, .088), (.126, .157, .072, .062)],
                        "navy", sides=10, torn_start=False, torn_end=False)
            p.tube([(0, -.234, .173), (0, -.17, .172)], [.032, .041], "rust")
            p.shard((.014, -.249, .213), .19, .032, "iron", (.2, -.38, -.22))
        for x, y, length in [(-.104, .192, .20), (.029, .207, .18), (.11, .204, .17)]:
            p.shard((x, y, .205), length, .031, "iron", (-.31, .2, x*4))
    with p.tilt((-.28, .58, -.39), pivot=(.11, .61, .17), shift=(.072, .11, -.08)):
        p.torn_tube([(.33, .193, .139, .114), (.56, .182, .117, .097), (.75, .17, .062, .059)],
                    "paint", torn_end=False)
        p.tube([(0, .54, .221), (.035, .64, .40), (.051, .77, .395)], [.072, .054, .032], "red")
        p.prism([(.047, .54), (.342, .64), (.261, .672), (.294, .762), (.05, .709)], .177, .23, "teal")
    with p.tilt((.18, -.31, 1.02), shift=(-.49, .305, .105)):
        p.shard((0, 0, 0), .50, .23, "paint")
        p.prism([(-.115, .097), (.11, .089), (.071, .148), (-.103, .166)], .029, .045, "red")
    p.shard((.523, .18, .035), .21, .086, "teal", (-.2, .18, -.44))
    if p.large:
        p.shard((-.43, -.30, .035), .25, .135, "rust", (.14, -.35, -1.1))
        p.shard((.50, .39, .045), .27, .13, "paint", (.05, .48, -.96))
    p.drift((-.027, -.66, 0), .59, .35, .13, -.12)
    p.drift((.185, .653, 0), .51, .33, .102, -.33)
    p.rubble([(-.27, -.62), (.61, .045), (-.30, .46)])


def submarine_wreck(p):
    with p.tilt((.34, -.23, .05), pivot=(0, -.19, .22), shift=(-.026, -.11, -.093)):
        p.body([(-.776, .222, .067, .068), (-.67, .245, .193, .166), (-.46, .264, .271, .238)],
               "teal", sides=12)
        p.torn_tube([(-.475, .265, .271, .238), (-.32, .267, .29, .249),
                     (.095, .261, .272, .229)], "teal", torn_start=False)
        p.rings([
            [(.278*math.cos(a), y, .267+.249*math.sin(a)) for a in (i*math.tau/12 for i in range(12))]
            for y in (-.479, -.434)
        ], "rust", cap=False)
        p.shard((-.055, -.043, .531), .325, .205, "teal", (-.14, -.26, -.04))
        p.box((-.061, -.116, .487), (.181, .224, .136), "navy", (-.20, -.24, -.01))
        p.tube([(-.109, -.068, .543), (-.176, -.127, .696), (-.260, -.238, .677)], [.027, .024, .02], "orange")
        for side in (-1, 1):
            for y in (-.37, -.215):
                p.lathe([(.049, -.008), (.052, .010), (.035, .013), (.036, -.006)],
                        (side*.249, y, .383), "bronze", sides=8, angles=(0, side*.99, 0), closed=True)
        p.tube([(.092, -.11, .433), (.106, .045, .422), (.128, .177, .395), (.208, .224, .337)],
               [.032, .027, .028, .019], "rust")
        p.tube([(-.087, -.097, .383), (-.072, .13, .379), (-.123, .241, .308)], [.019] * 3, "iron")
    with p.tilt((-.22, .46, -.27), pivot=(.04, .49, .215), shift=(.061, .128, -.065)):
        p.torn_tube([(.225, .242, .229, .206), (.454, .231, .209, .177),
                     (.626, .205, .124, .114), (.708, .191, .071, .071)], "teal", torn_end=False)
        p.prism([(.064, .49), (.345, .587), (.304, .667), (.226, .645), (.072, .68)],
                .14, .193, "navy")
        p.tube([(0, .694, .192), (.012, .816, .167)], [.051, .036], "bronze")
        p.shard((.023, .793, .202), .25, .057, "bronze", (.94, .18, -.18))
        p.shard((.078, .789, .155), .203, .055, "bronze", (.31, -.22, -1.2))
    p.shard((-.43, .12, .05), .245, .15, "teal", (-.38, -.41, -.67))
    p.shard((.32, -.072, .035), .185, .126, "rust", (.28, .12, .22))
    if p.large:
        p.tube([(.25, -.46, .09), (.42, -.32, .06), (.52, -.13, .04), (.46, .17, .06)],
               [.020, .024, .021, .018], "rust")
        p.shard((-.36, .43, .047), .28, .15, "navy", (.28, .164, -.77))
    p.drift((-.17, -.61, 0), .61, .42, .15, .43)
    p.drift((.226, .64, 0), .44, .30, .108, -.53)
    p.rubble([(.36, -.30), (-.35, .26), (.30, .73)])


def whale_fall(p):
    with p.tilt((.26, -.37, -.10), pivot=(0, -.54, .16), shift=(-.085, -.07, -.043)):
        p.blob((-.005, -.61, .136), (.36, .439, .262), "ivory")
        p.blob((.031, -.416, .208), (.36, .274, .245), "bone")
        p.blob((.18, -.521, .242), (.093, .143, .056), "iron")
        p.shard((.035, -.551, .261), .28, .048, "iron", (.08, -.19, .30))
        p.tube([(-.159, -.443, .142), (-.220, -.60, .077), (-.143, -.775, .044),
                (-.060, -.848, .024)], [.041, .043, .036, .022], "ivory")
    p.tube([(.196, -.512, .066), (.278, -.641, .057), (.220, -.805, .037), (.109, -.833, .008)],
           [.044, .043, .031, .021], "ivory")

    for i in range(11):
        if i in (3, 8):
            continue
        y = -.264 + i*.097
        x = .11 + .27 * (i/10)**1.8
        z = .206 - .16*(i/10)**1.5
        width = .142 - .067*i/10
        p.blob((x, y, z), (width, .094, width*.73), "ivory", i*.15)
        if i < 6:
            p.tube([(x, y, z), (x+.021, y-.016, z+.065)], [.026, .015], "bone", sides=5)
        if i not in (0, 1, 2, 4, 5, 6) or (i == 6 and not p.large):
            continue
        span = .33 - .026*abs(i-3)
        p.tube([(x, y, z-.013), (x+span*.55, y+.026, z-.013), (x+span, y+.081, .115),
                (x+span*.94, y+.147, .031)], [.031, .032, .028, .020], "ivory")
        p.tube([(x-.027, y, z-.024), (x-span*.40, y+.024, .083),
                (x-span*.52, y+.080, .025)], [.031, .027, .018], "bone")
    p.tube([(-.173, .05, .065), (-.285, .103, .047), (-.358, .22, .038), (-.326, .298, .009)],
           [.031, .031, .028, .019], "bone")
    p.tube([(-.15, .305, .056), (-.265, .367, .05), (-.293, .471, .016)], [.029, .030, .018], "ivory")
    if p.large:
        p.tube([(-.37, -.166, .066), (-.47, -.113, .044), (-.514, .025, .020)],
               [.043, .032, .022], "bone")
        p.blob((.519, -.175, .049), (.11, .196, .091), "ivory", -.62)
        p.blob((.025, .54, .028), (.11, .10, .090), "bone", -.31)
    p.drift((-.275, -.462, 0), .56, .30, .118, .46)
    p.drift((.246, .557, 0), .58, .345, .091, -.62)
    p.rubble([(-.36, .43), (.63, .30)])


def subsea_christmas_tree(p):
    with p.tilt((.32, -.39, -.17), pivot=(0, 0, .11), shift=(-.112, -.032, -.094)):
        p.shard((-.017, .035, .113), 1.04, .89, "iron")
        p.tube([(-.477, -.434, .13), (-.451, .423, .127), (-.133, .479, .158)],
               [.053, .060, .042], "orange", sides=5)
        p.tube([(-.45, -.42, .136), (-.454, -.381, .629), (-.366, -.301, .748),
                (-.287, .081, .692)], [.039, .037, .036, .028], "orange")
        p.tube([(-.447, .396, .165), (-.445, .367, .496), (-.392, .295, .64)],
               [.044, .039, .027], "orange")
        p.lathe([(.231, 0), (.226, .147), (.174, .196)], (0, 0, .10), "navy", sides=10)
        p.lathe([(.145, 0), (.146, .448), (.105, .524), (.105, .62)], (0, 0, .249), "teal")
        for z in (.345, .546, .738, .864):
            p.lathe([(.172, -.028), (.172, .028)], (0, 0, z), "iron")
        p.tube([(-.072, -.004, .522), (-.290, -.004, .522), (-.338, -.003, .471),
                (-.352, .04, .257)], [.064, .053, .055, .054], "teal", sides=8)
        p.tube([(-.25, -.013, .521), (-.25, -.23, .521)], [.057, .031], "navy")
        p.lathe([(.099, -.015), (.099, .016), (.069, .016), (.069, -.015)],
                (-.25, -.247, .521), "red", angles=(math.pi/2, 0, 0), closed=True)
        p.box((-.25, -.247, .521), (.161, .026, .023), "red")
        p.tube([(.08, -.007, .562), (.248, -.04, .562), (.302, -.043, .504)],
               [.059, .055, .049], "teal", sides=8)
        p.lathe([(.052, -.027), (.052, .020), (.033, .020), (.034, -.026)], (.302, -.043, .485),
                "rust", sides=8, angles=(.02, -.46, 0), closed=True)
        p.shard((.05, -.306, .209), .20, .22, "navy", (.048, .13, .21))
    p.tube([(.197, -.533, .046), (.434, -.323, .062), (.552, -.038, .123), (.473, .079, .091)],
           [.038, .043, .047, .033], "orange", sides=5)
    p.tube([(.312, .248, .098), (.431, .362, .078), (.482, .548, .082)], [.061, .059, .073], "teal", sides=8)
    p.lathe([(.09, -.015), (.09, .025), (.065, .025), (.066, -.014)], (.477, .555, .081),
            "rust", sides=8, angles=(1.30, -.16, .11), closed=True)
    if p.large:
        p.tube([(-.21, .57, .105), (-.077, .682, .12), (.17, .701, .066)],
               [.057, .057, .052], "teal", sides=8)
        p.shard((-.05, -.56, .041), .316, .19, "navy", (.09, .32, .71))
    p.drift((.087, -.324, 0), .70, .42, .171, -.23)
    p.drift((.124, .48, 0), .50, .38, .09, -.16)
    p.rubble([(-.47, -.37), (-.40, .526), (.529, .212)])


def coral_reef(p):
    colonies = [(-.39, -.19, .43, "pink", .52), (.067, .12, .64, "orange", -.31),
                (.28, -.32, .36, "lavender", .49), (-.31, .32, .38, "turquoise", -.61)]
    if p.large:
        colonies.extend([(.44, .22, .41, "pink", .39), (.15, .48, .31, "purple", -.72),
                         (-.48, -.42, .257, "lavender", .60)])
    for x, y, height, color, tilt in colonies:
        p.blob((x, y, .025), (.37, .36, .173), "rock", p.rng.random() * math.tau)
        with p.tilt((tilt*.51, tilt, tilt*.4), pivot=(x, y, .075)):
            if color in ("lavender", "turquoise"):
                for index, base_scale in enumerate((1, .41, .78, .64)):
                    a = index * math.tau / 4
                    radius = .061 + .033*base_scale
                    h = height * base_scale
                    p.lathe([(radius*.62, -.014), (radius*.86, h*.72), (radius, h), (radius*.65, h),
                             (radius*.45, h*.38)],
                            (x+.088*math.cos(a), y+.088*math.sin(a), .058), color, sides=6,
                            angles=(.43*math.sin(a), .35*math.cos(a), 0), closed=True)
            else:
                p.tube([(x, y, .036), (x+.022, y, height*.51), (x-.031, y+.017, height)],
                       [.076, .053, .031], color)
                for index, tip in enumerate((.10, .22, .12, .21)):
                    a = index*2.4
                    dx, dy = math.cos(a), math.sin(a)
                    z = height*(.28+.105*index)
                    p.tube([(x+.013, y, z), (x+.10*dx, y+.10*dy, z+.061),
                            (x+.15*dx, y+.16*dy, z+tip)], [.046, .034, .023], color)
                    if index % 2:
                        p.tube([(x+.10*dx, y+.10*dy, z+.061),
                                (x+.17*dx+.062*dy, y+.18*dy-.059*dx, z+.113)],
                               [.025, .014], color, sides=5)
    p.tube([(-.061, -.573, .018), (.032, -.511, .055), (.107, -.42, .046)],
           [.027, .039, .023], "pink", sides=5)
    p.tube([(.55, -.14, .025), (.465, -.097, .046), (.403, -.102, .027)],
           [.029, .041, .027], "lavender", sides=5)
    p.drift((.067, -.402, 0), .445, .40, .094, .56)
    p.drift((-.181, .42, 0), .52, .38, .105, .18)
    p.rubble([(-.12, -.48), (.36, .4), (-.303, .5)])


def broken_chest(p, x, y, scale):
    with p.tilt((.23, -.17, .28), pivot=(x, y, .076), shift=(0, 0, -.025)):
        p.shard((x, y, .066), .35*scale, .54*scale, "dark_wood")
        for side in (-1, 1):
            p.shard((x+side*.249*scale, y, .105), .36*scale, .193*scale, "wood", (0, 1.35*side, .06))
        p.shard((x, y+.143*scale, .146), .19*scale, .548*scale, "wood", (1.32, -.19, 0))
        p.shard((x-.115*scale, y-.168*scale, .110), .166*scale, .23*scale, "wood", (-1.28, .10, .12))
        p.shard((x+.121*scale, y-.152*scale, .083), .115*scale, .147*scale, "wood", (-.61, -.05, -.2))
        p.box((x-.158*scale, y-.175*scale, .131), (.055*scale, .023, .151*scale), "bronze", (-.28, -.09, 0))
        p.box((x-.115*scale, y-.199*scale, .141), (.075*scale, .033, .068*scale), "bronze", (-.37, -.11, .10))
    with p.tilt((-.27, -.18, -.37), shift=(x+.109*scale, y+.36*scale, .114*scale)):
        p.shard((-.092*scale, 0, 0), .31*scale, .35*scale, "wood", (0, .02, .032))
        p.shard((.129*scale, .021, -.01), .21*scale, .128*scale, "dark_wood", (.27, .14, .23))
        p.box((-.17*scale, 0, .034), (.041, .277*scale, .035), "bronze", (0, .025, .051))


def sunken_treasures(p):
    broken_chest(p, -.23, .037, 1)
    p.shard((.161, -.162, .043), .268, .098, "wood", (.11, -.26, -1.12))
    if p.large:
        broken_chest(p, .36, .247, .61)
        with p.tilt((1.32, .20, .81), shift=(-.501, -.247, .098)):
            p.lathe([(.042, 0), (.118, .073), (.129, .15), (.064, .218), (.076, .245),
                     (.056, .245), (.048, .210), (.106, .139), (.090, .074)],
                    (0, 0, 0), "teal", sides=9, closed=True)
        p.shard((-.307, -.441, .024), .111, .096, "teal", (.26, .47, -.67))
    for x, y, z, rx, ry, count in [
        (-.253, .062, .087, .175, .12, 11), (-.103, -.183, .039, .215, .144, 12),
        (.274, -.304, .043, .224, .142, 12 if p.large else 7),
    ]:
        for _ in range(count):
            a, r = p.rng.random() * math.tau, math.sqrt(p.rng.random())
            at = (x+rx*r*math.cos(a), y+ry*r*math.sin(a), z+p.rng.uniform(-.012, .037))
            p.lathe([(.031, -.008), (.032, .008)], at, "gold", sides=6,
                    angles=(p.rng.uniform(-.35, .35), p.rng.uniform(-.3, .3), a))
    for x, y, z, size, color in [(.186, -.24, .05, .053, "turquoise"), (-.176, .112, .131, .062, "ruby"),
                                  (.379, -.352, .07, .054, "lavender")]:
        p.lathe([(size*.45, -.017), (size, .019), (size*.58, .059)],
                (x, y, z), color, sides=5, angles=(.37, -.31, -.12))
    p.drift((-.48, -.015, 0), .40, .35, .119, .17)
    p.drift((.385, -.222, 0), .396, .26, .062, -.28)
    p.rubble([(.375, .61), (-.39, -.39), (.547, .24)])


def split_barrel(p, center, radius, height, angles, color, torn):
    sides = 8
    with p.tilt(angles, shift=center):
        for panel in range(sides):
            if torn and panel in (0, 1):
                continue
            left = panel*math.tau/sides + .005
            right = (panel+1)*math.tau/sides - .005
            lip = height * (.21 if torn and panel in (2, sides-1) else .47)
            dent = .83 if torn and panel in (5, sides-1) else 1
            p.rings([
                [(r*math.cos(a), r*math.sin(a), z) for r, a in
                 [(radius*d*dent, left), (radius*d*dent, right),
                  (radius*d*dent-.016, right), (radius*d*dent-.016, left)]]
                for d, z in [(.90, -height*.5), (1, -height*.35), (1, lip*.61), (.91, lip)]
            ], color)
        for band in (-.45, .08):
            r = radius * (.925 if band < -.4 else 1.017)
            p.lathe([(r, height*band-.011), (r, height*band+.011), (r-.018, height*band+.011),
                     (r-.018, height*band-.011)], (0, 0, 0), "iron", sides=sides, closed=True)
        p.lathe([(radius*.87, -height*.495), (radius*.87, -height*.465)], (0, 0, 0), "rust", sides=sides)


def sunken_barrel_cluster(p):
    layout = [
        ((-.28, .072, .145), .215, .49, (1.28, -.18, .39), "teal", True),
        ((.161, .212, .143), .213, .46, (2.01, -.17, -.66), "orange", True),
        ((.125, -.295, .143), .217, .403, (.99, -.46, -.59), "red", True),
        ((-.369, -.192, .092), .144, .29, (2.53, -.28, -.23), "rust", False),
    ]
    if p.large:
        layout.extend([
            ((.511, .172, .105), .161, .284, (1.63, -.4, .30), "teal", True),
            ((.005, .508, .109), .199, .249, (2.20, .44, -.25), "orange", True),
        ])
    for layout_item in layout:
        split_barrel(p, *layout_item)
    p.lathe([(.154, -.011), (.154, .012), (.130, .013), (.130, -.010)],
            (-.225, -.407, .03), "rust", sides=9, angles=(.18, .01, .15), closed=True)
    p.shard((.418, -.292, .039), .227, .12, "orange", (.38, -.17, -.74))
    p.shard((-.402, .36, .035), .166, .123, "teal", (.49, .20, -.31))
    p.drift((-.228, .267, 0), .62, .43, .134, .26)
    p.drift((-.045, -.347, 0), .54, .34, .106, -.53)
    p.rubble([(.466, -.221), (-.40, .46), (.351, .438)])


def garbage_bag(p, at, radius, height, yaw, torn=False):
    with p.tilt((.06, -.13, yaw), shift=at):
        ribs = [1.08, .93, 1.03, .91, 1.11, .97, 1.04, .90, 1.03, .94]
        ticks = [i * math.tau / len(ribs) for i in range(len(ribs))]
        levels = [(.70, -.038), (.99, .17), (.88, .49), (.53, .74), (.17, .90)]
        rings = [
            [(radius*r*fold*math.cos(a) + radius*.15*t, radius*r*fold*math.sin(a),
              height*(t + (fold-1)*(.47 if row else .14)))
             for a, fold in zip(ticks, ribs)]
            for row, (r, t) in enumerate(levels)
        ]
        if torn:
            ragged_lip = [(x*1.20, y*1.10, height*(.66 + .09*math.sin(i*2.15)))
                          for i, (x, y, _) in enumerate(rings[-2])]
            rings = rings[:-2] + [ragged_lip]
        width = len(ribs)
        faces, colors = [], []
        for row in range(len(rings)-1):
            for i in range(width):
                j = (i+1) % width
                a, b = row*width, (row+1)*width
                faces.extend(((a+i,a+j,b+j), (a+i,b+j,b+i)))
                colors.extend(("bag_black" if i % 3 else "bag_fold", "bag_fold" if i % 2 else "bag_crease"))
        if not torn:
            faces.append(tuple(range((len(rings)-1)*width, len(rings)*width)))
            colors.append("bag_black")
        p.mesh([point for ring in rings for point in ring], faces, colors)
        if torn:
            p.shard((radius*.28, 0, height*.54), radius*1.15, radius*.62, "paint", (.25, -.23, -.3))
            p.shard((radius*.71, -.05, height*.42), radius*.86, radius*.70, "aqua_glass", (-.37, .23, .5))
        else:
            tie = (radius*.135, 0, height*.91)
            p.lathe([(radius*.157, 0), (radius*.16, .017)], tie, "bag_crease", sides=7)
            p.shard((tie[0]-.03, .018, tie[2]+.019), radius*.61, radius*.29, "bag_black", (.38, .21, .1))
            p.shard((tie[0]+.039, -.015, tie[2]+.028), radius*.62, radius*.31, "bag_fold", (-.30, -.44, 1.15))


def black_garbage_bags(p):
    garbage_bag(p, (-.25, -.14, .016), .245, .29, -.29)
    garbage_bag(p, (.18, .135, .013), .251, .34, .71)
    garbage_bag(p, (.21, -.29, .017), .211, .23, .33, torn=True)
    p.shard((.465, -.38, .026), .15, .122, "bag_black", (.22, -.16, .84))
    p.shard((-.17, .31, .025), .21, .16, "bag_fold", (-.10, .19, -.49))
    p.shard((.51, -.133, .033), .165, .106, "paint", (.29, -.23, .52))
    p.lathe([(.054, -.015), (.062, .04), (.048, .095)], (.425, -.41, .065), "iron",
            sides=7, angles=(1.12, -.36, .53))
    if p.large:
        garbage_bag(p, (-.28, .31, .013), .22, .23, -1.38)
        garbage_bag(p, (.48, .26, .018), .145, .19, 1.16, torn=True)
        p.shard((-.50, -.34, .031), .227, .175, "bag_black", (-.21, .19, -.67))
        p.shard((.47, .47, .02), .22, .12, "aqua_glass", (.21, .18, -.26))
    p.drift((-.28, -.26, 0), .42, .29, .082, -.58)
    p.rubble([(-.52,.17), (.06,-.42)])


def bicycle_wheel(p, center, radius, spokes, bent=False):
    tire = [(radius-.048,-.016), (radius-.014,-.027), (radius+.01,-.012),
            (radius+.012,.012), (radius-.014,.028), (radius-.047,.018)]
    if bent:
        with p.tilt((.18, -.17, .13), pivot=center):
            p.lathe(tire, center, "rubber", sides=13, closed=True)
    else:
        p.lathe(tire, center, "rubber", sides=13, closed=True)
    rim = [(radius-.055,-.012), (radius-.041,-.012), (radius-.041,.018), (radius-.055,.018)]
    p.lathe(rim, center, "dull_metal", sides=13, closed=True)
    x, y, z = center
    for i in range(spokes):
        a = (i+.12)*math.tau/spokes
        if bent and i == 1:
            continue
        point = (x+math.cos(a)*(radius-.049), y+math.sin(a)*(radius-.049), z+.008)
        p.tube([(x, y, z+.004), point], [.006, .006], "dull_metal", sides=4)
    p.lathe([(.028,-.027), (.029,.029)], center, "rust", sides=7)


def old_bicycles(p):
    with p.tilt((.14, -.24, -.34), shift=(-.03, .002, .119)):
        rear, front = (-.455,-.153,0), (.452,-.165,.026)
        crank, seat, tube_head = (-.023,-.151,.029), (-.177,.197,.05), (.277,.19,.048)
        bicycle_wheel(p,rear,.248,8, True)
        bicycle_wheel(p,front,.251,9)
        for points, width, color in [
            ((rear,seat), .019, "rust"), ((rear,crank), .020, "rust"),
            ((crank,seat), .025, "teal"), ((seat,tube_head), .026, "teal"),
            ((crank,(.25,.073,.050),tube_head), .027, "rust"),
            ((front,(.379,-.02,.039),(.267,.287,.077)), .022, "teal"),
        ]:
            p.tube(points,[width]*len(points),color,sides=6)
        p.tube([seat,(-.21,.297,.073)], [.018,.018], "iron")
        p.prism([(-.314,.3), (-.24,.345), (-.151,.328), (-.113,.303), (-.225,.281), (-.298,.268)],
                .067,.103,"rubber")
        p.tube([(.267,.267,.065),(.294,.392,.087),(.387,.392,.093),
                (.401,.345,.115)], [.019,.019,.018,.021], "iron")
        p.tube([(.275,.382,.092),(.206,.423,.125)], [.020,.025], "rubber")
        p.lathe([(.082,-.004),(.08,.023),(.069,.025),(.067,.004)], crank,"bronze",sides=9,closed=True)
        p.tube([crank,(.045,-.207,.054)], [.014,.014], "rust")
        p.box((.047,-.211,.060),(.082,.039,.03),"rubber")
    if p.large:
        with p.tilt((-.11,.12,.29),shift=(.16,.422,.064)):
            bicycle_wheel(p,(.177,.02,0),.174,6, True)
            p.tube([(.158,.026,0),(-.012,.164,.052),(-.23,.055,.036)], [.015,.018,.018], "rust")
            p.tube([(-.012,.164,.052),(-.19,.252,.023)], [.016,.017], "paint")
        p.shard((-.434,.328,.023),.19,.073,"teal",(.11,.28,.77))
    p.drift((-.53,-.025,0),.38,.22,.085,-.48)
    p.drift((.541,-.20,0),.38,.29,.10,.42)
    p.rubble([(-.488,.337),(.399,-.42)])


def lost_toys(p):
    with p.tilt((.20, -.19, .29), shift=(-.23, -.06, -.021)):
        p.blob((0,-.10,.131),(.228,.291,.226),"wood")
        p.blob((-.016,.155,.133),(.24,.227,.235),"orange")
        for x,y in [(-.112,.230),(.089,.227)]:
            p.blob((x,y,.137),(.083,.09,.088),"wood")
            p.blob((x,y-.003,.179),(.055,.055,.027),"dark_wood")
        p.blob((-.014,.124,.239),(.112,.099,.057),"ivory")
        p.blob((-.022,.142,.272),(.047,.031,.024),"dark_wood")
        for x in (-.07,.038):
            p.blob((x,.177,.243),(.023,.029,.023),"rubber")
        p.tube([(-.082,-.004,.146),(-.154,-.044,.123),(-.181,-.092,.089)], [.043,.046,.039], "wood")
        for x in (-.089,.075):
            p.tube([(x,-.202,.104),(x*1.45,-.298,.080),(x*1.5,-.341,.071)], [.051,.053,.052], "wood")
        p.shard((.018,-.008,.228),.078,.139,"red",(.02,.07,-.29))
    p.tube([(-.019,-.042,.040),(.070,-.073,.045),(.099,-.118,.035)], [.040,.050,.037], "wood")
    with p.tilt((-.18, .29, -.56), shift=(.259,.208,.028)):
        p.box((0,0,.064),(.234,.35,.086),"red")
        p.box((0,-.073,.120),(.21,.148,.136),"orange",(.04,.06,0))
        p.box((0,-.138,.143),(.151,.016,.065),"navy")
        p.shard((.0,.096,.114),.165,.205,"teal",(.11,.14,-.13))
        for x,y in [(-.125,-.101),(.124,-.10),(-.13,.105)]:
            p.lathe([(.053,-.015),(.054,.024)],(x,y,.038),"rubber",
                    sides=8,angles=(0,math.pi/2,0))
    p.lathe([(.051,-.015),(.055,.022)],(.468,.083,.040),"rubber",sides=8,angles=(.26,.61,.15))
    p.box((.176,-.284,.07),(.118,.117,.113),"lavender",(.12,-.21,.28))
    if p.large:
        p.blob((-.39,.36,.075),(.261,.17,.113),"gold",.23)
        p.blob((-.301,.372,.152),(.129,.127,.128),"gold")
        p.shard((-.232,.377,.132),.071,.097,"orange",(-.22,.12,1.57))
        p.blob((-.293,.399,.201),(.021,.021,.027),"rubber")
        p.box((.129,-.456,.046),(.121,.122,.103),"teal",(-.15,.16,.61))
        p.shard((.355,-.218,.023),.192,.108,"red",(.15,-.27,-.53))
    p.drift((-.36,-.24,0),.43,.27,.079,.63)
    p.rubble([(.0,.41),(.448,-.28)])


def hollow_bottle(p, at, length, radius, color, label, angles, plastic=False):
    with p.tilt(angles, shift=at):
        profile = [(radius*.80,0),(radius,.072*length),(radius,.47*length),
                   (radius*.94,.62*length),(radius*.44,.78*length),(radius*.38,.932*length),
                   (radius*.47,.946*length),(radius*.45,length),(radius*.28,length),
                   (radius*.265,.916*length),(radius*.31,.78*length),
                   (radius*.77,.604*length),(radius*.82,.425*length),(radius*.77,.090*length)]
        if plastic:
            profile[2:3] = [(radius*.84,.24*length),(radius,.32*length),
                            (radius*.84,.39*length),(radius,.48*length)]
        p.lathe(profile,(0,0,0),color,sides=9,closed=True)
        if plastic:
            p.shard((.066,0,.39*length),.17,.18,label,(.17,1.15,.44))
            p.lathe([(radius*.47,.947*length),(radius*.47,length+.025)],(0,0,0),"teal",sides=8)
        else:
            p.lathe([(radius*1.008,.19*length),(radius*1.013,.389*length),
                     (radius*.982,.384*length),(radius*.982,.187*length)],(0,0,0),label,sides=9,closed=True)


def discarded_bottles(p):
    hollow_bottle(p,(-.42,.22,.060),.681,.102,"olive_glass","wood",(1.30,.16,1.38))
    hollow_bottle(p,(.21,.338,.073),.612,.112,"aqua_glass","paint",(1.61,.14,-.34),plastic=True)
    hollow_bottle(p,(.40,-.28,.061),.495,.087,"amber_glass","ivory",(1.42,-.09,-1.81))
    p.lathe([(.086,-.013),(.105,.037),(.098,.079),(.073,.065),(.068,.019)],
            (-.216,-.219,.049),"olive_glass",sides=8,angles=(.48,.62,.49),closed=True)
    for x,y,l,w,color in [(-.34,-.31,.158,.09,"olive_glass"),(-.13,-.28,.116,.079,"amber_glass"),
                           (.043,-.431,.12,.065,"aqua_glass"),(.17,-.193,.093,.066,"amber_glass")]:
        p.shard((x,y,.023),l,w,color,(.30,.28,x*6))
    p.lathe([(.048,-.011),(.050,.014)],(.390,.21,.016),"red",sides=8)
    if p.large:
        hollow_bottle(p,(-.49,-.16,.060),.53,.079,"aqua_glass","paint",(-1.46,.13,-.31))
        hollow_bottle(p,(.502,.13,.042),.394,.072,"olive_glass","teal",(-1.32,.1,-.25))
        p.shard((-.19,.446,.031),.158,.121,"wood",(.19,.28,1.5))
    p.drift((.16,-.28,0),.45,.32,.066,-.61)
    p.rubble([(-.48,.02),(.446,.42)])


def trash_can_body(p, height, radius, color):
    p.lathe([(radius*.78, -.029), (radius*.91, .044), (radius*.95, height*.82), (radius, height),
             (radius*.83, height), (radius*.79, height*.80), (radius*.72, .072),
             (radius*.66, .033)], (0,0,0),color,sides=10,closed=True)
    for i in range(10):
        a = i*math.tau/10
        p.tube([(.85*radius*math.cos(a),.85*radius*math.sin(a),.045),
                (.966*radius*math.cos(a),.966*radius*math.sin(a),height*.91)],
               [.009,.010],"dull_metal",sides=4)
    p.lathe([(radius*1.012,height*.93),(radius*1.012,height+.014),(radius*.86,height+.014),
             (radius*.86,height*.94)], (0,0,0),"tin_highlight",sides=10,closed=True)
    p.lathe([(radius*.87,.026),(radius*.89,.060),(radius*.79,.060),(radius*.79,.025)],
            (0,0,0),"rust",sides=10,closed=True)
    for side in (-1,1):
        x = side*radius*.93
        p.tube([(x,-.049,height*.72),(x+side*.034,-.056,height*.70),
                (x+side*.034,.052,height*.70),(x,.05,height*.72)], [.010]*4,"iron",sides=5)


def trash_can_lid(p, radius, color):
    p.lathe([(radius*1.07,-.027),(radius*1.075,.008),(radius*.94,.027),(radius*.70,.058),
             (radius*.36,.05)], (0,0,0),color,sides=10)
    p.lathe([(radius*1.075,-.023),(radius*1.09,.004),(radius*1.026,.005),(radius*1.018,-.023)],
            (0,0,0),"tin_highlight",sides=10,closed=True)
    p.tube([(-.044,0,.051),(-.045,0,.104),(.049,.003,.102),(.046,.003,.051)], [.014]*4,"iron",sides=5)


def metal_trash_cans(p):
    with p.tilt((.30,-.18,-.29),shift=(-.24,.16,.004)):
        trash_can_body(p,.405,.177,"tin")
        with p.tilt((.12,.09,.10),shift=(.028,.004,.409)):
            trash_can_lid(p,.174,"tin")
    with p.tilt((1.25,-.27,-.58),shift=(.203,.287,.127)):
        trash_can_body(p,.378,.187,"tin_dark")
    with p.tilt((.24,-.43,.81),shift=(.277,-.305,.049)):
        trash_can_lid(p,.166,"tin")
    if p.large:
        with p.tilt((.72,.58,.62),shift=(-.312,-.08,.072)):
            trash_can_body(p,.301,.153,"tin")
        with p.tilt((.69,.16,-.35),shift=(-.432,-.355,.077)):
            trash_can_lid(p,.143,"tin_dark")
        p.shard((.48,-.16,.029),.204,.17,"tin_dark",(-.1,.14,.79))
    p.drift((-.26,.22,0),.45,.33,.101,.22)
    p.drift((.043,.28,0),.38,.24,.091,-.20)
    p.rubble([(-.462,-.211),(.506,.186)])


def buried_shipping_container(p):
    with p.tilt((.23,-.33,.16),pivot=(0,0,.15),shift=(0,-.046,-.11)):
        p.box((0,-.017,.07),(.53,1.39,.12),"iron")
        p.box((0,-.686,.30),(.52,.059,.52),"container_red")
        for x in (-.262,.262):
            p.box((x,-.027,.326),(.035,1.33,.535),"container_red")
            for y in (-.695,.619):
                p.box((x,y,.32),(.080,.065,.56),"rust")
            for z in (.104,.572):
                p.box((x,-.031,z),(.075,1.345,.058),"iron")
            for rib in range(11):
                y=-.575+rib*.111
                p.box((x*1.078,y,.325),(.042,.048,.440),"container_ridge")
        p.prism([(-.267,-.684),(.277,-.683),(.277,.415),(.177,.593),(.053,.537),
                 (-.095,.626),(-.211,.478),(-.268,.534)], .551,.578,"container_red")
        for offset in range(10):
            y=-.56+offset*.1
            p.box((.004,y,.585),(.461,.043,.030),"container_ridge")
        with p.tilt((-.20,.10,-.51),pivot=(.24,.625,.09)):
            p.shard((.119,.638,.323),.464,.226,"container_red",(math.pi/2,.19,.03))
            p.tube([(.109,.656,.117),(.107,.668,.432),(.092,.63,.501)], [.013]*3,"dull_metal",sides=5)
        p.shard((-.186,.577,.579),.243,.19,"rust",(-.58,.27,.62))
    with p.tilt((.20,-.27,.58),shift=(-.33,.477,.056)):
        p.shard((0,0,0),.36,.229,"container_ridge")
        p.tube([(.022,-.134,.037),(.019,.118,.035)], [.018,.016],"dull_metal",sides=5)
    p.drift((-.043,-.513,0),.94,.72,.381,.17,"burial_sand")
    p.drift((-.324,-.303,0),.53,.68,.196,-.36,"burial_sand")
    p.drift((.292,-.287,0),.449,.49,.103,.72)
    if p.large:
        p.shard((.413,.27,.071),.322,.234,"container_red",(.31,-.18,-.82))
        p.tube([(.248,.551,.076),(.423,.537,.090),(.504,.393,.055)], [.021,.020,.019],"iron",sides=5)
        p.shard((-.40,.048,.032),.251,.16,"rust",(-.07,.24,.84))
    p.rubble([(-.49,-.407),(.37,.516),(.402,-.335)])


def build_mesh(prop, name, size, material):
    # A circular horizontal bound leaves clearance at any grid rotation.
    radius = max(math.hypot(v.x, v.y) for v in prop.vertices)
    factor = size * .46 / radius
    vertices = [(v.x*factor, v.y*factor, v.z*factor) for v in prop.vertices]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], prop.faces)
    mesh.update()
    palette = list(PALETTE)
    color_indices = {color: index for index, color in enumerate(palette)}
    face_colors = mesh.attributes.new(name="PaletteIndex", type="INT", domain="FACE")
    for value, color in zip(face_colors.data, prop.colors):
        value.value = color_indices[color]

    bm = bmesh.new()
    bm.from_mesh(mesh)
    # Pitch each wreck into the seabed, with the buried geometry clipped at sand level.
    bmesh.ops.bisect_plane(
        bm, geom=[*bm.verts, *bm.edges, *bm.faces], dist=.00001,
        plane_co=(0, 0, 0), plane_no=(0, 0, 1), clear_inner=True,
    )
    bmesh.ops.dissolve_degenerate(bm, dist=.00003, edges=list(bm.edges))
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(mesh)
    bm.free()
    mesh.calc_loop_triangles()
    assert len(mesh.loop_triangles) <= TRIANGLE_BUDGET, (name, len(mesh.loop_triangles))
    assert all(face.area > 0 for face in mesh.polygons), name
    assert all(v.co.z >= -.00002 for v in mesh.vertices), name

    face_colors = mesh.attributes["PaletteIndex"]
    colors = mesh.color_attributes.new(name="Palette", type="BYTE_COLOR", domain="CORNER")
    for polygon, value in zip(mesh.polygons, face_colors.data):
        color = palette[value.value]
        base = PALETTE[color]
        shade = prop.rng.uniform(.87, 1.06)
        rgba = tuple(min(1, ((base >> shift) & 255) / 255 * shade) for shift in (16, 8, 0)) + (1,)
        for index in polygon.loop_indices:
            colors.data[index].color_srgb = rgba
    mesh.attributes.remove(face_colors)

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(material)
    obj["surfaceY"] = 0.0
    obj["decorationType"] = name
    return obj


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    material = bpy.data.materials.new("Seafloor Palette")
    material.use_nodes = True
    shader = material.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Roughness"].default_value = .87
    palette = material.node_tree.nodes.new("ShaderNodeVertexColor")
    palette.layer_name = "Palette"
    material.node_tree.links.new(palette.outputs["Color"], shader.inputs["Base Color"])

    builders = [shipwreck, plane_wreck, submarine_wreck, whale_fall, subsea_christmas_tree,
                coral_reef, sunken_treasures, sunken_barrel_cluster, black_garbage_bags,
                old_bicycles, lost_toys, discarded_bottles, metal_trash_cans, buried_shipping_container]
    for seed, builder in enumerate(builders):
        for size in (2, 3):
            prop = Prop(size == 3, seed)
            builder(prop)
            name = builder.__name__
            obj = build_mesh(prop, name, size, material)
            obj.select_set(True)
            bpy.context.view_layer.objects.active = obj
            target = OUT / f"prop-{name}-{size}x{size}.glb"
            bpy.ops.export_scene.gltf(filepath=str(target), use_selection=True, export_format="GLB",
                                      export_extras=True, export_animations=False)
            print(f"{target.name} · {len(obj.data.loop_triangles)} triangles")
            mesh = obj.data
            bpy.data.objects.remove(obj, do_unlink=True)
            bpy.data.meshes.remove(mesh)


if __name__ == "__main__":
    main()
