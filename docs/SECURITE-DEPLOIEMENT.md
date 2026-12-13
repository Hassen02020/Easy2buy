# Sécurité : prérequis avant toute reprise du déploiement

Cette PR ne déploie rien. Avant de remettre le site en ligne, dans cet ordre :

1. **Sauvegarder** la base de données (Neon).
2. **Appliquer les migrations additives, dans l'ordre** : `drizzle/0004_staff_password.sql` (colonne `staff.password_hash`), `drizzle/0005_auth_attempts.sql` (table `auth_attempts`), `drizzle/0006_order_access_token.sql` (colonne `orders.access_token`, jeton aléatoire généré pour chaque commande existante, index unique). Aucune ne supprime de donnée ; toutes sont rejouables sans erreur (vérifié sur une base locale).
3. **Définir `SESSION_SECRET`** dans Vercel (production et aperçu) : 32 caractères aléatoires minimum, jamais committé ni partagé. Sans lui, la connexion est volontairement impossible.
4. **Définir le mot de passe de chaque membre du personnel actif**, en local, sans l'écrire dans un historique partagé :
   `npx tsx scripts/set-staff-password.ts <email> <mot-de-passe>` (12 caractères minimum).
   Sans cette étape, personne ne peut se connecter (le hash est vide).
5. **Tester** en aperçu : connexion de chaque rôle, accès refusés, suivi de commande avec les 4 derniers chiffres du téléphone.
6. Reprendre le déploiement seulement après validation explicite.

## Changements de comportement à connaître
- Connexion : email + mot de passe (plus d'identifiant numérique seul). Plafonds comptés avant la vérification : 5 essais par couple (adresse IP, email) et 20 par adresse IP sur 15 minutes, 100 par email sur une heure. Un blocage depuis une adresse ne verrouille pas le compte pour son propriétaire ailleurs ; verrouiller un compte pour tous exige plus de 100 essais par heure.
- Session : 8 h, invalidée si le compte est désactivé, si son rôle change ou si son mot de passe change (revérifié en base à chaque page d'administration).
- Suivi client : chaque commande reçoit un **lien à jeton aléatoire** (`/suivi?t=…`) affiché à la commande ; lui seul donne le suivi complet et la facture. Le repli « numéro + 4 derniers chiffres du téléphone » ne donne qu'un état de commande (nom masqué, pas de facture), limité à 5 essais par commande et 10 par adresse IP. **Les commandes existantes ont un jeton mais leurs clients ne l'ont pas** : un lien peut être communiqué par le personnel (à prévoir dans l'administration).
- Un livreur ne peut changer le statut que des commandes qui lui sont assignées, et seulement vers LIVRÉE ou RETOURNÉE.

## Tests
- `npm run test:security:unit` : 15 tests unitaires (jeton, mot de passe, jeton d'accès, suivi).
- `npm run test:security:http` : 13 tests HTTP contre un serveur de production local sans base de données.
- `npm run test:security:e2e` : 20 tests de bout en bout contre un serveur de production local et une **base PostgreSQL locale de test** (comptes, commandes, sessions réelles). Le fichier refuse de s'exécuter si `TEST_DATABASE_URL` ne pointe pas vers `localhost`/`127.0.0.1`, et vide les tables de cette base : jamais à lancer contre autre chose qu'une base jetable.
- Non couvert : droits fins des actions `markPacked`, `changeOrderStatus`, `updateCourierRemarks` par rôle, protection du dernier administrateur, envoi de notifications.
