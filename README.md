# Correctif du formulaire de signalement

Le formulaire de signalement est rendu dans une fenêtre située en dehors de `#app`. Un écouteur de soumission attaché à `#app` ne recevait donc pas son événement : le navigateur rechargeait la page sans enregistrer le signalement. `report-submit-fix.js` intercepte maintenant cette soumission au niveau du document, valide la session, relit la ligne du journal puis enregistre le signalement dans Supabase. La page n'est actualisée qu'après confirmation de réussite par la base.

Après publication, exécutez `supabase-report-fix.sql` dans le SQL Editor Supabase. Le message d'erreur éventuel s'affichera dans une notification sur la page.
