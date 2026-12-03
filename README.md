# Comptes et journal : contrôles

Après la publication des améliorations, exécutez `supabase-account-log-controls.sql` dans le SQL Editor Supabase. Cette migration ajoute les colonnes de vérification et les fonctions sécurisées pour vérifier une ligne, supprimer le matériel/log selon le rôle, et supprimer un compte utilisateur par un administrateur.

L’onglet Administrateur permet de filtrer les comptes par rôle/statut, y compris les comptes bloqués. La suppression d’un utilisateur Auth libère son adresse e-mail afin qu’il puisse s’inscrire à nouveau. Le blocage reste réversible et ne supprime pas le compte.

Le journal utilise une seule ligne par emprunt ; la validation affiche l’auteur et l’heure, en vert pour tout le monde. Les lignes signalées sont mises en évidence en rouge seulement pour le personnel et affichent la raison et le nom du signaleur. Un étudiant peut supprimer uniquement les emprunts qu’il a créés ; un administrateur peut supprimer toute ligne.
