# -*- coding: utf-8 -*-
"""Guides d'utilisation : données structurées + HTML (converti en PDF par pdf.mjs).
Contenu = consignes GÉNÉRIQUES déduites du type d'article ; aucune notice fabricant n'a été lue.
Chaque étape sensible renvoie à la notice du fabricant."""
import os
from xml.sax.saxutils import escape

T = dict(
 fr=dict(
  lang="fr", dir="ltr", title="Guide d'utilisation", status="État : À VÉRIFIER — consignes génériques déduites du type d'article ; à confirmer avec les notices des fabricants (aucune notice n'a encore été lue).",
  sec=["Présentation des articles", "Fonction de chaque composant", "Montage", "Étapes d'utilisation", "Conseils pratiques", "Nettoyage et entretien", "Conservation", "Précautions et avertissements", "Erreurs fréquentes", "Dépannage simple", "Questions fréquentes"],
  montage="Aucun montage n'est prévu pour ce pack. Si la notice d'un article indique un assemblage, suivez-la (information à confirmer).",
  tips="Lisez la notice si elle est fournie ; testez chaque article avant le premier vrai usage ; rangez-le après usage.",
  keep="Conserver au sec, à l'abri de la chaleur et du soleil direct, hors de portée des enfants.",
  mistakes="Ne pas respecter la charge maximale ; chauffer ou laver à la machine un article sans vérifier la notice ; utiliser un article abîmé.",
  trouble="Si un article semble défectueux ou manquant à la réception : ne l'utilisez pas, prenez des photos de l'article et du colis et contactez Easy2Buy. Les conditions de retour sont en cours de validation.",
  first="Première utilisation : déballer, contrôler le contenu, puis suivre les étapes de chaque article ci-dessous.",
  fn="Fonction", use="Utilisation", care="Entretien", warn="Précautions"),
 ar=dict(
  lang="ar", dir="rtl", title="دليل الاستعمال", status="الحالة : للمراجعة — إرشادات عامة حسب نوع القطعة ؛ لازم تتأكّد من إرشادات المصنّع (مازال ما تقراو حتى إرشادات).",
  sec=["تقديم القطع", "وظيفة كل قطعة", "التركيب", "خطوات الاستعمال", "نصائح عملية", "التنظيف والصيانة", "الحفظ", "تنبيهات واحتياطات", "أخطاء شائعة", "حلول بسيطة", "أسئلة متكرّرة"],
  montage="الباك هذا ما فيهش تركيب. كان إرشادات قطعة تقول بتركيب، اتبعها (تتأكّد).",
  tips="اقرا الإرشادات كان موجودة ؛ جرّب كل قطعة قبل أول استعمال حقيقي ؛ رتّبها بعد الاستعمال.",
  keep="يتحفظ في بلاصة ناشفة، بعيد عن الحرارة والشمس المباشرة وبعيد عن الأطفال.",
  mistakes="تعدّي الحمولة القصوى ؛ التسخين ولا الغسيل في الآلة من غير ما تشوف الإرشادات ؛ استعمال قطعة مضرورة.",
  trouble="كان قطعة فيها عيب ولا ناقصة عند الاستلام : ما تستعملهاش، صوّر القطعة والطرد واتصل بـ Easy2Buy. شروط الرجوع تحت المراجعة.",
  first="أول استعمال : افتح الطرد وتثبّت من المحتوى وبعد اتبع خطوات كل قطعة تحت.",
  fn="الوظيفة", use="الاستعمال", care="الصيانة", warn="تنبيهات"),
)

def structured(p, REFS):
    return dict(statut="À VÉRIFIER", note_fr=T["fr"]["status"], note_ar=T["ar"]["status"],
        montage=dict(fr=T["fr"]["montage"], ar=T["ar"]["montage"]), conseils=dict(fr=T["fr"]["tips"], ar=T["ar"]["tips"]),
        conservation=dict(fr=T["fr"]["keep"], ar=T["ar"]["keep"]), erreurs=dict(fr=T["fr"]["mistakes"], ar=T["ar"]["mistakes"]),
        depannage=dict(fr=T["fr"]["trouble"], ar=T["ar"]["trouble"]),
        articles=[dict(ref=r, nom=dict(fr=REFS[r]["fr"], ar=REFS[r]["ar"]), fonction=dict(fr=REFS[r]["fn_fr"], ar=REFS[r]["fn_ar"]),
                       etapes=dict(fr=REFS[r]["use_fr"], ar=REFS[r]["use_ar"]), entretien=dict(fr=REFS[r]["care_fr"], ar=REFS[r]["care_ar"]),
                       precautions=dict(fr=REFS[r]["caution_fr"], ar=REFS[r]["caution_ar"])) for r in p["refs"]])

