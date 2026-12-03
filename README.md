# Matériel IUT — GitHub Pages et Supabase

Application web statique de suivi du matériel, publiée par GitHub Pages et reliée à Supabase Auth, Postgres et Storage. La page de connexion utilise les couleurs cyan et bleu de l'Université de Haute-Alsace ainsi que le logo fourni.

## Mise en service

- Configurez `supabase-config.js` avec l'URL de votre projet et sa clé publishable/anon seulement. Ne publiez jamais une clé `service_role` ou `secret`.
- Exécutez `supabase-schema.sql` dans le SQL Editor Supabase si le schéma n'a pas déjà été créé.
- Exécutez `supabase-fixes.sql` dans le SQL Editor pour les permissions RLS/client et le déclencheur du profil invité. La migration est idempotente et ne supprime pas de données.
- Activez **Anonymous Sign-Ins** dans **Authentication → Sign In / Providers** pour les sessions invitées.
- Dans **Authentication → Sign In / Providers → Email**, désactivez **Confirm email** pour créer les comptes sans envoyer de message de confirmation. Les adresses e-mail ne sont alors pas vérifiées.
- Dans **Authentication → URL Configuration**, ajoutez `https://iutgeiiuha.github.io/GESTIONMATERIEL/` aux URL autorisées.
- Activez GitHub Pages sur la branche `main`, dossier `/ (root)`.

## Premier administrateur

Créez votre compte dans le site, ouvrez Supabase **Authentication → Users** et récupérez son UUID. Dans le SQL Editor, exécutez en remplaçant l'UUID :

```sql
update public.profiles set role='admin', approved=true where id='UUID_DU_COMPTE';
```

La création de comptes étudiants est limitée aux e-mails de la table `allowed_identifiers` dès qu'au moins une adresse y est inscrite. La liste vide laisse l'inscription ouverte. Un administrateur gère cette liste depuis l'interface.

## Accès et données

L'accueil propose les modes Invité, Créer un compte et Se connecter. L'invité choisit un nom et entre dans une session anonyme Supabase. Pour les comptes étudiants, l'e-mail est également le nom affiché. Les emprunts, salles et journaux sont partagés dans Supabase ; les images sont stockées dans un bucket privé.

Les rôles et actions sensibles sont protégés par Row Level Security et des fonctions SQL. La clé du navigateur est publique par conception ; la sécurité dépend des règles RLS. Désactiver la confirmation par e-mail ne vérifie pas l'identité ni la propriété d'une adresse. Pour un usage institutionnel réel, configurez le SSO de l'établissement ou une validation adaptée et faites vérifier les paramètres de sécurité par un responsable technique.
