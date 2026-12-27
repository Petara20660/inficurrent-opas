from pathlib import Path
from html.parser import HTMLParser
import html
import json
import re
import subprocess

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "deliverables" / "inficurrent-opas-fi.pdf"
PAGE_W = 595.28
PAGE_H = 841.89
MARGIN_X = 46.0
BODY_W = PAGE_W - 2 * MARGIN_X
BODY_TOP = 64.0
BODY_BOTTOM = PAGE_H - 60.0

NAVY = (0.035, 0.065, 0.11)
TEAL = (0.02, 0.48, 0.42)
CYAN = (0.03, 0.48, 0.68)
TEXT = (0.12, 0.16, 0.22)
MUTED = (0.38, 0.43, 0.50)
LIGHT = (0.94, 0.97, 0.98)
PALE_TEAL = (0.90, 0.97, 0.95)
PALE_AMBER = (0.99, 0.96, 0.87)
GRID = (0.82, 0.86, 0.89)
WHITE = (1.0, 1.0, 1.0)


def load_dictionary():
    source = (ROOT / "i18n-fi.js").read_text(encoding="utf-8")
    values = {}
    pattern = re.compile(r'^\s*(?:([A-Za-z0-9_]+)|\'([^\']+)\'): ("(?:[^"\\]|\\.)*"),$', re.M)
    for match in pattern.finditer(source):
        key = match.group(1) or match.group(2)
        values[key] = json.loads(match.group(3))
    return values


D = load_dictionary()
HTML_SOURCE = (ROOT / "index.html").read_text(encoding="utf-8")


def clean_text(value):
    return " ".join(html.unescape(re.sub(r"<[^>]+>", " ", value)).split())


def normalize_text(value):
    replacements = {
        "‘": "'", "’": "'", "“": '"', "”": '"',
        "–": "-", "—": "-", "→": "->", "↗": "",
        "≥": ">=", "≤": "<=", "✓": "", "✗": "",
        "α": "alpha", "β": "beta", "γ": "gamma",
    }
    for old, new in replacements.items():
        value = value.replace(old, new)
    return value


def color_command(color, stroke=False):
    return " ".join(f"{value:.3f}" for value in color) + (" RG" if stroke else " rg")


def text_width(value, size, bold=False):
    width = 0.0
    for char in value:
        if char in " iljI.,;:!|’'":
            factor = 0.30
        elif char in "mwMW":
            factor = 0.86
        elif char.isupper():
            factor = 0.65
        else:
            factor = 0.51
        width += factor * size * (1.04 if bold else 1.0)
    return width


def split_long_word(word, size, max_width, bold=False):
    parts = []
    current = ""
    for char in word:
        candidate = current + char
        if current and text_width(candidate, size, bold) > max_width:
            parts.append(current)
            current = char
        else:
            current = candidate
    if current:
        parts.append(current)
    return parts


def wrap_text(value, size, max_width, bold=False):
    lines = []
    for raw_line in str(value).splitlines() or [""]:
        words = raw_line.split()
        if not words:
            lines.append("")
            continue
        current = ""
        for word in words:
            pieces = [word]
            if text_width(word, size, bold) > max_width:
                pieces = split_long_word(word, size, max_width, bold)
            for piece in pieces:
                candidate = piece if not current else current + " " + piece
                if current and text_width(candidate, size, bold) > max_width:
                    lines.append(current)
                    current = piece
                else:
                    current = candidate
                if text_width(current, size, bold) > max_width and len(pieces) > 1:
                    lines.append(current)
                    current = ""
        if current:
            lines.append(current)
    return lines or [""]


def pdf_string(value):
    data = normalize_text(str(value)).encode("cp1252", "replace")
    data = data.replace(b"\\", b"\\\\").replace(b"(", b"\\(").replace(b")", b"\\)")
    return b"(" + data + b")"


class Page:
    def __init__(self, section, cover=False):
        self.section = section
        self.cover = cover
        self.y = BODY_TOP
        self.commands = []
        self.links = []

    def rect(self, x, top, width, height, fill, stroke=None, line_width=0.6):
        bottom = PAGE_H - top - height
        self.commands.append(f"{color_command(fill)} {x:.2f} {bottom:.2f} {width:.2f} {height:.2f} re f")
        if stroke:
            self.commands.append(f"{color_command(stroke, True)} {line_width:.2f} w {x:.2f} {bottom:.2f} {width:.2f} {height:.2f} re S")

    def line(self, x1, top1, x2, top2, color=GRID, width=0.6):
        self.commands.append(f"{color_command(color, True)} {width:.2f} w {x1:.2f} {PAGE_H - top1:.2f} m {x2:.2f} {PAGE_H - top2:.2f} l S")

    def text(self, x, top, value, size=9.4, bold=False, color=TEXT, italic=False):
        font = "/F3" if italic else ("/F2" if bold else "/F1")
        baseline = PAGE_H - top - size
        command = f"BT {font} {size:.2f} Tf {color_command(color)} {x:.2f} {baseline:.2f} Td "
        self.commands.append(command.encode("latin-1") + pdf_string(value) + b" Tj ET")

    def link(self, x, top, width, height, url):
        self.links.append((x, top, width, height, url))


