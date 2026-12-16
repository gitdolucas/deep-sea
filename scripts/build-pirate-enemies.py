"""Build the editable pirate rigs and runtime GLBs with Blender.

blender -b --python-exit-code 1 --python scripts/build-pirate-enemies.py
"""

from collections import defaultdict
from math import cos, pi, sin, tau
from pathlib import Path
import runpy
import sys

import bpy
from mathutils import Matrix, Quaternion, Vector

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / ".agents/skills/blender-lpm-skill/scripts"))
import lpm

motion = runpy.run_path(str(ROOT / "scripts/rig-enemy-models.py"))
EnemyRig = motion["EnemyRig"]
foot_target = motion["foot_target"]
X, Y, Z = (Vector(p) for p in [(1, 0, 0), (0, 1, 0), (0, 0, 1)])
TRIANGLE_BUDGET = 3800

PALETTE = [
    ("bone", "#e1caa2"), ("bone shade", "#b99b76"), ("bone light", "#f3dfbb"),
    ("socket", "#291e20"), ("red", "#b03f34"), ("red shade", "#71312e"),
    ("navy", "#353f58"), ("navy light", "#526283"), ("cloth shade", "#363440"),
    ("leather", "#573b30"), ("wood", "#895c3c"), ("gold", "#bb8b50"),
    ("iron", "#869099", .62, .42), ("edge", "#b7bec4", .55, .34),
    ("rust", "#a05a3d"), ("glass", "#6bdcd8", 0, .35, .9),
]


class PiratePalette(lpm.Palette):
    def material(self, name):
        if not hasattr(self, "shared"):
            self.shared = super().material(name)
            # glTF supports a packed roughness texture rather than the Unity mask's inverted alpha.
            tree = self.shared.node_tree
            shader = tree.nodes["Principled BSDF"]
            for channel, value in [("Metallic", .08), ("Roughness", .74)]:
                socket = shader.inputs[channel]
                for link in list(socket.links):
                    tree.links.remove(link)
                socket.default_value = value
        return self.shared


class Parts:
    def __init__(self, palette):
        self.palette = palette
        self.groups = defaultdict(list)

    def box(self, joint, name, color, size, pos, taper=(1, 1)):
        self.groups[joint].append(lpm.box(name, size, pos, self.palette[color], taper))

    def outline(self, joint, name, color, points, y, depth):
        self.groups[joint].append(lpm.sweep(name, points, depth, (0, y, 0), self.palette[color]))

    def loft(self, joint, name, color, rings, *, closed=False):
        sides = len(rings[0])
        faces = [] if closed else [tuple(reversed(range(sides)))]
        for i in range(len(rings) if closed else len(rings) - 1):
            upper = ((i + 1) % len(rings)) * sides
            for j in range(sides):
                next_j = (j + 1) % sides
                a = i * sides + j
                b = i * sides + next_j
                faces.append((a, b, upper + next_j, upper + j))
        if not closed:
            end = (len(rings) - 1) * sides
            faces.append(tuple(range(end, end + sides)))
        self.groups[joint].append(lpm._object(name, lpm._bm_from(sum(rings, []), faces), self.palette[color]))

    def round(self, joint, name, color, levels, sides=8):
        self.loft(joint, name, color, [
            [(x + rx * cos(tau * i / sides), y + ry * sin(tau * i / sides), z)
             for i in range(sides)] for x, y, z, rx, ry in levels
        ])

    def tube(self, joint, name, color, path, radii, sides=6):
        path = [Vector(point) for point in path]
        rings = []
        for i, (point, radius) in enumerate(zip(path, radii, strict=True)):
            forward = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
            guide = Z if abs(forward.dot(Z)) < .95 else Y
            right = forward.cross(guide).normalized()
            up = right.cross(forward)
            rings.append([tuple(point + radius * (cos(tau * k / sides) * right + sin(tau * k / sides) * up))
                          for k in range(sides)])
        self.loft(joint, name, color, rings)

    def limb(self, joint, name, start, end, width):
        a, b = Vector(start), Vector(end)
        self.tube(joint, name, "bone", [a, a.lerp(b, .19), a.lerp(b, .62), a.lerp(b, .93), b],
                  [width * .75, width, width * .57, width * .84, width * .62])

    def finish(self):
        return {
            joint: lpm.finish(joint + " mesh", objects, self.palette, ground=False, center=False)
            for joint, objects in self.groups.items()
        }


