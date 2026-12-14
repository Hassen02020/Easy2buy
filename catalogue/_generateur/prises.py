# -*- coding: utf-8 -*-
"""Génère catalogue/PRISES-DE-VUE.md : plan de photographie et de tournage RÉELS, à exécuter seulement après validation des produits.
Rien n'est tourné ni acheté. Les articles à photographier sont ceux de la composition (composition.json)."""
import os
from data_packs import P
from data_refs import REFS

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))

def main():
    L = ["# Plan de prises de vue et de tournage réels\n",
         "> **À exécuter seulement après validation des produits** (échantillons reçus, conformes, composition figée). Rien n'a été tourné, acheté ni publié. Les images actuelles sont des illustrations.\n",
         "## Prérequis (bloquants)",
         "- Échantillons reçus pour **chaque** article du pack, composition figée, notices lues, conformité vérifiée (CE/RoHS, contact alimentaire).",
         "- Le pack photographié = exactement ce que le client recevra (mêmes articles, mêmes couleurs, mêmes quantités, mêmes accessoires, rien en plus).",
         "- Droit à l'image : aucune personne identifiable sans accord écrit ; aucune marque tierce visible si non vendue ; musique **libre de droits avec licence conservée**.",
         "- Aucune retouche qui modifie le produit (couleur, taille, accessoires) ; aucun avant/après truqué ; aucune promesse chiffrée.",
         "\n## Matériel de base (à adapter)", "Fond blanc ou gris clair uni, deux sources de lumière douce, trépied, smartphone récent ou appareil photo, réflecteur ; pour les vidéos : 9:16, 1080×1920, stabilisation.",
         "\n## Nommage des fichiers", "`NN-slug_<type>_<numero>.jpg` (photos) · `NN-slug_video-principale_v1.mp4` · `NN-slug_video-explicative_v1.mp4`. Le texte alternatif FR/AR est ajouté dans `images/manifest.json`.\n",
         "## Par pack"]
    for p in P:
        n = len(p["refs"])
        L += [f"\n### {p['num']}. {p['fr']} — état : {p['status']}" + (" (ne rien tourner tant que le pack est bloqué)" if p["status"] == "BLOQUÉ" else ""),
              "**Photos**",
              f"1. Packshot du pack complet, fond propre, les {n} articles.",
              f"2. Composition à plat : les {n} articles, chacun identifiable : " + ", ".join(REFS[r]["fr"] for r in p["refs"]) + ".",
              *[f"{3+i}. Photo individuelle : {REFS[r]['fr']} (face + détail matière/fermeture ; mètre-ruban visible pour les dimensions)." for i, r in enumerate(p["refs"])],
              f"{3+n}. Lifestyle : " + " ; ".join(p["sit_fr"]) + ".",
              f"{4+n}. Détails : dimensions, matière, finitions, étiquettes de précaution.",
              f"{5+n}. Guide : 3 étapes d'usage en gestes simples.",
              "**Vidéos (à tourner avec les vrais articles)**",
              "- Principale 20–30 s, 9:16 : problème → contenu → bénéfices → prix et avance de 20 % (suivre `video-storyboard.md`).",
              f"- Explicative 30–60 s : un plan par article ({n}), précautions, résultat attendu **sans promesse chiffrée**.",
              "- Version courte publicitaire 8 s.",
              "**Contrôles avant validation** : composition visible = composition vendue ; aucun accessoire hors pack ; couleurs fidèles ; texte alternatif FR/AR ; marque/droits OK."]
    L += ["\n## Budget", "Non chiffré : dépend du matériel disponible et d'un éventuel prestataire. **Aucune dépense engagée** ; un devis et ton accord sont nécessaires avant toute commande de matériel ou de prestation."]
    with open(os.path.join(ROOT, "PRISES-DE-VUE.md"), "w", encoding="utf-8") as f: f.write("\n".join(L) + "\n")
    print("prises ok")

if __name__ == "__main__": main()
