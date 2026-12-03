# Matériel IUT — GitHub Pages et Supabase

## Navigation du site

Après connexion, les onglets visibles dépendent du rôle : **Ajout Matériel** et **Matériel Pris** sont disponibles aux comptes actifs ; **Log** aux étudiants et à l’équipe ; **Protection** aux professeurs et administrateurs ; **Administrateur** à l’administrateur. Les comptes invités sont volontairement masqués dans la liste d’administration.

## Ajout d’équipement et signalements

L’onglet Ajout Matériel propose la photo de l’équipement, puis les champs facultatifs de salle et de nom. Le journal affiche une miniature de la photo associée à chaque entrée quand elle existe. Les professeurs et administrateurs peuvent ouvrir un formulaire de signalement avec la raison et le contexte du matériel, puis consulter les signalements dans une fenêtre dédiée.

## Mise en service

- Configurez `supabase-config.js` avec l’URL du projet et la clé publishable/anon uniquement. Ne publiez jamais de clé `service_role` ou `secret`.
- Exécutez `supabase-schema.sql`, puis les migrations `supabase-fixes.sql` et `supabase-navigation.sql` dans SQL Editor si elles n’ont pas déjà été exécutées.
- Activez **Anonymous Sign-Ins** dans **Authentication → Sign In / Providers** pour les invités. Désactivez **Confirm email** dans les options Email si vous souhaitez éviter les e-mails de confirmation ; les adresses ne seront alors pas vérifiées.
- Dans **Authentication → URL Configuration**, ajoutez `https://iutgeiiuha.github.io/GESTIONMATERIEL/` aux URL autorisées.
- Activez GitHub Pages sur `main`, dossier `/ (root)`.

## Premier administrateur

Créez votre compte, récupérez son UUID dans **Authentication → Users**, puis exécutez dans SQL Editor :

```sql
update public.profiles set role='admin', approved=true where id='UUID_DU_COMPTE';
```

L’adresse e-mail sert également de nom affiché. Une liste d’identifiants autorisés vide laisse les inscriptions ouvertes. Ne désactivez pas la confirmation e-mail si vous devez vérifier la propriété des adresses.

## Confidentialité et gestion des sessions

Le champ invité utilise `autocomplete="username"` pour permettre au navigateur ou au gestionnaire de mots de passe de proposer un identifiant mémorisé. Le remplissage automatique dépend du navigateur et du gestionnaire installé ; un site ne peut pas lire les données du gestionnaire lui-même. Les données applicatives sont stockées dans Supabase. Les permissions s’appuient sur les règles RLS et les fonctions SQL. La clé publishable/anon est publique ; gardez les clés secrètes côté serveur.