class Document:
    def __init__(self):
        self.pages = []
        self.page = None
        self.section = ""
        self.chapter_pages = {}

    def new_page(self, section, cover=False):
        self.section = section
        self.page = Page(section, cover)
        self.pages.append(self.page)
        return self.page

    def mark(self, key):
        self.chapter_pages.setdefault(key, len(self.pages))

    def new_chapter(self, key, title, lead=None):
        self.new_page(title)
        self.mark(key)
        self.heading(title, 1)
        if lead:
            self.paragraph(lead, size=10.0, leading=14.5, color=MUTED, after=10)

    def ensure(self, height):
        if self.page.y + height > BODY_BOTTOM:
            self.new_page(self.section)

    def space(self, height):
        self.page.y += height
        self.ensure(0)

    def heading(self, value, level=2):
        size = {1: 22.0, 2: 14.0, 3: 11.0}[level]
        leading = size * 1.30
        before = 5 if level == 1 else (12 if level == 2 else 8)
        after = 8 if level == 1 else 6
        lines = wrap_text(value, size, BODY_W, True)
        self.ensure(before + len(lines) * leading + after + 42)
        self.page.y += before
        for line in lines:
            self.page.text(MARGIN_X, self.page.y, line, size, True, NAVY if level == 1 else TEAL)
            self.page.y += leading
        self.page.y += after

    def paragraph(self, value, size=10.0, leading=14.8, color=TEXT, bold=False, italic=False, after=7, x=MARGIN_X, width=BODY_W):
        lines = wrap_text(value, size, width, bold)
        for line in lines:
            self.ensure(leading)
            self.page.text(x, self.page.y, line, size, bold, color, italic)
            self.page.y += leading
        self.page.y += after

    def card(self, value, title=None, kind="info"):
        fill = PALE_AMBER if kind == "evidence" else (PALE_TEAL if kind == "success" else LIGHT)
        accent = (0.80, 0.55, 0.10) if kind == "evidence" else TEAL
        title_size = 10.8
        body_size = 9.6
        title_leading = 13.8
        body_leading = 13.4
        title_lines = wrap_text(title, title_size, BODY_W - 28, True) if title else []
        body_lines = wrap_text(value, body_size, BODY_W - 28)
        height = 12 + len(title_lines) * title_leading + (4 if title_lines else 0) + len(body_lines) * body_leading + 12
        self.ensure(height + 8)
        top = self.page.y
        self.page.rect(MARGIN_X, top, BODY_W, height, fill)
        self.page.rect(MARGIN_X, top, 3.5, height, accent)
        cursor = top + 12
        for line in title_lines:
            self.page.text(MARGIN_X + 14, cursor, line, title_size, True, NAVY)
            cursor += title_leading
        if title_lines:
            cursor += 4
        for line in body_lines:
            self.page.text(MARGIN_X + 14, cursor, line, body_size, False, TEXT)
            cursor += body_leading
        self.page.y = top + height + 8

    def bullet(self, value, marker="•", size=9.8, leading=14.0, after=4):
        lines = wrap_text(value, size, BODY_W - 20)
        self.ensure(len(lines) * leading + after)
        for index, line in enumerate(lines):
            if index == 0:
                self.page.text(MARGIN_X + 2, self.page.y, marker, size, True, TEAL)
            self.page.text(MARGIN_X + 18, self.page.y, line, size)
            self.page.y += leading
        self.page.y += after

    def checkbox(self, value):
        lines = wrap_text(value, 9.8, BODY_W - 24)
        height = max(1, len(lines)) * 14.0 + 4
        self.ensure(height)
        self.page.rect(MARGIN_X + 2, self.page.y + 2, 8, 8, WHITE, TEAL, 0.8)
        for line in lines:
            self.page.text(MARGIN_X + 20, self.page.y, line, 9.8)
            self.page.y += 14.0
        self.page.y += 4

    def table(self, rows, widths=None, font_size=8.8):
        if not rows:
            return
        column_count = max(len(row["cells"]) for row in rows)
        if widths is None:
            if column_count == 2:
                widths = [0.34, 0.66]
            elif column_count == 3:
                widths = [0.23, 0.40, 0.37]
            elif column_count == 4:
                widths = [0.16, 0.10, 0.20, 0.54]
            else:
                widths = [1 / column_count] * column_count
        column_widths = [BODY_W * value for value in widths]

        def render_row(row, header=False):
            cell_lines = []
            for index in range(column_count):
                value = row["cells"][index] if index < len(row["cells"]) else ""
                cell_lines.append(wrap_text(value, font_size, column_widths[index] - 10, header or row.get("header", False)))
            leading = font_size + 2.2
            height = max(len(lines) for lines in cell_lines) * leading + 10
            self.ensure(height)
            top = self.page.y
            fill = TEAL if header else (LIGHT if row.get("alternate") else WHITE)
            self.page.rect(MARGIN_X, top, BODY_W, height, fill, GRID, 0.45)
            x = MARGIN_X
            for index, lines in enumerate(cell_lines):
                if index:
                    self.page.line(x, top, x, top + height, GRID, 0.45)
                cursor = top + 5
                for line in lines:
                    self.page.text(x + 5, cursor, line, font_size, header or row.get("header", False), WHITE if header else TEXT)
                    cursor += leading
                x += column_widths[index]
            self.page.y += height

        for index, row in enumerate(rows):
            if index and row.get("header") and self.page.y > BODY_TOP:
                self.space(4)
            row["alternate"] = index % 2 == 0
            render_row(row, row.get("header", False) and index == 0)
        self.page.y += 8

    def source(self, source, number):
        citation_lines = wrap_text(f"[{number}] {source['citation']}", 8.2, BODY_W, True)
        note_lines = wrap_text(source["note"], 8.2, BODY_W)
        url_lines = wrap_text(source["url"], 7.5, BODY_W)
        height = len(citation_lines) * 10.4 + 3 + len(note_lines) * 10.4 + 3 + len(url_lines) * 9.4 + 10
        self.ensure(height)
        top = self.page.y
        cursor = top
        for line in citation_lines:
            self.page.text(MARGIN_X, cursor, line, 8.2, True, NAVY)
            cursor += 10.4
        cursor += 3
        for line in note_lines:
            self.page.text(MARGIN_X, cursor, line, 8.2, False, MUTED)
            cursor += 10.4
        cursor += 3
        for line in url_lines:
            self.page.text(MARGIN_X, cursor, line, 7.5, False, CYAN)
            self.page.link(MARGIN_X, cursor, text_width(line, 7.5), 10, source["url"])
            cursor += 9.4
        self.page.line(MARGIN_X, top + height - 4, MARGIN_X + BODY_W, top + height - 4, GRID, 0.45)
        self.page.y = top + height

    def toc_line(self, title, page_number):
        self.ensure(22)
        self.page.text(MARGIN_X, self.page.y, title, 10.2, False, TEXT)
        label = str(page_number) if page_number else "-"
        self.page.text(MARGIN_X + BODY_W - text_width(label, 10.2, True), self.page.y, label, 10.2, True, TEAL)
        self.page.y += 17
        self.page.line(MARGIN_X, self.page.y, MARGIN_X + BODY_W, self.page.y, GRID, 0.4)
        self.page.y += 5


