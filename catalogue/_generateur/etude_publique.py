# -*- coding: utf-8 -*-
"""Étude PUBLIQUE des prix de détail tunisiens des 20 références (GO-8). Génère :
  - catalogue/ETUDE-PUBLIQUE-PRIX.md   (tableau des 20 références + tableau des 12 packs)
  - catalogue/etude-publique.json      (données structurées)

RÈGLES : prix PUBLICS de détail (TTC), jamais des prix de gros ni d'achat fournisseur ; aucun fournisseur contacté ; aucune
estimation n'est transformée en donnée vérifiée. Les prix proviennent des EXTRAITS de résultats de recherche (pages de
Spacenet, Mytek, Tunisianet, Primini, Zara Home Tunisie) : les pages n'ont pas été ouvertes une à une -> confiance au mieux « moyenne ».
Les prix barrés (« au lieu de ») ne sont PAS utilisés ; seuls les prix affichés comme prix courant le sont.
"""
import json, os
from data_packs import P
from data_refs import REFS, ESTIM
import econ

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
DATE = "2026-12-14"

V, PA, IN = "vérifié publiquement", "partiellement vérifié", "introuvable"

# min / avg : prix public TTC en TND pour l'unité de vente comparable (None = pas de comparable fiable).
# calc = valeur obtenue par un calcul de ma part (ramené à la quantité du pack), signalée comme telle.
D = {
 "R01": dict(statut=IN, conf="faible", min=None, avg=None,
   offres="Aucun bac de frigo transparent empilable (set de 4) trouvé. Proche : organisateur de frigo Sofpince blanc (1 pièce) 3,9 DT ; boîtes de rangement blanches 29,9 DT (non spécifiques au frigo).",
   comp="Non comparable : pièce unique, blanc, pas de set de 4.",
   liens=["https://spacenet.tn/divers/72637-organisateur-refrigerateur-sofpince-blanc.html", "https://spacenet.tn/1635-rangement-cuisine"]),
 "R02": dict(statut=PA, conf="faible", min=12.5, avg=None,
   offres="Sofpince set de 3 boîtes plastique 12,5 DT (Spacenet) ; Pyrex 2 boîtes verre 45,99 DT ; Tefal MasterSeal set de 5 : 99 DT ; Tefal 2,3 L 29,9 DT ; Luminarc 76 cl 9,5 DT (prix courant en promotion).",
   comp="Set de 5 entrée de gamme non trouvé : le minimum (12,5) est un set de 3 (borne basse). Le set de 5 de marque coûte ~99 DT.",
   liens=["https://spacenet.tn/boite-de-conservation/73622-set-de-3-boites-de-conservation-sofpince-noir.html", "https://spacenet.tn/boite-de-conservation/91202-set-de-5-boites-de-conservation-tefal-masterseal-fresh-bleu.html", "https://primini.tn/liste-produit/boites-hermetiques-alimentaires"]),
 "R03": dict(statut=IN, conf="faible", min=None, avg=None,
   offres="Aucun lot pinces + sacs zip de cuisine trouvé. Seuls : pochettes zippées scolaires (2,8 DT l'unité, Primini), scelleuses (62,9 DT) et sachets sous vide (39 DT les 50).",
   comp="Non comparable (autre usage ou autre technologie).",
   liens=["https://primini.tn/prix/107961/pochette-zippee-erichkrause-pvc-zip-pocket-a4-transparent-12-pieces-dans-un-sachet", "https://www.mytek.tn/mini-scelleuse-de-sachets-4-en-1-rechargeable-usb-blanc.html"]),
 "R04": dict(statut=PA, conf="faible", min=None, avg=None,
   offres="Seule offre tunisienne chiffrée : mandoline Börner V5 PowerLine 79 DT (Spacenet, marque premium). Râpes manuelles multifonctions listées chez Mytek sans prix dans l'extrait.",
   comp="Offre premium non représentative : non utilisée dans les calculs.",
   liens=["https://spacenet.tn/divers/94863-mandoline-de-cuisine-boerner-v5-powerline-starter-orange.html", "https://www.mytek.tn/rape-legumes-rotatif-multifonction-manuel-gris.html"]),
 "R05": dict(statut=PA, conf="faible", min=29.9, avg=37.4,
   offres="Body Sculpture BK-725 : 29,9 DT ; BK-720 : 44,9 DT (Primini, relevés des 12–17/11/2026) ; corde Bluetooth Ksix 64,5 DT (hors stock). Un guide Primini estime 15–25 DT pour une corde lestée (indicatif, pas un relevé).",
   comp="Marque de sport ; le caractère « réglable » n'est pas confirmé. Aucune corde d'entrée de gamme tunisienne trouvée.",
   liens=["https://primini.tn/prix/238814/body-sculpture-corde-a-sauter-bk-725", "https://primini.tn/prix/238813/body-sculpture-corde-a-sauter-bk-720", "https://primini.tn/guide/gadgets-fitness-tunisie-prix"]),
 "R06": dict(statut=PA, conf="faible", min=16.33, avg=35.02, calc=True,
   offres="Parex set de 4 : 15,9 DT ; Parex Trend set de 3 : 4,9 DT ; Armor All lot de 6 : 19,5 DT ; lavettes microfibre lot de 2 : 10,3 DT (Spacenet, Primini).",
   comp="Aucun lot de 10 trouvé. Prix par chiffon : min 1,63 DT, moyen 3,50 DT ; valeurs du lot de 10 = **mon extrapolation** (×10).",
   liens=["https://spacenet.tn/materiel-de-nettoyage-tunisie/71255-set-de-4-chiffons-de-nettoyage-parex-microfibres.html", "https://spacenet.tn/materiel-de-nettoyage-tunisie/71247-set-de-3-chiffons-de-nettoyage-parex-trend-jaune.html", "https://primini.tn/prix/66148/lot-de-6-chiffons-de-nettoyage-en-microfibre-armorall-gaa40010en", "https://primini.tn/prix/272584/lavettes-microfibre-lot-de-2"]),
 "R07": dict(statut=IN, conf="faible", min=None, avg=None,
   offres="Aucun kit de 5 brosses trouvé. Proche : ensemble de 3 brosses évier Zara Home Tunisie 49,9 DT (premium) ; kit EMTOP 11 pièces (Mytek) sans prix dans l'extrait.",
   comp="Non comparable (premium ou prix absent).",
   liens=["https://www.zarahome.com/tn/ensemble-brosses-multiusages-evier-l42231793", "https://www.mytek.tn/kit-brosses-a-nettoyage-emtop-11-pieces-ecb1101.html"]),
 "R08": dict(statut=IN, conf="faible", min=None, avg=None,
   offres="Aucun organisateur de tiroir modulable trouvé. Proches : organiseurs de maquillage transparents 8,5 à 26,5 DT (Spacenet) ; petits bacs de bureau dès 8,9 DT (Primini).",
   comp="Non comparable (usage maquillage/bureau, pas de modules de tiroir).",
   liens=["https://spacenet.tn/organiseur-a-maquillage/99006-rangement-de-maquillage-3-tiroirs-transparent.html", "https://primini.tn/liste-produit/bacs-de-rangement-de-bureau"]),
 "R09": dict(statut=IN, conf="faible", min=None, avg=None,
   offres="Aucun lot de 20 crochets adhésifs trouvé. Seul : pack de 2 crochets Boss Tape inox 18,5 DT (Spacenet).",
   comp="Non comparable en quantité ni en gamme ; ne pas extrapoler (×10 = 185 DT absurde).",
   liens=["https://spacenet.tn/etancheite-protection/99275-pack-de-2-crochets-mural-boss-tape-3344-mm-inox.html"]),
 "R10": dict(statut=V, conf="moyenne", min=2.5, avg=11.28,
   offres="Supports de téléphone voiture : 2,5 DT (Tunisianet), 4,5 DT (Kaku), 9,9 DT (RT-669), 11,9 DT (flexible 360°), 13,9 DT (Miccell) et 25 DT (L3T) chez Spacenet/Tunisianet/Primini.",
   comp="Types variés (ventouse, magnétique, grille d'aération). Moyenne de 6 offres.",
   liens=["https://www.tunisianet.com.tn/519-divers-pour-telephones", "https://spacenet.tn/support-voiture-tunisie/81760-support-telephone-pour-voiture-rt-669-noir.html", "https://www.mytek.tn/sports-loisirs/accessoires-voiture/support-voiture.html"]),
 "R11": dict(statut=V, conf="moyenne", min=5.5, avg=11.42,
   offres="Chargeurs voiture 2 ports : 5,5 DT (mini double USB), 8,9 DT (Fast 2×USB 18 W), 9,9 DT (Remax RCC205, Tunisianet), 12,9 DT (Wuw C1492), 19,9 DT (Havit CC613 20 W).",
   comp="Puissances et marques variables ; conformité CE non vérifiée sur ces offres. Moyenne de 5 offres.",
   liens=["https://spacenet.tn/chargeur/69270-mini-chargeur-allume-cigare-devis-double-usb-noir.html", "https://spacenet.tn/chargeur/68885-chargeur-allume-cigare-fast-2xusb-20-18w-blanc.html", "https://spacenet.tn/chargeur/96563-chargeur-voiture-wuw-c1492-2-ports-blanc.html", "https://spacenet.tn/chargeur/93032-chargeur-allume-cigare-havit-cc613-noir.html", "https://www.tunisianet.com.tn/378-accessoire-telephonie-mobile-tunisie?page=4"]),
 "R12": dict(statut=PA, conf="faible", min=29.0, avg=44.63,
   offres="USB-C→USB-C tressé 1 m : Wiwu 29 DT ; Xiaomi 6A 45 DT ; Belkin 59,9 et 65 DT. Moins cher mais hors critères : Inter-Tech USB-C non tressé 15 DT ; câble tressé USB-A→USB-C 5,9 DT.",
   comp="Tressé C→C = marques uniquement (min 29, moyenne de 3 : 44,63). Entrée de gamme non tressée : 15 DT.",
   liens=["https://spacenet.tn/cable-chargeur/100282-cable-chargeur-wiwu-type-c-noir.html", "https://www.tunisianet.com.tn/chargeurs-et-cables-pour-telephones/94056-xiaomi-6a-braided-usb-c-to-usb-c-cable-1m-blanc.html", "https://www.tunisianet.com.tn/chargeurs-et-cables-pour-telephones/95234-cable-belkin-a-gaine-tressee-usb-c-vers-usb-c-240-w-1-m-noir.html", "https://primini.tn/prix/156681/inter-tech-88885581-cable-usb-1-m-usb-c-noir"]),
 "R13": dict(statut=IN, conf="faible", min=None, avg=None,
   offres="Aucun organisateur de coffre pliable trouvé en Tunisie (deux recherches). Prix hors Tunisie (€, DH) non utilisés.",
   comp="Aucune donnée.",
   liens=["https://spacenet.tn/291-accessoires-auto?page=2"]),
 "R14": dict(statut=PA, conf="faible", min=None, avg=None,
   offres="Aucun set de 5 bandes trouvé. Bandes à l'unité : bande de tirage en 8 : 5,9 DT ; Zimota 22 DT ; Sveltus 7 kg 34 DT ; bandes pour pédales 23,9 DT. Domyos X3 (Mytek) sans prix dans l'extrait.",
   comp="Pièces uniques de types différents : pas de prix de set comparable.",
   liens=["https://spacenet.tn/accessoires-de-sport/85960-bande-elastique-de-tirage-en-forme-de-8-violet.html", "https://primini.tn/prix/67069/bande-de-resistance-imprimee-elastique-zimota-gris-vert-01044350", "https://primini.tn/prix/213424/elastiband-souple-sveltus-7kg-0144", "https://www.mytek.tn/bandes-de-resistance-domyos-x3-elastiques-fitness-5-6-7-kg.html"]),
 "R15": dict(statut=PA, conf="faible", min=8.0, avg=12.85,
   offres="Gourde TOP70-16 750 ml : 8,0 DT (Spacenet) ; Snips Tritan 0,75 L sans BPA : 17,7 DT (Primini, mais la page d'un autre coloris affiche 10 DT : incohérence) ; TITIZ 750 ml (Mytek) sans prix dans l'extrait.",
   comp="Mention « sans BPA » confirmée pour 1 seule offre.",
   liens=["https://spacenet.tn/bouteille/102820-gourde-d-eau-top70-16-750ml-bleu-ciel.html", "https://primini.tn/prix/202779/snips-water-bottle-0-75l-utilisation-quotidienne-750-ml-tritan-vert-blanc", "https://www.mytek.tn/bouteille-d-eau-portable-750-ml-vert.html"]),
 "R16": dict(statut=V, conf="moyenne", min=12.0, avg=21.98,
   offres="Lunch box à 2 compartiments (Spacenet) : 12,0 / 18,0 / 18,9 / 24,0 / 37,0 DT ; Maped 1,7 L 3 compartiments 39 DT (Primini).",
   comp="Prix barrés ignorés. Moyenne de 5 offres à 2 compartiments (hors Maped).",
   liens=["https://spacenet.tn/lunch-box/102822-lunch-box-double-bear-stackable-bento-800ml-marron.html", "https://spacenet.tn/lunch-box/103622-lunch-box-double-gris.html", "https://spacenet.tn/lunch-box/103603-lunch-box-double-bear-rose.html", "https://primini.tn/prix/65601/boite-a-dejeuner-maped-concept-paris-fashion-1-7l-bleu-870011"]),
 "R17": dict(statut=IN, conf="faible", min=None, avg=None,
   offres="Aucun set de packing cubes trouvé. Mytek affiche une fourchette de catégorie « organisateurs de bagage » de 4 à 29 DT (filtre de prix, pas un produit).",
   comp="Non comparable.",
   liens=["https://www.mytek.tn/mode-beaute-sante/sacs-bagages/organisateurs-de-bagage.html"]),
 "R18": dict(statut=PA, conf="faible", min=10.8, avg=None, calc=True,
   offres="Composants vendus séparément (Spacenet) : 4 stylos Bic Cristal 4,9 DT (ou pochette de 4 à 2,2 DT) ; 4 surligneurs Spotliner 3,0 DT ; 2 gommes Bic Mini Plast 5,6 DT.",
   comp="Contenu du kit non défini : valeur = **ma somme** de composants (2,2 + 3,0 + 5,6 = 10,8 DT), ni offre groupée ni prix d'un kit.",
   liens=["https://spacenet.tn/66-fournitures?page=8", "https://www.tunisianet.com.tn/475-fourniture-ecriture-scolaire-tunisie?page=8"]),
 "R19": dict(statut=V, conf="faible", min=0.9, avg=2.9,
   offres="Mini lampe USB flexible pour PC portable 0,9 DT (Spacenet) ; lampe LED flexible métal USB 4,9 DT (Tunisianet). Marques : Platinet 35,5 DT et Gizmobitz 22,9 DT (hors stock), Xiaomi 99 DT.",
   comp="Entrée de gamme très hétérogène (puissance, qualité). Moyenne des 2 offres d'entrée de gamme.",
   liens=["https://spacenet.tn/accessoires-divers/86363-lampe-led-usb-pour-pc-portable.html", "https://www.tunisianet.com.tn/accessoire-bureautique/98928-lampe-led-flexible-metal.html", "https://www.tunisianet.com.tn/accessoires-divers/29768-lampe-de-bureau-led-platinet-pdl03b-35w-noir.html"]),
 "R20": dict(statut=PA, conf="faible", min=19.0, avg=34.45,
   offres="Sac de rangement imperméable transparent suspendu 19 DT (Spacenet) ; trousse de toilette imperméable Zara Home Tunisie 49,9 DT ; trousses Mytek 19–20 DT (rigides, non suspendues).",
   comp="« Suspendue + imperméable » : 1 offre proche (19 DT). Moyenne de 2 offres.",
   liens=["https://spacenet.tn/rangement/76531-sac-de-rangement-impermeable-transparent.html", "https://www.zarahome.com/tn/vetements-chaussures-sacs-trousses-de-toilette-n1395", "https://www.mytek.tn/mode-beaute-sante/sacs-bagages/trousse-de-toilette.html"]),
}

