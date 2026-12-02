import { existsSync } from 'node:fs';
import { AUTH_BASE } from '../api/_lib/auth.js';

if (existsSync('.env')) process.loadEnvFile('.env');
const token = process.env.AIRTABLE_AUTH_TOKEN || process.env.AIRTABLE_API_KEY;
if (!token) throw new Error('Configurez AIRTABLE_AUTH_TOKEN ou AIRTABLE_API_KEY.');
const name = 'JEEXPERT Access';
const fields = [{ name: 'Name', type: 'singleLineText' }, { name: 'Registry', type: 'multilineText' }];
const url = `https://api.airtable.com/v0/meta/bases/${AUTH_BASE}/tables`;
async function request(method, body) {
  const response = await fetch(url, {
    method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body), signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`Configuration Airtable refusée (HTTP ${response.status}).`);
  return response.json();
}

try {
  const schema = await request('GET');
  const existing = schema.tables.find(table => table.name === name);
  if (existing && fields.some(field => !existing.fields.some(item => item.name === field.name && item.type === field.type))) {
    throw new Error('La table existe avec des champs incompatibles.');
  }
  if (!existing) await request('POST', { name, fields });
  console.log(`Table ${name} prête.`);
} catch (error) {
  console.error(error.cause?.code || error.message);
  process.exitCode = 1;
}
