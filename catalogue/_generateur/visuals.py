# -*- coding: utf-8 -*-
"""Visuels de travail (SVG). Ce sont des ILLUSTRATIONS : ils ne représentent pas un produit photographié.
Chaque image porte un bandeau explicite FR/AR. Aucune caractéristique ou accessoire hors composition n'est dessiné."""
import json, os
from xml.sax.saxutils import escape

BLUE, ORANGE, BG, INK, MUTED = "#003878", "#c2410c", "#f6f8fb", "#0f172a", "#475569"
FONT = "DejaVu Sans, Noto Sans, Arial, sans-serif"

def wrap(s, n):
    words, lines, cur = s.split(), [], ""
    for wd in words:
        if len(cur) + len(wd) + 1 > n and cur:
            lines.append(cur); cur = wd
        else:
            cur = (cur + " " + wd).strip()
    if cur: lines.append(cur)
    return lines

def T(x, y, s, size=32, weight="normal", fill=INK, anchor="start", rtl=False, n=40, lh=1.3):
    out = []
    lines = wrap(s, n)
    for i, ln in enumerate(lines):
        extra = ' direction="rtl" unicode-bidi="embed"' if rtl else ""
        # en SVG, avec direction=rtl, l'ancre « start » est le bord DROIT : on inverse start/end pour garder une sémantique visuelle
        a = {"end": "start", "start": "end"}.get(anchor, anchor) if rtl else anchor
        out.append(f'<text x="{x}" y="{y + i*size*lh:.0f}" font-size="{size}" font-weight="{weight}" fill="{fill}" text-anchor="{a}"{extra}>{escape(ln)}</text>')
    return "\n".join(out), len(lines) * size * lh

