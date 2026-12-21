# Smart Prospection — suppression de campagne et ergonomie (design court)

Date : 2026-12-21 · Complète les designs Smart Prospection du même jour.

**Pourquoi :** pouvoir supprimer une campagne, et rendre campagnes et assignation évidentes (aujourd'hui : panneau caché derrière un bouton, assignation qui exige de deviner le filtre source, pas de vue du nombre de clients par agent).

**Approuvé par l'utilisateur :**
- Onglets en haut du CRM : « Leads » (liste actuelle), « Campagnes » (admin), « Ma prospection » (agent d'une campagne en cours).
- Carte campagne : source, statut, mode, objectif ; par agent : nombre de clients + appels du jour avec barre ; nombre de clients non assignés ; boutons « Assigner des clients », « Pause / Reprendre » (un clic), « Modifier », « Supprimer ».
- « Assigner des clients » : fenêtre limitée aux clients ouverts de la source ; filtres rapides non assignés / jamais appelés / statut ; cases à cocher ; agent (avec son nombre de clients) → « Assigner » ; « Répartir équitablement » ; « Retirer l'assignation ».
- Cases de la liste « Leads » conservées : la barre trouve la campagne des clients sélectionnés (plus besoin de filtrer la source).
- Formulaire en trois blocs : Quoi (nom, source, dates), Qui (agents), Comment (objectifs, répartition, rappels), avec une aide sous chaque choix.
- Suppression : confirmation « Supprimer la campagne X ? Ses N clients redeviennent non assignés. L'historique des appels est conservé. Action définitive. » → enregistrement Airtable effacé, clients désassignés, appels gardés.

**Calls de Claude :**
- API : action `delete` (désassigne tous les leads de la campagne, puis supprime l'enregistrement) et `assign` avec `agentId: '*'` = répartition équitable entre les agents de la campagne de chaque client.
- Pause / Reprendre = action `update` existante avec le statut changé (reprendre une campagne automatique relance la répartition).
- Barre de la liste : sélection sur une seule campagne ⇒ ses agents ; aucune ⇒ message ; plusieurs ⇒ renvoi vers l'onglet Campagnes.
