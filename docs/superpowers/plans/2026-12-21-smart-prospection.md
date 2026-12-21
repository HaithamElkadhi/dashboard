# Smart Prospection Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admin-run prospection campaigns that split a CRM source's leads between agents, and a guided per-agent call queue with daily goal tracking.

**Architecture:** Pure queue/distribution/stats logic in `src/lib/smartProspection.js` (shared by server and client, tested with `node --test`). A new grouped handler `api/_lib/smart-prospection.js` (campaign CRUD + reassignment, admin-only writes). The existing CRM handler gains assignment/caller-id fields. The UI is two components mounted from the existing CRM page, reusing its leads, booking flags and `ContactModal`.

**Tech Stack:** React + Vite, Tailwind classes already in use, Vercel serverless (grouped in `api/operations.js`), Airtable REST, `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-21-smart-prospection-design.md`

## Global Constraints

- No new file directly under `api/` (Vercel Hobby limit, `AGENTS.md`): handler lives in `api/_lib/`, registered in `api/operations.js`, rewrite in `vercel.json`, route in `api/_lib/devApi.js`.
- Run `node --test tests/vercel-routing.test.mjs` after the routing task.
- Airtable base `appK0Trc6L5MEKcR2`; all reads/writes by field id (`returnFieldsByFieldId=true`), like `api/_lib/facebook-ads.js`.
- Campaign writes are Admin-only, checked on the server (`user.isAdmin`).
- "Today" and recall times are Tunis local time (`Africa/Tunis`).
- Queue order: 1) recalls due, most overdue first; 2) Intéressé/Hésite with no pending recall; 3) Injoignable relances (last attempt > 4 h ago, < 3 Injoignable calls in total); 4) never called, newest first.
- Excluded from queue: status Non intéressé, converted, booked, 3+ Injoignable calls, recall in the future.
- One Active campaign per source. Same goals for every agent of a campaign.
- Airtable PATCH/POST at most 10 records per request.
- Do not stage `.claude/settings.local.json`, `tmp/skill-validator-deps`, `exports/`, or the user's uncommitted orientation-Italy edits: commit by path.

## Review Focus

- A recall assigned (by name) to agent B on a lead owned by agent A must appear in B's queue only, never in both, never in none. → Task 2 test `recall goes to recall assignee only`.
- A call at 23:30 UTC on 2026-12-21 is 00:30 on 2026-12-22 in Tunis and counts for the 22nd. → Task 2 test `tunisDay crosses midnight`.
- An Intéressé lead that is neither booked nor scheduled must not vanish from every queue. → Task 2 test `interested without recall stays in queue` (bucket 2, kind `followup`).
- Import into a source whose campaign is paused must not assign leads. → Task 4 test `pickAssignee ignores paused campaigns`.
- Removing an agent (or reassigning) with no remaining agent must refuse, not orphan leads. → Task 2 test `distribute with no agents throws`.

---

### Task 1: Airtable schema

**Files:**
- Modify: `src/lib/facebookAds.js` (field ids only)
- Create: `src/lib/smartProspection.js` (constants only for now)

- [ ] **Step 1:** With the Airtable connector, in base `appK0Trc6L5MEKcR2`, create table **Campagnes prospection** with fields: `Nom` (singleLineText, primary), `Source` (singleLineText), `Agents` (multilineText, JSON `[{"id","name"}]`), `Objectif appels` (number, integer), `Objectif intéressés` (number, integer), `Début` (date), `Fin` (date), `Statut` (singleSelect: Active, En pause, Terminée), `Créée par` (singleLineText).
- [ ] **Step 2:** In Leads table `tblzdMUJV8rCmcMx0` add `Assigné à (id)`, `Assigné à`, `Campagne` (singleLineText each). In Calls table `tblyIdSmTHoG9aw00` add `Appelé par (id)`, `Campagne` (singleLineText).
- [ ] **Step 3:** Add the new ids to `FACEBOOK_ADS_FIELDS` as `assignedToId`, `assignedTo`, `campaignId` and to `FACEBOOK_CALL_FIELDS` as `calledById`, `campaignId`. In `src/lib/smartProspection.js` export `CAMPAIGNS_TABLE` and `CAMPAIGN_FIELDS` = `{ name, source, agents, goalCalls, goalInterested, start, end, status, createdBy }` and `CAMPAIGN_STATUSES = ['Active', 'En pause', 'Terminée']`.
- [ ] **Step 4:** Verify by listing the table schema with the connector: every id in the code exists. Commit `src/lib/facebookAds.js src/lib/smartProspection.js`: "feat(crm): Smart Prospection Airtable fields".