def skull(p, captain):
    # The face keeps a broad front plane so the eyes read at gameplay distance.
    octagon = [(-.68, -1), (.68, -1), (1, -.49), (1, .42), (.63, 1),
               (-.63, 1), (-1, .42), (-1, -.49)]
    p.loft("Head", "Faceted cranium", "bone", [
        [(x * w, -.048 + y * d, z) for x, y in octagon]
        for z, w, d in [(1.63, .129, .14), (1.73, .223, .184), (1.88, .23, .178),
                        (2.015, .191, .156), (2.06, .12, .105)]
    ])
    for side in (-1, 1):
        def mirror(points):
            return [(side * x, z) for x, z in points]
        p.outline("Head", "Eye socket", "socket",
                  mirror([(.035, 1.82), (.14, 1.874), (.189, 1.855), (.159, 1.788), (.075, 1.772)]),
                  -.231, .036)
        p.tube("Head", "Angular brow", "bone light",
               [(side * .025, -.226, 1.835), (side * .136, -.237, 1.889), (side * .191, -.211, 1.875)],
               [.018, .026, .014], 5)
        p.tube("Head", "Jaw hinge", "bone shade",
               [(side * .131, -.069, 1.779), (side * .126, -.063, 1.646), (side * .075, -.171, 1.613)],
               [.044, .035, .030], 5)
    p.outline("Head", "Nasal cavity", "socket",
              [(-.032, 1.711), (-.005, 1.764), (.012, 1.757), (.037, 1.709), (0, 1.72)], -.231, .02)
    p.box("Head", "Mouth shadow", "socket", (.178, .043, .052), (0, -.201, 1.611), (.92, 1))
    p.box("Head", "Chin", "bone", (.173, .091, .046), (0, -.168, 1.585), (1.05, 1))
    for i in range(5):
        x = (i - 2) * .037
        p.box("Head", "Upper tooth", "bone light", (.031, .034, .046), (x, -.215 + abs(x) * .15, 1.635))
        p.box("Head", "Lower tooth", "bone", (.029, .028, .025), (x, -.205 + abs(x) * .15, 1.614))
    if captain:
        p.round("Head", "Tricorne crown", "navy", [(0, -.012, 1.895, .263, .202),
                                                   (0, 0, 2.16, .218, .165)])
        # Fold up all three sides around the fitted crown, leaving broad wings on the front.
        brim = []
        for i in range(18):
            angle = -pi / 2 + tau * i / 18
            fold = (1 + cos(3 * (angle + pi / 2))) * .5
            brim.append(((.43 - .11 * fold) * cos(angle),
                         (.31 - .06 * fold) * sin(angle),
                         1.978 + .23 * fold + (.08 if i == 0 else 0)))
        inner = [(.63 * x, .61 * y, 1.947) for x, y, _ in brim]
        p.loft("Head", "Tricorne turned brim", "navy", [
            inner, brim, [(x * .968, y * .968, z + .023) for x, y, z in brim],
            [(x, y, z + .022) for x, y, z in inner],
        ], closed=True)
        p.loft("Head", "Worn gold brim", "gold", [
            [(x * scale, y * scale, z + dz) for x, y, z in brim]
            for scale, dz in [(1.018, -.017), (1.017, .022), (.964, .032), (.962, .006)]
        ], closed=True)
    else:
        p.loft("Head", "Red headscarf", "red", [
            [(offset + x * w, -.054 + y * d, z + .037 * x) for x, y in octagon]
            for z, offset, w, d in [(1.899, 0, .245, .194), (1.98, -.01, .241, .184),
                                    (2.057, -.02, .189, .145), (2.096, -.033, .113, .106)]
        ])
        p.tube("Head", "Folded headscarf edge", "red shade",
               [(-.231, -.148, 1.868), (-.168, -.244, 1.878), (.015, -.251, 1.903), (.155, -.242, 1.923),
                (.239, -.143, 1.94), (.24, .015, 1.95)], [.016] * 6, 5)
        p.round("Head", "Scarf knot", "red shade",
                [(.222, .032, 1.883, .04, .04), (.252, .03, 1.939, .071, .059),
                 (.22, .033, 1.992, .043, .04)], 6)
        p.outline("Head", "Upper scarf tail", "red",
                  [(.20, 1.943), (.37, 2.031), (.49, 2.016), (.409, 1.974), (.458, 1.949),
                   (.299, 1.91)], .046, .049)
        p.outline("Head", "Split scarf tail", "red shade",
                  [(.22, 1.93), (.344, 1.91), (.478, 1.822), (.39, 1.814),
                   (.41, 1.769), (.302, 1.817)], .059, .046)


