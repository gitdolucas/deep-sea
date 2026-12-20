"""Render two model plates from a Markdown sheet and optionally update the V2 volume."""

import argparse
import re
from io import BytesIO
from pathlib import Path

from PIL import Image
from pypdf import PdfReader, PdfWriter
from reportlab.lib.colors import HexColor
from reportlab.lib.utils import simpleSplit
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas

GROUPS = ("Vestimentas", "Acessórios", "Equipamentos")
TITLES = ("Vista frontal e inventário", "Oito vistas em pose T")
INK, TEAL, MUTED = "#102f3a", "#086661", "#405864"
PAPER, GOLD = "#faf9f4", "#e3b870"


def required(pattern, text, field):
    matches = re.findall(pattern, text, re.MULTILINE)
    if len(matches) != 1:
        raise ValueError(f"Esperado um único campo: {field}")
    return matches[0]


def parse_sheet(path):
    md = path.read_text(encoding="utf-8")
    name = required(r"^# (.+)$", md, "nome").split(" · ")[0].strip()
    number = re.search(r"^\*\*(\d+) / (\d+)\*\*", md, re.MULTILINE)
    height = re.search(r"^\| Altura em pé \| ([^|]+) \|", md, re.MULTILINE)
    section = required(r"^## Referências de modelagem\n([\s\S]*?)(?=^## |\Z)", md, "modelagem")
    images = []
    for tag, ratio in [("front", 1), ("turnaround", 2)]:
        link = required(r"^!\[[^\]]*\]\(([^)\n]*t-pose-" + tag + r"\.png)\)$", section, tag)
        image = path.parent / link
        with Image.open(image) as src:
            if src.format != "PNG" or abs(src.width / src.height / ratio - 1) > 0.1:
                raise ValueError(f"Esperado PNG de proporção {ratio}:1 em {image}")
            src.verify()
        images.append(str(image))

    groups = {}
    for title in GROUPS:
        body = required(rf"^### {title}\n([\s\S]*?)(?=^### |\Z)", section, title).strip()
        if body in ("Nenhum.", "Nenhuma."):
            groups[title] = [(body, "")]
            continue
        if not body:
            raise ValueError(f"Categoria vazia: {title}")
        groups[title] = [
            required(r"^- \*\*(.+?)\*\* · (.+)$", line, line)
            for line in body.splitlines()
            if line.strip()
        ]
    return name, number.groups() if number else ("", ""), height[1] if height else "", images, groups


