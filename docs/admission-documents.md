# Admission document requests

Operations → Admission documents opens `/operations/admission-documents`. Search for a prospect, select applicable documents and click Add. Admin and Editor can add requests; View can read only. Scholarship documents is a coming-soon card for the next phase.

The catalog mirrors `forms/form-jeexpert/src/app/admission-italy/buildDocList.ts`, including language and baccalaureate transcript variants. It includes all degree levels; staff select only those relevant to the prospect. Display names are retained in French to match Forms.

The authenticated `/api/admission-documents` endpoint reads and appends to the Prospects multiline field Documents demandés (`fld01awcmxCsnW1GS`). It preserves existing content, skips identical requested names and writes no other fields. A stale list is refused before writing. The comparison is not an atomic cross-instance transaction. No upload, email or admission dossier creation occurs.

Tests mock Airtable: `node --test tests/admission-documents.test.mjs`.

## Documents requis (checklist and PDF)

Operations -> Documents -> Admission -> Documents requis, also opened from Preparation. Staff tick documents from the catalog of the JEEXPERT "Documents Admission" PDF (`src/lib/admissionRequirements.js`), or tick a whole level in one click, then save and download the student's PDF (`src/lib/admissionDocumentsPdf.js`).

The list is stored per student in the Prospects field `fldsMJ7gvO2Qz9UzT` as JSON version 2. No other field is written. Lists saved by the former questionnaire (version 1) open already ticked, and their answers are archived under `legacy` on the next save. Versions of the dashboard that predate this change cannot read version 2.

Tests: `node --test tests/admission-requirements.test.mjs`.
