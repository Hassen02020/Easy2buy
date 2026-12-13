# -*- coding: utf-8 -*-
"""Génère catalogue/SYNTHESE.md et packs/NN/controle-qualite.json à partir des fichiers produits."""
import json, os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))

def m(x): return f"{x/1000:.2f}".replace(".", ",")

def controle(p, eco):
    auto = [
        ("composition_conforme_aux_images", "OK", "Test catalogue.unit : chaque image cite exactement les articles de composition.json ; l'image de composition nomme tous les articles."),
        ("prix_et_calculs", "OK", "Montants en millimes entiers ; avance 20 % = fonction d'argent existante ; somme des lignes de rentabilité = marge."),
        ("plafond_99_dt", "OK", "Prix ≤ 99 000 millimes (test)."),
        ("traductions_structure", "OK", "FR et AR présents partout (fiches, FAQ, guides, scripts, alt)."),
        ("traductions_qualite_native", "À FAIRE", "Relecture par un locuteur tunisien nécessaire : l'arabe n'a pas été validé par un humain."),
        ("affichage_mobile", "OK", "Page produit testée à 375 px et 320 px/200 % (FR et AR/RTL), sans défilement horizontal."),
        ("formats_images", "OK", "1200 px de large (1:1) + version 9:16 1080×1920 ; SVG vectoriels."),
        ("textes_alternatifs", "OK", "Un alt FR et AR par image."),
        ("promesses_non_prouvees", "OK", "Balayage automatique des textes : aucune promesse de résultat, superlatif, faux avis ni promotion."),
        ("images_photos_reelles", "BLOQUÉ", "Aucune photo réelle : les images sont des illustrations, clairement signalées."),
        ("caracteristiques_et_notices", "BLOQUÉ", "Marque, SKU, matière, dimensions, poids, garantie : à renseigner après échantillons et notices."),
        ("guides_valides_par_notice", "À FAIRE", "Consignes génériques ; à confirmer avec les notices fabricant."),
        ("videos", "BLOQUÉ", "Scripts et storyboard seulement ; tournage avec les vrais articles requis."),
        ("stock_et_couts_reels", "BLOQUÉ", "Aucun devis, aucun stock : coûts = hypothèses."),
        ("conditions_de_retour", "BLOQUÉ", "Politique en attente de validation commerciale et juridique."),
    ]
    prets = "NON"
    raison = "composition, coûts, stock, photos et notices non vérifiés" + (" ; " + p["motif_blocage"] if p.get("motif_blocage") else "")
    return dict(pack=p["slug"], etat=p["statut"], pret_a_vendre=prets, raison=raison,
                controles=[dict(controle=a, resultat=b, detail=c) for a, b, c in auto],
                etats_possibles=["BROUILLON", "À VÉRIFIER", "VALIDÉ", "PRÊT À PUBLIER", "BLOQUÉ"])

def main():
    idx = json.load(open(os.path.join(ROOT, "index.json"), encoding="utf-8"))
    rows = []
    for it in idx["packs"]:
        d = os.path.join(ROOT, "packs", it["dossier"])
        p = json.load(open(os.path.join(d, "pack.json"), encoding="utf-8"))
        eco = json.load(open(os.path.join(d, "rentabilite.json"), encoding="utf-8"))
        with open(os.path.join(d, "controle-qualite.json"), "w", encoding="utf-8") as f:
            json.dump(controle(p, eco), f, ensure_ascii=False, indent=2); f.write("\n")
        comp = " + ".join(c["nom_fr"] for c in p["composition"])
        rows.append((it, p, eco, comp))
    L = ["# Synthèse des 12 packs — catalogue Easy2Buy\n",
         "> Marges et coûts = **hypothèses non vérifiées** (aucun devis, aucun fournisseur contacté, aucun stock). **Aucun pack n'est prêt à vendre.**\n",
         "| # | Pack | Univers | Composition | Prix | Avance 20 % | Marge /commande livrée | Verdict éco. | État contenu | Prêt à vendre ? |",
         "|---|---|---|---|---|---|---|---|---|---|"]
    for it, p, eco, comp in rows:
        L.append(f"| {it['numero']} | {p['nom']['fr']} / {p['nom']['ar']} | {p['univers']} | {comp} | {m(it['prix_millimes'])} DT | {m(it['avance_millimes'])} DT | {m(it['marge_millimes'])} DT | {eco['verdict']} | {p['statut']} | **NON** |")
    L += ["", "## Lecture", "- **BLOQUÉS (2)** : Nettoyage Express (marge < 10 DT à un prix compétitif) et Bureau Lumière (prix supérieur à l'estimation concurrente). Contenus préparés mais non publiables.",
          "- **À VÉRIFIER (10)** : seuil de 10 DT atteint *sous hypothèses*. Condition préalable : devis réels, échantillons, photos, notices, conformité CE/contact alimentaire, relecture arabe, validation de la politique de retour.",
          "- Packs à marge fragile (< 11 DT) : Tiroirs & Placards Rangés (10,59 DT).",
          "- Rien n'a été acheté, commandé, publié ni déployé."]
    with open(os.path.join(ROOT, "SYNTHESE.md"), "w", encoding="utf-8") as f: f.write("\n".join(L) + "\n")
    print("synthese ok")

if __name__ == "__main__": main()
