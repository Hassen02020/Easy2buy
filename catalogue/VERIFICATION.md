# Vérification — PR #4, calculs, références, déploiement (13/12/2026)

> Limite : cette vérification a été faite par l'auteur des PR, depuis un checkout propre et avec un recalcul dans un autre langage. Ce n'est **pas** une relecture par une personne ou un agent distinct.

## 1. PR #4 et dépendance à la PR #3
- Pile : #1 `securite/auth-staff-signee` → `main` · #2 `paiement/avance-20` → #1 · #3 `ui/avance-20-client` (brouillon) → #2 · #4 `catalogue/packs-premium` (brouillon) → #3. **Aucune n'est fusionnée.**
- Checkout propre de la PR #4 (SHA `f5e1f89`) : `tsc` OK ; 75 tests unitaires OK ; le générateur reproduit les fichiers à l'identique (hors PDF, non déterministes).
- **Dépendance prouvée** : la PR #4 posée directement sur la PR #2 (sans la PR #3) ne compile pas (`@/components/advance/AdvanceShell`, `@/components/advance/ui`, `@/lib/payments/format` introuvables ; `useLang` modifié par #3). **Ordre de fusion obligatoire : #1 → #2 → #3 → #4.**
- Défaut trouvé et corrigé : des `__pycache__` avaient été commités (retirés, `.gitignore` ajouté).

## 2. Calculs de rentabilité
Détail ligne à ligne des 12 packs et sensibilités : `RENTABILITE-DETAIL.md`. Recalcul indépendant (TypeScript/BigInt, coûts recopiés de l'étude initiale) : `tests/catalogue.rentabilite.test.ts`, concordance à ±1 millime par ligne.
**Constat** : les marges ne résistent pas à un scénario prudent (publicité 15 DT : 7 des 10 packs viables passent sous 10 DT ; cumul prudent (publicité 15 DT, refus 25 %, achat +20 %) : les 12 packs passent sous 10 DT). Le coût publicitaire et le taux de refus sont les deux chiffres à mesurer en premier.

## 3. Références
`REFERENCES-A-VERIFIER.md` : 0/20 vérifiée (devis et échantillons = contact fournisseur, non autorisé). Contrôle public de 3 références : le prix « concurrent » du support téléphone (20 DT estimé) est probablement très surestimé (2,5 à ~25 DT observés) ; aucun prix tunisien trouvé pour l'organisateur de coffre.

## 4. Packs bloqués
`PACKS-BLOQUES.md` : aucune recomposition cohérente avec les 20 références ; cahier des charges de l'article à sourcer. Décision requise.

## 5-6. Relecture arabe et prises de vue
`RELECTURE-ARABE.md` + `relecture-arabe.csv` (395 textes, tous « À RELIRE ») ; `PRISES-DE-VUE.md` (plan conditionné à la validation des produits).

## 7. Déploiement technique (lecture seule, rien modifié)
- Projet Vercel `easy2buy` (équipe nommée « Easy2Book » : **ne pas confondre** avec le produit Easy2Book), lié à `Hassen02020/Easy2buy`. 3 déploiements, tous `production`, issus de `main` ; **aucun aperçu n'a été créé par les branches des PR**.
- Variables (noms seulement, valeurs non lues) : production = `DATABASE_URL`, `CLOUDINARY_UPLOAD_PRESET`, `CLOUDINARY_CLOUD_NAME` ; aperçu = `DATABASE_URL`, `CLOUDINARY_CLOUD_NAME`.
  - **`SESSION_SECRET` absent** : sans lui la connexion du personnel est impossible (volontaire, PR #1).
  - `ADVANCE_MODEL_ENABLED`, `PAYMENT_PROVIDERS_ENABLED`, `PAYMENT_SIMULATION_SECRET`, `CATALOGUE_PREVIEW` absents : avance, prestataires, simulation et aperçu des packs **inactifs** (comportement voulu).
  - Risque à contrôler : la valeur de `DATABASE_URL` en aperçu n'a pas été lue ; elle doit pointer vers une base **distincte** de la production.
- Migrations `0004` à `0007` **non appliquées** en production (additives, documentées). Le code des PR #1 à #3 en dépend : ne pas déployer avant.
- Build : `npm run build` OK. Fichiers du catalogue : traçage restreint (`next.config.mjs`) à `pack.json`, images SVG et guides PDF (127 fichiers au lieu de 319) ; coûts, marges, générateur, sources et tests **hors du déploiement**. Tests en build de production : production sans aperçu → aucun pack visible ; avec aperçu → noindex, aucune donnée de coût dans le HTML.
- Prérequis avant toute mise en ligne (dans l'ordre) : fusion #1→#4 relue ; sauvegarde de la base ; migrations 0004→0007 sur une base d'essai puis sur la production ; `SESSION_SECRET` ; packs restant invisibles tant que non « PRÊT À PUBLIER » ; GO explicite.
