# Orientation Italie: Fixed-Rules Report Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Create the orientation PDF inside the dashboard from fixed rules, without Claude or a copied prompt.

**Architecture:** A data table (`fieldRules.js`) and a pure rule engine (`recommend.js`) feed the existing score engine. `reportPdf.js` draws the PDF in the browser, and the existing Airtable upload stores it. No server change.

**Tech Stack:** React 18, Vite, `jspdf` with the existing `pdfBrand.js`, `node --test`.

**Spec:** [2026-12-30-orientation-auto-report-design.md](../specs/2026-12-30-orientation-auto-report-design.md)

## Global Constraints

- No AI service, key or new dependency. No new API route or serverless function.
- Bachelor and Master only. Other levels keep "Importer un PDF".
- Screen text in French. PDF in English or French, following "Langue du rapport".
- The percentage is "Lien avec le profil" / "Match with profile", never an admission chance.
- Counts are "cours dans le catalogue JEEXPERT" / "courses in the JEEXPERT catalogue", never "public" or "eligible".
- Nothing is emailed without the existing "Envoyer" step.
- Buttons that write to Airtable keep `data-write=""`, so read-only accounts stay blocked.
- Work on `main`. Push only when the user says so. Do not stage `.claude/settings.local.json` or `tmp/skill-validator-deps`.
- Run test files in parallel halves. Compare with the baseline in Task 6: no new failures.

## Review Focus

1. A Bac student wanting an unrelated field: show it as "Lien faible avec le Bac", not "Prérequis insuffisants" (Task 2).
2. The file changes after the PDF is created: warn that the latest PDF is older than the answers (Task 5).
3. The catalogue fails, is slow or is refused: the PDF is still created, without counts (Tasks 3 and 5).
4. Old files with partial diplomas or experiences (no name, dates or marks): no crash, no "undefined" in the PDF (Tasks 2 and 4).
5. Double click on "Créer le PDF", or switching student during creation: one PDF, attached to the right student (Task 5).

## Files

| File | Change |
|---|---|
| `src/lib/orientationItaly/fieldRules.js` | Create: domains, synonyms, field table |
| `src/lib/orientationItaly/recommend.js` | Create: recognition, points, alerts, catalogue counts |
| `src/lib/orientationItaly/reportPdf.js` | Create: PDF |
| `src/lib/orientationItaly/orientationEngine.js` | Expose timeline and language summary; remove prompt code |
| `src/components/operations/orientationItaly/ReportStep.jsx` | Replace cards 1 and 2 |
| `src/components/operations/orientationItaly/StudentFileFields.jsx` | Import `DOMAINS` from `fieldRules.js` |
| `src/pages/operations/OrientationItalyPage.jsx`, `RequestsModal.jsx`, `src/pages/OperationsPage.jsx`, `src/lib/airtable.js` | Wire the rules; remove prompt wording and dates |
| `tests/orientation-rules.test.mjs`, `tests/orientation-report-pdf.test.mjs` | Create |

---

### Task 1: Field table and domain recognition

**Files:** Create `fieldRules.js`, `recommend.js`, `tests/orientation-rules.test.mjs`. Modify `StudentFileFields.jsx:19`.

**Interfaces — produces:**
- `DOMAINS: string[]`: the 35 names now in `StudentFileFields.jsx`, same order and spelling.
- `DOMAIN_EN: Record<string, string>`: English name of each domain.
- `SYNONYMS: Record<string, string[]>`: domain to French and English phrases.
- `FIELDS: Field[]`, where `Field = { id, code, level: 'bachelor'|'master', name: {fr,en}, italian, direct: string[], close: string[], partial: string[], jobs: string[], about: {fr,en}, note?: 'test' }`. `id` is unique; `code` may repeat.
- `recognizeDomains(text: string): string[]`: 0 to 2 domains.

**Recognition:** lowercase, remove accents, turn punctuation into spaces. Match whole phrases. Find the longest phrase first and remove it from the text before searching again, so "génie informatique" does not also give Informatique. Return results in text order.

**Bac synonyms:** Math → Mathématiques; Sciences expérimentales → Biologie et biotechnologies; Technique → Ingénierie; Économie-gestion → Économie and Gestion et management; Lettres → Langues et littérature; Informatique → Informatique; Sport → Sciences du sport.

**Table.** Short names below stand for the full domain names. `T` means an entrance test note.

Bachelor (single-cycle degrees included):