def render(name, number, height, images, groups, neutral=False):
    """Use the project typefaces when available, otherwise portable PDF fonts."""
    for key, file, fallback in [
        ("Body", "Arial", "Helvetica"),
        ("Bold", "Arial Bold", "Helvetica-Bold"),
        ("Title", "Georgia Bold", "Times-Bold"),
        ("Num", "DIN Condensed Bold", "Helvetica-Bold"),
    ]:
        font = Path("/System/Library/Fonts/Supplemental") / (file + ".ttf")
        if font.exists():
            pdfmetrics.registerFont(TTFont(key, str(font)))
        else:
            pdfmetrics.registerFont(pdfmetrics.Font(key, fallback, "WinAnsiEncoding"))

    buffer = BytesIO()
    c = Canvas(buffer, pagesize=(900, 650), invariant=1)
    c.setTitle(f"{name} · Referências de modelagem")
    c.setAuthor("Deep Abyss")
    code, total = number

    def rect(x, top, w, h, color):
        c.setFillColor(HexColor(color))
        c.rect(x, 650 - top - h, w, h, stroke=0, fill=1)

    def text(x, y, value, font="Body", size=11, color=INK, width=None, right=False):
        limit = width or (x - 28 if right else 872 - x)
        if c.stringWidth(value, font, size) > limit:
            raise ValueError(f"Encurte o texto: {value}")
        c.setFillColor(HexColor(color))
        c.setFont(font, size)
        draw = c.drawRightString if right else c.drawString
        draw(x, 650 - y, value)

    def frame(letter, heading, note):
        rect(0, 0, 900, 650, PAPER)
        text(28, 29, "DEEP ABYSS", "Bold", 10, TEAL)
        text(133, 29, f"/    MODELAGEM    /    {name.upper()}", "Bold", 9, MUTED, 630)
        mark = code + letter
        text(872, 29, f"{mark}   /   {total}" if total else mark, "Bold", 10, TEAL, right=True)
        rect(28, 40, 844, 1, INK)
        rect(0, 595, 900, 55, INK)
        text(28, 617, heading, "Bold", 9, GOLD)
        text(28, 637, note, "Body", 11, "#ffffff", 740)
        text(872, 636, mark, "Num", 28, GOLD, right=True)

    def inventory(size, draw=False):
        y, index = 78, 0
        for title, items in groups.items():
            if draw:
                text(518, y, title, "Title", 18)
                rect(518, y + 9, 354, 0.7, "#b6ccca")
            y += 28
            for label, description in items:
                if description:
                    index += 1
                    if draw:
                        text(518, y, f"{index:02}", "Num", 13, TEAL, 25)
                if draw:
                    text(544, y, label, "Bold", size, TEAL)
                for line in simpleSplit(description, "Body", size, 328):
                    y += size + 2.5
                    if draw:
                        text(544, y, line, "Body", size)
                y += size + 8
            y += 14
        return y - 14 - size - 8

    frame("A", "REFERÊNCIA DE MODELAGEM", "Direita e esquerda seguem o ponto de vista do personagem.")
    text(28, 83, name, "Title", 28 if c.stringWidth(name, "Title", 31) > 462 else 31, width=462)
    pose = "POSE DE REFERÊNCIA" if neutral else "POSE T"
    text(28, 104, f"VISTA FRONTAL   /   {pose}", "Bold", 10, TEAL)
    rect(28, 119, 462, 456, "#ffffff")
    c.drawImage(images[0], 34, 78, 450, 450, preserveAspectRatio=True, mask="auto")
    for size in (11, 10.5, 10, 9.5):
        if inventory(size) <= 575:
            inventory(size, draw=True)
            break
    else:
        raise ValueError("Inventário longo demais para a página. Resuma as descrições.")
    c.showPage()

    frame(
        "B",
        "VISTAS DE TRÊS QUARTOS",
        "Compare a profundidade dos volumes e os pontos de fixação nas vistas de três quartos.",
    )
    text(28, 82, "Oito vistas de referência" if neutral else TITLES[1], "Title", 30)
    if height:
        text(
            872,
            80,
            f"{height}   /   " + ("DO SOLO AO CRÂNIO" if total and not neutral else "ALTURA"),
            "Bold",
            10,
            TEAL,
            320,
            right=True,
        )
    text(
        28,
        107,
        "Confira as assimetrias na vista frontal e valide as partes inferidas com a arte original.",
        "Body",
        12,
        MUTED,
    )
    rect(28, 121, 844, 454, "#ffffff")
    top = ("FRENTE", "PERFIL ESQUERDO", "COSTAS", "PERFIL DIREITO")
    lower = ("FRENTE · ESQUERDA", "COSTAS · ESQUERDA", "COSTAS · DIREITA", "FRENTE · DIREITA")
    for y, labels in [(136, top), (565, lower)]:
        c.setFillColor(HexColor(TEAL))
        c.setFont("Bold", 9)
        for x, label in zip((140, 345, 555, 760), labels):
            c.drawCentredString(x, 650 - y, label)
    c.drawImage(images[1], 33, 100, 834, 406, preserveAspectRatio=True, mask="auto")
    c.showPage()
    c.save()
    return buffer.getvalue()


