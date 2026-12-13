# Avance de 20 % et solde à la livraison

**Statut : développé et testé en local, DÉSACTIVÉ par défaut. Aucune activation en production.**

## Règle commerciale
- Avance = **20 %** du sous-total produits **après remises, hors frais de livraison**.
- Solde produits = sous-total produits − avance.
- **Montant à encaisser à la livraison = solde produits + frais de livraison.**
- Exemples : 19,90 → 3,98 / 15,92 ; 39,90 → 7,98 / 31,92 ; 59,90 → 11,98 / 47,92 ; 79,90 → 15,98 / 63,92 ; 99 → 19,80 / 79,20 (DT).
- Montants **exacts en millimes (entiers)**, aucun flottant (`src/lib/money.ts`). Arrondi au millime le plus proche (0,5 vers le haut) ; pour tout prix au centime, aucun arrondi n'intervient.

## Garde-fous
- Le modèle n'est actif que si `ADVANCE_MODEL_ENABLED=1` **et** qu'au moins un prestataire réellement intégré est activé par `PAYMENT_PROVIDERS_ENABLED`.
- **Aucun prestataire réel n'est intégré** : tous (Konnect, Flouci, D17/e-Dinar, IZI, Wafacash, Enda Tao, ClicToPay, GpgCheckout, Paymee) sont « absent ». Les activer par variable n'a aucun effet.
- Le **simulateur** de test n'est **jamais** disponible en production (vérifié) et exige un secret de 16 caractères minimum.
- Sans ces variables, l'application se comporte exactement comme avant (paiement à la livraison).

## Parcours
1. Le client choisit ses packs ; le serveur calcule sous-total, avance et livraison.
2. Il choisit un moyen de paiement disponible pour l'avance.
3. La commande est créée au statut **AWAITING_ADVANCE** (« en attente d'avance »), stock réservé, échéance de 30 minutes.
4. Le prestataire notifie le serveur (`POST /api/payments/webhook/[provider]`) : signature vérifiée, montant et devise comparés, événement dédoublonné.
5. Seule cette notification confirme la commande (CONFIRMED, paiement PARTIAL_PAID). **Jamais** une redirection du navigateur ni une déclaration du client.
6. Le personnel prépare ; le livreur encaisse **uniquement le montant restant dû**, calculé côté serveur, une seule fois.

## Données (migration `drizzle/0007_advance_payments.sql`, additive, non appliquée en production)
- `payment_transactions` : une ligne par tentative d'avance (`ADVANCE`) ou encaissement du solde (`BALANCE`), statuts `pending, processing, paid, failed, cancelled, partially_refunded, refunded`, montants en millimes, clé d'idempotence unique.
- `payment_events` : journal de chaque notification (valide ou rejetée), unique par (prestataire, identifiant d'événement).
- `refunds` : remboursements total ou partiel, clé d'idempotence unique.
- `orders` : `payment_model`, `advance_required`, `advance_deadline_at`, `needs_payment_review`, `payment_review_reason` ; nouveau statut `AWAITING_ADVANCE`.
- Contraintes en base : montant > 0, devise TND, remboursé ≤ payé, **une seule tentative d'avance en cours par commande**, un seul encaissement du solde par commande.
- Le statut de paiement (transactions) est **indépendant** du statut de livraison (commande).

## Cas gérés
Paiement refusé, échoué, notification en double, notification falsifiée, montant ou devise inattendus, paiement tardif (commande signalée, jamais ignoré, réactivation possible si le stock le permet), double encaissement (enregistré et signalé), expiration (annulation + stock libéré), annulation avec avance payée (**aucune décision automatique** : décision de remboursement humaine), remboursement partiel ou total, encaissement concurrent.

## À faire avant toute activation
Voir le rapport : intégration réelle d'au moins un prestataire (avec preuve), relecture juridique, interface client (affichage de l'avance et choix du moyen), planificateur d'expiration, notifications au client, interface de remboursement.

## Tests
`npm run test:payments:unit` (monnaie, registre, signature), `npm run test:payments:e2e` (service sur base PostgreSQL locale, 33 tests), `npm run test:payments:http` (API et back-office contre `next dev` local, 11 tests). Les fichiers refusent de tourner si la base n'est pas locale.
