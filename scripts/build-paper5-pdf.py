#!/usr/bin/env python3
"""Build a reproducible PDF from docs/paper5-paper.md.
This PDF follows the repository manuscript, not the longer editorial draft.
Dependencies: pip install reportlab
"""
from __future__ import annotations

import re
import sys
from pathlib import Path
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.utils import simpleSplit
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Preformatted, HRFlowable
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.pagesizes import A4

TEAL = colors.HexColor("#167864")
INK = colors.HexColor("#183b49")
MUTED = colors.HexColor("#526f77")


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


def inline(value: str) -> str:
    value = escape(value)
    value = re.sub(r"\[([^\]]+)\]\((https?://[^)]+)\)",
                   lambda m: '<link href="' + m.group(2) + '" color="#136f60">' + m.group(1) + '</link>', value)
    value = re.sub(r"\[([^\]]+)\]\(([^)]+)\)", r"\1", value)
    value = re.sub(r"`([^`]+)`", r'<font face="Courier" size="8">\1</font>', value)
    value = re.sub(r"\*\*([^*]+)\*\*", r"<b>\1</b>", value)
    value = re.sub(r"\*([^*]+)\*", r"<i>\1</i>", value)
    return value


def main():
    if len(sys.argv) != 3:
        raise SystemExit("usage: build-paper5-pdf.py docs/paper5-paper.md output.pdf")
    source, output = Path(sys.argv[1]), Path(sys.argv[2])
    output.parent.mkdir(parents=True, exist_ok=True)
    font = font_setup()
    title = ParagraphStyle("title", fontName=font, fontSize=20, leading=27,
                           textColor=INK, spaceAfter=15)
    h2 = ParagraphStyle("h2", fontName=font, fontSize=14.5, leading=20,
                        textColor=TEAL, spaceBefore=19, spaceAfter=9, keepWithNext=True)
    h3 = ParagraphStyle("h3", fontName=font, fontSize=11, leading=15,
                        textColor=INK, spaceBefore=13, spaceAfter=6, keepWithNext=True)
    para = ParagraphStyle("body", fontName=font, fontSize=9.5, leading=15,
                          textColor=INK, spaceAfter=8, allowWidows=0, allowOrphans=0)
    quote = ParagraphStyle("quote", parent=para, leftIndent=13, textColor=MUTED)
    code = ParagraphStyle("code", fontName="Courier", fontSize=7.4, leading=11,
                          backColor=colors.HexColor("#eef5f3"), borderPadding=8,
                          spaceBefore=7, spaceAfter=11)
    doc = SimpleDocTemplate(str(output), pagesize=A4, rightMargin=46,
        leftMargin=46, topMargin=53, bottomMargin=48,
        title="DZONE Paper 5 - Building a Runtime-Independent Enterprise Platform",
        author="DZONE-2027")
    blocks = []
    lines = source.read_text(encoding="utf-8").splitlines()
    buffer = []
    fenced = False
    code_lines = []

    def flush():
        if buffer:
            value = " ".join(x.strip() for x in buffer).strip()
            buffer.clear()
            if value:
                blocks.append(Paragraph(inline(value), para))

    for line in lines:
        trimmed = line.strip()
        if trimmed.startswith("```"):
            flush()
            if fenced:
                # The code is text, never executed, and long lines wrap.
                normalized = "\n".join(code_lines).replace("\t", "    ")
                normalized = "\n".join(part for original in normalized.split("\n")
                    for part in (simpleSplit(original or " ", "Courier", 7.4, 485) or [" "]))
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
            blocks.append(Paragraph(inline(trimmed[2:]), title))
        elif trimmed.startswith("## "):
            flush()
            blocks.append(Paragraph(inline(trimmed[3:]), h2))
        elif trimmed.startswith("### "):
            flush()
            blocks.append(Paragraph(inline(trimmed[4:]), h3))
        elif trimmed.startswith("> "):
            flush()
            blocks.append(Paragraph(inline(trimmed[2:]), quote))
        elif trimmed.startswith("!["):
            flush()
            blocks.append(Paragraph("<i>Figure: See the linked source SVG in the repository.</i>", quote))
        elif trimmed.startswith("|"):
            flush()
            if "---" not in trimmed:
                bits = [x.strip() for x in trimmed.strip("|").split("|")]
                blocks.append(Paragraph("  /  ".join(inline(bit) for bit in bits), para))
        elif trimmed.startswith("- "):
            flush()
            blocks.append(Paragraph("&#8226; " + inline(trimmed[2:]), para))
        elif trimmed == "---":
            flush()
            blocks.append(HRFlowable(width="100%", thickness=.7, color=colors.HexColor("#dce8e4"), spaceBefore=10, spaceAfter=12))
        else:
            buffer.append(line)
    flush()

    def footer(canvas, page):
        canvas.saveState()
        canvas.setStrokeColor(colors.HexColor("#d3e2dd"))
        canvas.line(46, 39, A4[0]-46, 39)
        canvas.setFont("Helvetica", 8)
        canvas.setFillColor(MUTED)
        canvas.drawString(46, 27, "DZONE-2027 / PAPER 5 / SOURCE-CONTROLLED MANUSCRIPT")
        canvas.drawRightString(A4[0]-46, 27, str(page))
        canvas.restoreState()

    doc.build(blocks, onFirstPage=footer, onLaterPages=footer)
    print(f"Generated {output} ({output.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
