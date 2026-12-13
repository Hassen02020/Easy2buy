# Catalogue Easy2Buy — 12 packs

> **Aucun pack n'est prêt à vendre.** Composition, coûts, stock, photos, notices et politique de retour ne sont pas vérifiés. Rien n'a été acheté, commandé, publié ni déployé. Voir `SYNTHESE.md`.

## Contenu
- `packs/NN-slug/` — un dossier par pack : `fiche-produit-fr.md`, `fiche-produit-ar.md`, `composition.json`, `rentabilite.json`, `specifications.json`, `guide-utilisation-{fr,ar}.pdf`, `video-script-{fr,ar}.md`, `video-storyboard.md`, `seo.md`, `faq.md`, `images/`, `videos/`, `sources/`, `controle-qualite.json` et **`pack.json`** (fichier unique que lit la place de marché : `src/lib/catalogue/load.ts`).
- `index.json`, `SYNTHESE.md` — vue d'ensemble.
- `_generateur/` — scripts qui produisent tout ce qui précède (`npm run catalogue:build`). Les données sources sont `data_refs.py` (20 références) et `data_packs.py` (12 packs) ; le calcul de rentabilité est `econ.py` (millimes entiers, fractions exactes).

## États de contenu
`BROUILLON` · `À VÉRIFIER` · `VALIDÉ` · `PRÊT À PUBLIER` · `BLOQUÉ`. Aujourd'hui : 10 `À VÉRIFIER`, 2 `BLOQUÉ`. En production, **seul un pack `PRÊT À PUBLIER` est visible** (pages, images, PDF) ; l'aperçu interne fonctionne en développement ou avec `CATALOGUE_PREVIEW=1`.

## Règles respectées
- Prix ≤ 99 DT ; marge ≥ 10 DT par commande livrée et payée, toutes charges comprises (publicité, frais de paiement, provisions refus et casse). Hypothèses détaillées dans chaque `rentabilite.json`.
- Avance = 20 % des produits après remises, hors livraison ; reste des produits + livraison au livreur (fonctions d'argent existantes, entiers).
- Valeurs inconnues = `null` et « À renseigner » ; aucune marque, référence, dimension, poids, garantie ou délai inventé.
- Images = **illustrations de travail** signalées sur l'image (FR/AR) ; aucune photo réelle. Pas d'image comparative (aucune donnée vérifiée).
- Vidéos : scripts et storyboards seulement ; aucune vidéo produite ni publiée.
- Retours : conditions « en attente de validation » ; aucune clause inventée.

## Outils (audit)
- **UI UX Pro Max** : absent de l'environnement ; non utilisé. Approche de remplacement : système de design existant (`src/components/advance/ui.tsx`) + skills `design:design-system` et `design:accessibility-review`.
- **Canva** : accessible, mais aucun kit de marque n'est défini ; aucun design créé.
- **Remotion** : non installé (licence à vérifier) ; non utilisé. Il ne remplace pas les prises de vue réelles.
- Polices : pile système, aucune police distante.

## Reste à faire avant toute publication
Devis et échantillons réels ; photos et notices ; conformité CE/RoHS et contact alimentaire ; relecture par un locuteur tunisien ; politique de retour validée ; transporteur (délais/tarifs) ; vidéos tournées ; GO explicite.
