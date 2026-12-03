# Matériel IUT — GitHub Pages et Supabase

## Informations sur le service

Ce site est un projet expérimental fourni à des fins de test. Il est fourni en l’état, sans garantie de disponibilité, d’exactitude ou d’adéquation à un usage particulier. Les utilisateurs sont responsables de leur utilisation du service et des informations saisies. Ne saisissez pas de données sensibles ou qui ne sont pas nécessaires.

Le site web est hébergé par GitHub Pages. Les données applicatives sont hébergées par Supabase. Consultez leurs paramètres et conditions pour connaître les modalités de leurs services. Cette mention ne remplace pas les obligations légales qui pourraient s’appliquer au responsable du déploiement.

## Vérification des comptes

À l’inscription par adresse e-mail, le profil est créé avec le rôle `pending_student` (« Étudiant en attente ») et `approved = false`. Le compte ne peut pas accéder aux fonctions métier avant vérification. Un professeur ou un administrateur peut le vérifier depuis **Protection → Comptes en attente** ; la validation fait passer le profil au rôle `student` (« Étudiant ») et active son accès. Les comptes invités restent exclus des listes de gestion.

La maintenance est réservée exclusivement aux administrateurs. Les professeurs peuvent vérifier les comptes et gérer les autres protections prévues par leurs droits, mais ne peuvent pas activer ou désactiver la maintenance.

## Migration à exécuter

Dans Supabase **SQL Editor**, exécutez le contenu du fichier `supabase-verification.sql`. Cette migration ajoute le rôle d’attente, met à jour le déclencheur d’inscription, les autorisations de vérification et les droits de maintenance sans supprimer les données existantes.

## Configuration

Configurez `supabase-config.js` avec l’URL du projet et une clé publishable/anon seulement. Ne publiez jamais de clé `service_role` ou `secret`. Le schéma et les migrations précédentes sont décrits dans l’historique de ce README. Pour le premier administrateur, utilisez le SQL Editor Supabase pour attribuer `admin` à son profil après création.
