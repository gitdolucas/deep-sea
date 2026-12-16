"""Colossus rest meshes and length-preserving spline poses, in Blender metres."""

from bisect import bisect_right
from dataclasses import dataclass
import math

import bmesh
import bpy
from mathutils import Matrix, Vector


X = Vector((1, 0, 0))
Y = Vector((0, 1, 0))
Z = Vector((0, 0, 1))
TENTACLE_JOINTS = 8
TUBE_SIDES = 8
TUBE_INTERVALS = 18


def sample_spline(points):
    """Sample an interpolating cubic with continuous tangents at its knots."""
    samples = []
    for index, (a, b) in enumerate(zip(points, points[1:])):
        before = points[max(0, index - 1)]
        after = points[min(len(points) - 1, index + 2)]
        t0 = (b - before) * (.5 if index else 1)
        t1 = (after - a) * (.5 if index < len(points) - 2 else 1)
        for step in range(12):
            t = step / 12
            t2, t3 = t*t, t*t*t
            samples.append((2*t3 - 3*t2 + 1)*a + (t3 - 2*t2 + t)*t0
                           + (-2*t3 + 3*t2)*b + (t3 - t2)*t1)
    return [*samples, points[-1]]


def arc_lengths(points):
    lengths = [0.0]
    for a, b in zip(points, points[1:]):
        lengths.append(lengths[-1] + (b - a).length)
    return lengths


def arc_point(samples, lengths, at):
    index = min(len(samples) - 2, bisect_right(lengths, at) - 1)
    fraction = (at - lengths[index]) / (lengths[index + 1] - lengths[index])
    return samples[index].lerp(samples[index + 1], fraction)


def transported_sides(directions, reference):
    previous = directions[0]
    side = (reference - previous * reference.dot(previous)).normalized()
    sides = [side]
    for direction in directions[1:]:
        side = previous.rotation_difference(direction) @ side
        sides.append(side)
        previous = direction
    return sides


def tangent_frame(direction, side):
    return Matrix((side, direction, side.cross(direction))).transposed().to_quaternion()


def place_chain(samples, segment_lengths):
    """Sample by arc length, then follow the guide with fixed-length bones."""
    distances = arc_lengths(samples)
    points = [samples[0]]
    previous = samples[0]
    for index, length in enumerate(segment_lengths, start=1):
        target = arc_point(samples, distances, distances[-1]*index/len(segment_lengths))
        points.append(points[-1] + (target - previous).normalized()*length)
        previous = target
    return points


@dataclass
class Tentacle:
    names: list
    sections: list
    directions: list
    sides: list
    segment_lengths: list
    section_fractions: list
    belly: Vector
    phase: float
    references: list

    def pose(self, rig, motion, beat, strength, tuck):
        is_low = self.names[0].startswith(("Lower curl", "Rear mantle curl"))
        is_crown = self.names[0].startswith("Crown curl")
        sign = math.copysign(1, self.sections[-1].x)
        root = self.sections[0]
        controls = []
        for point, u in zip(self.sections, self.section_fractions):
            wave = beat - math.tau*.85*u + self.phase
            amp = strength*u**1.15
            delta = amp*(Z*math.sin(wave) + Y*.66*math.cos(wave) + X*(sign*.18*math.sin(wave - .6)))
            if motion == "Float":
                delta += u**1.25*(Y*(.25 if is_crown else .33) + Z*(.17 if is_low else -.10))
            elif motion == "Walk" and is_low:
                delta += Z*(.17*u)
            elif motion == "Spawn":
                relaxed = root + u*Vector((sign*.68, .53, -1.07 if is_crown else -.87))
                delta += (relaxed - point)*tuck
            elif motion == "Death":
                folded = root + u*Vector((sign*(.65 if is_low else 1.07), -.17 + .24*u,
                                          .42 if is_low else .26))
                delta += (folded - point)*tuck
            controls.append(point + delta)

        positions = place_chain(sample_spline(controls), self.segment_lengths)
        directions = [(b - a).normalized() for a, b in zip(positions, positions[1:])]
        sides = transported_sides(directions, self.belly)
        chest = rig.world("Chest") @ rig.inverse_rest["Chest"]
        chest_rotation = chest.to_quaternion()
        for name, point, direction, side, ref in zip(self.names, positions, directions, sides, self.references):
            orientation = chest_rotation @ tangent_frame(direction, side) @ ref
            matrix = orientation.to_matrix().to_4x4()
            matrix.translation = chest @ point
            rig.set_pose(name, matrix)


