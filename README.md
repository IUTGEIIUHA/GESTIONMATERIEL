# Matériel IUT — GitHub Pages + Supabase

Application statique en français, avec Supabase Auth, Postgres et Storage. Aucun secret serveur n'est placé dans le dépôt. Le navigateur doit uniquement recevoir l'URL du projet et la clé publishable/anon : l'autorisation réelle repose sur les politiques RLS et les RPC du fichier SQL.

## Mise en service

1. Créez un projet Supabase et gardez privées les clés `secret` / `service_role`.
2. Dans **Project Settings → API**, copiez l'URL du projet et la clé **publishable** (ou l'ancienne clé anon) dans `supabase-config.js`.
3. Dans Supabase **SQL Editor**, exécutez tout le fichier `supabase-schema.sql`. Cela crée les tables, les règles RLS, les fonctions sécurisées et le bucket privé des photos.
4. Dans Supabase **Authentication → Providers**, activez **Anonymous Sign-Ins** pour le profil invité. Configurez l'URL GitHub Pages publiée dans **Authentication → URL Configuration** (Site URL et Redirect URLs).
5. Dans GitHub, activez Pages depuis `main` et `/ (root)` si ce n'est pas déjà fait. Attendez la publication.
6. Créez un compte étudiant via le site, confirmez l'e-mail si demandé, puis récupérez son UUID dans Supabase **Authentication → Users**. Dans SQL Editor, exécutez la dernière instruction commentée du schéma en remplaçant `UUID_DU_COMPTE` : ce sera le premier administrateur.
7. Rechargez le site. L'administrateur peut nommer des professeurs, régler les accès, ajouter les identifiants autorisés et activer l'approbation ou la maintenance.

La clé publishable/anon est faite pour être publique et peut être incluse dans le dépôt. Les permissions sensibles ne doivent jamais dépendre du JavaScript du navigateur. Les opérations de gestion passent par des fonctions SQL qui vérifient le rôle côté serveur ; les tables utilisent Row Level Security.

## Profils et limites

- **Invité** : connexion anonyme Supabase avec nom d'affichage ; peut déclarer et ranger du matériel, sauf si les invités sont bloqués.
- **Étudiant** : compte e-mail/mot de passe ; voit les journaux du jour associés à son compte ; compte en attente si l'approbation est requise.
- **Professeur** : consultation des journaux, recherche, salles, approbation et signalements.
- **Administrateur** : toutes les actions de gestion, rôles, blocage, identifiants autorisés et maintenance.

Les comptes étudiants doivent avoir une adresse e-mail. Pour une authentification réellement liée aux comptes IUT, configurez l'authentification SSO/OIDC de l'établissement dans Supabase ou vérifiez les identifiants avec un système serveur de l'IUT. La liste d'identifiants autorisés est une vérification d'appartenance déclarative et ne prouve pas à elle seule l'identité de son titulaire.

## Données et vie privée

Les opérations et les profils sont conservés dans le projet Supabase et partagés entre les visiteurs. Les photos sont optionnelles et enregistrées dans un bucket privé, avec une limite de 2 Mo et des types d'image autorisés. N'entrez pas de renseignements qui ne sont pas nécessaires au suivi du matériel. Avant un usage réel, l'établissement doit valider les règles de conservation, l'information des utilisateurs, les droits d'accès et les obligations applicables aux données personnelles.

Les utilisateurs anonymes ne sont pas associés à une identité vérifiée. Le mode maintenance bloque l'interface mais les fonctions de base de données sont encore réservées aux comptes actifs ; une page statique ne peut pas rendre le site inaccessible au niveau réseau.