VOID_TAGS = {"input", "br", "img", "meta", "link", "hr"}
SKIP_TAGS = {"script", "style", "button", "input", "select", "option", "label", "nav"}
SKIP_CLASSES = {"bio-layout", "result-box", "add-task-bar", "cal-header", "cal-grid"}
SKIP_IDS = {"suunnitelma", "calendarGrid", "bioTips"}


class SectionParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.blocks = []
        self.capture = None
        self.skip_tag = None
        self.skip_depth = 0
        self.lists = []

    def should_skip(self, tag, attrs):
        classes = set(attrs.get("class", "").split())
        ident = attrs.get("id", "")
        if tag in SKIP_TAGS or ident in SKIP_IDS or classes & SKIP_CLASSES:
            return True
        return tag == "details" and "sources-panel" in classes

    def handle_starttag(self, tag, attrs_list):
        attrs = dict(attrs_list)
        if self.skip_tag:
            if tag not in VOID_TAGS:
                self.skip_depth += 1
            return
        if self.capture:
            if tag not in VOID_TAGS:
                self.capture["depth"] += 1
            if self.capture["kind"] == "tr" and tag in {"td", "th"}:
                self.capture["parts"].append("\t")
                if tag == "th":
                    self.capture["header"] = True
            elif tag == "br":
                self.capture["parts"].append(" ")
            else:
                self.capture["parts"].append(" ")
            return
        if self.should_skip(tag, attrs):
            if tag not in VOID_TAGS:
                self.skip_tag = tag
                self.skip_depth = 1
            return
        if tag in {"ul", "ol"}:
            self.lists.append([tag, 0])
            return
        if tag not in {"h2", "h3", "h4", "p", "li", "tr"}:
            return
        marker = ""
        if tag == "li" and self.lists:
            self.lists[-1][1] += 1
            marker = f"{self.lists[-1][1]}." if self.lists[-1][0] == "ol" else "•"
        self.capture = {
            "kind": tag,
            "depth": 1,
            "parts": [],
            "class": attrs.get("class", ""),
            "marker": marker,
            "header": False,
        }

    def handle_data(self, data):
        if self.capture and not self.skip_tag:
            self.capture["parts"].append(data)

    def handle_endtag(self, tag):
        if self.skip_tag:
            if tag == self.skip_tag:
                self.skip_depth -= 1
                if self.skip_depth == 0:
                    self.skip_tag = None
            return
        if self.capture:
            self.capture["depth"] -= 1
            self.capture["parts"].append(" ")
            if self.capture["depth"] == 0 and tag == self.capture["kind"]:
                capture = self.capture
                self.capture = None
                if capture["kind"] == "tr":
                    cells = [clean_text(part) for part in "".join(capture["parts"]).split("\t") if clean_text(part)]
                    if cells:
                        self.blocks.append({"kind": "tr", "cells": cells, "header": capture["header"]})
                else:
                    value = clean_text("".join(capture["parts"]))
                    if value:
                        self.blocks.append({"kind": capture["kind"], "text": value, "class": capture["class"], "marker": capture["marker"]})
            return
        if tag in {"ul", "ol"} and self.lists:
            self.lists.pop()


