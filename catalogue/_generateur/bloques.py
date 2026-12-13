# -*- coding: utf-8 -*-
"""Génère catalogue/PACKS-BLOQUES.md : revue des 2 packs BLOQUÉS (recompositions testées, cahier des charges d'une référence à sourcer).
Hypothèses non vérifiées ; aucune référence candidate n'est inventée : on calcule les CONTRAINTES qu'elle devrait respecter."""
import os
from fractions import Fraction as F
import econ
from data_refs import ESTIM, REFS

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
t = lambda m: f"{m/1000:.2f}".replace(".", ",")

def with_extra(base, fob, comp, price, hyp=None):
    ESTIM["X"] = (fob, comp)
    try:
        return econ.compute(base + ["X"], price, hyp=hyp)
    finally:
        del ESTIM["X"]

def max_fob(base, comp_retail, price, hyp=None):
    """Plus grand coût de départ (pas de 0,10 DT) du 3e/4e article respectant marge ≥ 10 DT."""
    best = None
    f = 0.5
    while f <= 30:
        e = with_extra(base, f, comp_retail, price, hyp)
        if e["marge"] >= econ.SEUIL_MARGE: best = f
        f = round(f + 0.1, 2)
    return best

def main():
    L = ["# Revue des packs BLOQUÉS\n", "> Hypothèses non vérifiées. **Aucune référence candidate n'est inventée** : on calcule les contraintes que devrait respecter un article à sourcer. Rien n'a été demandé à un fournisseur.\n"]
    for name, base, price_now in [("Nettoyage Express", ["R06", "R07"], 39.9), ("Bureau Lumière", ["R19", "R08", "R18"], 49.9)]:
        e0 = econ.compute(base, price_now)
        comp0 = e0["concurrent_estime"] / 1000
        L += [f"## {name}", f"Composition actuelle : {' + '.join(REFS[r]['fr'] for r in base)} à {price_now:.2f} DT.",
              f"- Marge estimée : {t(e0['marge'])} DT ; concurrent estimé : {comp0:.0f} DT ; prix = {e0['ratio_concurrent']:.0%} du concurrent.",
              "- **Recompositions testées** (ajout d'une des 17 autres références, prix 39,90 à 79,90 DT, marge ≥ 10 DT et prix ≤ 85 % du concurrent estimé) : seules des combinaisons **incohérentes commercialement** passent le test (ex. nettoyage + organisateur de coffre ; bureau + bacs de frigo ou mandoline). Elles sont **écartées** : un pack doit répondre à un besoin unique et cohérent.",
              "- **Conclusion : BLOQUÉ maintenu.** Voie de déblocage : sourcer 1 article complémentaire cohérent, respectant ce cahier des charges :\n",
              "| Prix du pack visé | Prix de détail estimé minimal du nouvel article (pour rester ≤ 85 % du concurrent) | Coût de départ maximal de l'article (marge ≥ 10 DT) | Idem si publicité à 15 DT |", "|---|---|---|---|"]
        for price in (49.9, 59.9):
            need_comp = price / 0.85 - comp0
            # coût de départ maximal, avec un prix de détail égal au minimum requis (≥ 0 )
            comp_item = max(0.0, need_comp)
            mf = max_fob(base, comp_item, price)
            mf15 = max_fob(base, comp_item, price, {"pub_par_commande": 15000})
            L.append(f"| {price:.2f} DT | ≥ {comp_item:.1f} DT | ≤ {mf if mf is not None else 'aucun'} DT | ≤ {mf15 if mf15 is not None else 'aucun'} DT |")
        L.append("")
    L += ["## Décisions possibles (à ton arbitrage)",
          "1. **Maintenir BLOQUÉ** et chercher l'article manquant (recommandé) : devis requis, donc GO « contact fournisseur ».",
          "2. **Abandonner** ces deux concepts et les remplacer par un pack construit autour d'un besoin que les 20 références couvrent déjà bien.",
          "3. **Baisser le prix** : non recommandé, la marge passe sous 10 DT dès 39,90 DT (Bureau : ~5 DT).",
          "\nNote : le coût de départ maximal est un plafond **indicatif** du modèle ; il n'implique pas qu'un article réel à ce coût existe."]
    with open(os.path.join(ROOT, "PACKS-BLOQUES.md"), "w", encoding="utf-8") as f: f.write("\n".join(L) + "\n")
    print("bloques ok")

if __name__ == "__main__": main()
