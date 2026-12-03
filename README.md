# Matériel IUT — dépôt GitHub Pages relié à Supabase

## Informations sur le service

Le site est hébergé par GitHub Pages et les données applicatives sont hébergées par Supabase. Il s’agit d’un projet expérimental fourni à des fins de test, en l’état et sans garantie de disponibilité, d’exactitude ou d’adéquation à un usage particulier. Les utilisateurs sont responsables de leur utilisation du service et des informations saisies. Ne saisissez pas de données sensibles ou inutiles.

## Interface et accès

Après connexion, les onglets visibles dépendent du rôle : **Ajout Matériel** et **Matériel Pris** pour les comptes actifs, **Log** pour les étudiants et le personnel, **Protection** pour les professeurs et administrateurs, et **Administrateur** pour les administrateurs.

Les nouveaux comptes étudiants sont créés au statut **Étudiant en attente**. Un professeur ou un administrateur peut vérifier et activer le compte depuis **Protection → Comptes en attente**. Seuls les administrateurs peuvent activer la maintenance ; les professeurs ne voient pas ce réglage et ne peuvent pas le modifier côté serveur.

## Configuration

Le projet utilise Supabase Auth, Postgres et Storage. La clé publishable/anon est destinée au navigateur ; ne publiez jamais de clé `service_role` ou `secret`. Les règles RLS et fonctions SQL doivent être appliquées dans Supabase. Consultez `supabase-verification.sql` pour la migration des statuts d’inscription et des droits de vérification. La confirmation e-mail peut être désactivée dans les paramètres Supabase, mais cela ne vérifie alors pas l’adresse saisie.