CSS = """body{font-family:'DejaVu Sans','Noto Sans',Arial,sans-serif;color:#0f172a;margin:0;padding:28px 34px;font-size:12.5px;line-height:1.55}
h1{color:#003878;font-size:24px;margin:0 0 4px} h2{color:#003878;font-size:15px;border-bottom:3px solid #c2410c;padding-bottom:3px;margin:18px 0 8px}
h3{font-size:13px;margin:10px 0 3px;color:#003878} .st{background:#fff7ed;border:1px solid #fdba74;border-radius:8px;padding:8px 10px;margin:10px 0;font-size:11.5px}
.card{border:1px solid #cbd5e1;border-radius:10px;padding:8px 12px;margin:8px 0;break-inside:avoid} ul,ol{margin:4px 0;padding-inline-start:20px}
.w{color:#9a3412} .brand{font-weight:bold;color:#003878;font-size:13px} footer{margin-top:18px;font-size:10.5px;color:#475569}"""

def html(p, REFS, lang):
    t = T[lang]; N = lambda r: REFS[r]["fr" if lang == "fr" else "ar"]
    g = lambda r, k: REFS[r][f"{k}_{lang}"]
    name = p["fr"] if lang == "fr" else p["ar"]
    S = t["sec"]
    h = [f'<!doctype html><html lang="{t["lang"]}" dir="{t["dir"]}"><head><meta charset="utf-8"><title>{escape(t["title"])} — {escape(name)}</title><style>{CSS}</style></head><body>',
         f'<div class="brand">Easy2Buy</div><h1>{escape(t["title"])} — {escape(name)}</h1><div class="st">{escape(t["status"])}</div>',
         f'<p>{escape(t["first"])}</p>',
         f'<h2>1. {S[0]}</h2><ul>' + "".join(f'<li><b>{escape(N(r))}</b> — {escape(g(r,"qty"))}</li>' for r in p["refs"]) + "</ul>",
         f'<h2>2. {S[1]}</h2>' + "".join(f'<div class="card"><b>{escape(N(r))}</b><br>{escape(g(r,"fn"))}</div>' for r in p["refs"]),
         f'<h2>3. {S[2]}</h2><p>{escape(t["montage"])}</p>',
         f'<h2>4. {S[3]}</h2>' + "".join(f'<div class="card"><h3>{escape(N(r))}</h3><ol>' + "".join(f"<li>{escape(s)}</li>" for s in g(r, "use")) + "</ol></div>" for r in p["refs"]),
         f'<h2>5. {S[4]}</h2><p>{escape(t["tips"])}</p>',
         f'<h2>6. {S[5]}</h2><ul>' + "".join(f'<li><b>{escape(N(r))}</b> : {escape(g(r,"care"))}</li>' for r in p["refs"]) + "</ul>",
         f'<h2>7. {S[6]}</h2><p>{escape(t["keep"])}</p>',
         f'<h2>8. {S[7]}</h2><ul>' + "".join(f'<li class="w"><b>{escape(N(r))}</b> : {escape(g(r,"caution"))}</li>' for r in p["refs"]) + "</ul>",
         f'<h2>9. {S[8]}</h2><p>{escape(t["mistakes"])}</p>',
         f'<h2>10. {S[9]}</h2><p>{escape(t["trouble"])}</p>',
         f'<h2>11. {S[10]}</h2><p>' + ("Voir la page produit et le fichier faq.md." if lang == "fr" else "شوف صفحة المنتوج وملف faq.md.") + "</p>",
         f'<footer>Easy2Buy — {"document de travail, non publié" if lang=="fr" else "وثيقة عمل، غير منشورة"}.</footer></body></html>']
    return "\n".join(h)

def build(p, d, REFS):
    os.makedirs(os.path.join(d, "sources"), exist_ok=True)
    for lang in ("fr", "ar"):
        with open(os.path.join(d, "sources", f"guide-utilisation-{lang}.html"), "w", encoding="utf-8") as f:
            f.write(html(p, REFS, lang))