def write_mesh(mesh, vertices, faces, colors, material):
    mesh.clear_geometry()
    mesh.from_pydata(vertices, [], faces)
    if not mesh.materials:
        mesh.materials.append(material)
    uv = mesh.uv_layers.get("Palette") or mesh.uv_layers.new(name="Palette")
    for poly, cell in zip(mesh.polygons, colors, strict=True):
        for loop in poly.loop_indices:
            uv.data[loop].uv = ((cell % 8 + .5) / 8, 1 - (cell // 8 + .5) / 2)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()


def closed_bands(sides, levels):
    last = (levels - 1)*sides
    faces = [tuple(reversed(range(sides)))]
    for start in range(0, last, sides):
        for j in range(sides):
            nxt = (j + 1) % sides
            faces.append((start + j, start + nxt, start + sides + nxt, start + sides + j))
    faces.append(tuple(range(last, last + sides)))
    return faces


def part(rig, name, vertices, faces, cells, source):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    obj["colossusGenerated"] = True
    obj["rig_source_parent"] = source.name
    rig.parents[name] = source.name
    rig.collection.objects.link(obj)
    rig.meshes[name] = obj
    write_mesh(mesh, vertices, faces, cells, source.data.materials[0])
    return obj


def rest_profile(obj):
    if "tentacleRestProfile" in obj:
        values = list(obj["tentacleRestProfile"])
        return [(Vector(values[i:i+3]), values[i+3]) for i in range(0, len(values), 4)]

    points = [obj.matrix_world @ v.co for v in obj.data.vertices]
    profile = []
    for i in range(0, len(points), 5):
        ring = points[i:i+5]
        center = sum(ring, Vector()) / 5
        radius = sum((point - center).length for point in ring) / 5
        profile.append((center, radius))
    obj["tentacleRestProfile"] = [value for center, radius in profile for value in (*center, radius)]
    return profile


def tentacle_mesh(rig, obj, index):
    profile = rest_profile(obj)
    sections = [center for center, _ in profile]
    samples = sample_spline(sections)
    lengths = arc_lengths(samples)
    total = lengths[-1]
    stations = [arc_point(samples, lengths, total*i/TENTACLE_JOINTS) for i in range(TENTACLE_JOINTS + 1)]
    directions = [(b - a).normalized() for a, b in zip(stations, stations[1:])]
    belly = Vector((0, -1, -.56)) if obj.name.startswith("Crown curl") else Vector((0, -1, -.36))
    sides = transported_sides(directions, belly)
    segment_lengths = [(b - a).length for a, b in zip(stations, stations[1:])]
    names = []
    for i, (a, b) in enumerate(zip(stations, stations[1:])):
        names.append(rig.bone(f"{obj.name} {i+1}", a, b, names[-1] if names else "Chest"))

    def weights_at(ring):
        # Use the authored station even where a curl folds back toward its base.
        station = ring*TENTACLE_JOINTS/TUBE_INTERVALS - .5
        low = max(0, min(len(names) - 2, math.floor(station)))
        blend = max(0, min(1, station - low))
        if ring < 2:
            return {"Chest": 1 - .5*ring, names[0]: .5*ring}
        return {names[low]: 1 - blend, names[low + 1]: blend}

    rig.part(obj.name, [weights_at(i) for i in range(TUBE_INTERVALS + 1) for _ in range(TUBE_SIDES)])

    centers = [arc_point(samples, lengths, total*i/TUBE_INTERVALS) for i in range(TUBE_INTERVALS + 1)]
    tangents = [(centers[min(i+1, TUBE_INTERVALS)] - centers[max(0, i-1)]).normalized()
                for i in range(TUBE_INTERVALS + 1)]
    oral = transported_sides(tangents, belly)
    across = [tangent.cross(side).normalized() for tangent, side in zip(tangents, oral)]
    section_lengths = [lengths[12*i] for i in range(len(profile))]
    radii = []
    points = []
    for i, (center, front, lateral) in enumerate(zip(centers, oral, across)):
        at = total*i/TUBE_INTERVALS
        j = min(len(profile) - 2, bisect_right(section_lengths, at) - 1)
        blend = (at - section_lengths[j]) / (section_lengths[j+1] - section_lengths[j])
        radius = (1-blend)*profile[j][1] + blend*profile[j+1][1]
        # Extra flesh around the root tapers into a curled, pointed distal arm.
        radius *= 1.055 + .07*math.sin(math.pi*i/TUBE_INTERVALS)
        radii.append(radius)
        for j in range(TUBE_SIDES):
            angle = math.tau*j/TUBE_SIDES
            rib = 1 + .045*math.sin(i*2.5 + j*.79)
            points.append(center + radius*rib*(front*.85*math.cos(angle) + lateral*math.sin(angle)))

    cells = [0]
    for i in range(TUBE_INTERVALS):
        for j in range(TUBE_SIDES):
            if j in (0, 7):
                cell = 1 if i % 5 == 0 else 5
            elif j in (3, 4):
                cell = 2 if (i + j + index) % 5 < 2 else 1
            else:
                cell = 5 if (i + j) % 4 == 0 else 1
            cells.append(cell)
    inverse = obj.matrix_world.inverted()
    write_mesh(obj.data, [inverse @ p for p in points],
               closed_bands(TUBE_SIDES, TUBE_INTERVALS + 1), [*cells, 5], obj.data.materials[0])
    for face in obj.data.polygons:
        face.use_smooth = True

    cup_vertices, cup_faces, cup_cells, cup_weights = [], [], [], []
    for i in (3, 5, 8, 10, 13, 15):
        for side in (-1, 1):
            station = i if side < 0 else i+1
            front, lateral = oral[station], across[station]
            radius = radii[station]
            theta = .48*side
            axis = (front*math.cos(theta) + lateral*math.sin(theta)).normalized()
            center = centers[station] + radius*(front*.85*math.cos(theta) + lateral*math.sin(theta))
            edge = tangents[station].cross(axis).normalized()
            cup_radius = min(radius*.36, (centers[station + 1] - centers[station]).length*.44)
            start = len(cup_vertices)
            for scale, height in ((1.13, -.012), (.87, .013), (.50, -.004)):
                for j in range(6):
                    angle = math.tau*j/6
                    cup_vertices.append(center + axis*height + cup_radius*scale*(
                        tangents[station]*math.cos(angle) + edge*math.sin(angle)))
            # Cup walls and recessed, dark floor. Roots intersect the skin.
            faces = closed_bands(6, 3)[1:]
            cup_faces.extend(tuple(start + v for v in face) for face in faces)
            cup_cells.extend([5]*6 + [6]*6 + [0])
            cup_weights.extend([weights_at(station)]*18)
    cups = part(rig, f"Suckers | {obj.name}", cup_vertices, cup_faces, cup_cells, obj)
    rig.part(cups.name, cup_weights)

    return Tentacle(names, sections, directions, sides, segment_lengths,
                    [d/total for d in section_lengths], belly, .89*index, [])


# Cell order is shared with the runtime variant tinting atlas.
SKIN_PALETTE = [
    ("100a1c", .39, 0), ("251538", .26, 0), ("392653", .31, 0), ("4c3969", .33, 0),
    ("604a79", .29, 0), ("351d46", .29, 0), ("805477", .35, 0), ("f45497", .31, .73),
    ("ffe2f3", .31, .41), ("d8c8e0", .32, 0), ("592844", .32, 0), ("0b060f", .54, 0),
    ("9a416f", .25, 0), ("332347", .25, 0), ("bb477c", .29, .15), ("b477a4", .31, 0),
]


def recolor_skin(material):
    nodes = material.node_tree.nodes
    palette_nodes = {role: next(n for n in nodes if n.type == "TEX_IMAGE" and role in n.image.name)
                     for role in ("BaseColor", "Emission", "ORM")}
    for role, node in palette_nodes.items():
        image = node.image
        width, height = image.size
        pixels = []
        for y in range(height):
            for x in range(width):
                hex_color, roughness, emission = SKIN_PALETTE[(1 - y//(height//2))*8 + x//(width//8)]
                rgba = [int(hex_color[i:i+2], 16)/255 for i in (0, 2, 4)]
                if role == "Emission":
                    rgba = [value*emission for value in rgba]
                elif role == "ORM":
                    rgba = [1, roughness, 0]
                pixels.extend([*rgba, 1])
        image.pixels.foreach_set(pixels)
        image.update()
        image.pack()
    nodes.active = palette_nodes["BaseColor"]
    material.name = "Abyssal Colossus | living Murk"
    material.diffuse_color = (.07, .027, .102, 1)


def loft(profile, sides, color, *, underside=None, upright=False):
    centers = [Vector(p) for p, _, _ in profile]
    directions = [Z] * len(centers) if upright else [
        (centers[min(i+1, len(centers) - 1)] - centers[max(i-1, 0)]).normalized()
        for i in range(len(centers))
    ]
    axis = -Y if abs(directions[0].dot(Y)) < .90 else Z
    normals = transported_sides(directions, axis)
    vertices = []
    for (center, (_, width, height), front, direction) in zip(centers, profile, normals, directions):
        lateral = front.cross(direction)
        for side in range(sides):
            angle = math.tau*side/sides
            vertices.append(center + height*math.cos(angle)*front + width*math.sin(angle)*lateral)
    faces = closed_bands(sides, len(centers))
    cells = [color]
    for _ in range(len(centers) - 1):
        cells.extend(underside if underside is not None and .25*sides <= i < .75*sides else color
                     for i in range(sides))
    return vertices, faces, [*cells, color]


def join_shapes(shapes):
    vertices, faces, colors = [], [], []
    for ps, fs, cs in shapes:
        faces.extend(tuple(len(vertices) + i for i in face) for face in fs)
        vertices.extend(ps)
        colors.extend(cs)
    return vertices, faces, colors


def reshape(obj, shape, *, smooth=True):
    points, faces, colors = shape
    inverse = obj.matrix_world.inverted()
    write_mesh(obj.data, [inverse @ p for p in points], faces, colors, obj.data.materials[0])
    for face in obj.data.polygons:
        face.use_smooth = smooth


def add_shape(rig, name, shape, parent, *, smooth=True, joint=None):
    mesh = part(rig, name, *shape, parent)
    for face in mesh.data.polygons:
        face.use_smooth = smooth
    if joint:
        rig.part(mesh.name, joint)
    return mesh


def taper_limb(a, b, radial_profile, color=1, *, sides=10):
    return loft([(a.lerp(b, t), width, height) for t, width, height in radial_profile],
                sides, color, underside=0)


def surface_front(source, coords, lift):
    world = source.matrix_world
    inverse = world.inverted()
    direction = inverse.to_3x3() @ Y
    projected = []
    for x, z in coords:
        ray = inverse @ Vector((x, -4, z))
        hit, point, _, _ = source.ray_cast(ray, direction)
        if not hit:
            raise ValueError(f"Front detail misses {source.name} at {(round(x, 3), round(z, 3))}")
        projected.append(world @ point - lift*Y)
    return projected


def narrow_vein(source, trace, cell=14):
    lateral = []
    for i, (x, z, width) in enumerate(trace):
        direction = (Vector(trace[min(i+1, len(trace) - 1)][:2]) - Vector(trace[max(0, i-1)][:2])).normalized()
        side = Vector((direction.y, -direction.x)) * width
        lateral.extend([(x - side.x, z - side.y), (x + side.x, z + side.y)])
    vertices = surface_front(source, lateral, .007)
    faces = [(i, i+1, i+3, i+2) for i in range(0, len(vertices) - 2, 2)]
    return vertices, faces, [cell]*len(faces)


def maw(rig, head):
    jaw = add_shape(rig, "Mantle | lower jaw", loft([
        ((0, -.313, 1.997), .102, .102), ((0, -.359, 2.036), .157, .162),
        ((0, -.390, 2.097), .207, .178), ((0, -.381, 2.151), .226, .162),
    ], 12, 1, underside=0, upright=True), head, joint="Jaw")

    top = [(0, -.569, 2.236), (.065, -.566, 2.232), (.129, -.533, 2.25),
           (.184, -.473, 2.270), (.225, -.409, 2.276)]
    bottom = [(0, -.556, 2.105), (.071, -.553, 2.111), (.137, -.518, 2.129),
              (.189, -.458, 2.168), (.224, -.400, 2.220)]
    for label, lip, bone, source, tooth_sign in (
        ("upper", top, "Mantle", head, -1), ("lower", bottom, "Jaw", jaw, 1),
    ):
        corners = [(-x, y, z) for x, y, z in reversed(lip[1:])] + lip
        profile = [(p, .023 if i in (0, 8) else .018, .022) for i, p in enumerate(corners)]
        gum = loft(profile, 6, 10)
        inside = [Vector(p) + Vector((0, .013, tooth_sign*.007)) for p in corners]
        behind = [p + Vector((0, .17, tooth_sign*.090)) for p in inside]
        void = (inside + behind, [(i, i+1, 10+i, 9+i) for i in range(8)], [11]*8)
        teeth = []
        for i, (a, b) in enumerate(zip(inside, inside[1:])):
            start = a.lerp(b, .58) - .020*Y
            reach = (.031 + .010*(i % 3))*tooth_sign
            # Broad basal fangs break up the serration at each corner.
            reach *= 1.42 if i in (1, 6) else 1
            tip = start + Vector((.005*math.sin(i), .009, reach))
            width = .016 if i in (1, 6) else .013
            tooth = loft([(start - .010*tooth_sign*Z, width, .013),
                          (start + .006*tooth_sign*Z, width*.76, .010),
                          (tip, .0014, .0015)], 4, 9)
            teeth.append(tooth)
        add_shape(rig, f"Maw | {label} lip and teeth", join_shapes([gum, void, *teeth]), source, joint=bone)
    add_shape(rig, "Maw | tongue", loft([
        ((0, -.382, 2.112), .062, .027), ((.012, -.472, 2.109), .064, .021),
        ((.033, -.534, 2.093), .043, .017), ((.047, -.561, 2.100), .018, .011),
    ], 8, 12), jaw, joint="Jaw")


def replace_body(rig):
    obsolete = ("Breastplate.", "Rib plate.", "Shoulder |", "Knee | armor.", "Murk |", "Sucker ")
    for name, obj in list(rig.meshes.items()):
        if obj.get("colossusGenerated") or name.startswith(obsolete):
            bpy.data.objects.remove(obj, do_unlink=True)
            del rig.meshes[name]
            del rig.parents[name]

    torso = rig.meshes["Torso | armored core"]
    head = rig.meshes["Head | fractured mantle"]
    recolor_skin(torso.data.materials[0])
    reshape(torso, loft([
        ((0, .092, .984), .293, .228), ((0, .067, 1.162), .447, .290),
        ((0, .045, 1.402), .437, .322), ((0, .067, 1.625), .535, .350),
        ((0, .079, 1.887), .705, .382), ((0, .089, 2.100), .723, .347),
        ((0, .085, 2.242), .508, .294), ((0, .048, 2.343), .247, .213),
    ], 14, 1, underside=0, upright=True))
    reshape(head, loft([
        ((0, -.263, 2.104), .145, .116), ((0, -.299, 2.226), .236, .242),
        ((0, -.290, 2.369), .282, .257), ((0, -.265, 2.503), .253, .215),
        ((0, -.231, 2.594), .178, .163), ((0, -.215, 2.627), .092, .097),
    ], 14, 1, underside=0, upright=True))
    maw(rig, head)

    for sign, side in ((-1, "L"), (1, "R")):
        def v(x, y, z):
            return Vector((sign*x, y, z))

        eyes = [(sign*x, z) for x, z in (
            (.049, 2.331), (.101, 2.342), (.166, 2.376), (.233, 2.438),
            (.202, 2.477), (.178, 2.432), (.124, 2.399), (.079, 2.389),
        )]
        lens = surface_front(head, eyes, .013)
        middle = surface_front(head, [(sign*.136, 2.396)], .022)[0]
        faces = [(i, (i+1) % len(lens), len(lens)) for i in range(len(lens))]
        add_shape(rig, f"Mantle | luminous eye.{side}", (lens + [middle], faces, [8]*len(faces)), head)
        add_shape(rig, f"Mantle | sensory vein.{side}", narrow_vein(head, [
            (sign*.022, 2.595, .001), (sign*.033, 2.539, .008),
            (sign*.063, 2.498, .005), (sign*.048, 2.449, .001),
        ]), head)

        pec = add_shape(rig, f"Core | pectoral web.{side}", loft([
            (v(.043, -.238, 1.925), .082, .049), (v(.172, -.264, 1.924), .153, .089),
            (v(.356, -.251, 1.975), .165, .098), (v(.526, -.207, 2.027), .139, .086),
            (v(.653, -.101, 2.104), .068, .044),
        ], 10, 2, underside=1), torso)
        add_shape(rig, f"Core | rib and abdominal web.{side}", join_shapes([
            loft([(v(.076, -.226, 1.417), .052, .032), (v(.203, -.244, 1.511), .077, .062),
                  (v(.390, -.198, 1.674), .095, .061), (v(.494, -.172, 1.790), .051, .030)], 8, 1),
            loft([(v(.055, -.231, 1.251), .046, .029), (v(.143, -.238, 1.296), .070, .052),
                  (v(.320, -.203, 1.394), .072, .037)], 8, 2, underside=1),
            loft([(v(.145, .234, 1.30), .064, .042), (v(.284, .300, 1.62), .093, .061),
                  (v(.442, .346, 1.945), .144, .076), (v(.473, .28, 2.155), .081, .030)], 8, 3, underside=2),
        ]), torso)
        add_shape(rig, f"Core | Murk vessels.{side}", join_shapes([
            narrow_vein(pec, [(sign*.119, 1.913, .001), (sign*.197, 1.897, .006),
                               (sign*.299, 1.931, .009), (sign*.392, 2.003, .005),
                               (sign*.539, 2.025, .001)], 7),
            narrow_vein(pec, [(sign*.299, 1.931, .005), (sign*.346, 1.889, .005),
                               (sign*.425, 1.909, .001)], 14),
        ]), pec)

        shoulder, elbow, hand = (rig.bones[f"{joint}.{side}"] for joint in ("Shoulder", "Elbow", "Hand"))
        upper, forearm, palm = (rig.meshes[f"{piece}.{side}"] for piece in ("Upper arm", "Forearm", "Heavy fist"))
        reshape(upper, taper_limb(shoulder[0], shoulder[1], [
            (-.24, .136, .140), (-.05, .235, .248), (.25, .299, .267),
            (.53, .242, .224), (.83, .190, .195), (1.12, .165, .165),
        ]))
        reshape(forearm, taper_limb(elbow[0], elbow[1], [
            (-.13, .166, .163), (.14, .247, .212), (.42, .281, .248),
            (.67, .228, .224), (.89, .168, .159), (1.08, .146, .135),
        ]))
        add_shape(rig, f"Forearm | Murk vessels.{side}", narrow_vein(forearm, [
            (sign*.979, 1.51, .002), (sign*1.052, 1.438, .009),
            (sign*1.159, 1.394, .011), (sign*1.158, 1.307, .009),
            (sign*1.224, 1.224, .008), (sign*1.208, 1.106, .001),
        ], 14), forearm)
        reshape(palm, taper_limb(hand[0], hand[1], [
            (-.20, .134, .135), (.14, .165, .158), (.44, .211, .170),
            (.83, .193, .150), (1.02, .139, .103),
        ]))
        hand_shapes = []
        for i, x in enumerate((1.081, 1.176, 1.273)):
            y = hand[0].y - .133 + .018*abs(i - 1)
            height = .020*abs(i - 1)
            start = v(x, y, .937 + height)
            end = v(x+.044, y-.017, .762 + height)
            hand_shapes.append(taper_limb(start, end, [(0, .059, .050), (.43, .066, .059),
                                                       (.78, .058, .053), (1.06, .039, .037)], 2, sides=7))
            hand_shapes.append(loft([(end, .034, .028), (end + v(.010, -.036, -.057), .023, .019),
                                     (end + v(.011, -.084, -.078), .002, .002)], 5, 13))
        add_shape(rig, f"Hand | hooked fingers.{side}", join_shapes(hand_shapes), palm)
        for name, joint, end_offset in (
            ("curled thumb", "Thumb", v(-.040, -.074, -.132)),
            ("outer knuckle", "Knuckle", v(.013, -.061, -.148)),
        ):
            source = rig.meshes[f"Fist | {name}.{side}"]
            begin = rig.bones[f"{joint}.{side}"][0] + .083*Z
            end = rig.bones[f"{joint}.{side}"][0] + end_offset
            reshape(source, taper_limb(begin, end, [
                (0, .069, .070), (.33, .078, .070), (.67, .055, .051), (1.0, .012, .017),
            ], 1, sides=8))

        hip, knee, foot = (rig.bones[f"{joint}.{side}"] for joint in ("Hip", "Knee", "Foot"))
        thigh = rig.meshes[f"Leg | hip.{side}"]
        shin = rig.meshes[f"Leg | knee.{side}"]
        sole = rig.meshes[f"Foot.{side}"]
        reshape(thigh, taper_limb(hip[0], hip[1], [
            (-.06, .181, .189), (.21, .260, .221), (.50, .245, .205),
            (.81, .194, .186), (1.10, .174, .171),
        ]))
        reshape(shin, taper_limb(knee[0], knee[1], [
            (-.13, .165, .162), (.14, .196, .186), (.42, .177, .163),
            (.75, .144, .140), (1.10, .158, .145),
        ]))
        x, y = abs(foot[0].x), foot[0].y
        reshape(sole, loft([
            (v(x, y-.034, 0), .164, .195), (v(x, y-.065, .036), .198, .224),
            (v(x, y-.051, .107), .194, .215), (v(x, y+.006, .181), .163, .156),
            (v(x, y+.029, .259), .138, .132),
        ], 12, 1, underside=0, upright=True))
        appendages = []
        for i, offset in enumerate((-.109, 0, .111)):
            toe = v(x+offset, y-.25+.019*abs(i-1), .063)
            appendages.append(loft([(toe + .085*Y + .021*Z, .055, .051),
                                     (toe, .052, .051),
                                     (toe - .068*Y - .021*Z, .022, .027)], 7, 2 if i == 1 else 1))
        add_shape(rig, f"Foot | webbed toes.{side}", join_shapes(appendages), sole)


def color_rig(armature, tentacles):
    data = armature.data
    controller_groups = {
        "Core": ("THEME04", ["Pelvis", "Chest", "Mantle", "Jaw"]),
        "Left limbs": ("THEME03", [b.name for b in data.bones if b.name.endswith(".L")]),
        "Right limbs": ("THEME01", [b.name for b in data.bones if b.name.endswith(".R")]),
    }
    for chain in tentacles:
        group_name = chain.names[0].split(".")[0]
        controller_groups.setdefault(group_name, ("THEME09", []))[1].extend(chain.names)
        chain.references = [
            tangent_frame(direction, side).inverted() @ data.bones[name].matrix_local.to_quaternion()
            for name, direction, side in zip(chain.names, chain.directions, chain.sides)
        ]
    for name, (color, bones) in controller_groups.items():
        collection = data.collections.new(name)
        for bone_name in bones:
            bone = data.bones[bone_name]
            collection.assign(bone)
            bone.color.palette = color