| Code | Direct | Close | Partial |
|---|---|---|---|
| L-8 | Ingénierie, Génie info, Génie élec | Informatique, Data, Maths, Physique | Génie méca, Génie indus |
| L-9 | Ingénierie, Génie méca, Génie indus | Génie élec, Physique, Maths | Génie civil, Chimie |
| L-7 | Génie civil, Ingénierie | Architecture, Environnement | Maths, Physique |
| L-31 | Informatique, Data, Génie info | Maths | Physique, Génie élec |
| L-35 | Maths | Physique, Data, Informatique | Économie, Ingénierie |
| L-41 | Data | Maths, Économie, Finance | Informatique, Gestion |
| L-30 | Physique | Maths, Ingénierie | Chimie, Génie élec |
| L-27 | Chimie | Pharmacie, Biologie | Physique, Environnement |
| L-2 | Biologie | Chimie, Pharmacie, Médecine | Agronomie, Vétérinaire |
| L-13 | Biologie | Environnement, Médecine, Soins | Chimie, Maths |
| L-32 | Environnement | Biologie, Agronomie | Chimie, Génie civil |
| L-25 | Agronomie | Environnement, Biologie | Vétérinaire |
| L-26 | Agronomie | Biologie, Chimie | Tourisme |
| L-38 | Vétérinaire | Agronomie, Biologie | Environnement |
| LM-41 T | Médecine | Biologie, Soins, Dentisterie | Chimie, Pharmacie |
| LM-46 T | Dentisterie | Médecine, Biologie | Soins |
| LM-13 T | Pharmacie | Chimie, Biologie | Médecine |
| LM-42 T | Vétérinaire | Biologie, Médecine | Agronomie |
| L/SNT1 T | Soins | Médecine, Biologie | Sport, Psychologie |
| L-24 T | Psychologie | Éducation, Soins | Communication |
| L-33 | Économie, Finance | Gestion, Maths, Data | Relations internationales, Marketing |
| L-18 | Gestion, Finance, Marketing | Économie, Génie indus | Tourisme, Communication |
| L-36 | Relations internationales | Droit, Économie | Communication, Langues |
| L-14 | Droit | Relations internationales, Gestion | Économie |
| LMG/01 | Droit | Relations internationales | Économie |
| L-20 | Communication | Marketing, Langues | Arts, Relations internationales |
| L-11 | Langues | Communication, Éducation | Tourisme |
| L-12 | Langues | Communication, Relations internationales, Tourisme | Éducation |
| L-19 | Éducation | Psychologie | Langues, Communication |
| L-15 | Tourisme | Gestion, Langues | Marketing, Communication |
| L-17 T | Architecture | Design, Génie civil | Arts |
| L-4 | Design, Mode | Architecture, Arts | Communication, Marketing |
| L-3 | Arts | Communication, Design | Langues, Mode |
| L-22 T | Sport | Soins, Éducation | Biologie |

Master:

