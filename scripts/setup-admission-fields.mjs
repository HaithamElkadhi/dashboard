// Adds three text fields to the Prospects table: folder status chosen by hand, translation progress, place of deposit.
// Dry run by default: node scripts/setup-admission-fields.mjs [--apply]
import { readFileSync, existsSync } from 'node:fs';
import { BASE_ID, TABLES } from '../src/lib/config.js';
if (existsSync('.env')) for (const line of readFileSync('.env', 'utf8').split(/\r?\n/)) {
  const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
  if (match && !process.env[match[1]]) process.env[match[1]] = match[2].trim().replace(/^(['"])(.*)\1$/, '$2');
}
const token = process.env.AIRTABLE_API_KEY;
if (!token) throw new Error('AIRTABLE_API_KEY required with schema.bases:read and schema.bases:write scopes.');
const root = `https://api.airtable.com/v0/meta/bases/${BASE_ID}/tables`;
async function request(path = '', body) {
  const response = await fetch(root + path, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`Admission schema setup failed (${response.status}): ${await response.text()}`);
  return response.json();
}
const table = (await request()).tables.find(item => item.id === TABLES.prospects);
const similar = table.fields.filter(field => /folder|dossier|deposit|dépôt|translat|traduc/i.test(field.name));
if (similar.length) console.log(`Close names in ${table.name}: ${similar.map(field => `${field.name} (${field.type}, ${field.id})`).join('; ')}`);
for (const [key, name] of [['FOLDER_STATUS_FIELD', 'Admission Folder Status'], ['TRANSLATION_FIELDS.progress', 'Preparation Translation Progress'], ['DEPOSIT_FIELDS.place', 'Preparation Deposit Place']]) {
  let field = table.fields.find(item => item.name === name);
  if (!field && !process.argv.includes('--apply')) { console.log(`Would add "${name}" (singleLineText) to ${table.name}. Run with --apply.`); continue; }
  field ||= await request(`/${table.id}/fields`, { name, type: 'singleLineText' });
  console.log(`${key}: '${field.id}'`);
}