def torso(p, captain):
    p.tube("Chest", "Vertebrae", "bone shade",
           [(0, .083, .964), (0, .091, 1.12), (0, .094, 1.37), (0, .042, 1.58)],
           [.058, .045, .053, .046])
    p.tube("Chest", "Sternum", "bone", [(0, -.14, 1.22), (0, -.17, 1.357), (0, -.121, 1.481)],
           [.035, .054, .039], 5)
    for n, (height, span, width) in enumerate([(1.48, .233, .036), (1.39, .245, .038),
                                               (1.294, .222, .036), (1.21, .186, .029)]):
        for side in (-1, 1):
            p.tube("Chest", f"Rib {n + 1}", "bone",
                   [(side * x, y, z) for x, y, z in [
                       (.028, .103, height), (span * .66, .113, height - .013),
                       (span, .025, height - .038), (span * .91, -.098, height - .062),
                       (span * .52, -.156, height - .061), (.028 + n * .014, -.161, height - .042)]],
                   [width * .67, width * .84, width, width, width * .88, width * .61], 5)
    p.round("Pelvis", "Pelvic bones", "bone shade",
            [(0, .013, .836, .144, .081), (0, .016, .957, .219, .104),
             (0, .025, 1.013, .161, .099)])
    p.round("Pelvis", "Pirate belt", "leather",
            [(0, .001, .900, .239, .153), (.006, .007, 1.002, .234, .147)], 10)
    p.box("Pelvis", "Buckle", "gold", (.126, .042, .076), (.033, -.151, .919), (.9, 1))
    p.box("Pelvis", "Buckle inlay", "cloth shade", (.075, .012, .045), (.035, -.176, .935))
    p.box("Pelvis", "Buckle tongue", "gold", (.042, .017, .012), (.047, -.185, .95))
    for side in (-1, 1):
        sash = [(side * x, z) for x, z in [(.005, .933), (.186, .947), (.25, .751), (.163, .778),
                                            (.134, .671), (.073, .727), (.018, .695)]]
        p.outline("Pelvis", "Torn waist sash", "red shade" if captain else "red", sash, -.116, .073)
    if not captain:
        p.outline("Pelvis", "Side sash strip", "red shade",
                  [(.127, .957), (.277, .943), (.315, .740), (.24, .768), (.219, .663), (.164, .76)],
                  .043, .084)
        return
    for side in (-1, 1):
        # Overlapping back and side panels leave the ribs exposed at the front.
        for name, color, points, y, depth in [
            ("Coat front", "navy", [(.105, 1.522), (.318, 1.505), (.361, 1.369), (.261, 1.025),
                                    (.357, .608), (.263, .651), (.224, .56), (.157, .649), (.132, 1.018),
                                    (.17, 1.284), (.131, 1.392)], -.073, .174),
            ("Coat back", "navy", [(-.01, 1.526), (.316, 1.50), (.325, 1.285), (.257, 1.017),
                                   (.332, .598), (.258, .62), (.223, .534), (.116, .598), (.08, .51),
                                   (.012, .656)], .084, .115),
            ("Folded lapel", "navy light", [(.112, 1.586), (.237, 1.509), (.176, 1.34),
                                            (.211, 1.31), (.134, 1.061), (.133, 1.288), (.087, 1.466)],
             -.157, .04),
        ]:
            p.outline("Chest", name, color, [(side * x, z) for x, z in points], y, depth)
        p.tube("Chest", "Gold coat piping", "gold",
               [(side * .112, -.168, 1.578), (side * .087, -.182, 1.464),
                (side * .134, -.173, 1.285), (side * .131, -.162, 1.015), (side * .18, -.148, .65)],
               [.015, .019, .018, .016, .012], 5)
        for z, x in [(1.19, .202), (1.047, .189)]:
            p.tube("Chest", "Brass coat button", "gold",
                   [(side * x, -.16, z), (side * x, -.181, z)], [.023, .021], 7)