| Code | Direct | Close | Partial |
|---|---|---|---|
| LM-32 | Génie info | Informatique, Génie élec, Data | Ingénierie, Maths |
| LM-18 | Informatique | Génie info, Data, Maths | Physique, Génie élec |
| LM-Data | Data | Informatique, Maths, Génie info | Économie, Physique |
| LM-33 | Génie méca | Ingénierie, Génie indus | Physique, Génie élec |
| LM-31 | Génie indus | Ingénierie, Génie méca, Gestion | Génie info, Génie élec |
| LM-28 | Génie élec | Ingénierie, Physique | Génie info, Génie méca |
| LM-29 | Génie élec | Génie info, Physique | Ingénierie |
| LM-23 | Génie civil | Ingénierie, Architecture | Environnement |
| LM-35 | Environnement, Génie civil | Ingénierie, Chimie | Physique |
| LM-40 | Maths | Physique, Data | Informatique |
| LM-82 | Data | Maths | Économie, Informatique |
| LM-83 | none | Maths, Data | Économie, Finance |
| LM-17 | Physique | Maths, Ingénierie | Chimie, Génie élec |
| LM-54 | Chimie | Pharmacie | Biologie, Physique |
| LM-6 | Biologie | Environnement, Soins | Agronomie, Pharmacie, Médecine |
| LM-8 | Biologie | Chimie, Pharmacie | Agronomie |
| LM-9 | Biologie | Médecine, Pharmacie, Dentisterie | Soins, Vétérinaire |
| LM-61 | none | Biologie, Agronomie, Soins, Médecine, Pharmacie | Chimie, Sport |
| LM-75 | Environnement | Biologie, Chimie | Agronomie |
| LM-69 | Agronomie | Biologie, Environnement | Vétérinaire |
| LM-70 | Agronomie | Chimie, Biologie | Pharmacie |
| LM-86 | none | Vétérinaire, Agronomie | Biologie |
| LM/SNT1 T | Soins | none | none |
| LM-51 | Psychologie | none | Éducation |
| LM-56 | Économie | Finance, Gestion | Maths, Relations internationales |
| LM-16 | Finance, Économie | Gestion | Maths, Data |
| LM-77 | Gestion | Économie, Finance, Marketing | Génie indus, Tourisme |
| LM-77 (id `LM-77-MKT`, "Marketing") | Marketing | Gestion, Communication | Économie |
| LM-52 | Relations internationales | Droit, Langues | Économie, Communication |
| LM-63 | Relations internationales | Droit | Économie, Gestion |
| LM/SC-GIUR | Droit | none | Relations internationales |
| LM-59 | Communication | Marketing | Langues, Gestion |
| LM-37 | Langues | Éducation | Communication |
| LM-38 | Langues | Tourisme | Communication, Relations internationales |
| LM-85 | Éducation | Psychologie | Langues |
| LM-49 | Tourisme | Gestion, Langues | Marketing, Communication |
| LM-4 T | Architecture | none | Génie civil, Design |
| LM-12 | Design, Mode | Architecture | Arts, Marketing |
| LM-65 | Arts | Communication, Mode | Langues, Design |
| LM-45 | Arts | none | Langues |
| LM-67 | Sport | Soins | Biologie |
| LM-68 | Sport | none | Soins, Gestion |

All codes were checked against the catalogue on 2026-12-30. The links are a draft for the counsellor review in Task 6.

- [ ] **Step 1: Write failing tests** in `tests/orientation-rules.test.mjs`:

```js
test('recognises domains', () => {
  assert.deepEqual(recognizeDomains('Économie finance'), ['Économie', 'Finance et comptabilité']);
  assert.deepEqual(recognizeDomains('GENIE INFORMATIQUE'), ['Génie informatique']);
  assert.deepEqual(recognizeDomains('Computer science'), ['Informatique']);
  assert.deepEqual(recognizeDomains('Bac Math'), ['Mathématiques']);
  assert.deepEqual(recognizeDomains('Bac Économie-gestion'), ['Économie', 'Gestion et management']);
  for (const x of ['V', '', undefined, 'Licence']) assert.deepEqual(recognizeDomains(x), []);
  DOMAINS.forEach((d) => assert.deepEqual(recognizeDomains(d), [d]));
});
test('table is complete', () => {
  assert.equal(DOMAINS.length, 35);
  assert.equal(new Set(FIELDS.map((f) => f.id)).size, FIELDS.length);
  for (const f of FIELDS) {
    for (const t of [f.name.fr, f.name.en, f.about.fr, f.about.en, f.italian]) assert.ok(t, f.id);
    const links = [...f.direct, ...f.close, ...f.partial];
    assert.equal(new Set(links).size, links.length, f.id);
    links.forEach((d) => assert.ok(DOMAINS.includes(d), `${f.id}: ${d}`));
    assert.match(f.code, f.level === 'bachelor' ? /^(L-\d+|L\/SNT\d|LM-(13|41|42|46)|LMG\/01)$/ : /^(LM-(\d+|Data)|LM\/(SNT\d|SC-GIUR))$/);
  }
  for (const d of DOMAINS) {
    assert.ok(DOMAIN_EN[d], d);
    for (const level of ['bachelor', 'master']) assert.ok(FIELDS.some((f) => f.level === level && [...f.direct, ...f.close].includes(d)), `${level}: ${d}`);
  }
});
```

- [ ] **Step 2:** Run `node --test tests/orientation-rules.test.mjs`. Expected: FAIL, module not found.
- [ ] **Step 3:** Create the table and `recognizeDomains`; import `DOMAINS` in `StudentFileFields.jsx`. `about` is one sentence on what the degree covers, with no promise about jobs or admission.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(orientation): Italian degree table and domain recognition`.

### Task 2: Recommendations and alerts

**Files:** Modify `recommend.js`, `orientationEngine.js`, `tests/orientation-rules.test.mjs`.

**Interfaces**
- Consumes: Task 1; `toOrientationProfile(data)`; `computeScore(profile, { ai, now })`.
- Produces `recommend(data, now = new Date()): Recommendation`:

```js
{ supported: boolean,            // target level is bachelor or master
  diplomas: [{ index, title, domains: string[] }],
  wish: string[], second: string[],
  needs: ('diploma' | 'wish')[], // must be chosen before a report
  fields: Item[],                // main list, highest first
  career: Item[],                // "Reconversion", at most 2
  alerts: [{ level, title: {fr,en}, detail: {fr,en} }] }
