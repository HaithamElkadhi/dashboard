# Dashboard roles

The Users table in authentication base `appVHjUwJBU3wGrOW` has a `role` single-select field: **Admin**, **Editor**, **View**.

- Admin: business writes and user management.
- Editor: existing business access, without user management.
- View: read all modules, details, history, documents and public user information; search, filters, navigation and downloads remain available. Can open WhatsApp using the existing number and append a student contact (date and reason). Other creates, updates, deletes, assignments, uploads, ticket comments and emails are blocked.

Admin → Users supports selecting a role when creating an account and changing another account's role. Your own admin access cannot be removed here. The legacy `is_admin` checkbox is synchronized when roles are changed through the app. An explicit `role` always wins; blank roles retain legacy access. Unknown roles cannot write.

Business endpoints enforce write authorization centrally in `requireUser`, including proxy uploads and email sending. Session logout is explicitly permitted. Account permissions are read from Airtable per request, rather than copied into session records. Returning to the browser refreshes the visible role without forcing a logout.

The contact exception uses only `POST /api/student-contact`. The server reads the current student, rejects stale history and extra fields, preserves existing entries and writes only contact history and latest-contact date. Generic proxy writes remain blocked for View. Requests are serialized per student within a function instance; Airtable does not offer atomic compare-and-swap across function instances.

Only the contact form and its submit button carry `data-view-contact`, which exempts them from the UI read-only guard. No other editing surface should use this marker.

The UI disables native editing forms and explicitly marked `data-write` controls. New inline mutations must carry `data-write`; new forms are read-only by default. Dragging task cards is disabled. Read controls and download links must not be placed inside a write-marked container. This UI is additional protection; the API gate remains authoritative.

Existing accounts were migrated: jeexpert → Admin, nada → Editor. No View user was created or existing account downgraded.

Information (`/information`, `/api/information`): every role reads and downloads the shared documents. Admin and Editor add files (PDF, Office, images, text, CSV, ZIP; 3 MB at most; list in `src/lib/information.js`); an Editor changes or deletes only their own, an Admin all of them. A Commercial and a View never write there. Everyone except View can send a document through Mailing. The table is created by `scripts/setup-information.mjs`; files go through the app, Airtable links are never given to the browser.

Admission (`/admission`): the candidates of Students, with the counsellor who follows each admission file. Admin and Editor assign; View reads; a Commercial can be chosen as counsellor and then reaches only the candidates given to them, never the others. The server compares `counsellorId` with the account on every call (`requireOwnAdmission` in `api/_lib/commercial.js`; the lists ask Airtable with `scope=admission`), so a file taken back is closed at once. On these files a Commercial handles the applications, preparation, documents, contacts, scholarship, personal details and accounts (passwords are never sent to them). They cannot assign, delete a student or a document, or change the situation and its dates. The browser sends only the user ID, the server checks that the account is active and writes the name. The two Prospects fields are created by `scripts/setup-admission-counsellor.mjs`.