def limbs(p, rig, captain):
    legs, arms = [], []
    for side, label in ((-1, "R"), (1, "L")):
        hip = (side * .119, .022, .898)
        knee = (side * .179, -.076, .498)
        ankle = (side * .195, .012, .088)
        shoulder = (side * (.31 if captain else .264), .013, 1.466)
        elbow = (side * (.4 if captain else .338), .004, 1.221)
        wrist = (side * (.464 if captain else .416), -.093, 1.013)
        if captain and side == 1:
            wrist = (.58, -.173, 1.343)
            elbow = (.47, .005, 1.179)

        thigh = rig.bone(f"Thigh.{label}", hip, knee, "Pelvis")
        shin = rig.bone(f"Shin.{label}", knee, ankle, thigh)
        foot = rig.bone(f"Foot.{label}", ankle, (ankle[0], -.15, ankle[2]), shin)
        upper = rig.bone(f"Upper arm.{label}", shoulder, elbow, "Chest")
        forearm = rig.bone(f"Forearm.{label}", elbow, wrist, upper)
        hand = rig.bone(f"Hand.{label}", wrist, (wrist[0], wrist[1], wrist[2] - .13), forearm)
        legs.append(((thigh, shin, foot), Vector(ankle), (side + 1) * .25))
        arms.append((upper, forearm, side))
        p.limb(thigh, "Femur", hip, knee, .073)
        if captain or side == -1:
            p.limb(shin, "Shinbone", knee, ankle, .055)
            p.round(foot, "Foot bone",
                    "bone shade", [(ankle[0], -.06, .0, .086, .136), (ankle[0], -.039, .059, .086, .121),
                                   (ankle[0], .005, .118, .050, .065)], 8)
            for toe in range(4):
                x = ankle[0] + (toe - 1.5) * .036
                p.box(foot, "Toe", "bone", (.032, .061, .037),
                      (x, -.180 + .015 * abs(toe - 1.5), .005), (.9, .86))
        else:
            p.tube(shin, "Tapered wooden peg leg", "wood",
                   [(knee[0], knee[1], .526), (knee[0], -.019, .405), ankle], [.071, .067, .031], 6)
            p.box(shin, "Peg leg iron collar", "iron", (.139, .148, .076), (knee[0], -.044, .425))
            p.round(foot, "Peg leg tip", "iron",
                    [(ankle[0], .012, 0, .025, .027), (ankle[0], .012, .099, .034, .039)], 6)
        p.limb(upper, "Humerus", shoulder, elbow, .062)
        p.limb(forearm, "Forearm bone", elbow, wrist, .057)
        if captain:
            p.tube(upper, "Coat sleeve", "navy", [shoulder, Vector(shoulder).lerp(Vector(elbow), .6), elbow],
                   [.12, .096, .084], 7)
            p.tube(upper, "Gold epaulette", "gold",
                   [(shoulder[0] - side * .079, shoulder[1], 1.515), (shoulder[0], shoulder[1], 1.526),
                    (shoulder[0] + side * .106, shoulder[1], 1.478)], [.065, .095, .066], 6)
            p.tube(forearm, "Coat forearm", "navy light", [elbow, wrist], [.088, .077], 7)
        start_cuff = Vector(elbow).lerp(Vector(wrist), .68)
        end_cuff = Vector(elbow).lerp(Vector(wrist), .96)
        p.tube(forearm, "Wrist cuff", "gold" if captain else "leather", [start_cuff, end_cuff],
               [.088 if captain else .063, .084 if captain else .067], 7)
        x, y, z = wrist
        p.box(hand, "Palm", "bone", (.109, .108, .122), (x, y, z - .129), (.91, .92))
        for finger in range(4):
            p.box(hand, "Finger", "bone light", (.022, .052, .049),
                  (x + (finger - 1.5) * .027, y - .048, z - .128 + abs(finger - 1.25) * .007))
        p.tube(hand, "Thumb", "bone shade", [(x - side * .055, y - .013, z - .053),
                                             (x - side * .063, y - .065, z - .113)], [.027, .022], 5)
        if side == -1:
            cutlass(p, hand, wrist, captain)
        elif captain:
            lantern(p, hand, wrist)
    return legs, arms


