# Matériel IUT — GitHub Pages + Supabase

Application statique en français, avec Supabase Auth, Postgres et Storage. La clé publishable/anon est prévue pour le navigateur ; ne publiez jamais de clé `secret` ou `service_role`.

## Déjà configuré ? Appliquer le changement d'identifiant e-mail

Si le schéma SQL a déjà été exécuté, ouvrez Supabase **SQL Editor**, collez le contenu du fichier `supabase-email-identity.sql` et cliquez **Run**. Cette migration met à jour la création des profils : pour les nouveaux comptes étudiants, l'e-mail est à la fois le nom affiché et l'identifiant autorisé. Elle n'efface pas les données existantes.

Pour autoriser une inscription, connectez-vous comme administrateur sur le site et ajoutez l'adresse e-mail exacte dans **Outils de gestion → Accès & protections → Adresse e-mail autorisée**. Si la liste est vide, toute adresse peut s'inscrire ; dès qu'elle contient une entrée, les inscriptions sont limitées aux adresses listées. Les comptes déjà créés ne sont pas affectés.

## Installation initiale

1. Dans `supabase-config.js`, renseignez l'URL du projet et la clé publishable (ou anon). Ne mettez jamais une clé secrète dans le dépôt.
2. Exécutez `supabase-schema.sql` dans le SQL Editor Supabase.
3. Activez **Anonymous Sign-Ins** dans **Authentication → Sign In / Providers** si les invités doivent accéder au site.
4. Dans **Authentication → URL Configuration**, mettez comme **Site URL** et **Redirect URL** : `https://iutgeiiuha.github.io/GESTIONMATERIEL/`.
5. Dans GitHub, activez Pages depuis `main` et `/ (root)` si nécessaire.
6. Créez un compte sur le site avec l'adresse e-mail utilisée comme identifiant et nom affiché. Vérifiez l'e-mail si demandé.
7. Dans Supabase **Authentication → Users**, copiez l'UUID du compte. Dans SQL Editor exécutez, en remplaçant l'UUID :

```sql
update public.profiles set role='admin', approved=true where id='UUID_DU_COMPTE';
```

8. Reconnectez-vous. L'administrateur peut ajouter les adresses autorisées, nommer les professeurs et régler les protections.

## Fonctionnement / vie privée

- Les invités utilisent une session Supabase anonyme et choisissent un nom affiché.
- Les étudiants se connectent avec e-mail et mot de passe ; l'adresse e-mail sert aussi de nom affiché et d'identifiant autorisé.
- Les emprunts, salles, journaux et profils sont partagés via Supabase. Les photos facultatives sont stockées dans un bucket privé.
- Les rôles et actions sensibles sont protégés par RLS et fonctions SQL. La vérification d'une adresse dans une liste autorisée ne prouve pas à elle seule que la personne en est propriétaire : utilisez la confirmation e-mail ou le SSO IUT pour vérifier l'identité.
- Avant un usage réel, l'établissement doit valider les règles de conservation et d'information des utilisateurs.
