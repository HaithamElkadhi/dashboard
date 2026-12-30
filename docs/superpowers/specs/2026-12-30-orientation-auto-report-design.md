# Orientation Italie: automatic report with fixed rules

Status: design approved on 2026-12-30 (fixed rules, no AI). Nothing is built yet.

## Intent

Stop using Claude and the copied prompt. The dashboard calculates the recommendations and creates the PDF itself, from rules JEEXPERT controls.

**Goals**
- One click creates the PDF and adds it to the student's file.
- No AI service, no key, no cost per report.
- The same answers always give the same result, and every recommendation shows its reason.

**Non-goals (first version)**
- Online research about the student's school or programme.
- Reading transcripts or CVs.
- Labour-market demand: there is no reliable source for it in the dashboard.
- Recommendations for Researcher, PhD and Formation Prof. Bachelor and Master only.
- Starting a report without a click, or sending it automatically.

**Must never happen**
- A guess is presented as a fact. An unrecognised diploma is asked about, not guessed.
- The report presents a field match as a chance of admission.
- A report reaches a student without a person choosing to send it.

## Interface: the "Rapport" step

**Card 1, "Vérifier le profil"**
- Report language: Anglais or Français.
- "Diplôme reconnu comme": one or two domains from the existing domain list, prefilled from the diploma name.
- "Domaine souhaité" and "Deuxième choix": prefilled when the answer matches the list. "V" matches nothing, so the counsellor must choose.
- Missing ★ fields are listed, as today.

**Card 2, "Filières proposées"**
- Updates immediately when card 1 changes.
- Each field shows its name, Italian class, "Lien avec le profil" (%), the reason, and the number of courses in the JEEXPERT catalogue, including those taught in English.
- Every field has a checkbox. The counsellor can leave one out of the PDF. At least one must stay selected.
- Shows the total score and alerts.
- "Créer le PDF" creates the report and adds it to the file.

**Card 3, "Donner la Proposal"**
- PDF list, "Envoyer" and "Télécharger", as today.
- "Importer un PDF" stays as a small link, needed for the levels not covered.

"Copier le prompt", "Voir" and all mentions of Claude are removed.

## Rules

### 1. Field table

One entry per proposed field:
- name in French and English
- Bachelor class or Master class, for example `LM-16`
- domains with a **direct**, **close** or **partial** link
- related job keywords
- one short description in French and English
- an admission note when needed, for example an entrance test

The first version covers the 35 domains already suggested in the form. The table lives in one file, `src/lib/orientationItaly/fieldRules.js`. A JEEXPERT counsellor reviews every entry before release.

### 2. Recognising answers

- Compare names without capitals, accents or punctuation, using a list of synonyms.
- A diploma may match two domains: "Économie finance" gives Économie and Finance et comptabilité.
- No match means the counsellor chooses from the list.
- The choice is saved with the diploma, so it is asked once.

### 3. "Lien avec le profil", out of 100

| Part | Points |
|---|---|
| Studies | direct 70, close 50, partial 30, none 0 |
| Student's wish | first choice 20, second choice 14, close to a choice 10, otherwise 0 |
| Work experience | related job 10, otherwise 0 |

Use the best diploma link. Marks, language and age are not counted here because the existing total score already counts them.

### 4. Which fields appear

- Only fields for the student's target level.
- Up to 6 fields scoring at least 40, highest first. Ties: studies link first, then name.
- A first or second choice below 40 is still shown, with "Prérequis insuffisants". It is never hidden silently.
- If work experience links to another domain and the student has not refused a career change, add up to 2 fields under "Reconversion".
- If nothing reaches 40, say so and suggest a counsellor review.

### 5. Score and alerts

- The current score out of 100 stays. The best selected field replaces the fixed 10/20 estimate for "Cohérence du projet".
- All existing alerts stay. New alerts:
  - wish has no link with the studies
  - Licence marked both completed and ongoing
  - entrance test required
  - experience row has no organisation, dates or description; it then earns no points
- If a student wants English courses, fields with none in the catalogue show a warning.

### Worked example

An economics and finance Licence, 11/20, wish "Finance et comptabilité":

| Field | Studies | Wish | Link |
|---|---|---|---|
| LM-16 Finanza | 70 | 20 | 90% |
| LM-56 Scienze dell'economia | 70 | 10 | 80% |
| LM-77 Scienze economico-aziendali | 50 | 10 | 60% |
| LM-83 Scienze statistiche, attuariali e finanziarie | 30 | 10 | 40% |

Total score: 13 (marks) + 0 (language) + 18 (field) + 7 (timeline and age) = **38/100**. This shows why the link percentage must not be read as an admission chance.

## The PDF

Same JEEXPERT layout and order as today, with these changes:
- The profile summary is built from set sentences using the student's answers.
- The reason for each field is built from the matched rule.
- "Demand" is removed.
- "Programme check (online)" is replaced by the number of matching catalogue courses, with a note that the current call must be checked.
- A note explains that the link is not an admission chance.

## Technical decisions

- Everything runs in the browser with the installed `jspdf` and the existing upload to "Orientation — Report". No new server function.
- Course counts come from the existing `/api/courses`. On 2026-12-30 the local catalogue copy held 7,894 courses. If it is unavailable, or the user has no access to it, the report is created without counts.
- The catalogue includes private universities and has no admission requirements. Counts are therefore labelled "cours dans le catalogue JEEXPERT", never "public" or "eligible".
- New modules: `fieldRules.js` (table), `recommend.js` (rules), `reportPdf.js` (PDF).
- Remove the prompt builder, its tests and the prompt date from this page. Keep the Airtable column and its old values.
- Same access as adding an orientation PDF today.

## Approaches considered

| Approach | Outcome |
|---|---|
| A. The dashboard calls Claude | Not chosen: paid, and still uses Claude |
| B. Another AI provider | Not chosen: paid, and quality must be tested again |
| **C. Fixed rules** | **Chosen by the user.** Free, instant and predictable; the rule table must be reviewed and maintained |

## Tests

- Domain recognition, including accents, two-domain diplomas and "V".
- Points, thresholds, ties, career change and the worked example above.
- Every table entry: both languages, valid class for its level, known domains.
- Every one of the 35 domains gives at least one Bachelor and one Master field.
- PDF in both languages with long text and accents, checked visually.
- No request to an AI service.
- Ten past students compared with their existing reports by a counsellor before release.