def parse_section(section_id):
    match = re.search(rf'<section id="{re.escape(section_id)}">(.*?)</section>', HTML_SOURCE, re.S)
    if not match:
        return []
    parser = SectionParser()
    parser.feed(match.group(1))
    return parser.blocks


def load_sources():
    sources = []
    for match in re.finditer(r'<details class="sources-panel" id="sources-([^"]+)">(.*?)</details>', HTML_SOURCE, re.S):
        section, body = match.groups()
        for item in re.finditer(r'<li id="(source-[^"]+)">(.*?)</li>', body, re.S):
            source_id, block = item.groups()
            link = re.search(r'<a href="([^"]+)"[^>]*>(.*?)</a>', block, re.S)
            note = re.search(r'<span class="source-note" data-i18n="([^"]+)"', block)
            if not link:
                continue
            note_key = note.group(1) if note else ""
            sources.append({
                "section": section,
                "id": source_id,
                "citation": clean_text(link.group(2)),
                "url": html.unescape(link.group(1)),
                "note": D.get(note_key, ""),
            })
    return sources


def load_meal_plan():
    script = r"""
const fs = require('fs');
const vm = require('vm');
const context = { I18N: {} };
vm.createContext(context);
vm.runInContext(fs.readFileSync('i18n-fi.js', 'utf8'), context);
vm.runInContext(fs.readFileSync('meal-plan.js', 'utf8'), context);
const dictionary = vm.runInContext('I18N.fi', context);
const translate = (key, vars) => {
    let value = dictionary[key];
    if (value === undefined) return undefined;
    if (vars) {
        for (const name of Object.keys(vars)) value = value.split('{' + name + '}').join(vars[name]);
    }
    return value;
};
const build = vm.runInContext('buildPersonalMealPlan', context);
const macros = { calories: 2400, protein: 120, fats: 85, carbs: 288, goal: 'longevity', diet: 'omnivore' };
const plan = build(macros, 'fi', translate);
process.stdout.write(JSON.stringify({ macros, plan, summary: translate('meal_summary', { calories: 2400, protein: 120, diet: translate('diet_omnivore'), goal: translate('plan_goal_longevity') }) }));
"""
    result = subprocess.run(["node", "-e", script], cwd=ROOT, check=True, capture_output=True, text=True)
    return json.loads(result.stdout)