def cutlass(p, joint, wrist, captain):
    x, y, z = wrist
    # The diagonal blade stays above the floor even when the hand swings.
    blade = [(x + dx, z + dz) for dx, dz in
             [(-.013, -.159), (-.083, -.128), (-.18, -.28), (-.24, -.415),
              (-.327, -.582), (-.199, -.538), (-.139, -.461)]]
    if captain:
        blade = [(x + (bx - x) * .92, z + (bz - z) * .96) for bx, bz in blade]
    tip = blade[4]
    p.outline(joint, "Curved cutlass", "iron", blade, y - .017, .045)
    p.outline(joint, "Cutlass bevel", "edge",
              [blade[2], blade[3], tip, blade[5], ((blade[5][0] + blade[1][0]) * .5, z - .39)],
              y - .046, .019)
    p.outline(joint, "Edge patina", "rust",
              [(tip[0], tip[1]), blade[3], ((tip[0] + blade[5][0]) * .5, tip[1] + .065)],
              y - .058, .01)
    p.tube(joint, "Cutlass guard", "gold" if captain else "rust",
           [(x - .107, y, z - .143), (x - .047, y, z - .13), (x + .071, y, z - .21)],
           [.021, .033, .023], 6)
    p.tube(joint, "Cutlass grip", "leather", [(x + .015, y, z - .007), (x - .021, y, z - .162)],
           [.033, .035], 6)


def lantern(p, joint, wrist):
    x, y, z = wrist
    p.tube(joint, "Lantern handle", "gold",
           [(x + .071 * cos(i * pi / 6), y - .016, z - .211 + .086 * sin(i * pi / 6)) for i in range(7)],
           [.012] * 7, 5)
    p.round(joint, "Lantern glass", "glass",
            [(x, y - .016, z - .455, .058, .058), (x, y - .016, z - .365, .077, .072),
             (x, y - .016, z - .278, .056, .055)], 6)
    for zz, radii in [(z - .465, (.084, .091, .068)), (z - .284, (.073, .092, .056))]:
        p.round(joint, "Lantern cap", "gold", [
            (x, y - .016, zz + i * .023, r, r) for i, r in enumerate(radii)
        ], 6)
    for i in range(6):
        angle = i * tau / 6
        p.tube(joint, "Lantern frame", "iron", [
            (x + r * cos(angle), y - .016 + r * sin(angle), z + dz)
            for r, dz in [(.063, -.442), (.081, -.365), (.060, -.264)]
        ], [.009, .009, .01], 4)


def armor_parts(p, captain):
    p.loft("Chest", "Breakable rib guard", "iron", [
        [(-.181, -.128, 1.14), (-.111, -.248, 1.106), (.111, -.248, 1.106), (.181, -.128, 1.14)],
        [(-.211, -.135, 1.347), (-.172, -.257, 1.405), (.172, -.257, 1.405), (.211, -.135, 1.347)],
    ])
    for side, label in ((-1, "R"), (1, "L")):
        x = side * (.336 if captain else .27)
        p.round(f"Upper arm.{label}", "Breakable pauldron", "iron",
                [(x, .018, 1.448, .133, .129), (x, .018, 1.556, .134, .125),
                 (x, .02, 1.601, .101, .087)], 6)
    p.box("Pelvis", "Breakable belt plate", "iron", (.258, .061, .106), (0, -.181, .907), (.89, 1))


def export_skin(rig, target, parts, *, animated):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in parts:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    skin = bpy.context.view_layer.objects.active
    skin.name = target.stem + " skin"
    rig.armature.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(target), export_format="GLB", use_selection=True, export_animations=animated,
        export_animation_mode="ACTIONS", export_extras=True, export_frame_range=False,
        export_anim_slide_to_zero=True, export_optimize_animation_keep_anim_armature=False,
    )
    bpy.data.objects.remove(skin, do_unlink=True)


