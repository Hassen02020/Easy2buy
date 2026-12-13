# -*- coding: utf-8 -*-
"""Génère le dossier de relecture de l'arabe : catalogue/RELECTURE-ARABE.md et catalogue/relecture-arabe.csv.
Aucun relecteur n'a validé ces textes : statut « À RELIRE » partout."""
import csv, json, os
from data_refs import REFS

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))

def rows():
    out = []
    for r, d in REFS.items():
        out += [(f"{r}.nom", d["fr"], d["ar"]), (f"{r}.quantite", d["qty_fr"], d["qty_ar"]), (f"{r}.fonction", d["fn_fr"], d["fn_ar"]),
                (f"{r}.entretien", d["care_fr"], d["care_ar"]), (f"{r}.precautions", d["caution_fr"], d["caution_ar"])]
        out += [(f"{r}.etape{i+1}", a, b) for i, (a, b) in enumerate(zip(d["use_fr"], d["use_ar"]))]
    for dn in sorted(os.listdir(os.path.join(ROOT, "packs"))):
        p = json.load(open(os.path.join(ROOT, "packs", dn, "pack.json"), encoding="utf-8"))
        s = p["slug"]
        for k in ("nom", "slogan", "probleme", "public", "accroche", "description_courte"):
            out.append((f"{s}.{k}", p[k]["fr"], p[k]["ar"]))
        out += [(f"{s}.situation{i+1}", a, b) for i, (a, b) in enumerate(zip(p["situations"]["fr"], p["situations"]["ar"]))]
        out += [(f"{s}.benefice{i+1}", a, b) for i, (a, b) in enumerate(zip(p["benefices"]["fr"], p["benefices"]["ar"]))]
        out += [(f"{s}.faq{i+1}.q", f["q"]["fr"], f["q"]["ar"]) for i, f in enumerate(p["faq"])]
        out += [(f"{s}.faq{i+1}.r", f["r"]["fr"], f["r"]["ar"]) for i, f in enumerate(p["faq"])]
        g = p["guide"]
        for k in ("montage", "conseils", "conservation", "erreurs", "depannage"):
            out.append((f"{s}.guide.{k}", g[k]["fr"], g[k]["ar"]))
        out += [(f"{s}.mot_cle{i+1}", a, b) for i, (a, b) in enumerate(zip(p["seo"]["mots_cles_fr"], p["seo"]["mots_cles_ar"]))]
    # dédoublonnage des textes de références répétées dans plusieurs packs
    seen, uniq = set(), []
    for i, fr, ar in out:
        key = (fr, ar)
        if key in seen: continue
        seen.add(key); uniq.append((i, fr, ar))
    return uniq

def main():
    R = rows()
    with open(os.path.join(ROOT, "relecture-arabe.csv"), "w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f); w.writerow(["id", "francais", "arabe_actuel", "statut", "arabe_corrige", "commentaire"])
        for i, fr, ar in R: w.writerow([i, fr, ar, "À RELIRE", "", ""])
    L = ["# Dossier de relecture de l'arabe (locuteur tunisien)\n",
         f"> **{len(R)} textes** à relire. Statut actuel : **À RELIRE** pour tous ; aucun relecteur n'a validé ces textes. Fichier tableur : `relecture-arabe.csv` (id, français, arabe actuel, statut, arabe corrigé, commentaire).\n",
         "## Consignes au relecteur",
         "1. Public : clients tunisiens (achat en ligne, mobile). Ton simple, chaleureux, poli ; pas de traduction mot à mot du français.",
         "2. Le texte mélange un arabe standard simple et quelques tournures tunisiennes (ex. « باش », « كان », « برشا », « توّا ») : **harmoniser** selon l'usage local ; garder l'arabe standard pour les avertissements de sécurité, les conditions et le paiement.",
         "3. Vérifier : sens, fautes, genre/nombre, vocabulaire d'usage tunisien (ex. « بيت الماء », « الستوك »), cohérence des noms de produits, chiffres et unités (« د.ت », latin digits).",
         "4. **Ne jamais ajouter** de promesse, de caractéristique, de garantie ni de délai absent du français.",
         "5. Pour chaque ligne : mettre `VALIDÉ`, `CORRIGÉ` (avec la correction) ou `À REFAIRE`.",
         "\n## Priorités",
         "- **Critique** : précautions et avertissements, paiement (avance 20 %, solde, livraison), retours, FAQ paiement.",
         "- **Important** : noms de packs et slogans, bénéfices, accroches.",
         "- **Utile** : guides, mots-clés SEO.",
         "\n## Aperçu (20 premiers textes)", "| id | Français | Arabe actuel |", "|---|---|---|"]
    for i, fr, ar in R[:20]: L.append(f"| {i} | {fr} | {ar} |")
    L.append(f"\nTotal : {len(R)} lignes dans le CSV. Après relecture, les corrections seront reportées dans `_generateur/data_*.py` puis les fichiers régénérés.")
    with open(os.path.join(ROOT, "RELECTURE-ARABE.md"), "w", encoding="utf-8") as f: f.write("\n".join(L) + "\n")
    print("relecture", len(R))

if __name__ == "__main__": main()
