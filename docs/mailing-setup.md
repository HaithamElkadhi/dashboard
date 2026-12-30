# Mailing configuration

Mailing uses the existing Resend account and Airtable business base. It creates no additional Vercel function.

Set `RESEND_API_KEY` and at least one sender: `RESEND_FROM`, `RESEND_FROM_CONTACT`, `RESEND_FROM_ECOLE`. The existing `RESEND_FROM_CONTACT_Ecole` variable is also accepted for École. Addresses must be authorized by Resend. Sender keys are `default`, `contact`, and `ecole`.

Run `node scripts/setup-mailing.mjs` to inspect the schema, then `node scripts/setup-mailing.mjs --apply` to create the templates table and missing fields. Applying changes requires the token scopes `schema.bases:read`, `schema.bases:write`, and access to the business base. The script is idempotent, refuses incompatible fields, and prints the two configuration variables to add locally and on Vercel. Never put the API token in client-side variables.

For manual setup, create `Mailing Templates` in the business base with these fields:

| Field | Airtable type |
| --- | --- |
| Name | Single line text (primary field) |
| Subject | Single line text |
| Body | Long text |
| CC | Long text |
| From Key | Single line text |
| Attachments | Attachment (multiple attachments) |

The JEEXPERT business base has been provisioned with `Mailing Templates` (`tbl3MtMKVAmzwKqcj`) and Attachments (`fldMh2yYS25eewHIM`); these are the application defaults. For a different table, override `MAILING_TEMPLATES_TABLE` with its ID or name and `MAILING_ATTACHMENTS_FIELD` with the `fld...` ID of Attachments. The existing Email History table stores successful sends.

Templates and messages allow up to 10 attachments and 2 MiB total decoded bytes. Attachments are stored in Airtable's attachment field; browser responses expose references without remote URLs. Sending resolves those references on the server using bounded downloads from trusted Airtable hosts. Users can add or remove files before sending without modifying the template. Placeholders `{{fullName}}`, `{{firstName}}`, and `{{email}}` are substituted using the selected student's stored details. Messages are sent as plain text.

If a template upload partially fails, reload the templates and inspect the files before retrying. After an uncertain email send, retry the unchanged message with the same idempotency key. A changed message requires a new key. Delivery acceptance is distinct from inbox delivery; bounce and delivery tracking require a future provider webhook.

## System onboarding email

Choose **Système · Bienvenue / Onboarding JEEXPERT** in Operations → Mailing. This bundled template preserves the supplied onboarding HTML and its contact links. Its design cannot be overwritten from the template library. The student’s first name, surname and email come from the selected Airtable record; the formula comes from Proposal’s selected services. A single pending TND payment prefills its amount and due date. When several pending payments exist, select the intended payment explicitly. Overdue payments are included; paid, exempt and foreign-currency payments are excluded.

Formula, due date and amount remain editable for this email, without modifying the student or payment records. Missing or invalid values block sending. The server reloads the student’s identity, renders the canonical HTML with escaped variables, and embeds the official logo using CID. A plain-text alternative is included. The preview uses a sandboxed iframe; the HTML includes responsive styles for narrow screens.

The supplied FR/AR general conditions, portal manual and services brochure are selected by default for onboarding. Their original PDFs are bundled privately under api/_lib/mailing-defaults and resolved server-side from allowlisted references. They can be removed for an individual send. Add the student sheet and invoice as needed. The email displays only the fixed five-document checklist; attachment filenames are not inserted into the message. The student portal is https://student.jeexpert.com. Onboarding supports 6 MiB total attachments including the embedded logo, with at most 2 MiB of manually uploaded files per send. Ordinary templates retain their 2 MiB limit. No emails are sent automatically when a student or template is selected.

**Facture et Contrat** is the plain welcome email. It uses the same variables, attaches the general conditions and brochure by default (neither the portal manual nor the saved Proposal, which can still be ticked), and is sent as `text` only: no HTML part and no logo, so it reads like a personal message. It has the same protections as the HTML template.

When an onboarding student is selected, their saved Proposal is selected automatically when available. The PDF is generated from the latest saved student data using the same branded generator as the Proposal page. It can be unchecked or removed for that send. A missing saved proposal is reported rather than inventing a proposal date.

The student-document section lists invoices from all linked payments, including paid payments and currencies other than TND. Each existing PDF in the payment’s invoice field can be selected separately. When no invoice PDF is stored, a selectable invoice is generated from that payment using the same generator as Payments. Check the invoices to attach; none are selected automatically. Changing student removes the previous student’s Proposal and invoices while preserving the standard documents and manually uploaded files.

Only document references travel from the browser. At send time the server reloads student and payment records, checks their actual Airtable record links, and resolves or generates the selected PDFs. Stored invoice downloads are limited to trusted Airtable hosts, without redirects and with a byte limit. Student documents cannot be saved into reusable text templates. All generated and stored PDFs count toward the 6 MiB email limit. Operations bundles the local Poppins fonts and logo explicitly for server-side PDF generation.

## Totaux des factures sélectionnées

Toutes les factures cochées sont jointes. Le montant à payer est recalculé depuis l’ensemble de la sélection, groupé par devise (ex. 1 200 TND + 300 EUR). Plusieurs PDF du même paiement ne comptent qu’une fois dans les totaux; chaque fichier sélectionné reste joint. Retirer une facture, y compris via le bouton Retirer, recalcule les totaux. Sans facture sélectionnée, la saisie manuelle propose une devise explicite (TND par défaut).

Les descriptions sélectionnées préremplissent la formule et la première date d’échéance disponible préremplit la date. Ces deux textes restent ajustables. À l’envoi, le serveur relit les factures liées à l’étudiant et recalcule leurs montants et devises; les totaux fournis par le navigateur ne font pas autorité. Le HTML et le texte simple affichent les mêmes devises, sans suffixe DT fixe.

## Documents d’admission

**Documents d’admission** is a protected text-only email with no payment information. It always carries the student's own list, generated at send time from the ticks saved in Documents requis, plus the moussadaka guide and the list of sworn translators. Without a saved list the page links to Documents and the server refuses the send.

## Nos coordonnées

**Nos coordonnées** (`src/lib/mailingContact.js`) gives the office address, hours, phone numbers, website and Facebook page. It is plain text, can be sent to a client or to anybody else, and can be adapted before each send. The page cannot overwrite it: change the file, or save an adapted copy as a new model.

## Onboarding : Proposal et Tarifs

Text-only email for a client of the database. It always carries the latest PDF saved by Orientation — Italy (called "Proposal" with clients), plus the services brochure, the service fees and the universities table. Without an orientation PDF the send is refused; the page warns when the client's answers changed after the PDF was made.

The fees and the universities table are `service-fees.pdf` and `universities-table.pdf` in `api/_lib/mailing-defaults`. To replace one, overwrite the file and update its size in `src/lib/mailingAttachments.js`. The table shows the statuses of 21 December 2026, so it needs regular updates.
