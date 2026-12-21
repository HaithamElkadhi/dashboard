# Smart Prospection — design

Date : 2026-12-21 · Page : CRM (`/operations/crm`)

## Pourquoi

Les agents perdent du temps à chercher qui appeler dans la liste du CRM, des rappels passent à la trappe,
et personne ne voit l'effort du jour par rapport à un objectif. Smart Prospection transforme une source
de leads en une **file d'appels guidée** : l'app dit à l'agent qui appeler maintenant, pourquoi (rappel ou
nouvel appel), avec l'historique, puis passe au suivant dès que le résultat est noté. Un **admin** organise
le travail : il crée une campagne sur une source, choisit les agents, fixe l'objectif du jour, et les leads
sont **répartis** entre eux.

## Objectifs

- Un admin crée une campagne (source + agents + objectifs) ; les leads de la source sont répartis entre les agents.
- Chaque agent ouvre « Smart Prospection » et enchaîne ses appels sans chercher, rappels en premier.
- Barre de progression du jour : appels / objectif, joints, intéressés, bookés.
- L'admin voit la progression de chaque agent et peut réattribuer les leads d'un agent absent.

## Non-objectifs

- Pas de file commune avec réservation (option A écartée : risque de doublons, pas de « qui appelle qui »).
- Pas de numérotation automatique / téléphonie intégrée : le bouton « Appeler » ouvre `tel:` comme aujourd'hui.
- Pas de nouveau classement des statuts : on garde Intéressé / Hésite / Non intéressé et Joignable / Injoignable.

## Anti-objectifs (échec même si « ça marche »)

- Deux agents appellent le même lead le même jour.
- Un rappel dû n'apparaît dans aucune file.
- La saisie d'un résultat demande plus de clics que le « Contacter » actuel.
- Une nouvelle fonction Vercel (limite Hobby de 12 — voir `AGENTS.md`).

## Approches considérées

- **A. File commune + réservation 10 min** : souple, mais Airtable n'a pas de verrou réel → doublons rares possibles,
  et l'admin ne décide pas qui appelle qui.
- **B. L'admin répartit les leads (choisie par l'utilisateur)** : chaque lead d'une campagne a un agent assigné ;
  pas de collision, rappels gardés par l'agent qui connaît le lead. Coût : un agent absent bloque ses leads →
  bouton « Réattribuer ».

## Modèle de données (Airtable, base `appK0Trc6L5MEKcR2`)

À créer (via le connecteur Airtable) :

**Nouvelle table « Campagnes prospection »**
| Champ | Type | Note |
|---|---|---|
| Nom | texte | ex. « FB01 – Janvier » |
| Source | texte | code source CRM normalisé (`normalizeSource`) |
| Agents | texte long (JSON `[{id, name}]`) | ids des utilisateurs de l'app |
| Objectif appels / jour | nombre | par agent |
| Objectif intéressés / jour | nombre | par agent, optionnel |
| Début / Fin | date | fin optionnelle |
| Statut | choix : Active, En pause, Terminée | une seule campagne Active par source |
| Créée par | texte | |

**Table Leads (`tblzdMUJV8rCmcMx0`)** — nouveaux champs : `Assigné à (id)`, `Assigné à` (nom), `Campagne` (id de campagne).

**Table Appels (`tblyIdSmTHoG9aw00`)** — nouveaux champs : `Appelé par (id)`, `Campagne`.
(`calledBy` contient aujourd'hui un nom affiché ; l'id rend les compteurs fiables.)

## Comportement

### Admin — onglet « Campagnes » (rôle Admin uniquement)
- Créer : source, agents (liste des utilisateurs actifs), objectifs, dates → à l'activation, les leads **éligibles**
  de la source sans agent sont répartis **en tourniquet** (équilibré sur le nombre de leads ouverts de chaque agent).
- Les leads importés plus tard dans une source à campagne active sont assignés automatiquement à l'agent qui a le moins de leads ouverts.
- Suivi : par agent, aujourd'hui : appels / objectif, joints, intéressés, bookés, leads restants dans sa file.
- « Réattribuer » : déplacer les leads ouverts d'un agent (tous, ou seulement jamais appelés) vers les autres agents.
- Pause / terminer une campagne. Retirer un agent ⇒ ses leads ouverts sont réattribués.

### Agent — bouton « Smart Prospection » (visible si assigné à une campagne active)
**File (ordre)** — uniquement les leads assignés à l'agent :
1. **Rappels dus** (date+heure ≤ maintenant), plus en retard d'abord — inclut un rappel assigné à cet agent même si le lead appartient à un autre.
2. **Hésite** sans rappel prévu.
3. **Injoignables à relancer** : dernière tentative il y a > 4 h et < 3 tentatives Injoignable au total.
4. **Nouveaux** (jamais appelés), plus récents d'abord.

Exclus : Non intéressé, convertis, bookés, injoignables épuisés (3 tentatives), rappels futurs.

**Fiche d'appel** : badge RAPPEL / HÉSITE / RELANCE n°k / NOUVEAU · nom, âge, diplômes, ville, source ·
bouton Appeler (`tel:`) · boutons WhatsApp existants · historique des appels (composant existant) · note.

**Saisie** (réutilise l'action `contact` existante et ses règles `CONTACT_OUTCOMES`) :
Sonne · Ne sonne pas · Rappeler (date, heure ; assigné à soi par défaut) · Disponible → statut Intéressé / Hésite / Non intéressé + profil.
Bouton « Booker » ouvre le booking existant. Après enregistrement : lead suivant automatiquement.
« Passer » : renvoie le lead en fin de file pour la session (rien n'est écrit).

**Barre du haut** : `18 / 40 appels · 11 joints · 4 intéressés · 1 booké · 23 restants` + barre de progression.
Compteurs calculés depuis la table Appels (`Appelé par (id)` = moi, `calledAt` aujourd'hui, heure de Tunis) ;
intéressés = appels du jour au statut Intéressé ; bookés = bookings du jour liés à ses leads.

**Fin** : file vide ou « Terminer » → récap du jour.

## Contraintes techniques

- Pas de nouveau fichier dans `api/` : nouveau handler `api/_lib/smart-prospection.js`, enregistré dans
  `api/operations.js`, rewrite `/api/smart-prospection` dans `vercel.json`, routage Vite local conservé.
  Lancer `node --test tests/vercel-routing.test.mjs`.
- Actions admin (créer/éditer campagne, répartir, réattribuer) : contrôle `isAdmin` côté serveur.
- L'action `contact` de `api/_lib/facebook-ads.js` écrit en plus `Appelé par (id)` et `Campagne`.
- Logique de file et de compteurs en fonctions pures dans `src/lib/` (testables avec `node --test`).

## Laissé au développeur

- Mise en page exacte des écrans, dans le style existant du CRM.
- Format de `recallAssignee` (nom aujourd'hui) pour retrouver les rappels de l'agent : comparer par nom
  ou ajouter l'id — au choix, tant que l'anti-objectif « rappel orphelin » est respecté.
- Pagination des lectures Airtable et mise en cache côté client.

## Décisions prises par Claude (à vérifier)

- Objectif identique pour tous les agents d'une campagne (pas d'objectif individuel par agent).
- Répartition en tourniquet équilibré ; nouveaux imports → agent le moins chargé.
- Relances injoignables : après 4 h, maximum 3 tentatives.
- « Passer » n'est pas enregistré dans Airtable.
- Une seule campagne active par source.