// Item = { field: Field, fit, study: 0|30|50|70, wishPoints, job: 0|10,
//          domain: string|null, weak: boolean }
```

- Produces `scoreWith(profile, rec, excluded: Set<string>, now?)`: a `computeScore` result. It passes `{ fieldFit, alerts }` as `ai`, with alert text in the profile's language. `fieldFit` is the highest selected `fit`; with none selected, no `ai` value is passed.
- `computeScore` also returns `timeline: { items, gaps }`, with items `{ y0, y1, kind: 'study'|'work'|'gap', title, detail }` sorted by year.
- `langSummary` becomes an export.

**Rules not fully fixed by the spec**
- A saved choice wins over recognition: `data.orientation.diplomas[i].domains` (array). It is stored in the existing diplomas JSON, so no Airtable field is added.
- For a Master, ignore the Bac when another diploma exists. For a Bachelor, use every diploma.
- `needs` contains `diploma` only when no usable diploma has a domain. It contains `wish` when the first choice has none. An unclear second choice is ignored and shown as such.
- Wish points: a choice in `direct` gives 20 (first) or 14 (second); in `close` or `partial`, 10. Take the highest.
- An experience counts when it has an organisation, a start year or a description. It gives 10 when its role or description contains one of the field's `jobs` phrases.
- `weak` is true below 40. Weak direct matches for a choice are added after the main 6.
- `career` holds other fields with `job` 10, unless the answer to career change is `No`.

- [ ] **Step 1: Write failing tests.** Helper `file(over)` builds page state: Master, "Licence / Économie finance / 11/20", wish "Finance et comptabilité".

```js
test('worked example', () => {
  const rec = recommend(file(), NOW);
  assert.deepEqual(rec.fields.map((x) => [x.field.id, x.fit]), [['LM-16', 90], ['LM-56', 80], ['LM-77', 60], ['LM-83', 40]]);
});
```

Add one test for each of these cases:

| Input | Expected |
|---|---|
| Wish "V" | `needs` is `['wish']` |
| Diploma "Licence" with no name | `needs` is `['diploma']`; saved `domains: ['Économie']` clears it |
| Master, Bac Math + Licence Droit, wish Droit | no field gets points from Mathématiques |
| First choice Droit with the economics Licence | `LM/SC-GIUR` present, `fit` 20, `weak` true |
| More than 6 fields at 40 or above | 6 returned, plus weak wishes |
| Equal fit | higher `study` first, then French name |
| Experience with role only | `job` 0 for every field |
| Experience "Développeur web", org set, career change Maybe | `career` has 1 or 2 fields from Informatique or Génie informatique |
| Same, career change No | `career` is `[]` |
| Level `phd` | `supported` false, `fields` empty |
| Empty student file, and diploma or experience rows with every value empty | returns without error |
| Excluding `LM-16` | field criterion goes from 18 to 16 points |
| Academic level "Bac +3 accompli (Licence)" and Licence ongoing | contradiction alert |
| Experience with role only | incomplete experience alert |
| Selected field with `note: 'test'` | entrance test alert |

Alerts and their levels: wish without a studies link `high`; contradiction `medium`; incomplete experience `low`; entrance test `medium`.

- [ ] **Step 2:** Run the file. Expected: the new tests FAIL.
- [ ] **Step 3:** Implement `recommend` and `scoreWith`. In the engine, replace "lancer l'analyse IA" with "Estimation, voir l'étape Rapport" and "Estimate, see the Report step".
- [ ] **Step 4:** Run `node --test tests/orientation-rules.test.mjs tests/orientation-italy.test.mjs`. Expected: PASS, including Samir's scores of 90 and 98.
- [ ] **Step 5:** Commit: `feat(orientation): recommend degrees with fixed rules`.

### Task 3: Catalogue counts

**Files:** Modify `recommend.js`, `tests/orientation-rules.test.mjs`.

**Interfaces — produces:**
- `courseCounts(rows): Map<string, { total, english }>`. Read rows with `readCourse` from `src/lib/courses.js`; the class is `code`, and only language `EN` counts as English.
- `englishWarning(rec, counts, tlang): string[]`: codes of fields with no English course when `tlang` is `en`. Returns `[]` when `counts` is null.

- [ ] **Step 1:** Write failing tests: two `LM-16` rows (EN, IT) give `{ total: 2, english: 1 }`; `mu` is not English; a malformed or empty row is skipped; null counts give no warning.
- [ ] **Step 2:** Run the file. Expected: FAIL.
- [ ] **Step 3:** Implement both functions.
- [ ] **Step 4:** Run the file. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(orientation): count catalogue courses per degree class`.

