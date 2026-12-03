# Matériel IUT — GitHub Pages et Supabase

## Journal des emprunts

Le journal affiche une ligne par matériel emprunté. La ligne conserve l'état courant (Pris/Rangé), la photo, le matériel, la salle, l'emprunteur et la date d'emprunt ; au retour, elle est complétée avec le rangeur et la date de rangement. Les emprunts non rangés depuis plus de 24 heures sont orange. Les professeurs et administrateurs voient en rouge les lignes liées à un signalement ; les autres rôles voient la ligne normalement.

## Outils administrateur

Dans l'onglet Administrateur, deux opérations sont disponibles et confirmées avant exécution : effacer tout le journal, ou supprimer les comptes invités et étudiants en attente. La suppression des comptes temporaires invalide leur profil et anonymise leurs références historiques. Les étudiants vérifiés, professeurs et administrateurs ne sont pas supprimés. L'effacement du journal ne modifie pas les emprunts en cours.

## Migration requise

Dans Supabase SQL Editor, exécutez `supabase-log-admin.sql`. Elle consolide les anciens événements de rangement dans la ligne de prise correspondante, ajoute les champs de rangement, et crée les fonctions réservées à l'administrateur. Elle ne supprime pas les emprunts ni les photos. À noter : l'action « Supprimer tous les journaux » efface explicitement les lignes de journal.
