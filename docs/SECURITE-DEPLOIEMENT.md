# Sécurité : prérequis avant toute reprise du déploiement

Cette PR ne déploie rien. Avant de remettre le site en ligne, dans cet ordre :

1. **Sauvegarder** la base de données (Neon).
2. **Appliquer les migrations additives** `drizzle/0004_staff_password.sql` (colonne `staff.password_hash`) et `drizzle/0005_auth_attempts.sql` (table `auth_attempts`). Aucune ne supprime de donnée.
3. **Définir `SESSION_SECRET`** dans Vercel (production et aperçu) : 32 caractères aléatoires minimum, jamais committé ni partagé. Sans lui, la connexion est volontairement impossible.
4. **Définir le mot de passe de chaque membre du personnel actif**, en local, sans l'écrire dans un historique partagé :
   `npx tsx scripts/set-staff-password.ts <email> <mot-de-passe>` (12 caractères minimum).
   Sans cette étape, personne ne peut se connecter (le hash est vide).
5. **Tester** en aperçu : connexion de chaque rôle, accès refusés, suivi de commande avec les 4 derniers chiffres du téléphone.
6. Reprendre le déploiement seulement après validation explicite.

## Changements de comportement à connaître
- Connexion : email + mot de passe (plus d'identifiant numérique seul). 5 échecs par email ou 20 par adresse IP bloquent 15 minutes.
- Suivi client (`/suivi`) : en plus du numéro de commande, le client saisit les 4 derniers chiffres de son téléphone. Même chose pour la facture.
- Un livreur ne peut changer le statut que des commandes qui lui sont assignées, et seulement vers LIVRÉE ou RETOURNÉE.

## Tests
- `npm run test:security:unit` : tests unitaires (jeton, mot de passe, suivi).
- `npm run test:security:http` : tests HTTP contre un serveur de production local sans base de données (voir l'en-tête du fichier `tests/security.http.test.ts`).
- Non couvert faute de base de test : connexion réussie, suivi avec bon/mauvais téléphone, statuts livreur, migrations.