SOURCES = load_sources()
MEAL_DATA = load_meal_plan()
SECTION_TITLES = {
    "tiede": D["tiede_h2"],
    "bioika": D["bio_h2"],
    "harjoitukset": D["ex_h2"],
    "kehonhuolto": D["care_h2"],
    "luonto": D["nature_h2"],
    "uni": D["uni_h2"],
    "stressi": D["stressi_h2"],
    "ravinto": D["ravinto_h2"],
    "kalenteri": D["cal_h2"],
}
TOC_ENTRIES = [
    ("tiede", D["tiede_h2"]),
    ("bioika", D["bio_h2"]),
    ("harjoitukset", D["ex_h2"]),
    ("kehonhuolto", D["care_h2"]),
    ("luonto", D["nature_h2"]),
    ("uni", D["uni_h2"]),
    ("stressi", D["stressi_h2"]),
    ("ravinto", D["ravinto_subtitle"]),
    ("ruokalista", D["plan_h2"]),
    ("kalenteri", D["cal_h2"]),
    ("toiminta", "7 päivän toteutussuunnitelma"),
    ("lahteet", D["sources_title"]),
]


def render_cover(doc):
    page = doc.new_page("Kansi", True)
    page.rect(0, 0, PAGE_W, PAGE_H, NAVY)
    page.rect(0, 0, PAGE_W, 12, TEAL)
    page.rect(PAGE_W - 18, 0, 18, PAGE_H, CYAN)
    page.text(50, 68, "INFICURRENT", 15, True, WHITE)
    page.text(50, 92, "ELINVOIMAA ARKEEN", 9, True, (0.35, 0.85, 0.72))
    page.line(50, 122, 250, 122, TEAL, 2.0)
    cursor = 182
    for key, size in [("hero_h1a", 25), ("hero_h1b", 25), ("hero_h1c", 27)]:
        for line in wrap_text(D[key], size, 470, True):
            page.text(50, cursor, line, size, True, WHITE)
            cursor += size * 1.25
    cursor += 20
    for line in wrap_text(D["hero_p"], 11.5, 450):
        page.text(50, cursor, line, 11.5, False, (0.82, 0.88, 0.93))
        cursor += 17
    page.rect(50, 622, 495, 112, (0.07, 0.12, 0.18), TEAL, 1.0)
    page.text(70, 646, "SUOMENKIELINEN PDF-OPAS", 12, True, (0.35, 0.85, 0.72))
    page.text(70, 674, "Tiede  •  liike  •  palautuminen  •  ravinto", 10.5, False, WHITE)
    page.text(70, 700, "Käytännön työkalut ja tutkimuslähteet yksissä kansissa", 9.2, False, (0.82, 0.88, 0.93))
    page.text(50, 790, D["hero_pill"], 8.2, False, (0.65, 0.75, 0.82))


def render_front_matter(doc):
    doc.new_chapter("kaytto", "Näin käytät opasta", D["meta_desc"])
    doc.card(D["footer_2"], "Tiedollinen tarkoitus", "evidence")
    doc.paragraph(D["footer_3"], size=8.8, color=MUTED, italic=True)
    doc.heading("Oppaan käyttäminen", 2)
    doc.bullet("Lue luvut järjestyksessä tai siirry suoraan sinua kiinnostavaan aiheeseen sisällysluettelon avulla.")
    doc.bullet("Tee muutoksia yksi pieni tapa kerrallaan ja seuraa omaa vointiasi sekä palautumistasi.")
    doc.bullet("Näytön rajaus -laatikot kertovat, mitä tutkimus tukee ja mitä se ei vielä osoita.")
    doc.bullet("PDF:n ruokalista ja ostoslista ovat esimerkki. Sivuston laskurilla voit muodostaa omiin lähtötietoihisi perustuvan version.")
    doc.heading("Verkkosivuston työkalut", 2)
    doc.paragraph("Biologisen iän laskuri, henkilökohtainen ravintolaskuri ja muokattava tavoitekalenteri ovat osoitteessa:")
    url = "https://inficurrent-opas.netlify.app/"
    doc.paragraph(url, size=9.2, color=CYAN)
    doc.page.link(MARGIN_X, doc.page.y - 18, text_width(url, 9.2), 12, url)


def render_toc(doc, page_map):
    doc.new_chapter("sisallys", "Sisällysluettelo")
    doc.paragraph("Lukujen sivunumerot viittaavat tämän PDF-tiedoston sivuihin.", color=MUTED)
    entries = [("kaytto", "Näin käytät opasta")] + TOC_ENTRIES
    for key, title in entries:
        doc.toc_line(title, page_map.get(key) if page_map else None)


