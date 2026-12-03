# Correctifs journal, signalements et niveaux d’accès

Exécuter `supabase-access-levels.sql` dans le SQL Editor Supabase après les migrations existantes. Cette migration ajoute le lien `reports.item_id` manquant (qui provoquait l’erreur visible), les métadonnées de vérification, les quatre réglages de blocage et une fonction admin sécurisée pour afficher la dernière connexion.

Les invitations et comptes non vérifiés ont les onglets et accès d’un invité. Bloquer les invités masque l’option Invité et invalide/supprime les sessions de profils invités existants ; les comptes non vérifiés sont distincts et ne sont pas supprimés. Le blocage complet reste réservé aux administrateurs. Les actions de vérification/signaler affichent le nom de l’auteur dans le journal. Le journal admin propose aussi la suppression complète.