### Task 2: Queue, distribution and stats logic

**Files:**
- Modify: `src/lib/smartProspection.js`, `src/lib/facebookAds.js`
- Test: `tests/smart-prospection.test.mjs`, update `tests/facebook-ads.test.mjs`

**Interfaces — Produces:**
- `facebookLeadFromRecord` also returns `assignedToId`, `assignedTo`, `campaignId` (default `''`); `callFromRecord` also returns `calledById`, `campaignId`.
- `tunisDay(iso: string) -> 'YYYY-MM-DD'`; `tunisNow(date = new Date()) -> 'YYYY-MM-DDTHH:MM'`.
- `campaignFromRecord(record) -> { id, name, source, agents: [{id,name}], goalCalls, goalInterested, start, end, status, createdBy }`.
- `campaignError(campaign, { campaigns }) -> string` ('' when valid): needs name, source, ≥1 agent, goalCalls integer ≥ 1, goalInterested integer ≥ 0, status in `CAMPAIGN_STATUSES`; another Active campaign on the same source → error containing `active`.
- `isOpenLead(lead) -> boolean`: not Non intéressé, no `convertedStudentId`, fewer than 3 Injoignable calls in `lead.history`.
- `distribute(leadIds: string[], agents: [{id,name}], load: Map<agentId, number>) -> Map<leadId, {id,name}>`: each lead to the currently least-loaded agent (ties: order of `agents`), updating load as it goes. Throws `Error('Aucun agent')` when `agents` is empty.
- `buildQueue(leads, { agent: {id,name}, now: 'YYYY-MM-DDTHH:MM', nowMs: number, booked: Set<leadId> }) -> [{ lead, kind: 'recall'|'followup'|'retry'|'new', attempt?: number, recallAt?: string }]`. `lead.history` is newest-first (as the CRM GET returns it). Pending recall = newest call has detail `Rappeler`. A lead is in the agent's queue if (pending recall with `recallAssignee === agent.name`) or (`assignedToId === agent.id` and no pending recall assigned to someone else).
- `dayStats(calls, { agentId, day, bookedToday }) -> { calls, reached, interested, booked }` over calls with `calledById === agentId` and `tunisDay(at) === day`; reached = `reachable === 'Joignable'`; interested = `status === 'Intéressé'`.

- [ ] **Step 1: Write the failing tests** in `tests/smart-prospection.test.mjs`:
  - `tunisDay crosses midnight`: `tunisDay('2026-12-21T23:30:00.000Z') === '2026-12-22'`.
  - `queue order`: four leads for agent `recA`/`Amel` — one recall due `2026-12-21T09:00` (now `2026-12-21T10:00`), one Hésite called yesterday, one Injoignable called 5 h ago (1 attempt), one never called → kinds `['recall','followup','retry','new']`.
  - `recall goes to recall assignee only`: lead owned by `recA` with newest call `Rappeler`, `recallAssignee: 'Bilel'` → absent from Amel's queue, present (`kind: 'recall'`) in queue for `{ id: 'recB', name: 'Bilel' }`.
  - `future recall and exclusions`: recall at `2026-12-21T15:00` → excluded; Non intéressé, converted, booked (in `booked` set), 3 Injoignable calls, Injoignable 2 h ago → all excluded.
  - `interested without recall stays in queue`: Intéressé, not booked, newest call `Disponible pour parler` → `kind: 'followup'`.
  - `oldest overdue recall first` and `new leads newest first`.
  - `distribute balances load`: 5 leads, agents A (load 2) and B (load 0) → B gets 3–4 leads, final loads differ by ≤ 1.
  - `distribute with no agents throws`.
  - `campaignError` cases: missing agent, goal 0, second Active on same source (error matches `/active/i`), second campaign En pause on same source is fine.
  - `dayStats` counts only that agent's calls of that Tunis day.
