import { createHash } from 'node:crypto';
import { authError } from './auth.js';
import { PF } from '../../src/lib/config.js';
import { ADMISSION_REQUIREMENTS_FIELD as F, readSavedSelection, selectedDocuments, validateSelection } from '../../src/lib/admissionRequirements.js';

const pending = new Map();
const version = fields => createHash('sha256').update(JSON.stringify(fields[F] ?? null)).digest('hex');
function read(record) {
  const fields = record.fields || {};
  let saved = null, selected = [];
  if (fields[F]) {
    try { saved = JSON.parse(fields[F]); selected = readSavedSelection(saved); }
    catch { throw authError(409, 'La liste enregistrée est illisible. Contactez un administrateur pour la vérifier.'); }
  }
  return { saved, result: {
    student: { id: record.id, fullName: fields[PF.fullName] || '' },
    configured: Boolean(saved), selected, documents: selectedDocuments(selected), expected: version(fields),
    updatedAt: saved?.updatedAt || '', updatedBy: saved?.updatedBy || '',
  } };
}

export async function admissionRequirements(req, res, { request, studentId, user }) {
  if (req.method === 'GET') return res.json(read(await request()).result);
  const body = req.body || {};
  if (Object.keys(body).some(key => !['action', 'studentId', 'selected', 'expected'].includes(key)) || !/^[a-f0-9]{64}$/.test(body.expected || '')) throw authError(400, 'Requête de liste invalide.');
  let selected;
  try { selected = validateSelection(body.selected); } catch (error) { throw authError(400, error.message); }
  const operation = (pending.get(studentId) || Promise.resolve()).catch(() => {}).then(async () => {
    const current = await request();
    if (version(current.fields || {}) !== body.expected) throw authError(409, 'La liste a été modifiée entre-temps. Fermez puis rouvrez Documents requis avant de réessayer.');
    const { saved } = read(current);
    // Answers of the former questionnaire stay archived next to the new list.
    const legacy = saved?.version === 1 ? saved : saved?.legacy;
    const documents = selectedDocuments(selected).map(({ id, name }) => ({ id, name }));
    return read(await request('PATCH', { [F]: JSON.stringify({
      version: 2, selected, documents, updatedAt: new Date().toISOString(), updatedBy: `${user.displayName} (${user.username})`, ...(legacy ? { legacy } : {}),
    }) })).result;
  });
  pending.set(studentId, operation);
  try { return res.json(await operation); } finally { if (pending.get(studentId) === operation) pending.delete(studentId); }
}
