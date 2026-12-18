"""Rebuild the Colossus's breakable armor with Blender in background mode.

blender -b --factory-startup --python scripts/build-colossus-armor.py
One connected island per fragment. All measurements are in the body's bind pose.
"""
from math import cos, sin, tau
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

ENEMIES = Path(__file__).resolve().parents[1] / "assets" / "enemies"
TARGET = ENEMIES / "armor" / "medieval" / "abyssal-colossus-armor"
bpy.ops.wm.read_factory_settings(use_empty=True)
with bpy.data.libraries.load(str(ENEMIES / "abyssal-colossus/abyssal-colossus.blend")) as (src, dst):
    dst.objects = ["Abyssal Colossus rig"]
rig = dst.objects[0]
bpy.context.scene.collection.objects.link(rig)
rig.animation_data_clear()
rig.parent = None
for bone in rig.pose.bones:
    bone.matrix_basis.identity()
rig.hide_render = True
rig.hide_set(True)

# Deep steel, pale cutting edges, warm brass and a single luminous Murk inlay.
INK, RIM, STEEL, LIGHT, EDGE, BRONZE, GOLD, GLINT, RUBY, FIRE = range(10)
SWATCH = ("0b0b1b", "18213a", "2c395a", "50678d", "95aec4",
          "773c27", "d38838", "ffcf75", "9f2151", "ff5078")


def palette():
    mat = bpy.data.materials.new("Abyssal Colossus | trench steel and brass")
    mat.use_nodes = True
    tree = mat.node_tree
    shader = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
    shader.inputs["Metallic"].default_value = .48
    shader.inputs["Roughness"].default_value = .43
    shader.inputs["Emission Strength"].default_value = 1
    for emission, socket in enumerate(("Base Color", "Emission Color")):
        image = bpy.data.images.new("Trench " + socket, width=160, height=16, alpha=False)
        pixels = []
        for i, code in enumerate(SWATCH):
            color = [int(code[j:j+2], 16) / 255 for j in (0, 2, 4)]
            if emission:
                color = color if i == FIRE else [0, 0, 0]
            pixels.extend([*color, 1] * 16)
        image.pixels.foreach_set(pixels * 16)
        image.update()
        image.pack()
        tex = tree.nodes.new("ShaderNodeTexImage")
        tex.image, tex.interpolation = image, "Closest"
        tex.location = (-620, 300 - emission*400)
        tree.links.new(tex.outputs["Color"], shader.inputs[socket])
    return mat


finish = palette()
parts = []


def pos(x, up, front):
    return Vector((x, -front, up))


def plate(name, joint, rings, colors):
    """Stitch successive closed contours. The cap and lining make a solid shard."""
    size = len(rings[0])
    assert len(colors) + 1 == len(rings)
    verts = [p for ring in rings for p in ring]
    faces = [tuple(reversed(range(size)))]
    cells = [INK]
    for r, color in enumerate(colors):
        for i in range(size):
            a, b = r*size + i, r*size + (i + 1) % size
            faces.append((a, b, b + size, a + size))
            cells.append(color[i] if isinstance(color, list) else color)
    faces.append(tuple(range(len(verts)-size, len(verts))))
    cells.append(cells[-1])
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    uv = mesh.uv_layers.new(name="Enamel")
    for face, cell in zip(mesh.polygons, cells):
        for loop in face.loop_indices:
            uv.data[loop].uv = ((cell+.5)/len(SWATCH), .5)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(finish)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.vertex_groups.new(name=joint).add(range(len(verts)), 1, "REPLACE")
    obj.parent = rig
    obj.modifiers.new("Colossus", "ARMATURE").object = rig
    parts.append(obj)