def f2(x): return "—" if x is None else f"{x:.2f}".replace(".", ",")

def pack_table():
    rows = []
    for p in P:
        e = econ.compute(p["refs"], p["price"])
        price = p["price"]
        known = [r for r in p["refs"] if D[r]["min"] is not None]
        smin = sum(D[r]["min"] for r in known)
        savg = sum((D[r]["avg"] if D[r]["avg"] is not None else D[r]["min"]) for r in known)
        n, k = len(p["refs"]), len(known)
        complet = k == n
        # drapeaux coût rendu estimé > prix public minimum
        flags = [r for r in known if ESTIM[r][0] * 1.45 > D[r]["min"]]
        if p["status"] == "BLOQUÉ":
            decision = "BLOQUÉ maintenu"
        elif complet and price > savg:
            decision = "PRIX TROP ÉLEVÉ : supérieur à la somme des articles trouvés à l'unité ; baisser le prix ou recomposer"
        elif k == 0:
            decision = "DONNÉES INSUFFISANTES : aucune référence comparable trouvée ; ne rien acheter"
        elif k * 2 <= n:
            decision = "À L'ÉTUDE : comparables trop partiels (≤ 50 % des articles) ; économie non démontrable"
        elif price > savg:
            decision = "PRIX À JUSTIFIER : déjà au-dessus de la moyenne des articles trouvés ; seule la valeur des articles manquants peut le justifier"
        elif price > smin:
            decision = "À L'ÉTUDE : économie possible seulement face aux offres moyennes, pas face aux offres d'entrée de gamme"
        else:
            decision = "À L'ÉTUDE : économie plausible (prix inférieur à la somme minimale des articles trouvés)"
        rows.append(dict(
            numero=p["num"], slug=p["slug"], nom=p["fr"], composition=p["refs"], prix_vente=price, statut_contenu=p["status"],
            references_comparables=f"{k}/{n}", somme_prix_publics_min=round(smin, 2), somme_prix_publics_moyen=round(savg, 2), complet=complet,
            economie_vs_min=(round(smin - price, 2) if complet else None), economie_vs_moyen=(round(savg - price, 2) if complet else None),
            borne_basse_reference_partielle_min=round(smin, 2), prix_deja_superieur_aux_articles_trouves=bool(not complet and price > savg),
            articles_cout_rendu_estime_superieur_au_prix_public_min=flags,
            marge_estimee_millimes=e["marge"], decision=decision))
    return rows

