import { authError, checkOrigin, requireUser, sendAuthError } from './auth.js';
import { checkAdmissionAccess } from './commercial.js';
import { BASE_ID, TABLES } from '../../src/lib/config.js';
import { PRE_CANDIDATURE_COLUMNS, PRE_CANDIDATURE_TABLE } from '../../src/lib/preCandidatures.js';

const STUDENT_LINK = 'fldf51RFIr5IRB5QH';
const PRE_CANDIDATURE_LINK = 'fldmuqw8yUClozucr';
const CONFIRMED = 'fldiDNV7FblLQ3bhJ';
const isRecordId = value => typeof value === 'string' && /^rec[A-Za-z0-9]{14}$/.test(value);

export default async function handler(req, res, env = process.env) {
  res.setHeader('Cache-Control', 'no-store');
  if (!['GET', 'PATCH'].includes(req.method)) return res.status(405).json({ error: 'Méthode non autorisée.' });

  try {
    const { user } = await requireUser(req, env, { allowCommercial: true });
    const confirming = req.method === 'PATCH';
    if (confirming) checkOrigin(req, env);
    const studentId = confirming ? req.body?.studentId : new URL(req.url, 'http://internal').searchParams.get('studentId');
    if (!isRecordId(studentId)) throw authError(400, 'Étudiant invalide.');
    if (!env.AIRTABLE_API_KEY) throw authError(503, 'Airtable indisponible.');
    await checkAdmissionAccess(user, env, studentId);

    const request = async (path, init = {}) => {
      const response = await fetch(`https://api.airtable.com/v0/${BASE_ID}/${path}`, {
        ...init,
        headers: { Authorization: `Bearer ${env.AIRTABLE_API_KEY}`, 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw authError(503, 'Airtable indisponible. Réessayez dans quelques instants.');
      return response.json();
    };

    if (confirming) {
      const { rowId } = req.body;
      if (!isRecordId(rowId)) throw authError(400, 'Formation invalide.');
      const path = `${PRE_CANDIDATURE_TABLE}/${rowId}`;
      const record = await request(`${path}?returnFieldsByFieldId=true`);
      const students = record.fields?.[STUDENT_LINK] || [];
      if (!students.includes(studentId)) throw authError(404, 'Formation introuvable pour cet étudiant.');
      if (students.length !== 1) throw authError(409, 'Associez cette formation à un seul étudiant dans Airtable avant de la confirmer.');
      if (record.fields[CONFIRMED] !== true) {
        await request(path, { method: 'PATCH', body: JSON.stringify({ fields: { [CONFIRMED]: true }, returnFieldsByFieldId: true }) });
      }
      return res.json({ confirmed: true });
    }

    const student = await request(`${TABLES.prospects}/${studentId}?returnFieldsByFieldId=true`);
    const ids = (student.fields?.[PRE_CANDIDATURE_LINK] || []).filter(isRecordId);
    const rows = [];

    for (let index = 0; index < ids.length; index += 50) {
      const matches = ids.slice(index, index + 50).map(id => `RECORD_ID()='${id}'`);
      const params = new URLSearchParams({
        returnFieldsByFieldId: 'true',
        pageSize: '100',
        filterByFormula: `OR(${matches.join(',')})`,
      });
      for (const field of [...PRE_CANDIDATURE_COLUMNS.map(column => column.id), STUDENT_LINK, CONFIRMED]) {
        params.append('fields[]', field);
      }
      const page = await request(`${PRE_CANDIDATURE_TABLE}?${params}`);
      for (const record of page.records) {
        if (!record.fields[STUDENT_LINK]?.includes(studentId)) continue;
        const fields = Object.fromEntries(PRE_CANDIDATURE_COLUMNS.map(({ id }) => [id, record.fields[id] ?? null]));
        rows.push({ id: record.id, fields, confirmed: record.fields[CONFIRMED] === true });
      }
    }

    return res.json({ rows });
  } catch (error) {
    return sendAuthError(res, error);
  }
}