### Task 4: PDF report

**Files:** Create `reportPdf.js`, `tests/orientation-report-pdf.test.mjs`.

**Interfaces**
- Consumes: `Recommendation`, `scoreWith` result, counts Map or null, `prepareBrand`, `drawBrandHeader`, `drawBrandFooter`, `PDF_BRAND`, `PDF_FONT`.
- Produces `reportContent({ profile, rec, score, excluded, counts }): Content`: plain text data, no drawing. Shape: `{ title, name, facts, summary, timeline, studies, experience, criteria, alerts, fields, career, disclaimer }`.
- Produces `buildOrientationPdf(input, { assetLoader, now } = {}): Promise<jsPDF>` and `reportFilename(name): string`, giving `JEEXPERT_Orientation_<Name>.pdf`, or `JEEXPERT_Orientation_student.pdf` when empty.

**Section order:** header and score; key facts; profile summary; timeline; studies by diploma; experience; score by criterion; alerts; recommended fields; career change; disclaimer. Leave out empty sections.

**Fixed copy**
- Summary: up to 4 sentences for studies, experience, languages and goal. Skip a sentence when its data is missing.
- Reason, by study points: 70 "Direct link with {diploma}." / "Lien direct avec : {diploma}."; 50 "Close to {diploma}." / "Domaine proche de : {diploma}."; 30 "Partial link with {diploma}: check the prerequisites." / "Lien partiel avec : {diploma}. Prérequis à vérifier."; 0 "No direct link with the studies." / "Pas de lien direct avec les études."
- Weak field: Master "Insufficient prerequisites" / "Prérequis insuffisants"; Bachelor "Weak link with the previous studies" / "Lien faible avec les études précédentes".
- Disclaimer: "The match shows how well a field fits the student's profile. It is not a chance of admission. Diplomas and transcripts were not checked. Always confirm the programme's current official call." / "Le lien indique si une filière correspond au profil de l'étudiant. Ce n'est pas une chance d'admission. Les diplômes et relevés n'ont pas été vérifiés. Vérifiez toujours l'appel officiel en cours."

- [ ] **Step 1: Write failing tests.** Load brand files from `public/`, as `tests/shift-report.test.mjs:28` does.
  - `reportContent` for the worked example: 4 fields, `LM-16` first at 90%, score 38, disclaimer present, in both languages.
  - Excluded fields are absent. Null counts leave no count text.
  - A file with empty optional values has no "undefined", "null" or "NaN" in `JSON.stringify(content)`.
  - The PDF starts with `%PDF-`, embeds Poppins, and is under 5 MB.
  - Read the PDF text with `pdfjs-dist/legacy/build/pdf.mjs`: it contains "Économie" and "œuvre" from the test data.
  - A 60-word diploma description and 6 alerts produce more than one page without error.
  - `reportFilename('Zoé Ben Ali')` is `JEEXPERT_Orientation_Zoe_Ben_Ali.pdf`.
- [ ] **Step 2:** Run `node --test tests/orientation-report-pdf.test.mjs`. Expected: FAIL.
- [ ] **Step 3:** Implement. Keep each card whole when it fits on a page; split longer text across pages.
- [ ] **Step 4:** Run it again. Expected: PASS.
- [ ] **Step 5:** Create one English and one French sample in the scratchpad, render every page to an image, and check for overlap, cut text and lonely headings. Fix what is found.
- [ ] **Step 6:** Commit: `feat(orientation): create the report PDF in the dashboard`.

### Task 5: Rapport screen, and removal of the prompt

**Files:** Modify `ReportStep.jsx`, `OrientationItalyPage.jsx`, `orientationItaly.css`, `RequestsModal.jsx`, `OperationsPage.jsx`, `airtable.js`, `orientationEngine.js`, `orientationMapping.js`, `orientationSteps.js` (comments only) and the orientation tests.