def render_blocks(doc, section_id, blocks):
    index = 0
    while index < len(blocks):
        block = blocks[index]
        kind = block["kind"]
        if kind == "h2":
            doc.new_chapter(section_id, block["text"])
        elif kind in {"h3", "h4"}:
            doc.heading(block["text"], 2)
        elif kind == "p":
            classes = block.get("class", "")
            if "evidence-note" in classes:
                doc.card(block["text"], "Näytön rajaus", "evidence")
            elif "care-intro" in classes or "meal-note" in classes:
                doc.card(block["text"])
            elif "section-lead" in classes:
                doc.paragraph(block["text"], size=10.0, leading=14.5, color=MUTED, after=9)
            else:
                doc.paragraph(block["text"])
        elif kind == "li":
            doc.bullet(block["text"], block.get("marker") or "•")
        elif kind == "tr":
            rows = []
            while index < len(blocks) and blocks[index]["kind"] == "tr":
                rows.append(blocks[index])
                index += 1
            doc.table(rows)
            continue
        index += 1


def render_bio(doc):
    doc.new_chapter("bioika", D["bio_h2"], D["bio_lead"])
    doc.heading("Laskurin syötteet", 2)
    for key in ["bio_chrono", "bio_rhr", "bio_sleep", "bio_exercise", "bio_stress", "bio_toxin_label"]:
        doc.bullet(D[key])
    doc.heading(D["bio_toxin_label"], 3)
    for key in ["bio_toxin_none", "bio_toxin_moderate", "bio_toxin_high"]:
        doc.bullet(D[key])
    doc.heading("Tuloksen tulkinta", 2)
    doc.paragraph(f"Laskuri esittää erikseen arvot {D['bio_out_chrono'].lower()} ja {D['bio_out_bio'].lower()} sekä niiden eron. Arvio päivittyy syötteiden muuttuessa.")
    doc.card(D["bio_note"], "Tärkeä rajaus", "evidence")
    doc.heading(D["bio_tips_header"], 2)
    for key in ["bio_tip_rhr", "bio_tip_sleep", "bio_tip_exercise", "bio_tip_stress", "bio_tip_alcohol", "bio_tip_toxin", "bio_tip_ok"]:
        doc.bullet(D[key])


def render_nutrition_planner(doc):
    doc.new_chapter("ruokalista", D["plan_h2"], D["plan_lead"])
    doc.heading("Esimerkin lähtötiedot", 2)
    doc.paragraph("Esimerkki käyttää sivuston oletusarvoja: paino 75 kg, kohtalainen aktiivisuustaso (32), päätavoite solujen uudistuminen ja autofagia sekä kaikkiruokainen Välimeren ruokavalio.")
    doc.card(MEAL_DATA["summary"], "Laskennan yhteenveto", "success")
    rows = [
        {"cells": [D["plan_row_energy"], "2400 kcal", D["plan_row_energy_detail_fast"]], "header": False},
        {"cells": [D["plan_row_protein"], "120 g", D["plan_row_protein_detail"]], "header": False},
        {"cells": [D["plan_row_fats"], "85 g", D["plan_row_fats_detail"]], "header": False},
        {"cells": [D["plan_row_carbs"], "288 g", D["plan_row_carbs_detail"]], "header": False},
        {"cells": [D["plan_row_supps"], D["plan_row_supps_amount"], D["plan_row_supps_detail"]], "header": False},
    ]
    doc.table(rows, widths=[0.25, 0.18, 0.57])
    doc.card(D["meal_note"], "Annosten ja ostoslistan rajaus", "evidence")
    doc.new_page(D["plan_h2"])
    doc.heading("7 päivän esimerkkiruokalista", 1)
    doc.paragraph("Ateriat ja määrät on muodostettu sivuston paikallisella ruokalistageneraattorilla ilman tekoälyä tai API-avainta.", color=MUTED)
    for day in MEAL_DATA["plan"]["days"]:
        doc.heading(day["day"], 2)
        for meal in day["meals"]:
            doc.paragraph(f"{meal['slot']}: {meal['name']}", size=9.8, leading=13.2, bold=True, after=3)
            ingredients = "; ".join(f"{item['quantity']} {item['name']}" for item in meal["ingredients"])
            doc.paragraph(ingredients, size=8.8, leading=11.8, color=MUTED, after=6)
    doc.new_page("Ostoslista")
    doc.heading("Ostoslista esimerkkiviikolle", 1)
    doc.paragraph("Määrät on pyöristetty ostoslistalla ylöspäin. Tarkista tuotteiden sopivuus omaan ruokavalioosi.", color=MUTED)
    for group in MEAL_DATA["plan"]["groups"]:
        doc.heading(group["category"], 2)
        for item in group["items"]:
            doc.bullet(f"{item['quantity']} {item['name']}", size=9.2, leading=12.6, after=3)