def shield(name, joint, edge, peak, trim=GOLD, gem=False, flutes=False):
    """Faceted escutcheon with a raised rim and a recessed field."""
    contours = [(.95, -.38), (1, 0), (.93, .18), (.85, .26), (.78, .14), (.71, .37)]
    colors = [INK, BRONZE if trim == GOLD else RIM, trim, INK, LIGHT]
    if gem:
        contours += [(.56, .46), (.50, .36), (.40, .74), (.18, 1)]
        colors += [GLINT, INK, RUBY, FIRE]
    elif flutes:
        contours += [(.55,.60), (.49,.51), (.43,.68), (.085,1)]
        colors += [STEEL, INK, [GOLD if i in (0,1,5,6) else LIGHT for i in range(len(edge))],
                   [LIGHT, LIGHT, STEEL, RIM, STEEL, STEEL, LIGHT]]
    else:
        contours += [(.12, 1)]
        colors += [[LIGHT if i in (0, len(edge)-1) else STEEL for i in range(len(edge))]]
    rings = [[pos(peak[0]+(x-peak[0])*s, peak[1]+(y-peak[1])*s, z+(peak[2]-z)*d)
              for x, y, z in edge] for s, d in contours]
    plate(name, joint, rings, colors)


def sleeve(name, bone, stations, colors):
    # Follow the true joint axis so the wrist can turn independently.
    b = rig.data.bones[bone]
    axis = (b.tail_local - b.head_local).normalized()
    side = axis.cross(Vector((0, -1, 0))).normalized()
    front = side.cross(axis)
    rings = []
    for u, width, depth, point in stations:
        ring = []
        for i in range(10):
            a = tau*i/10
            v = u + point * (1 if i == 0 else .42 if i in (1, 9) else 0)
            p = b.head_local.lerp(b.tail_local, v)
            ring.append(p + side*(width*sin(a)) + front*(depth*cos(a)))
        rings.append(ring)
    plate(name, bone, rings, colors)


for suffix, sign in ((".L", -1), (".R", 1)):
    shoulder = rig.data.bones["Shoulder" + suffix].head_local
    # An upswept, fluted shell projects past the deltoid. The skirt points down on the outside.
    shell = []
    for y, width, depth, shift, flare in [
            (-.23, .31, .30, .19, .08), (-.186, .394, .387, .195, .108),
            (-.152, .412, .407, .195, .103), (-.098, .410, .404, .20, .097),
            (-.074, .38, .374, .20, .092), (.108, .381, .368, .196, .035),
            (.231, .369, .355, .193, .01), (.273, .352, .34, .194, .0),
            (.312, .309, .301, .199, -.018), (.331, .245, .248, .22, -.024),
            (.368, .191, .17, .255, -.03), (.402, .166, .048, .285, -.034)]:
        ring = []
        for i in range(12):
            a = tau*i/12
            out = max(0, cos(a))
            # Three swept teeth along the outer lip, converging into a dorsal blade.
            lip = max(0, (.22-y)/.45) * (1 if i in (0, 2, 10) else 0)
            crest = max(0, (y-.23)/.172)**2
            ring.append(shoulder + pos(
                sign*(shift + width*cos(a) + .105*lip + .101*crest*out),
                y - flare*out - .109*lip + .155*crest*out,
                depth*sin(a) - .11*crest - .197*crest*out))
        shell.append(ring)
    plate("Crest" + suffix, "Shoulder" + suffix, shell,
          [INK, BRONZE, GOLD, GLINT, STEEL,
           [LIGHT, STEEL, LIGHT, STEEL, STEEL, RIM, RIM, STEEL, STEEL, LIGHT, STEEL, LIGHT],
           EDGE, RIM, GOLD, STEEL, [GLINT if i in (0, 11) else LIGHT for i in range(12)]])
    sleeve("Upper lame" + suffix, "Shoulder" + suffix, [
        (.23,.31,.30,0), (.36,.346,.312,.045), (.50,.324,.284,.07),
        (.53,.325,.284,.07), (.61,.268,.25,.07), (.64,.226,.219,.07)],
        [RIM, STEEL, EDGE, RIM, INK])
    sleeve("Vambrace" + suffix, "Elbow" + suffix, [
        (.045,.205,.203,0), (.063,.302,.310,-.11), (.12,.326,.32,-.09),
        (.16,.319,.316,-.06), (.20,.311,.31,-.02), (.27,.337,.33,.16),
        (.35,.353,.342,.27), (.39,.342,.329,.28), (.44,.336,.322,.27),
        (.825,.334,.306,.069), (.85,.341,.30,.05), (.937,.287,.265,.04),
        (.964,.185,.17,.035)],
        [INK, GOLD, GLINT, RIM, STEEL, LIGHT, EDGE, INK, STEEL, BRONZE, GOLD, INK])

    def mirror(points):
        return [(x*sign, y, z) for x, y, z in points]

    shield("Pectoral" + suffix, "Chest", mirror([
        (.032,2.011,.357), (.546,2.195,.222), (.661,2.103,.189), (.738,1.882,.31),
        (.571,1.704,.357), (.156,1.611,.379), (.024,1.696,.377)]),
        (sign*.236,1.825,.469), flutes=True)
    x = rig.data.bones["Hip" + suffix].head_local.x
    shield("Tasset" + suffix, "Hip" + suffix,
           [(x+u, y, z) for u,y,z in mirror([
               (.04,1.185,.084), (.318,1.093,-.057), (.345,.91,-.074),
               (.169,.787,.171), (-.073,.875,.185), (-.141,1.044,.13)])],
           (x+sign*.119,.99,.233), EDGE)
    x = rig.data.bones["Knee" + suffix].head_local.x
    shield("Greave" + suffix, "Knee" + suffix,
           [(x+u, y, z) for u,y,z in mirror([
               (.0,.656,.255), (.203,.568,.134), (.192,.294,.067),
               (.079,.186,.121), (-.095,.25,.116), (-.162,.539,.163)])],
           (x+sign*.044,.431,.269), EDGE)
    shield("Poleyn" + suffix, "Knee" + suffix,
           [(x+u, y, z) for u,y,z in mirror([
               (0,.874,.166), (.219,.749,.113), (.212,.573,.188),
               (.02,.457,.25), (-.196,.575,.229), (-.214,.734,.139)])],
           (x,.653,.366))

