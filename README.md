# Matériel IUT — prototype GitHub Pages

Petit site statique en français pour déclarer du matériel pris, suivre les retours et parcourir les journaux. Aucun framework ni compilation n'est nécessaire : `index.html`, `styles.css`, `app.js` et `assets/logo.svg` suffisent.

## Publication sur GitHub Pages

1. Dans le dépôt, ouvrez **Settings → Pages**.
2. Choisissez **Deploy from a branch**, la branche `main` et le dossier `/ (root)`, puis enregistrez.
3. Attendez la publication et ouvrez l'URL affichée dans cette page de réglages.

## Fonctions de la démo

- Arrivée en invité, création de compte étudiant locale et connexion locale par nom.
- Déclaration d'un emprunt avec photo optionnelle, salle et horodatage automatiques ; les champs vides deviennent `????`.
- Liste des objets sortis, filtre de salle et action de retour avec nom et heure.
- Journaux du jour pour les étudiants ; recherche dans les journaux pour les profils de gestion.
- Outils de démonstration pour les salles, l'approbation, les signalements épinglés, les identifiants autorisés, les rôles, le blocage de compte et le mode maintenance.
- Logo SVG générique et aucune donnée personnelle préremplie.

## Limite de sécurité essentielle

GitHub Pages héberge des fichiers statiques et ne fournit pas de serveur d'authentification ou de base de données privée. **Cette version est un prototype local, pas un système de gestion sécurisé.** Les données sont stockées dans `localStorage` de l'appareil utilisé ; elles ne sont ni partagées entre les appareils ni sauvegardées. Il n'y a pas de mot de passe. Les rôles, les réglages, les approbations et les actions dites « administrateur » sont simulés dans le navigateur et peuvent être contournés par n'importe quel visiteur technique. Le mode maintenance ne rend pas le site réellement inaccessible.

N'utilisez pas cette démo pour des emprunts réels ni pour stocker des identifiants, données personnelles ou informations confidentielles. Pour déployer réellement le service, il faut ajouter une API/backend avec authentification, autorisation vérifiée côté serveur, base de données, validation d'identité côté IUT, journalisation protégée et politique de conservation/suppression des données. La configuration des utilisateurs habilités et la nomination des administrateurs doivent être contrôlées côté serveur, jamais dans du JavaScript public.

La préférence de stockage peut être réinitialisée depuis les réglages du navigateur en supprimant les données du site.