- [ ] **Step 2:** Run `node --test tests/smart-prospection.test.mjs` → FAIL (exports missing).
- [ ] **Step 3:** Implement the functions above in `src/lib/smartProspection.js` and the new fields in `facebookLeadFromRecord` / `callFromRecord`. Use `Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Tunis', ... })` for Tunis dates. Retry rule: last attempt older than `4 * 3600e3` ms before `nowMs`.
- [ ] **Step 4:** Update the `maps Airtable records by field id` deepEqual in `tests/facebook-ads.test.mjs` with `assignedToId: '', assignedTo: '', campaignId: ''`. Run `node --test tests/smart-prospection.test.mjs tests/facebook-ads.test.mjs` → PASS.
- [ ] **Step 5:** Commit the three files + test: "feat(crm): Smart Prospection queue logic".

### Task 3: Campaign API handler

**Files:**
- Create: `api/_lib/smart-prospection.js`
- Modify: `api/operations.js`, `vercel.json`, `api/_lib/devApi.js`
- Test: `tests/smart-prospection-api.test.mjs`

**Interfaces — Consumes:** Task 2 functions. **Produces:** `GET /api/smart-prospection` → `{ campaigns: Campaign[] }` (any signed-in user). `POST /api/smart-prospection` (Admin only, `checkOrigin`) with `action`:
- `create { campaign }` → saves; if status Active, assigns every open, unassigned lead of the source via `distribute` (load = open leads already assigned per agent); returns `{ campaign, assigned: number }`.
- `update { id, campaign }` → saves; agents removed → their open leads of this campaign are redistributed to the remaining agents; status set to Active → assigns unassigned open leads; returns `{ campaign, assigned }`.
- `reassign { id, fromAgentId, onlyNew: boolean }` → moves `fromAgentId`'s open leads of the campaign (only never-called ones when `onlyNew`) to the other agents; returns `{ moved: number }`.
Lead writes set `assignedToId`, `assignedTo`, `campaignId`, in batches of 10.

- [ ] **Step 1: Write failing tests** with a stubbed `fetch` and `requireUser` env (follow how `tests/prospection.test.mjs` / `tests/admin.test.mjs` fake auth): non-admin POST → 403; unknown action → 400; `create` with a second Active campaign on the same source → 400; `create` Active with 3 open leads and 2 agents → PATCH body assigns all 3 and `assigned === 3`; `reassign` with only one agent in the campaign → 400 `Aucun agent`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement the handler (same Airtable `request` / `listRecords` / `queued` pattern and token as `api/_lib/facebook-ads.js`; move those helpers into a small shared module only if it stays a pure move). Register `'smart-prospection'` in `operationHandlers`, add the rewrite `{ "source": "/api/smart-prospection", "destination": "/api/operations?__route=smart-prospection" }`, and the dev route in `devApi.js`.
- [ ] **Step 4:** Run `node --test tests/smart-prospection-api.test.mjs tests/vercel-routing.test.mjs` → PASS.
- [ ] **Step 5:** Commit: "feat(crm): campaign API for Smart Prospection".

### Task 4: CRM handler — caller id, campaign and auto-assignment on import

**Files:**
- Modify: `api/_lib/facebook-ads.js`, `src/lib/smartProspection.js`
- Test: `tests/smart-prospection.test.mjs`

**Interfaces — Produces:** `pickAssignee(campaigns, source, load: Map) -> { campaign, agent } | null` (only an Active campaign of that source; least-loaded agent).

