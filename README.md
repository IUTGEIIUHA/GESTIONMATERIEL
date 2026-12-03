# Matériel IUT — GitHub Pages et Supabase

## Navigation du site

Après connexion, les onglets visibles dépendent du rôle : **Ajout Matériel** et **Matériel Pris** sont ouverts à tous les comptes actifs ; **Log** est réservé aux étudiants et à l’équipe ; **Protection** aux professeurs et administrateurs ; **Administrateur** à l’administrateur.

L’onglet Ajout Matériel affiche un grand bouton pour ouvrir l’appareil photo ou sélectionner une image. Après aperçu, le bouton d’ajout enregistre le matériel ; la salle et le nom de l’équipement sont facultatifs.

Dans Log, professeurs et administrateurs peuvent signaler une ligne. Une fenêtre dédiée demande la raison et récapitule l’action, le matériel, la salle, la personne concernée et l’heure de l’action. Les signalements sont visibles dans une fenêtre séparée ; le compteur de l’onglet Log indique combien sont enregistrés. Le détail inclut le professeur auteur et la date du signalement.

## Migration Supabase pour cette mise à jour

Exécutez `supabase-navigation.sql` une fois dans Supabase **SQL Editor**. Elle ajoute les champs d’information des signalements et permet aux professeurs d’utiliser les réglages de protection, sans supprimer les données existantes.

La configuration générale, les règles RLS, les comptes et les migrations précédentes sont décrites dans les sections plus bas de ce document. Le compte Supabase du premier administrateur doit être configuré comme indiqué dans la procédure d’installation.
