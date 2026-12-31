// Creates the « Information Documents » table. Dry run by default: node scripts/setup-information.mjs [--apply]
import { readFileSync, existsSync } from 'node:fs';
import { BASE_ID } from '../src/lib/config.js';
if (existsSync('.env')) for (const line of readFileSync('.env', 'utf8').split(/\r?\n/)) {
  const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
  if (match && !process.env[match[1]]) process.env[match[1]] = match[2].trim().replace(/^(['"])(.*)\1$/, '$2');
}
const token = process.env.AIRTABLE_API_KEY;
if (!token) throw new Error('AIRTABLE_API_KEY required with schema.bases:read and schema.bases:write scopes.');
const NAME = 'Information Documents';
const root = `https://api.airtable.com/v0/meta/bases/${BASE_ID}/tables`;
async function request(method = 'GET', body) {
  const response = await fetch(root, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`Information schema setup failed (${response.status}): ${await response.text()}`);
  return response.json();
}
const fields = [
  { name: 'Name', type: 'singleLineText' },
  { name: 'Description', type: 'multilineText' },
  { name: 'File', type: 'multipleAttachments' },
  { name: 'Added By', type: 'singleLineText' },
  { name: 'Added By ID', type: 'singleLineText' },
];
let table = (await request()).tables.find(item => item.name === NAME);
if (table) console.log(`${NAME} already exists.`);
else if (!process.argv.includes('--apply')) { console.log(`Would create ${NAME} with: ${fields.map(field => field.name).join(', ')}. Run with --apply.`); process.exit(0); }
else table = await request('POST', { name: NAME, fields });
console.log(`INFORMATION_TABLE=${table.id}`);
console.log(`INFORMATION_FILE_FIELD=${table.fields.find(field => field.name === 'File').id}`);
