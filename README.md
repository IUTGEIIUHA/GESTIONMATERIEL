# Matériel IUT — GitHub Pages + Supabase

## Interface et accès

L'accueil présente une interface claire au centre de la page, avec trois choix : **Invité** (sélectionné par défaut), **Créer un compte** et **Se connecter**. Les comptes étudiants utilisent l'adresse e-mail comme nom affiché. Les actions de connexion/déconnexion sont traitées depuis toute la page, y compris le bouton du bandeau.

## Désactiver la confirmation par e-mail

Pour ne pas envoyer de mail à chaque inscription : Supabase → **Authentication → Sign In / Providers → Email** puis désactivez **Confirm email** (le libellé peut apparaître comme **Enable email confirmations**). Enregistrez les réglages. La création de compte doit alors ouvrir directement une session. Cette option signifie que l'adresse saisie n'est pas vérifiée comme appartenant à l'utilisateur ; n'activez pas une liste d'e-mails autorisés si vous avez besoin de vérifier leur propriétaire.

## Corriger l'accès SQL et le profil invité

Dans Supabase **SQL Editor**, exécutez le fichier `supabase-fixes.sql`. Il ajoute les droits de base nécessaires au navigateur, tout en laissant la sécurité des lignes aux règles RLS, et corrige le trigger de création de profil pour reconnaître le marqueur `auth.users.is_anonymous` avant d'exiger une adresse e-mail. Cela ne supprime pas les données.

## Déploiement

Le site est statique : GitHub Pages → dépôt → **Settings → Pages**, branche `main`, dossier `/ (root)`. Configurez `supabase-config.js` avec l'URL Supabase et une clé publishable/anon uniquement. Ne publiez jamais `service_role` ou une clé `secret`.

Dans Supabase, activez **Anonymous Sign-Ins** dans **Authentication → Sign In / Providers** et ajoutez `https://iutgeiiuha.github.io/GESTIONMATERIEL/` à **Authentication → URL Configuration → Redirect URLs**.

Pour le premier administrateur, créez un compte, puis après confirmation/désactivation de celle-ci copiez son UUID dans **Authentication → Users** et exécutez :

```sql
update public.profiles set role='admin', approved=true where id='UUID_DU_COMPTE';
```

Les comptes étudiants doivent avoir leur adresse ajoutée par un administrateur dans les outils du site si la liste des identifiants autorisés est utilisée. Une liste vide laisse les inscriptions ouvertes.

## Sécurité et limites

Les autorisations sensibles sont vérifiées dans les fonctions SQL et via RLS. Les clés secrètes ne doivent jamais être exposées dans le navigateur. Les comptes anonymes ne prouvent pas l'identité de la personne. Désactiver la confirmation par e-mail économise les envois mais ne vérifie pas les adresses. L'établissement doit valider les règles de conservation et de protection des données avant un usage réel.