shield("Gorget jewel", "Chest", [
    (0,2.061,.424), (.181,1.831,.47), (0,1.532,.41), (-.181,1.831,.47)],
    (0,1.83,.553), gem=True)
shield("Plackart", "Chest", [
    (0,1.596,.356), (.486,1.703,.338), (.418,1.381,.242), (0,1.155,.202),
    (-.418,1.381,.242), (-.486,1.703,.338)], (0,1.45,.391), EDGE)
# Keep the lateral sockets of the eight curls open around a narrow dorsal spine.
shield("Dorsal crest", "Chest", [
    (0,2.298,-.46), (.412,2.162,-.57), (.302,1.92,-.662),
    (0,1.666,-.618), (-.302,1.92,-.662), (-.412,2.162,-.57)],
    (0,2.011,-.791), gem=True)
shield("Dorsal keel", "Chest", [
    (0,1.77,-.634), (.254,1.861,-.63), (.205,1.536,-.628),
    (0,1.346,-.567), (-.205,1.536,-.628), (-.254,1.861,-.63)],
    (0,1.584,-.763), EDGE)

assert len(parts) == 18
bpy.context.preferences.filepaths.save_version = 0
for obj in parts:
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.origin_set(type="ORIGIN_GEOMETRY")
    obj.select_set(False)
bpy.ops.wm.save_as_mainfile(filepath=str(TARGET.with_suffix(".blend")), compress=True)

# Keep the editable file separated, ship one skinned mesh and a single material.
for obj in parts:
    obj.select_set(True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bpy.ops.object.join()
armor = bpy.context.active_object
armor.name = "Abyssal Colossus | arena armor"
rig.hide_set(False)
rig.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(TARGET.with_suffix(".glb")), export_format="GLB",
                          use_selection=True, export_animations=False)
print("Armor triangles", len(armor.data.loop_triangles))
