"""Extract sheet evidence and optional calibrated measurements for a Blender recipe."""

import argparse
import json
import math
import re
from pathlib import Path


def meters(value):
    return float(value.replace(",", "."))


def extract(sheet):
    text = sheet.read_text(encoding="utf-8")
    name = re.search(r"^# (.+)$", text, re.MULTILINE)
    if not name:
        raise ValueError("Ficha sem título")
    result = {"source": str(sheet), "title": name[1], "images": [], "inventory": {}}
    for link in re.findall(r"^!\[[^]]*\]\(([^)]+)\)", text, re.MULTILINE):
        if "://" not in link:
            path = sheet.parent / link
            if not path.is_file():
                raise ValueError(f"Imagem ausente: {path}")
            result["images"].append(str(path))
    height = re.search(r"^\| Altura em pé \| ([\d.,]+) m\s*\|", text, re.MULTILINE)
    if height:
        result["height_m"] = meters(height[1])
    budget = re.search(r"^\| Triângulos em milhares [^|]+\| ([^|]+)\|", text, re.MULTILINE)
    if budget:
        counts = [round(1000 * meters(x.strip())) for x in budget[1].split("/")]
        result["triangle_targets"] = dict(zip(("near", "mid", "far"), counts, strict=True))
    result["design"] = dict(re.findall(r"^\*\*([^*\n]+)\*\* · (.+)$", text, re.MULTILINE))
    result["design"] = {k: v for k, v in result["design"].items() if not k[0].isdigit()}
    for title in ("Vestimentas", "Acessórios", "Equipamentos"):
        section = re.search(rf"^### {title}\n([\s\S]*?)(?=^##|\Z)", text, re.MULTILINE)
        if section:
            result["inventory"][title] = [
                {"name": label, "description": body}
                for label, body in re.findall(r"^- \*\*(.+?)\*\* · (.+)$", section[1], re.MULTILINE)
            ]
    return result


def calibrate(height, view):
    """Convert per-view landmarks, using top-left pixel origin and positive Z up."""
    x0, ground = view["origin_px"]
    span = ground - view["top_px"]
    if not (height > 0 and span > 0 and math.isfinite(height) and math.isfinite(span)):
        raise ValueError("Escala inválida. Confira altura, topo e chão.")
    scale = height / span
    points = {
        key: {"horizontal_m": round((x - x0) * scale, 5), "z_m": round((ground - y) * scale, 5)}
        for key, (x, y) in view["points_px"].items()
    }
    return {
        "meters_per_pixel": scale,
        "points": points,
        "image": view.get("image"),
        "origin_px": view["origin_px"],
        "top_px": view["top_px"],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sheet", type=Path)
    parser.add_argument("--measurements", type=Path, help="JSON com marcos em pixels por vista")
    args = parser.parse_args()
    try:
        result = extract(args.sheet)
        if args.measurements:
            source = json.loads(args.measurements.read_text(encoding="utf-8"))
            height = result.get("height_m", source.get("height_m"))
            if height is None:
                raise ValueError("Forneça a altura de referência em metros.")
            result["calibration_height_m"] = height
            result["views"] = {name: calibrate(height, view) for name, view in source["views"].items()}
        print(json.dumps(result, indent=2, ensure_ascii=False, allow_nan=False))
    except (ValueError, TypeError, KeyError, OSError) as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()
