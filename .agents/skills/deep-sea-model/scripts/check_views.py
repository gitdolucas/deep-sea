"""Reimport the exported GLB in a disposable Blender scene. Render the eight sheet angles."""

import argparse
import json
import sys
from math import cos, radians, sin
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector


def direction(angle):
    return Vector((cos(radians(angle)), sin(radians(angle)), 0))


def audit(scene):
    graph = bpy.context.evaluated_depsgraph_get()
    points, triangles, materials = [], 0, set()
    for obj in scene.objects:
        # The glTF importer creates a hidden Icosphere for bone display.
        if obj.type != "MESH" or obj.hide_render or not obj.visible_get():
            continue
        evaluated = obj.evaluated_get(graph)
        mesh = evaluated.to_mesh()
        try:
            points.extend(tuple(evaluated.matrix_world @ v.co) for v in mesh.vertices)
            triangles += len(mesh.loop_triangles)
            materials.update(m.name for m in mesh.materials if m)
        finally:
            evaluated.to_mesh_clear()
    if not points or not np.isfinite(points).all() or not triangles:
        raise ValueError("GLB sem geometria válida")
    lo, hi = np.min(points, axis=0), np.max(points, axis=0)
    metrics = {
        "bounds_xyz_m": (hi - lo).tolist(),
        "base_z_m": float(lo[2]),
        "triangles": triangles,
        "materials": sorted(materials),
        "actions": [a.name for a in bpy.data.actions],
    }
    return Vector((lo + hi) / 2), float(max(hi[2] - lo[2], np.linalg.norm((hi - lo)[:2]))), metrics


def render(scene, center, span, output, size, samples):
    scene.render.engine = "CYCLES"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = False
    scene.render.resolution_x = scene.render.resolution_y = size
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.world = bpy.data.worlds.new("Studio")
    scene.world.color = (0.95, 0.95, 0.95)
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.exposure = 0.8
    for az, energy in [(-55, 2.4), (135, 1.5), (-130, 1.45)]:
        bpy.ops.object.light_add(type="SUN")
        light = bpy.context.object
        light.data.energy = energy
        light.data.angle = radians(15)
        light.rotation_euler = (-(direction(az) + Vector((0, 0, 1)))).to_track_quat("-Z", "Y").to_euler()
    bpy.ops.object.camera_add()
    camera = scene.camera = bpy.context.object
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = span * 1.05
    camera.data.clip_end = max(span * 6, 100)
    # Blender front -Y. Anatomical left corresponds to +X.
    views = [
        ("front", -90),
        ("left", 0),
        ("back", 90),
        ("right", 180),
        ("front-left", -45),
        ("back-left", 45),
        ("back-right", 135),
        ("front-right", -135),
    ]
    sheet = np.ones((size * 2, size * 4, 4), dtype=np.float32)
    for i, (name, angle) in enumerate(views):
        camera.location = center + direction(angle) * span * 2
        camera.rotation_euler = (-direction(angle)).to_track_quat("-Z", "Y").to_euler()
        path = output / f"{name}.png"
        scene.render.filepath = str(path)
        bpy.ops.render.render(write_still=True)
        image = bpy.data.images.load(str(path), check_existing=False)
        pixels = np.empty(size * size * 4, dtype=np.float32)
        image.pixels.foreach_get(pixels)
        pixels = pixels.reshape(size, size, 4)
        row, col = (1 - i // 4) * size, (i % 4) * size
        alpha = pixels[:, :, 3:]
        sheet[row : row + size, col : col + size, :3] = pixels[:, :, :3] * alpha + 1 - alpha
        bpy.data.images.remove(image)
    image = bpy.data.images.new("Eight views", 4 * size, 2 * size, alpha=False)
    image.pixels.foreach_set(sheet.ravel())
    image.filepath_raw = str(output / "sheet.png")
    image.file_format = "PNG"
    image.save()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("glb", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--rest", action="store_true", help="Usar repouso da armadura")
    parser.add_argument("--size", type=int, default=512)
    parser.add_argument("--samples", type=int, default=16)
    parser.add_argument("--budget", type=int)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    out = args.output.resolve()
    out.mkdir(exist_ok=True, parents=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(args.glb.resolve()))
    if args.rest:
        for rig in bpy.data.armatures:
            rig.pose_position = "REST"
    bpy.context.view_layer.update()
    scene = bpy.context.scene
    center, span, metrics = audit(scene)
    metrics.update(source=str(args.glb), armature_rest=args.rest, budget=args.budget)
    (out / "metrics.json").write_text(json.dumps(metrics, indent=2, ensure_ascii=False), encoding="utf-8")
    if args.budget is not None and metrics["triangles"] > args.budget:
        raise ValueError(f"Orçamento excedido: {metrics['triangles']} > {args.budget}")
    render(scene, center, span, out, args.size, args.samples)


if __name__ == "__main__":
    main()
