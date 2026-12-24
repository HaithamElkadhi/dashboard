# Smart Prospection — assignation manuelle et rappels (design court)

Date : 2026-12-21 · Complète `2026-12-21-smart-prospection-design.md`.

**Pourquoi :** l'admin veut choisir lui-même quels clients chaque agent appelle, et décider si les rappels entrent dans la file Smart Prospection.

**Approches :** une seule raisonnable : l'assignation existe déjà (champ « Assigné à » du lead, seule source de la file). Assigner à la main = écrire ce champ ; on ajoute un mode qui coupe la répartition automatique. Le cas B (filtre « avec rappel » à l'assignation) est écarté par l'utilisateur au profit du cas A.

**Décidé avec l'utilisateur :**
- Liste CRM (admin) : case à cocher par ligne + « tout sélectionner » (leads filtrés) ; barre « N sélectionnés → Assigner à [agent] » et « Retirer l'assignation » ; filtre « Assigné à » (tous / non assignés / agent).
- Campagne : « Répartition : automatique / manuelle ». Manuelle ⇒ aucune répartition à l'activation, à l'enregistrement ni à l'import.
- Campagne : « Inclure les rappels dans la file » (coché par défaut). Décoché ⇒ un lead avec un rappel prévu sort de la file (le rappel reste dans la to-do Rappel).
- Sécurité : on n'assigne un client qu'à un agent de la campagne en cours de sa source.

**Calls de Claude :**
- Champs Airtable : `Répartition` (choix Automatique / Manuelle, vide = Automatique) et `Sans rappels` (case ; vide = rappels inclus) pour que les campagnes existantes gardent leur comportement.
- Assignation réservée aux admins, action `assign` dans `/api/smart-prospection`, 500 leads max par appel, écrits par lots de 10.
- La barre d'assignation n'apparaît que si le filtre source est une source avec une campagne en cours ; elle propose les agents de cette campagne.
- Mode manuel + agent retiré ⇒ ses leads ouverts de la campagne sont désassignés (à réassigner à la main).