def main():
    assert list(D) == list(REFS), "les 20 références doivent toutes figurer"
    out = dict(date_consultation=DATE, sources="extraits de recherche (Spacenet, Mytek, Tunisianet, Primini, Zara Home TN) ; pages non ouvertes une à une",
               regles=["prix publics TTC, pas de prix de gros", "aucun fournisseur contacté", "prix barrés ignorés", "estimation ≠ donnée vérifiée"],
               references=[], packs=pack_table())
    for r, d in D.items():
        out["references"].append(dict(ref=r, designation=REFS[r]["fr"], statut=d["statut"], confiance=d["conf"], prix_public_min_tnd=d["min"], prix_public_moyen_tnd=d["avg"],
                                      calcul_extrapole=bool(d.get("calc")), offres=d["offres"], caracteristiques_comparees=d["comp"], liens=d["liens"], date_consultation=DATE,
                                      estimation_precedente_concurrent_tnd=ESTIM[r][1], cout_depart_estime_non_verifie_tnd=ESTIM[r][0]))
    with open(os.path.join(ROOT, "etude-publique.json"), "w", encoding="utf-8") as f: json.dump(out, f, ensure_ascii=False, indent=2); f.write("\n")

    n = {s: sum(1 for d in D.values() if d["statut"] == s) for s in (V, PA, IN)}
    L = [f"# Étude publique des prix de détail tunisiens — 20 références (consultée le {DATE})\n",
         "> Prix **publics de détail TTC** relevés dans les extraits de recherche de Spacenet, Mytek, Tunisianet, Primini et Zara Home Tunisie. **Ce ne sont pas des prix de gros ni d'achat**, aucun fournisseur n'a été contacté, rien n'a été acheté. Les pages n'ont pas été ouvertes une à une : confiance **moyenne au mieux**. Les prix barrés (« au lieu de ») sont ignorés. Les valeurs marquées *(calcul)* sont mes extrapolations, pas des offres.\n",
         f"**Bilan : {n[V]} références vérifiées publiquement, {n[PA]} partiellement, {n[IN]} introuvables.** Données structurées : `etude-publique.json`.\n",
         "## Les 20 références", "| Réf. | Désignation | Min public (DT) | Moyenne (DT) | Statut | Confiance | Caractéristiques comparées | Sources | Consulté |", "|---|---|---|---|---|---|---|---|---|"]
    for r, d in D.items():
        links = "<br>".join(f"[{i+1}]({u})" for i, u in enumerate(d["liens"]))
        calc = " *(calcul)*" if d.get("calc") else ""
        L.append(f"| {r} | {REFS[r]['fr']} | {f2(d['min'])}{calc} | {f2(d['avg'])}{calc} | **{d['statut']}** | {d['conf']} | {d['comp']} Offres : {d['offres']} | {links} | {DATE} |")
    L += ["\n## Références sans résultat fiable",
          "**Introuvables** : " + ", ".join(f"{r} {REFS[r]['fr']}" for r, d in D.items() if d["statut"] == IN) + ".",
          "**À éviter dans les calculs** : R04 (seule offre = marque premium à 79 DT).",
          "\n## Écarts avec les estimations précédentes (« concurrent estimé »)",
          "| Réf. | Estimation précédente | Min public trouvé | Lecture |", "|---|---|---|---|"]
    for r, d in D.items():
        if d["min"] is None: continue
        est = ESTIM[r][1]
        lect = "estimation trop haute" if d["min"] < est * 0.6 else ("estimation trop basse" if d["min"] > est * 1.4 else "ordre de grandeur cohérent")
        L.append(f"| {r} | {est:.0f} | {f2(d['min'])} | {lect} |")
    rows = out["packs"]
    L += ["\n## Les 12 packs : composition, prix, économie recalculée, marge, décision",
          "Économie client = somme des prix publics des articles − prix du pack. **Calculable seulement si tous les articles ont un prix public comparable** (c'est le cas d'un seul pack). Sinon, la somme des articles trouvés n'est qu'un plancher de la valeur de référence. **Aucune économie n'est annoncée au client à ce stade** (le site n'en affiche aucune).\n",
          "| # | Pack | Composition | Prix de vente | Articles comparables | Somme min / moyenne des articles trouvés (DT) | Économie client recalculée | Marge estimée (DT, hypothèses) | Décision commerciale |", "|---|---|---|---|---|---|---|---|---|"]
    for r in rows:
        eco = (f"vs min : {f2(r['economie_vs_min'])} ; vs moyenne : {f2(r['economie_vs_moyen'])}" if r["complet"] else "non démontrable")
        comp = " + ".join(REFS[x]["fr"].split(" (")[0] for x in r["composition"])
        L.append(f"| {r['numero']} | {r['nom']} | {comp} | {f2(r['prix_vente'])} DT | {r['references_comparables']} | {('—' if r['references_comparables'].startswith('0/') else f2(r['somme_prix_publics_min']) + ' / ' + f2(r['somme_prix_publics_moyen']))} | {eco} | {f2(r['marge_estimee_millimes']/1000)} | {r['decision']} |")
    L += ["\n## Points d'alerte",
          "- **Rentrée Étudiant** : les 4 articles ont un prix public ; le pack à 59,90 DT est **plus cher que leur somme** (min 32,20 / moyenne 39,05) : économie négative.",
          "- **Auto Connecté** : les 3 articles trouvés totalisent en moyenne 67,33 DT (min 37,00) pour un pack à 69,90 DT : seule la valeur de l'organisateur de coffre (introuvable) peut le justifier.",
          "- **Coût rendu estimé supérieur au prix public minimum** (le coût d'achat n'est PAS vérifié) : R10 (5,80 > 2,50), R11 (6,53 > 5,50), R19 (3,63 > 0,90). Pour ces articles, un achat en gros ne peut pas battre les offres d'entrée de gamme locales ; l'avantage éventuel viendrait de la qualité ou du prix de pack.",
          "- La **marge** reste calculée avec les hypothèses de coûts non vérifiées ; l'étude publique ne donne aucun coût d'achat.",
          "\n## Limites", "- Extraits de recherche, pas de pages ouvertes ; promotions et stocks fluctuants ; certains comparateurs affichent des dates incohérentes (Primini) ; relevés d'octobre à décembre 2026.", "- 3 sources seulement pour la plupart des articles : pas de relevé exhaustif du marché.", "- À compléter avant tout achat : 3 relevés datés par référence, ouverts page par page."]
    with open(os.path.join(ROOT, "ETUDE-PUBLIQUE-PRIX.md"), "w", encoding="utf-8") as f: f.write("\n".join(L) + "\n")
    print("etude ok", n)

if __name__ == "__main__": main()
