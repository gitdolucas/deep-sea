"""Double-barbed iron head, wrapped ash shaft and bronze end cap. Blender, metres."""
import bpy
from math import sin, cos, tau
from mathutils import Vector


def weapon(rig):
    materials = []
    for name, color, metallic, roughness in [
        ("Ash", (.19, .065, .026), .04, .58),
        ("Hemp", (.52, .29, .116), .02, .82),
        ("OxidizedIron", (.18, .24, .27), .71, .37),
        ("Brass", (.59, .28, .07), .72, .28),
        ("Edge", (.57, .65, .66), .83, .25),
    ]:
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        shader = mat.node_tree.nodes.get("Principled BSDF")
        shader.inputs["Base Color"].default_value = (*color, 1)
        shader.inputs["Metallic"].default_value = metallic
        shader.inputs["Roughness"].default_value = roughness
        materials.append(mat)
    objects = []
    for name, bone in [("Shaft", "Spear"), ("DoubleBarb", "Barb")]:
        vertices, faces, indices = [], [], []

        def face(points, mat):
            faces.append(points)
            indices.append(mat)

        def lathe(levels, mat, n=8, tilt=0):
            offset = len(vertices)
            for row, (z, radius) in enumerate(levels):
                for i in range(n):
                    angle = tau*i/n
                    vertices.append((radius*cos(angle), radius*sin(angle), z+tilt*sin(angle)))
                    if row:
                        j = offset + row*n
                        a, b = j+i, j+(i+1)%n
                        face((a-n, b-n, b, a), mat)
            face(tuple(reversed(range(offset, offset+n))), mat)
            face(tuple(range(len(vertices)-n, len(vertices))), mat)

        if name == "Shaft":
            lathe([(-.92, .022), (-.87, .029), (-.15, .023), (.64, .025), (.89, .032)], 0)
            lathe([(-.96,.015),(-.94,.037),(-.90,.039),(-.89,.028)], 2)
            for z in [-.9, -.84, .73, .76, .85]:
                lathe([(z,.037),(z+.017,.037)],3)
            for z in [-.79,-.42,-.065,.32,.60]:
                for i in range(5):
                    a = z + i*.018
                    lathe([(a,.029),(a+.009,.034),(a+.018,.03)],1,7,.009)
            lathe([(.78,.031),(.88,.035),(.93,.016)],2)
        else:
            lathe([(.875,.019),(1.128,.016)],2,5)
            for z, width, length in [(.855,.095,.233),(1.05,.076,.205)]:
                # Central ridge and two recurved cutting edges.
                for sign in [-1,1]:
                    a = len(vertices)
                    vertices.extend([(0,0,z+length),(sign*width,0,z),
                                     (sign*.024,0,z+.048),(0,-.028,z+.072),(0,.028,z+.072)])
                    for i, tri in enumerate([(0,1,3),(3,1,2),(0,3,4),(0,4,1),(1,4,2),(2,4,3)]):
                        face(tuple(a+k for k in (tri if sign == -1 else tri[::-1])), 4 if i in (1,4) else 2)
        mesh = bpy.data.meshes.new(name)
        origin = rig.data.bones["Spear"].head_local
        mesh.from_pydata([origin+Vector(v) for v in vertices], [], faces)
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        for mat in materials:
            mesh.materials.append(mat)
        for f, idx in zip(mesh.polygons, indices):
            f.material_index = idx
        obj.vertex_groups.new(name=bone).add(list(range(len(vertices))),1,'REPLACE')
        obj.parent = rig
        obj.modifiers.new("Skin","ARMATURE").object = rig
        objects.append(obj)
    return objects