def build(slug, captain):
    lpm.reset()
    target = ROOT / "assets/enemies" / slug
    target.mkdir(parents=True, exist_ok=True)
    title = "Capitão Abissal" if captain else "Corsário"
    palette = PiratePalette(PALETTE)
    body = Parts(palette)
    collection = bpy.data.collections["COL_LowPoly"]
    stride = .64 if captain else .70
    rig = EnemyRig(collection, title, stride, "forward")
    rig.bone("Pelvis", (0, .022, .898), (0, .022, 1.08))
    rig.bone("Chest", (0, .022, 1.08), (0, 0, 1.52), "Pelvis")
    rig.bone("Head", (0, .015, 1.589), (0, .015, 2.05), "Chest")
    skull(body, captain)
    torso(body, captain)
    legs, arms = limbs(body, rig, captain)
    armor = Parts(palette)
    armor_parts(armor, captain)
    body_meshes = body.finish()
    body_meshes = {obj.name: (joint, obj) for joint, obj in body_meshes.items()}
    armor_meshes = {obj.name: (joint, obj) for joint, obj in armor.finish().items()}
    for name, (joint, obj) in (body_meshes | armor_meshes).items():
        rig.meshes[name] = obj
        rig.part(name, joint)
    rig.finish_binding("Pelvis")
    triangles = sum(lpm.tri_count(obj) for _, obj in body_meshes.values())
    assert triangles <= TRIANGLE_BUDGET, (slug, triangles)

    def gait(phase, step=0):
        beat = phase * tau
        pelvis = rig.rest["Pelvis"].translation + Z * (-.044 + step * .014 * cos(beat * 2))
        rig.rotate("Pelvis", Z, 0, pelvis)
        rig.rotate("Chest", Y, sin(beat) * (.019 + .034 * step))
        rig.rotate("Head", Z, .04 * sin(beat + .6))
        for bone_names, ankle, offset in legs:
            goal = foot_target(ankle, -Y, stride * step, (phase + offset) % 1, .59, .104 * step)
            rig.plant(bone_names, goal)
        for upper, forearm, side in arms:
            hold = .55 if captain and side == 1 else 1
            rig.rotate(upper, X, hold * side * .27 * sin(beat) * step)
            rig.rotate(forearm, X, hold * (.016 + .075 * max(0, side * sin(beat)) * step))

    def death(phase):
        gait(0)
        fall = sin(min(1, phase / .7) * pi * .5) ** 2
        lean = Quaternion(X, -1.29 * fall) @ Quaternion(Y, .56 * fall)
        center = rig.world("Pelvis").translation
        rig.move_root("Pelvis", Matrix.Translation(center + Y * .25 * fall) @
                      lean.to_matrix().to_4x4() @ Matrix.Translation(-center))
        rig.land("Pelvis", .09 if phase < .15 else .014, only_if_below=True)
        rig.move_root("Pelvis", Matrix.Translation(Z * (-.43 * max(0, (phase - .79) / .21))))

    def spawn(phase):
        gait(0)
        emerge = 1 - (1 - phase) ** 2
        rig.rotate("Chest", X, .35 * (1 - emerge))
        rig.move_root("Pelvis", Matrix.Translation(Z * (-.34 * (1 - emerge))))

    rig.bake("Walk", 30 if captain else 26, lambda phase: gait(phase, 1))
    rig.bake("Enraged", 24, lambda phase: gait(phase, .8))
    rig.armature["enragedStrideMeters"] = stride * .8
    idle, slot = rig.bake("Idle", 56, gait)
    rig.bake("Death", 38, death)
    rig.bake("Spawn", 38, spawn)
    rig.armature.animation_data.action = None
    for bone in rig.armature.pose.bones:
        bone.matrix_basis = Matrix.Identity(4)
    scene = bpy.context.scene
    scene.render.fps = 24
    scene.frame_start, scene.frame_end = 1, 57
    scene.frame_set(1)

    # Export only the equipped pieces for the armor overlay; keep the body joints identical.
    export_skin(rig, target / (slug + "-armor.glb"),
                [obj for _, obj in armor_meshes.values()], animated=False)
    bpy.ops.object.select_all(action="DESELECT")
    copies = []
    for _, obj in body_meshes.values():
        clone = obj.copy()
        clone.data = obj.data.copy()
        collection.objects.link(clone)
        copies.append(clone)
    export_skin(rig, target / (slug + ".glb"), copies, animated=True)
    rig.armature.animation_data.action = idle
    rig.armature.animation_data.action_slot = slot
    scene.frame_set(1)
    bpy.context.view_layer.objects.active = rig.armature
    rig.armature.select_set(True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(target / (slug + ".blend")), compress=True)
    print(f"{title}: {triangles} tris / {TRIANGLE_BUDGET}, {len(rig.bones)} joints, "
          f"max walk target error {rig.foot_error:.4f} m")


for slug, is_captain in (("skeleton-corsair", False), ("abyssal-captain", True)):
    build(slug, is_captain)