**Interfaces**
- The page owns `excluded: Set<string>`, reset when another student opens. It computes `rec = recommend(data)` and passes `rec`, `excluded`, `onExclude` to `ReportStep`.
- The header score and the report use `scoreWith`, so they always show the same total.
- `ReportStep` no longer receives `copied` or `onCopied`.

**Behaviour**
- Card 1 "Vérifier le profil": language; one row per usable diploma with two selects ("Domaine", "Deuxième domaine"); selects for the first and second choice. A diploma choice writes `diplomas[i].domains`; a wish choice writes the existing `fieldOfStudyPrimary` or `alternativeField`. The original answer stays visible: "« V » non reconnu : choisir".
- Editing a diploma's name in step 2 clears its saved `domains`.
- Card 2 "Filières proposées": live list with checkboxes, reason, counts, "Reconversion" group, alerts and "Créer le PDF".
- "Créer le PDF" is disabled while creating. It is blocked with a visible reason when a ★ field is missing, `needs` is not empty, or no field is selected.
- Creation: save the file, remember the returned record id, build the PDF, upload with that id. Use a ref as a lock against double clicks.
- On failure: "Le PDF n'a pas été créé. Réessaie." or "Le PDF est créé mais n'a pas été ajouté au dossier. Réessaie." The file stays unchanged.
- Fetch `/api/courses` when the step opens, once per page visit, with a 12-second limit. On failure, continue without counts and show nothing alarming.
- After creation, keep a snapshot of the answers and selection. If they change, card 3 shows "Le dossier a changé depuis ce PDF. Crée un nouveau PDF."
- No field at 40 or above: "Aucune filière n'a un lien suffisant avec le profil. Fais vérifier le dossier par un conseiller." Weak wishes are still listed below it.
- Unsupported level: card 2 says "Les filières automatiques existent pour le Bachelor et le Master. Importe un PDF pour ce niveau."
- Card 3 keeps today's list, "Supprimer", "Envoyer" and "Télécharger", plus the link "Importer un PDF".

**Removal**
- `buildPrompt`, `profileForReport`, `buildConversationPrompt`, `markOrientationPromptDate`, the `promptDate` value in requests, and the prompt modal. Rename `missingForPrompt` to `missingForReport`.
- Keep the Airtable column and its field id in `config.js`. Remove the unused `promptDate` entry from `OF`.
- New wording: step hint "Prêt"; side panel "Le rapport est prêt à créer dans l'étape Rapport."; Operations cards "Open a student file, create the orientation report and send the proposal." and "Fill the student file, save it to Airtable and create the orientation report."

- [ ] **Step 1:** Update tests first. Drop the two prompt tests but keep the score checks (90, 98). Compare `toOrientationProfile` directly in the round-trip test, and add `domains` to a diploma there to prove it survives save and load. Remove `promptDate` from the requests test. Add a test that `/claude|prompt/i` matches nothing in `src/lib/orientationItaly`, `src/components/operations/orientationItaly` and `OrientationItalyPage.jsx`.
- [ ] **Step 2:** Run the four orientation test files. Expected: FAIL on the new checks.
- [ ] **Step 3:** Implement the screen and the removal.
- [ ] **Step 4:** Run the four files again, and `npm run build` at the same time. Expected: both PASS.
- [ ] **Step 5:** Check in the browser with a test student, never a real one: "V" to a choice; untick a field; create a PDF; double click; edit after creation; catalogue blocked; read-only account; 375 px width; keyboard only. Ask the user before creating the test student in Airtable, because it is live data.
- [ ] **Step 6:** Commit: `feat(orientation): automatic report replaces the Claude prompt`.

### Task 6: Release check

- [ ] **Step 1:** Run the full suite in two parallel halves and `tests/vercel-routing.test.mjs`. Expected: only the baseline failures below.
- [ ] **Step 2:** Produce `docs/orientation-rules.md` from `FIELDS`: a readable table of every field and its links, for the counsellor to correct.
- [ ] **Step 3:** The counsellor reviews the table and compares ten past students with their existing reports. Apply corrections to `fieldRules.js` and rerun Task 1 and 2 tests.
- [ ] **Step 4:** Commit: `docs(orientation): degree rules for counsellor review`. Push only after the user's go-ahead and the counsellor's approval.

**Baseline on 2026-12-30, before any change:** 466 tests, 464 pass, 2 fail: `tests/ticketing.test.mjs:139` and `tests/student-payment-totals.test.mjs:21`. Neither is related to this work.