def svg(w, h, body, title_fr, title_ar):
    banner_y = h - 70
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}" font-family="{FONT}" role="img" aria-label="{escape(title_fr)}">
<title>{escape(title_fr)}</title>
<rect width="{w}" height="{h}" fill="{BG}"/>
<rect x="0" y="0" width="{w}" height="14" fill="{BLUE}"/>
<text x="48" y="78" font-size="38" font-weight="bold" fill="{BLUE}">Easy2Buy</text>
<rect x="48" y="92" width="64" height="6" rx="3" fill="{ORANGE}"/>
{body}
<rect x="0" y="{banner_y}" width="{w}" height="70" fill="{BLUE}"/>
<text x="{w/2}" y="{banner_y+30}" font-size="21" fill="#ffffff" text-anchor="middle" font-weight="bold">ILLUSTRATION DE TRAVAIL — pas une photo du produit réel</text>
<text x="{w/2}" y="{banner_y+57}" font-size="21" fill="#ffffff" text-anchor="middle" direction="rtl" unicode-bidi="embed">رسم توضيحي للعمل — وليس صورة المنتوج الحقيقي</text>
</svg>
'''

def tile(x, y, w, h, code, fr, ar, qty):
    b = [f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="22" fill="#ffffff" stroke="#cbd5e1" stroke-width="2"/>',
         f'<circle cx="{x+54}" cy="{y+54}" r="30" fill="{BLUE}"/>',
         f'<text x="{x+54}" y="{y+63}" font-size="24" font-weight="bold" fill="#ffffff" text-anchor="middle">{code}</text>']
    t, hh = T(x + 100, y + 48, fr, 25, "bold", INK, n=26); b.append(t)
    y2 = y + 48 + hh
    t, hh2 = T(x + w - 24, y2 + 6, ar, 23, "normal", BLUE, "end", True, n=24); b.append(t)
    t, _ = T(x + 24, y + h - 26, qty, 19, "normal", MUTED, n=44); b.append(t)
    return "\n".join(b)

def tiles(p, REFS, top, w_total=1200, per_row=2):
    out = []
    pad = 48; gap = 24
    tw = (w_total - 2 * pad - gap * (per_row - 1)) / per_row
    th = 230
    for i, r in enumerate(p["refs"]):
        d = REFS[r]
        cx = pad + (i % per_row) * (tw + gap); cy = top + (i // per_row) * (th + gap)
        out.append(tile(cx, cy, tw, th, r, d["fr"], d["ar"], d["qty_fr"]))
    rows = (len(p["refs"]) + per_row - 1) // per_row
    return "\n".join(out), top + rows * (th + gap)

def price_chip(x, y, price_fr, price_ar):
    return (f'<rect x="{x}" y="{y}" width="360" height="110" rx="26" fill="{ORANGE}"/>'
            f'<text x="{x+180}" y="{y+52}" font-size="42" font-weight="bold" fill="#ffffff" text-anchor="middle">{escape(price_fr)}</text>'
            f'<text x="{x+180}" y="{y+90}" font-size="26" fill="#ffffff" text-anchor="middle" direction="rtl" unicode-bidi="embed">{escape(price_ar)}</text>')

def build(p, d, REFS, money_fr, money_ar, eco):
    out_dir = os.path.join(d, "images"); os.makedirs(out_dir, exist_ok=True)
    price_m = eco["prix_vente_millimes"]; a = eco["avance_20_pct_millimes"]
    pf, pa = money_fr(price_m), money_ar(price_m)
    n = len(p["refs"])
    files = []
    def save(name, w, h, body, alt_fr, alt_ar, role, fmt):
        path = os.path.join(out_dir, name)
        with open(path, "w", encoding="utf-8") as f: f.write(svg(w, h, body, alt_fr, alt_ar))
        files.append(dict(fichier=f"images/{name}", role=role, largeur=w, hauteur=h, format=fmt, nature="ILLUSTRATION", photo_reelle=False,
                          alt_fr=alt_fr, alt_ar=alt_ar, composition_visible=[r for r in p["refs"]]))

    # 1 principale
    b = [T(48, 190, p["fr"], 62, "bold", BLUE, n=22)[0]]
    t, h1 = T(48, 190, p["fr"], 62, "bold", BLUE, n=22)
    y = 190 + h1
    b.append(T(1152, y, p["ar"], 46, "bold", ORANGE, "end", True, n=26)[0]); y += 90
    b.append(T(48, y, p["slogan_fr"], 30, "normal", MUTED, n=50)[0]); y += 70
    tl, yy = tiles(p, REFS, y); b.append(tl)
    b.append(price_chip(48, yy + 10, pf, pa))
    save("01-principale.svg", 1200, int(max(1200, yy + 230)), "\n".join(b),
         f"Illustration du pack {p['fr']} : {n} articles listés ; ce n'est pas une photo du produit.",
         f"رسم توضيحي لباك {p['ar']} : {n} قطع ؛ هذا ليس صورة حقيقية للمنتوج.", "principale", "1:1 site / Facebook / Instagram")

    # 2 composition
    b = [T(48, 190, "Composition du pack", 52, "bold", BLUE, n=30)[0], T(1152, 255, "محتوى الباك", 38, "bold", ORANGE, "end", True)[0]]
    tl, yy = tiles(p, REFS, 320); b.append(tl)
    b.append(T(48, yy + 20, "Les quantités « à confirmer » seront figées après devis.", 24, "normal", MUTED, n=70)[0])
    save("02-composition.svg", 1200, int(max(1200, yy + 200)), "\n".join(b),
         f"Illustration de la composition du pack {p['fr']} : {', '.join(REFS[r]['fr'] for r in p['refs'])}.",
         f"رسم توضيحي لمحتوى باك {p['ar']} : {'، '.join(REFS[r]['ar'] for r in p['refs'])}.", "composition", "1:1")

    # 3 lifestyle = brief de prise de vue
    b = [T(48, 190, "Mise en situation — à photographier", 46, "bold", BLUE, n=32)[0], T(1152, 255, "مشهد استعمال — يتصوّر لاحقا", 38, "bold", ORANGE, "end", True)[0]]
    y = 340
    for i, s in enumerate(p["sit_fr"]):
        b.append(f'<rect x="48" y="{y}" width="1104" height="150" rx="22" fill="#ffffff" stroke="#cbd5e1" stroke-width="2"/>')
        b.append(T(84, y + 60, f"Scène {i+1} : {s}", 30, "bold", INK, n=54)[0])
        b.append(T(1116, y + 112, p["sit_ar"][i], 27, "normal", BLUE, "end", True, n=44)[0])
        y += 180
    b.append(T(48, y + 20, "Cette image sera remplacée par une vraie photo avec les articles reçus.", 24, "normal", MUTED, n=70)[0])
    save("03-lifestyle-brief.svg", 1200, 1200, "\n".join(b),
         f"Brief de mise en situation du pack {p['fr']} : trois scènes à photographier ; ce n'est pas une photo.",
         f"موجز مشاهد استعمال باك {p['ar']} : ثلاث مشاهد تتصوّر ؛ هذا ليس صورة.", "lifestyle", "1:1")

    # 4 avantages
    b = [T(48, 190, "Trois bénéfices", 52, "bold", BLUE)[0], T(1152, 255, "ثلاثة فوائد", 38, "bold", ORANGE, "end", True)[0]]
    y = 330
    for i in range(3):
        b.append(f'<rect x="48" y="{y}" width="1104" height="230" rx="26" fill="#ffffff" stroke="#cbd5e1" stroke-width="2"/>')
        b.append(f'<circle cx="120" cy="{y+60}" r="34" fill="{ORANGE}"/><text x="120" y="{y+72}" font-size="34" font-weight="bold" fill="#fff" text-anchor="middle">{i+1}</text>')
        b.append(T(180, y + 70, p["ben_fr"][i], 31, "bold", INK, n=44)[0])
        b.append(T(1116, y + 170, p["ben_ar"][i], 28, "normal", BLUE, "end", True, n=46)[0])
        y += 260
    save("04-avantages.svg", 1200, int(y + 140), "\n".join(b),
         f"Les trois bénéfices du pack {p['fr']}.", f"الفوائد الثلاثة لباك {p['ar']}.", "avantages", "1:1")

    # 5 détails
    b = [T(48, 190, "Détails et caractéristiques", 50, "bold", BLUE, n=34)[0], T(1152, 255, "التفاصيل والخصائص", 38, "bold", ORANGE, "end", True)[0]]
    y = 330
    for r in p["refs"]:
        dd = REFS[r]
        b.append(f'<rect x="48" y="{y}" width="1104" height="190" rx="22" fill="#ffffff" stroke="#cbd5e1" stroke-width="2"/>')
        b.append(T(80, y + 52, f"{r} · {dd['fr']}", 27, "bold", INK, n=58)[0])
        b.append(T(80, y + 100, "Dimensions, matière, poids, marque : À RENSEIGNER (non vérifié)", 23, "normal", ORANGE, n=66)[0])
        b.append(T(1120, y + 150, "المقاسات والمادة والوزن والماركة : تتعمّر لاحقا", 23, "normal", BLUE, "end", True, n=60)[0])
        y += 215
    save("05-details.svg", 1200, int(y + 140), "\n".join(b),
         f"Détails du pack {p['fr']} : caractéristiques à renseigner pour chaque article.",
         f"تفاصيل باك {p['ar']} : الخصائص تتعمّر لكل قطعة.", "details", "1:1")

    # 6 guide
    steps = [("Vérifier le contenu", "تثبّت من المحتوى"), ("Lire la notice et nettoyer si nécessaire", "اقرا الإرشادات ونظّف كان لزم"), ("Utiliser selon la notice du fabricant", "استعمل حسب إرشادات المصنّع")]
    b = [T(48, 190, "Guide : 3 étapes simples", 50, "bold", BLUE, n=34)[0], T(1152, 255, "دليل : 3 خطوات", 38, "bold", ORANGE, "end", True)[0]]
    y = 340
    for i, (f_, a_) in enumerate(steps):
        b.append(f'<rect x="48" y="{y}" width="1104" height="210" rx="26" fill="#ffffff" stroke="#cbd5e1" stroke-width="2"/>')
        b.append(f'<circle cx="120" cy="{y+60}" r="34" fill="{BLUE}"/><text x="120" y="{y+72}" font-size="34" font-weight="bold" fill="#fff" text-anchor="middle">{i+1}</text>')
        b.append(T(180, y + 70, f_, 32, "bold", INK, n=44)[0]); b.append(T(1116, y + 160, a_, 28, "normal", BLUE, "end", True, n=46)[0])
        y += 240
    save("06-guide.svg", 1200, int(y + 140), "\n".join(b), f"Guide d'utilisation du pack {p['fr']} en trois étapes.", f"دليل استعمال باك {p['ar']} في ثلاث خطوات.", "guide", "1:1")

    # 8 vertical principal (9:16)
    b = [T(60, 280, p["fr"], 84, "bold", BLUE, n=16)[0]]
    _, h1 = T(60, 280, p["fr"], 84, "bold", BLUE, n=16)
    y = 280 + h1
    b.append(T(1020, y, p["ar"], 60, "bold", ORANGE, "end", True, n=18)[0]); y += 150
    for r in p["refs"]:
        dd = REFS[r]
        b.append(f'<rect x="60" y="{y}" width="960" height="170" rx="24" fill="#fff" stroke="#cbd5e1" stroke-width="2"/>')
        b.append(T(96, y + 62, dd["fr"], 33, "bold", INK, n=40)[0]); b.append(T(984, y + 126, dd["ar"], 29, "normal", BLUE, "end", True, n=36)[0])
        y += 195
    b.append(price_chip(60, y + 20, pf, pa))
    save("08-vertical-9x16-principale.svg", 1080, 1920, "\n".join(b), f"Version verticale (illustration) du pack {p['fr']}.", f"نسخة عمودية (رسم توضيحي) لباك {p['ar']}.", "principale-verticale", "9:16 TikTok / Reels / Stories")

    manifest = dict(
        regle="Toutes les images sont des ILLUSTRATIONS de travail. Aucune photo réelle n'existe. Ne jamais les présenter comme photos du produit.",
        images=files,
        non_produites=[dict(role="comparatif-economique", motif="Aucune donnée vérifiée (prix concurrents et économies = estimations).")],
        photos_individuelles=[dict(ref=r, statut="A_PHOTOGRAPHIER") for r in p["refs"]])
    with open(os.path.join(out_dir, "manifest.json"), "w", encoding="utf-8") as f: json.dump(manifest, f, ensure_ascii=False, indent=2)
    return files