- [ ] **Step 1: Failing tests:** `pickAssignee ignores paused campaigns` (En pause → `null`), `pickAssignee picks least loaded agent`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. In `facebook-ads.js`: the `contact` action also writes `[C.calledById]: user.id` and `[C.campaignId]: lead.campaignId`; `import` and `create` look up campaigns once and set the three assignment fields via `pickAssignee` (incrementing load per created lead).
- [ ] **Step 4:** Run `node --test tests/smart-prospection.test.mjs tests/facebook-ads.test.mjs` → PASS.
- [ ] **Step 5:** Commit: "feat(crm): track caller id and auto-assign imported leads".

### Task 5: Admin « Campagnes » panel

**Files:**
- Create: `src/components/smartProspection/CampaignsPanel.jsx`
- Modify: `src/pages/operations/FacebookAdsPage.jsx`

**Interfaces — Consumes:** `GET/POST /api/smart-prospection`, `GET /api/facebook-ads?users` (active users), `buildQueue`, `dayStats`. Props: `CampaignsPanel({ leads, sources, booked: Set, bookedTodayByAgent: Map, onChanged })`.

- [ ] **Step 1:** Add a `Campagnes` button next to « Tableau de bord », shown only when `user.isAdmin` (check the `useAuth()` user shape for the admin flag), toggling the panel.
- [ ] **Step 2:** Panel: list of campaigns (name, source, status, agents) + form create/edit (name, source select from `sources`, agents multi-select from active users, goals, start/end, status). Show `campaignError` before sending. After save, show « N leads répartis » and call `onChanged()` (refreshes leads).
- [ ] **Step 3:** Per Active campaign, a table per agent: `appels / objectif · joints · intéressés · bookés · restants` (today, from `dayStats` and `buildQueue(...).length`), and a « Réattribuer » button with « seulement les jamais appelés » checkbox, plus « Retirer » (update without that agent).
- [ ] **Step 4:** Verify in the browser preview (dev server): create a campaign on a test source with two agents, see leads split, pause it, reassign. Check console has no errors. Commit: "feat(crm): admin campaigns panel".

### Task 6: Agent « Smart Prospection » session

**Files:**
- Create: `src/components/smartProspection/SmartSession.jsx`
- Modify: `src/pages/operations/FacebookAdsPage.jsx`

**Interfaces — Consumes:** `buildQueue`, `dayStats`, `tunisNow`, `tunisDay`, existing `ContactModal({ lead, currentUser, onClose, onSaved })`, the page's booking opener and WhatsApp helpers, history component used by the page. Props: `SmartSession({ campaign, leads, booked: Set, bookedToday: number, currentUser, onLeadSaved, onBook, onClose })`.

- [ ] **Step 1:** In the page, fetch campaigns; if the user is an agent of an Active campaign, show a primary « Smart Prospection » button opening the session (full-width view replacing the list). Compute `booked` as the set of lead ids with `flags.get(id).booked`, and `bookedToday` as the number of the agent's assigned leads having a booking (`matchOf(lead).bookings`) whose `createdTime` falls on `tunisDay(now)` (same computation feeds `bookedTodayByAgent` in Task 5).
- [ ] **Step 2:** Top bar: `{calls} / {goalCalls} appels · {reached} joints · {interested} intéressés · {booked} booké(s) · {queue.length} restants` with a progress bar on calls/goalCalls.
- [ ] **Step 3:** Current card = first queue item not skipped this session: badge (`RAPPEL hh:mm` / `À SUIVRE` for followup with the lead status / `RELANCE n°{attempt}` / `NOUVEAU`), name, age, diplomas, city, source, `tel:` button, WhatsApp buttons, note, call history. Buttons: « Résultat de l'appel » (opens `ContactModal`), « Booker » (`onBook(lead)`), « Passer » (moves the id to the end of a session-only skip list).
- [ ] **Step 4:** On `ContactModal` save: `onLeadSaved(result)` updates the page's lead/history state, then the queue recomputes and the next lead shows; Rappeler defaults the assignee to the current user if `ContactModal` allows a default (otherwise leave as is). Empty queue or « Terminer » → recap card with the four counters vs goals.
- [ ] **Step 5:** Verify in the preview as an assigned agent: order of badges, save → next lead, counters increment, skip works, recap shows. Run all tests: `node --test tests/` → PASS. Commit: "feat(crm): Smart Prospection agent session".