def default_calendar_rows():
    pattern = re.compile(r"\{ id: \d+, day: \"([^\"]+)\", time: \"([^\"]+)\", cat: \"([^\"]+)\", text: t\('([^']+)'\)")
    rows = []
    for match in pattern.finditer(HTML_SOURCE):
        day, time, category, text_key = match.groups()
        rows.append({"cells": [D.get("day_" + day, day), time, D.get("cat_" + category, category), D.get(text_key, text_key)], "header": False})
    return rows


def render_calendar(doc):
    doc.new_chapter("kalenteri", D["cal_h2"], D["cal_p"])
    doc.heading("Näin käytät kalenteria", 2)
    doc.bullet(D["cal_text_placeholder"])
    doc.bullet("Merkitse tehtävät tehdyiksi ja seuraa päiväkohtaista valmistumisprosenttia.")
    doc.bullet(f"{D['cal_export']} ja {D['cal_import'].lower()} säilyttävät kalenterin JSON-tiedostona.")
    doc.heading("Sivuston oletusesimerkki", 2)
    doc.paragraph("Alla on sivuston oletuskalenterin sisältö. Voit muokata siitä itsellesi sopivan viikon.", color=MUTED)
    doc.table(default_calendar_rows(), widths=[0.16, 0.10, 0.20, 0.54], font_size=8.4)


def render_action_plan(doc):
    doc.new_chapter("toiminta", "7 päivän toteutussuunnitelma", D["nature_challenge_p"])
    days = ["Maanantai", "Tiistai", "Keskiviikko", "Torstai", "Perjantai", "Lauantai", "Sunnuntai"]
    for index, day in enumerate(days, 1):
        doc.heading(D["day_" + day], 2)
        doc.checkbox(D[f"nature_day{index}"])
        doc.checkbox("Oma valintani: ________________________________________________")
    doc.card(D["nature_note"], "Muista", "evidence")


def render_sources(doc):
    doc.new_chapter("lahteet", D["sources_title"], D["sources_intro"])
    for section in ["tiede", "bioika", "harjoitukset", "kehonhuolto", "luonto", "uni", "stressi", "ravinto"]:
        doc.ensure(150)
        doc.heading(SECTION_TITLES[section], 2)
        section_sources = [source for source in SOURCES if source["section"] == section]
        for number, source in enumerate(section_sources, 1):
            doc.source(source, number)
    doc.card(D["footer_3"], "Lähteiden käyttö", "evidence")


def build_document(page_map=None):
    doc = Document()
    render_cover(doc)
    render_front_matter(doc)
    render_toc(doc, page_map)
    for section in ["tiede", "harjoitukset", "kehonhuolto", "luonto", "uni", "stressi", "ravinto"]:
        render_blocks(doc, section, parse_section(section))
        if section == "tiede":
            render_bio(doc)
        if section == "ravinto":
            render_nutrition_planner(doc)
    render_calendar(doc)
    render_action_plan(doc)
    render_sources(doc)
    return doc


def finalize_pages(doc):
    total = len(doc.pages)
    for number, page in enumerate(doc.pages, 1):
        if page.cover:
            continue
        page.text(MARGIN_X, 22, "INFICURRENT  /  SUOMENKIELINEN OPAS", 7.2, True, TEAL)
        section = normalize_text(page.section)
        page.text(PAGE_W - MARGIN_X - text_width(section, 7.2), 22, section, 7.2, False, MUTED)
        page.line(MARGIN_X, 40, PAGE_W - MARGIN_X, 40, GRID, 0.5)
        page.line(MARGIN_X, PAGE_H - 46, PAGE_W - MARGIN_X, PAGE_H - 46, GRID, 0.5)
        page.text(MARGIN_X, PAGE_H - 34, "Tiedollinen opas - ei korvaa yksilöllistä terveydenhuollon arviota.", 6.8, False, MUTED)
        label = f"{number} / {total}"
        page.text(PAGE_W - MARGIN_X - text_width(label, 7.2, True), PAGE_H - 34, label, 7.2, True, TEAL)


