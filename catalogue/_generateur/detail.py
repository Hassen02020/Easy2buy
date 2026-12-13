# -*- coding: utf-8 -*-
"""Génère catalogue/RENTABILITE-DETAIL.md : détail des lignes de calcul des 12 packs + sensibilités.
Toutes les entrées sont des HYPOTHÈSES non vérifiées. Le recalcul indépendant (TypeScript, BigInt) est dans
tests/catalogue.rentabilite.test.ts."""
import json, os
from fractions import Fraction as F
import econ
from data_packs import P
from data_refs import ESTIM, REFS

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
t = lambda m: f"{m/1000:,.2f}".replace(",", " ").replace(".", ",")

SCEN = [
    ("Base", {}, 1),
    ("Pub 15 DT", {"pub_par_commande": 15000}, 1),
    ("Refus 25 %", {"taux_refus": F(25, 100)}, 1),
    ("Achat +20 %", {}, F(120, 100)),
    ("Frais paiement 3 % + 0,50", {"frais_paiement_pct": F(3, 100), "frais_paiement_fixe": 500}, 1),
    ("Cumul prudent (pub 15, refus 25 %, achat +20 %)", {"pub_par_commande": 15000, "taux_refus": F(25, 100)}, F(120, 100)),
]

def main():
    H = econ.HYP
    L = ["# Détail des calculs de rentabilité — 12 packs\n",
         "> **Toutes les entrées sont des hypothèses non vérifiées** (aucun devis, aucun fournisseur contacté). Montants en DT, calculés en millimes entiers (arithmétique exacte, arrondi au millime). Marge = par **commande livrée et payée**, livraison facturée à part (neutre).\n",
         "## Hypothèses communes",
         f"- Coût rendu = prix de départ × {float(H['coef_rendu'])} (fret, douane, dédouanement).",
         f"- Emballage {H['emballage']/1000:.2f} DT ; publicité {H['pub_par_commande']/1000:.2f} DT et confirmation {H['confirmation']/1000:.2f} DT **par commande passée** (ramenées à la commande livrée : ÷ (1 − refus)).",
         f"- Refus/injoignable {float(H['taux_refus']):.0%} ; coût d'un refus {H['cout_refus']/1000:.2f} DT + {float(H['perte_marchandise_refus']):.0%} de la marchandise rendue.",
         f"- Provision casse/défaut {float(H['provision_casse']):.0%} du coût rendu.",
         f"- Frais de paiement : {float(H['frais_paiement_pct']):.0%} de l'avance + {H['frais_paiement_fixe']/1000:.2f} DT par commande passée (**hypothèse : aucun prestataire contacté**).",
         "- Autres charges variables : 0 (non évalué : stockage, retours après livraison, litiges).",
         "- Règle : marge ≥ 10,00 DT ; prix ≤ 99,00 DT ; prix compétitif = ≤ 85 % de la somme estimée des articles à l'unité (estimation).\n",
         "## Références : coûts de départ et prix concurrents estimés (non vérifiés)",
         "| Réf. | Article | Départ estimé | Concurrent estimé |", "|---|---|---|---|"]
    for r, (fob, comp) in ESTIM.items():
        L.append(f"| {r} | {REFS[r]['fr']} | {fob:.2f} | {comp:.0f} |")
    L.append("\n## Détail par pack")
    for p in P:
        e = econ.compute(p["refs"], p["price"])
        d = e["lignes"]
        L += [f"\n### {p['num']}. {p['fr']} — {t(e['prix'])} DT ({p['status']})",
              f"Composition : " + " + ".join(f"{r} ({ESTIM[r][0]:.2f})" for r in p["refs"]) + f" ; départ total {t(e['fob'])} ; concurrent estimé {t(e['concurrent_estime'])} ; prix = {e['ratio_concurrent']:.0%} du concurrent estimé.",
              "| Ligne (par commande livrée) | DT |", "|---|---|"]
        lab = {"prix_de_vente": "Prix de vente", "cout_composants_depart": "Composants (départ)", "approvisionnement_fret_douane": "Approvisionnement (fret, douane)", "emballage": "Emballage", "provision_casse_defaut": "Provision casse/défaut", "publicite": "Publicité", "confirmation_commande": "Confirmation", "frais_de_paiement": "Frais de paiement", "provision_refus_et_retours": "Provision refus", "autres_charges_variables": "Autres charges variables"}
        for k, v in d.items(): L.append(f"| {lab[k]} | {t(v)} |")
        L.append(f"| **Marge opérationnelle** | **{t(e['marge'])}** → {'≥ 10 : seuil atteint (sous hypothèses)' if e['marge']>=10000 else '< 10 : seuil NON atteint'} |")
        L.append(f"\nAvance 20 % : {t(e['avance'])} DT ; solde produits : {t(e['solde_produits'])} DT.")
        L.append("\nSensibilités (marge DT) : " + " ; ".join(f"{n} : **{t(econ.compute(p['refs'], p['price'], hyp=h, fob_factor=f)['marge'])}**" for n, h, f in SCEN))
    L += ["\n## Tableau des sensibilités (marge par commande livrée, DT)", "| # | Pack | " + " | ".join(n for n, _, _ in SCEN) + " |", "|---|---|" + "---|" * len(SCEN)]
    for p in P:
        cells = []
        for n, h, f in SCEN:
            m = econ.compute(p["refs"], p["price"], hyp=h, fob_factor=f)["marge"]
            cells.append(("⚠ " if m < 10000 else "") + t(m))
        L.append(f"| {p['num']} | {p['fr']} | " + " | ".join(cells) + " |")
    L += ["\n⚠ = sous le seuil de 10 DT dans ce scénario.", "\n## Lecture", "- La marge est très sensible à la **publicité** (+5 DT par commande = −6,0 DT de marge environ) et au **taux de refus** : ce sont les deux chiffres à mesurer en premier.", "- Aucune marge n'est confirmée tant que les devis, les frais de paiement réels et un test publicitaire ne sont pas disponibles."]
    with open(os.path.join(ROOT, "RENTABILITE-DETAIL.md"), "w", encoding="utf-8") as f: f.write("\n".join(L) + "\n")
    print("detail ok")

if __name__ == "__main__": main()
