// Copy the old Prospection leads and calls into the CRM table with source LOST2026.
// Dry run by default (prints what it would do). Add --apply to write. Safe to re-run:
// leads/calls already copied (Prospection Lead ID / Prospection Call ID) are skipped.
// Nothing is deleted from the old Prospection tables.
import { readFileSync, existsSync } from 'node:fs';
import { PROSPECTION_BASE, LEADS_TABLE, CALLS_TABLE, normalizeLead } from '../src/lib/prospection.js';
import { FACEBOOK_ADS_TABLE, FACEBOOK_CALLS_TABLE, FACEBOOK_ADS_FIELDS as F, FACEBOOK_CALL_FIELDS as C } from '../src/lib/facebookAds.js';
import { planLeads, crmCallFields, callLeadId } from '../src/lib/prospectionMigration.js';

for (const file of ['.env', '.env.local']) if (existsSync(file)) for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
  const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
  if (match && !process.env[match[1]]) process.env[match[1]] = match[2].trim().replace(/^(['"])(.*)\1$/, '$2');
}
const token = process.env.AIRTABLE_PROSPECTION_TOKEN || process.env.AIRTABLE_API_KEY;
if (!token) { console.error('AIRTABLE_PROSPECTION_TOKEN / AIRTABLE_API_KEY manquant.'); process.exit(1); }
const apply = process.argv.includes('--apply');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function airtable(path, method = 'GET', body) {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(`https://api.airtable.com/v0/${PROSPECTION_BASE}/${path}`, {
      method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    await sleep(250); // stay under 5 requests / second
    if (response.status === 429 && attempt < 5) { await sleep(30000); continue; }
    if (!response.ok) throw new Error(`Airtable ${method} ${path.split('?')[0]} → ${response.status} ${await response.text()}`);
    return response.json();
  }
}
async function listAll(table, byId = false) {
  const records = []; let offset;
  do {
    const query = new URLSearchParams({ pageSize: '100', ...(byId ? { returnFieldsByFieldId: 'true' } : {}) });
    if (offset) query.set('offset', offset);
    const page = await airtable(`${table}?${query}`);
    records.push(...page.records); offset = page.offset;
  } while (offset);
  return records;
}
async function createAll(table, fieldsList) {
  const created = [];
  for (let i = 0; i < fieldsList.length; i += 10) {
    const result = await airtable(table, 'POST', { typecast: false, returnFieldsByFieldId: true, records: fieldsList.slice(i, i + 10).map(fields => ({ fields })) });
    created.push(...result.records);
  }
  return created;
}

const [oldLeads, oldCalls, crmRecords, crmCalls] = await Promise.all([
  listAll(LEADS_TABLE), listAll(CALLS_TABLE), listAll(FACEBOOK_ADS_TABLE, true), listAll(FACEBOOK_CALLS_TABLE, true),
]);
const crm = crmRecords.map(r => ({ id: r.id, phone: r.fields[F.phone] || '', prospectionLeadId: r.fields[F.prospectionLeadId] || '',
  name: [r.fields[F.firstName], r.fields[F.lastName]].filter(Boolean).join(' ') }));
console.log(`Prospection : ${oldLeads.length} leads, ${oldCalls.length} appels. CRM : ${crm.length} leads, ${crmCalls.length} appels.`);

const { create, duplicates, target } = planLeads(oldLeads, crm);
console.log(`À créer : ${create.length} leads (source LOST2026). Déjà copiés : ${oldLeads.length - create.length - duplicates.length}.`);
console.log(`Doublons (déjà dans le CRM, non recréés) : ${duplicates.length}`);
for (const { record, crmLeadId, reason } of duplicates) {
  const lead = normalizeLead(record);
  console.log(`  - ${lead.name || '(sans nom)'} · ${lead.phone} → CRM ${crmLeadId} (${reason})`);
}
const noPhone = create.filter(({ fields }) => !fields[F.phone]).length;
if (noPhone) console.log(`Sans téléphone : ${noPhone} (copiés quand même).`);

const copiedCalls = new Set(crmCalls.map(r => r.fields[C.prospectionCallId]).filter(Boolean));
const callsToCopy = oldCalls.filter(call => !copiedCalls.has(call.id));
console.log(`Appels à copier : ${callsToCopy.length} (déjà copiés : ${copiedCalls.size}).`);

if (!apply) { console.log('\nSimulation uniquement. Relancer avec --apply pour écrire dans Airtable.'); process.exit(0); }

const createdLeads = await createAll(FACEBOOK_ADS_TABLE, create.map(item => item.fields));
for (const record of createdLeads) target.set(record.fields[F.prospectionLeadId], record.id);
for (const { record, crmLeadId } of duplicates) target.set(record.id, crmLeadId);
console.log(`Leads créés : ${createdLeads.length}`);

const crmById = new Map(crm.map(lead => [lead.id, lead]));
for (const record of createdLeads) crmById.set(record.id, { id: record.id, phone: record.fields[F.phone] || '',
  name: [record.fields[F.firstName], record.fields[F.lastName]].filter(Boolean).join(' ') });
const callFields = [], orphans = [];
for (const call of callsToCopy) {
  const crmLead = crmById.get(target.get(callLeadId(call, oldLeads)));
  if (crmLead) callFields.push(crmCallFields(call, crmLead)); else orphans.push(call.id);
}
const createdCalls = await createAll(FACEBOOK_CALLS_TABLE, callFields);
console.log(`Appels copiés : ${createdCalls.length}${orphans.length ? ` · sans lead retrouvé (ignorés) : ${orphans.length}` : ''}`);