class PDFBuilder:
    def __init__(self):
        self.objects = [None]

    def reserve(self):
        self.objects.append(None)
        return len(self.objects) - 1

    def set(self, ident, value):
        self.objects[ident] = value.encode("latin-1") if isinstance(value, str) else value

    def add(self, value):
        ident = self.reserve()
        self.set(ident, value)
        return ident

    def stream(self, data):
        if isinstance(data, str):
            data = data.encode("latin-1")
        return self.add(b"<< /Length " + str(len(data)).encode() + b" >>\nstream\n" + data + b"\nendstream")

    def build(self, doc, path):
        regular = self.add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>")
        bold = self.add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>")
        italic = self.add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>")
        pages_root = self.reserve()
        page_ids = []
        for page in doc.pages:
            content = b"\n".join(command if isinstance(command, bytes) else command.encode("latin-1") for command in page.commands)
            content_id = self.stream(content)
            annot_ids = []
            for x, top, width, height, url in page.links:
                rect = f"[{x:.2f} {PAGE_H - top - height:.2f} {x + width:.2f} {PAGE_H - top:.2f}]"
                annot = f"<< /Type /Annot /Subtype /Link /Rect {rect} /Border [0 0 0] /A << /S /URI /URI {pdf_string(url).decode('latin-1')} >> >>"
                annot_ids.append(self.add(annot))
            page_id = self.reserve()
            page_ids.append(page_id)
            annots = f" /Annots [{' '.join(f'{item} 0 R' for item in annot_ids)}]" if annot_ids else ""
            self.set(page_id, f"<< /Type /Page /Parent {pages_root} 0 R /MediaBox [0 0 {PAGE_W:.2f} {PAGE_H:.2f}] /Resources << /Font << /F1 {regular} 0 R /F2 {bold} 0 R /F3 {italic} 0 R >> >> /Contents {content_id} 0 R{annots} >>")
        self.set(pages_root, f"<< /Type /Pages /Kids [{' '.join(f'{item} 0 R' for item in page_ids)}] /Count {len(page_ids)} >>")
        outline_root = self.reserve()
        entries = [(key, title) for key, title in TOC_ENTRIES if key in doc.chapter_pages]
        outline_ids = [self.reserve() for _ in entries]
        for index, (key, title) in enumerate(entries):
            ident = outline_ids[index]
            page_id = page_ids[doc.chapter_pages[key] - 1]
            prev_ref = f" /Prev {outline_ids[index - 1]} 0 R" if index else ""
            next_ref = f" /Next {outline_ids[index + 1]} 0 R" if index + 1 < len(entries) else ""
            title_bytes = pdf_string(title).decode("latin-1")
            self.set(ident, f"<< /Title {title_bytes} /Parent {outline_root} 0 R{prev_ref}{next_ref} /Dest [{page_id} 0 R /Fit] >>")
        if outline_ids:
            self.set(outline_root, f"<< /Type /Outlines /First {outline_ids[0]} 0 R /Last {outline_ids[-1]} 0 R /Count {len(outline_ids)} >>")
        else:
            self.set(outline_root, "<< /Type /Outlines /Count 0 >>")
        info = self.add(b"<< /Title " + pdf_string("InfiCurrent - Suomenkielinen elinvoimaopas") + b" /Author " + pdf_string("InfiCurrent") + b" /Subject " + pdf_string(D["meta_desc"]) + b" /Keywords " + pdf_string("hyvinvointi, ikääntyminen, liikunta, palautuminen, ravinto, uni") + b" >>")
        catalog = self.add(f"<< /Type /Catalog /Pages {pages_root} 0 R /Outlines {outline_root} 0 R /PageMode /UseOutlines /Lang (fi-FI) >>")
        data = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
        offsets = [0]
        for ident in range(1, len(self.objects)):
            offsets.append(len(data))
            data.extend(f"{ident} 0 obj\n".encode())
            data.extend(self.objects[ident])
            data.extend(b"\nendobj\n")
        xref = len(data)
        data.extend(f"xref\n0 {len(self.objects)}\n".encode())
        data.extend(b"0000000000 65535 f \n")
        for offset in offsets[1:]:
            data.extend(f"{offset:010d} 00000 n \n".encode())
        data.extend(f"trailer\n<< /Size {len(self.objects)} /Root {catalog} 0 R /Info {info} 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode())
        path.write_bytes(data)


def main():
    first = build_document()
    second = build_document(first.chapter_pages)
    if len(second.pages) != len(first.pages) or second.chapter_pages != first.chapter_pages:
        second = build_document(second.chapter_pages)
    finalize_pages(second)
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    PDFBuilder().build(second, OUTPUT)
    print(f"Created {OUTPUT.relative_to(ROOT)} with {len(second.pages)} pages")
    for key, title in TOC_ENTRIES:
        print(f"{second.chapter_pages.get(key, '-'):>3}  {title}")


if __name__ == "__main__":
    main()
