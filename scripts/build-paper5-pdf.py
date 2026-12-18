#!/usr/bin/env python3
"""Build a reproducible PDF from docs/paper5-paper.md.
This PDF follows the repository manuscript, not the longer editorial draft.
Dependencies: pip install reportlab resvg-py
"""
from __future__ import annotations

import re
import sys
from io import BytesIO
from pathlib import Path
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.utils import simpleSplit
from reportlab.platypus import (
    HRFlowable, Image, Paragraph, Preformatted, SimpleDocTemplate, Spacer, Table, TableStyle,
)
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.pagesizes import A4
from resvg_py import svg_to_bytes

TEAL = colors.HexColor("#167864")
INK = colors.HexColor("#183b49")
MUTED = colors.HexColor("#526f77")
CODE_WIDTH = A4[0] - 112
IMAGE_MARKDOWN = re.compile(r"!\[([^]]*)\]\(([^)]+)\)")
TABLE_SEPARATOR = re.compile(r":?-{3,}:?")


def font_setup():
    locations = [
        Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
        Path("C:/Windows/Fonts/arial.ttf"),
    ]
    for candidate in locations:
        if candidate.exists():
            pdfmetrics.registerFont(TTFont("Body", str(candidate)))
            pdfmetrics.registerFontFamily("Body", normal="Body", bold="Body",
                                          italic="Body", boldItalic="Body")
            return "Body"
    return "Helvetica"


def code_font_setup():
    for path in (
        Path("/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"),
        Path("C:/Windows/Fonts/consola.ttf"),
    ):
        if path.is_file():
            pdfmetrics.registerFont(TTFont("Code", str(path)))
            return "Code"
    return "Courier"


def inline(value: str, code_font: str) -> str:
    value = escape(value)
    value = re.sub(r"\[([^\]]+)\]\((https?://[^)]+)\)",
                   lambda m: '<link href="' + m.group(2) + '" color="#136f60">' + m.group(1) + '</link>', value)
    value = re.sub(r"\[([^\]]+)\]\(([^)]+)\)", r"\1", value)
    value = re.sub(r"`([^`]+)`",
                   lambda m: f'<font face="{code_font}" size="8">{m.group(1)}</font>', value)
    value = re.sub(r"\*\*([^*]+)\*\*", r"<b>\1</b>", value)
    value = re.sub(r"\*([^*]+)\*", r"<i>\1</i>", value)
    return value