def chapters(reader):
    """Only replace positively identified A/B pairs in a complete V2 outline."""
    entries = []
    for item in reader.outline:
        if isinstance(item, list):
            if not entries or len(item) != 2 or any(isinstance(child, list) for child in item):
                raise ValueError("Subdivisão desconhecida no PDF")
            code, _, pages = entries[-1]
            for letter, title, child in zip("AB", TITLES, item):
                if " ".join(child.title.split()) != f"{code}{letter} {title}":
                    raise ValueError(f"Marcador inesperado: {child.title}")
                pages.append(reader.get_destination_page_number(child))
        else:
            code, name = item.title.split(maxsplit=1)
            entries.append((code, name, [reader.get_destination_page_number(item)]))
    pages = [p for _, _, indexes in entries for p in indexes]
    if pages != list(range(len(reader.pages))) or any(len(e[2]) not in (1, 3) for e in entries):
        raise ValueError("As páginas do PDF não correspondem aos marcadores da tripulação.")
    return entries


def update_collection(path, sheet, name, number, plates):
    reader = PdfReader(path)
    entries = chapters(reader)
    code, total = number
    if (
        not total
        or int(total) != len(entries)
        or [(n, t) for n, t, _ in entries if n == code] != [(code, name)]
    ):
        raise ValueError("Confira o nome e a numeração da ficha no volume.")
    writer = PdfWriter()
    writer.add_metadata(reader.metadata or {})
    mapping = {}
    for key, title, pages in entries:
        start = len(writer.pages)
        writer.add_page(reader.pages[pages[0]])
        parent = writer.add_outline_item(f"{key}   {title}", start)
        mapping[pages[0] + 1] = start + 1
        if key == code:
            extras = PdfReader(BytesIO(plates)).pages
            first = start + 2
        else:
            extras = [reader.pages[p] for p in pages[1:]]
        for i, page in enumerate(extras):
            writer.add_page(page)
            writer.add_outline_item(f"{key}{'AB'[i]}   {TITLES[i]}", start + i + 1, parent=parent)
            if len(pages) == 3:
                mapping[pages[i + 1] + 1] = start + i + 2

    result = BytesIO()
    writer.write(result)
    chapters(PdfReader(result))
    links = re.compile(
        r"(Arte de referência · página )(\d+)(\]\([^)\n]*?" + re.escape(path.name) + r"#page=)(\d+)\)"
    )
    index = re.compile(r"(#referências-de-modelagem\) nas páginas )(\d+) e (\d+) do PDF")

    def relink(match):
        if match[2] != match[4]:
            raise ValueError(f"Link inconsistente: {match[0]}")
        page = mapping[int(match[2])]
        return f"{match[1]}{page}{match[3]}{page})"

    changes = {}
    for md in sheet.parent.glob("*.md"):
        source = md.read_text(encoding="utf-8")
        updated = links.sub(relink, source)
        if md.name == "README.md":
            updated = index.sub(
                lambda m: f"{m[1]}{mapping[int(m[2])]} e {mapping[int(m[3])]} do PDF", updated
            )
        if updated != source:
            changes[md] = updated.encode("utf-8")

    changes[path] = result.getvalue()
    for destination, data in changes.items():
        tmp = destination.with_suffix(destination.suffix + ".tmp")
        with tmp.open("xb") as stream:
            stream.write(data)
        tmp.replace(destination)
    print(f"{path} · {name} · páginas {first} e {first + 1}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sheet", type=Path, help="Ficha Markdown com as duas imagens e o inventário")
    parser.add_argument("--neutral", action="store_true", help="Usar pose de referência em vez de T")
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--output", type=Path, help="Gerar PDF avulso de duas páginas")
    mode.add_argument("--collection", type=Path, help="Atualizar PDF da tripulação V2 e links locais")
    args = parser.parse_args()
    if args.neutral and args.collection:
        parser.error("Use --neutral somente com --output.")
    try:
        data = parse_sheet(args.sheet)
        plates = render(*data, neutral=args.neutral)
        if args.output:
            if args.output.suffix.lower() != ".pdf" or args.output.name == "tripulacao-zumbi-v2.pdf":
                raise ValueError("Escolha um arquivo PDF avulso.")
            args.output.parent.mkdir(parents=True, exist_ok=True)
            args.output.write_bytes(plates)
            print(args.output)
        else:
            update_collection(args.collection, args.sheet, data[0], data[1], plates)
    except (ValueError, OSError, KeyError) as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()
