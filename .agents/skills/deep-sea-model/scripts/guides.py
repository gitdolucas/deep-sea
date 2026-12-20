"""Build a metric reference scene from brief.py output, without adding exportable meshes."""

import json
import sys
from math import pi
from pathlib import Path

import bpy
from mathutils import Euler, Vector

# Rotate each XY image plane upright, then around world Z.
ANGLES = {"front": 0, "left": pi / 2, "back": pi, "right": -pi / 2}


def build(brief):
    if "views" not in brief:
        raise ValueError("Gere o brief com --measurements.")
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    guides = bpy.data.collections.new("Referências V2")
    guides.hide_render = True
    scene.collection.children.link(guides)
    for key, view in brief["views"].items():
        if key not in ANGLES:
            raise ValueError(f"Vista sem projeção ortográfica definida: {key}")
        filename = view.get("image") or (
            "t-pose-front.png" if key == "front" else "t-pose-turnaround.png"
        )
        paths = [Path(p) for p in brief["images"] if Path(p).name == filename]
        if len(paths) != 1:
            raise ValueError(f"Confira o nome do PNG da vista {key}: {filename}")
        image = bpy.data.images.load(str(paths[0].resolve()), check_existing=True)
        if not image.packed_file:
            image.pack()
        width, height = image.size
        x, ground = view["origin_px"]
        if not (0 <= x <= width and 0 <= view["top_px"] < ground <= height):
            raise ValueError(f"Coordenadas fora da imagem em {key}")
        scale = view["meters_per_pixel"]
        rotation = Euler((pi / 2, 0, ANGLES[key]))
        plane = bpy.data.objects.new(key, None)
        guides.objects.link(plane)
        plane.empty_display_type = "IMAGE"
        plane.data = image
        plane.rotation_euler = rotation
        plane.empty_display_size = max(width, height) * scale
        plane.empty_image_offset = (-0.5, -0.5)
        # Translate the image center so the measured support point lands at world origin.
        plane.location = rotation.to_matrix() @ Vector(
            ((width / 2 - x) * scale, (ground - height / 2) * scale, 0)
        )
        plane.empty_image_depth = "BACK"
        plane.show_empty_image_perspective = False
        plane.show_empty_image_only_axis_aligned = True
        plane.empty_image_side = "FRONT"
        plane.use_empty_image_alpha = True
        plane.color[3] = 0.55
        plane.hide_select = True
        for label, point in view["points"].items():
            marker = bpy.data.objects.new(f"{key} · {label}", None)
            guides.objects.link(marker)
            marker.empty_display_type = "SPHERE"
            marker.empty_display_size = 0.004 * brief["calibration_height_m"]
            marker.show_name = True
            marker.location = rotation.to_matrix() @ Vector((point["horizontal_m"], point["z_m"], 0))
    return guides


if __name__ == "__main__":
    source, output = map(Path, sys.argv[sys.argv.index("--") + 1 :])
    if output.exists() or output.suffix != ".blend":
        raise ValueError("Escolha um .blend de trabalho novo.")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    build(json.loads(source.read_text(encoding="utf-8")))
    output.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(output.resolve()))