def main():
    if len(sys.argv) != 3:
        raise SystemExit("usage: build-paper5-pdf.py docs/paper5-paper.md output.pdf")
    source, output = Path(sys.argv[1]), Path(sys.argv[2])
    output.parent.mkdir(parents=True, exist_ok=True)
    font = font_setup()
    code_font = code_font_setup()

    def format_text(value):
        return inline(value, code_font)

    title = ParagraphStyle("title", fontName=font, fontSize=20, leading=27,
                           textColor=INK, spaceAfter=15)
    h2 = ParagraphStyle("h2", fontName=font, fontSize=14.5, leading=20,
                        textColor=TEAL, spaceBefore=19, spaceAfter=9, keepWithNext=True)
    h3 = ParagraphStyle("h3", fontName=font, fontSize=11, leading=15,
                        textColor=INK, spaceBefore=13, spaceAfter=6, keepWithNext=True)
    para = ParagraphStyle("body", fontName=font, fontSize=9.5, leading=13.5,
                          textColor=INK, spaceAfter=6, allowWidows=0, allowOrphans=0)
    cell = ParagraphStyle("cell", parent=para, fontSize=9, leading=12)
    header = ParagraphStyle("column header", parent=cell, textColor=colors.white)
    quote = ParagraphStyle("quote", parent=para, leftIndent=13, textColor=MUTED)
    code = ParagraphStyle("code", fontName=code_font, fontSize=7.4, leading=11,
                          backColor=colors.HexColor("#eef5f3"), borderPadding=8,
                          spaceBefore=7, spaceAfter=11)
    doc = SimpleDocTemplate(str(output), pagesize=A4, rightMargin=46,
        leftMargin=46, topMargin=49, bottomMargin=47,
        title="DZONE Paper 5 - Building a Runtime-Independent Enterprise Platform",
        author="DZONE-2027")
    blocks = []
    lines = source.read_text(encoding="utf-8").splitlines()
    buffer = []
    fenced = False
    code_lines = []
    table_rows = []

    def flush_table():
        if not table_rows:
            return
        widths = {
            2: (0.32, 0.68),
            3: (0.48, 0.26, 0.26),
            4: (0.26, 0.22, 0.12, 0.40),
        }
        columns = len(table_rows[0])
        fractions = widths.get(columns, (1 / columns,) * columns)
        rows = [
            [Paragraph(format_text(value), header if index == 0 else cell) for value in row]
            for index, row in enumerate(table_rows)
        ]
        table_rows.clear()
        table = Table(rows, colWidths=[(doc.width - 12) * f for f in fractions], repeatRows=1)
        table.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), INK),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f1f6f7")]),
            ("LINEBELOW", (0, 0), (-1, -1), 0.35, colors.HexColor("#ccdbe0")),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("TOPPADDING", (0, 0), (-1, -1), 5),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ]))
        blocks.extend((table, Spacer(1, 8)))

    def flush():
        if buffer:
            value = " ".join(x.strip() for x in buffer).strip()
            buffer.clear()
            if value:
                blocks.append(Paragraph(format_text(value), para))

    for line in lines:
        trimmed = line.strip()
        if not trimmed.startswith("|"):
            flush_table()
        if trimmed.startswith("```"):
            flush()
            if fenced:
                # The code is text, never executed, and long lines wrap.
                normalized = "\n".join(code_lines).replace("\t", "    ")
                normalized = "\n".join(part for original in normalized.split("\n")
                    for part in (simpleSplit(original or " ", code_font, code.fontSize, CODE_WIDTH) or [" "]))
                blocks.append(Preformatted(normalized, code))
                code_lines.clear()
            fenced = not fenced
            continue
        if fenced:
            code_lines.append(line)
            continue
        if not trimmed:
            flush()
            continue
        if trimmed.startswith("# "):
            flush()
            blocks.append(Paragraph(format_text(trimmed[2:]), title))
        elif trimmed.startswith("## "):
            flush()
            blocks.append(Paragraph(format_text(trimmed[3:]), h2))
        elif trimmed.startswith("### "):
            flush()
            blocks.append(Paragraph(format_text(trimmed[4:]), h3))
        elif trimmed.startswith("> "):
            flush()
            blocks.append(Paragraph(format_text(trimmed[2:]), quote))
        elif match := IMAGE_MARKDOWN.fullmatch(trimmed):
            flush()
            figure = source.parent / match[2]
            if figure.suffix.lower() == ".svg":
                png = svg_to_bytes(svg_path=str(figure.resolve()), width=1600, dpi=96)
                image = Image(BytesIO(bytes(png)))
            else:
                image = Image(str(figure))
            portrait = image.imageHeight > image.imageWidth
            # Leave room for the heading and caption on portrait figure pages.
            max_height = doc.height - 110 if portrait else 365
            scale = min((doc.width - 12) / image.imageWidth, max_height / image.imageHeight)
            image.drawWidth = image.imageWidth * scale
            image.drawHeight = image.imageHeight * scale
            image.spaceBefore = 4
            image.spaceAfter = 8
            image.keepWithNext = portrait
            blocks.append(image)
        elif trimmed.startswith("|"):
            flush()
            values = [value.strip() for value in trimmed.strip("|").split("|")]
            if not all(TABLE_SEPARATOR.fullmatch(value) for value in values):
                table_rows.append(values)
        elif trimmed.startswith("- "):
            flush()
            blocks.append(Paragraph("&#8226; " + format_text(trimmed[2:]), para))
        elif trimmed == "---":
            flush()
            blocks.append(HRFlowable(width="100%", thickness=.7, color=colors.HexColor("#dce8e4"), spaceBefore=10, spaceAfter=12))
        else:
            buffer.append(line)
    flush()
    flush_table()

    def footer(canvas, document):
        canvas.saveState()
        canvas.setStrokeColor(colors.HexColor("#d3e2dd"))
        canvas.line(46, 39, A4[0]-46, 39)
        canvas.setFont("Helvetica", 8)
        canvas.setFillColor(MUTED)
        canvas.drawString(46, 27, "DZONE-2027 / PAPER 5 / SOURCE-CONTROLLED MANUSCRIPT")
        canvas.drawRightString(A4[0]-46, 27, str(document.page))
        canvas.restoreState()

    doc.build(blocks, onFirstPage=footer, onLaterPages=footer)
    print(f"Generated {output} ({output.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
