# -*- coding: utf-8 -*-
"""Génère catalogue/REFERENCES-A-VERIFIER.md : grille de vérification des 20 références (statut NON VÉRIFIÉ) +
observations publiques de prix de détail (indicatives, non vérifiées auprès des vendeurs). AUCUN fournisseur n'a été contacté."""
import os
from data_refs import REFS, ESTIM

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))

# Observations publiques (recherche web du 13/12/2026, comparateurs et boutiques en ligne tunisiens) — INDICATIVES
OBS = {
 "R02": ("Set de 3 boîtes plastique Sofpince : 12,5 DT (Spacenet) ; set Tefal MasterSeal de 5 : ~99 DT ; verre Bormioli 0,75 L : 22,99 DT. Très forte dispersion selon la marque ; l'estimation de 25 DT reste plausible pour une entrée de gamme.",
         ["https://spacenet.tn/boite-de-conservation/73622-set-de-3-boites-de-conservation-sofpince-noir.html", "https://primini.tn/liste-produit/boites-hermetiques-alimentaires"]),
 "R10": ("Supports de téléphone : de **2,5 DT** (ventouse/magnétique, Tunisianet) à 4,5 DT (Kaku), 9,9–13,9 DT (Spacenet) et jusqu'à 25 DT. L'estimation « concurrent » de **20 DT est très probablement trop haute** : un pack qui l'inclut paraît plus avantageux qu'il ne l'est.",
         ["https://www.tunisianet.com.tn/519-divers-pour-telephones", "https://spacenet.tn/support-voiture-tunisie/81760-support-telephone-pour-voiture-rt-669-noir.html"]),
 "R13": ("Aucun prix tunisien trouvé pour un organisateur de coffre pliable (ni sur les comparateurs tunisiens consultés). Estimation de 40 DT **non confirmée**.", []),
}

GEN = ["Fournisseur identifié (nom, pays, statut vérifié) et son contact commercial", "Prix de départ réel (devis écrit, incoterm) et MOQ",
       "Échantillon reçu et testé : composition, matière, couleur, dimensions, poids, accessoires inclus/non inclus", "Notice fabricant (langue, consignes d'usage et de sécurité)",
       "Garantie (uniquement si confirmée par écrit)", "Disponibilité : stock du fournisseur, délai de production et d'expédition", "Coût rendu réel : fret, douane, dédouanement",
       "Photos réelles libres de droits (ou prises par Easy2Buy)", "Prix de détail réel en Tunisie (3 relevés datés)"]

def main():
    L = ["# Vérification des 20 références — grille\n",
         "> **0 référence sur 20 est vérifiée.** Fournisseurs, prix de départ, MOQ, composition, caractéristiques et disponibilité exigent des devis et des échantillons, donc un contact fournisseur et un achat d'échantillons : **non autorisés à ce stade**. Cette grille prépare le travail et ne contient aucune donnée inventée.\n",
         "## À vérifier pour chaque référence", *[f"- {g}" for g in GEN],
         "\n## Grille", "| Réf. | Article | Départ estimé (DT) | Concurrent estimé (DT) | Pièces à fournir en plus | Statut |", "|---|---|---|---|---|---|"]
    for r, d in REFS.items():
        extra = []
        if d["electric"]: extra.append("certificats CE/RoHS vérifiables, rapport d'essai, puissance réelle")
        if d["food"]: extra.append("certificat de contact alimentaire, absence d'odeur")
        if r == "R04": extra.append("fiche de sécurité des lames")
        if r in ("R14", "R05"): extra.append("charge/étirement maximal")
        if r in ("R09", "R20", "R13"): extra.append("charge maximale annoncée et testée")
        L.append(f"| {r} | {d['fr']} | {ESTIM[r][0]:.2f} | {ESTIM[r][1]:.0f} | {'; '.join(extra) or '—'} | NON VÉRIFIÉ |")
    L += ["\n## Observations publiques de prix de détail (indicatives, 3 références sur 20)",
          "Recherche web du 13/12/2026 sur des comparateurs et boutiques en ligne tunisiens. **Non vérifié auprès des vendeurs** ; des dates de relevé incohérentes ont été vues sur un comparateur."]
    for r, (txt, urls) in OBS.items():
        L.append(f"\n**{r} — {REFS[r]['fr']}** : {txt}" + ("".join(f"\n- {u}" for u in urls)))
    L += ["\n## Étude publique complète (GO-8, 14/12/2026)", "Les 20 références ont ensuite fait l'objet d'une recherche publique : voir **`ETUDE-PUBLIQUE-PRIX.md`** (4 vérifiées publiquement, 9 partiellement, 7 introuvables) et `etude-publique.json`. Le statut « NON VÉRIFIÉ » de la grille ci-dessus concerne les **fournisseurs, prix d'achat, MOQ, échantillons et notices**, qui restent non vérifiés.",
          "\n## Conséquence", "Les prix concurrents du modèle sont des estimations : au moins une (support téléphone) semble largement surestimée. Les packs qui en dépendent (Auto Connecté, Auto Propre & Rangé) doivent être **requalifiés** avec 3 relevés de prix réels par référence avant toute décision. Ce contrôle public peut être étendu aux 17 autres références sans contacter personne."]
    with open(os.path.join(ROOT, "REFERENCES-A-VERIFIER.md"), "w", encoding="utf-8") as f: f.write("\n".join(L) + "\n")
    print("references ok")

if __name__ == "__main__": main()
