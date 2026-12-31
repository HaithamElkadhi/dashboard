import { requireUser, checkOrigin, authError, sendAuthError } from './auth.js';
import { BASE_ID } from '../../src/lib/config.js';
import { INFORMATION_TABLE, INFORMATION_FILE_FIELD, MAX_DOCUMENT_BYTES, MAX_NAME, MAX_DESCRIPTION, ACCEPTED_TEXT, fileKind } from '../../src/lib/information.js';

const validId = value => typeof value === 'string' && /^rec[A-Za-z0-9]+$/.test(value);
const canAdd = user => user.canWrite && !user.isCommercial;
const canEdit = (user, record) => canAdd(user) && (user.isAdmin || record.fields?.['Added By ID'] === user.id);

async function airtable(path, env, method = 'GET', fields) {
  const response = await fetch(`https://api.airtable.com/v0/${BASE_ID}/${INFORMATION_TABLE}${path}`, { method, headers: { Authorization: `Bearer ${env.AIRTABLE_API_KEY}`, 'Content-Type': 'application/json' }, ...(fields ? { body: JSON.stringify({ fields }) } : {}), signal: AbortSignal.timeout(20000) });
  if (response.status === 404 && path.startsWith('/')) throw authError(404, 'Ce document n’existe plus. Rechargez la page.');
  if (!response.ok) throw authError(503, method === 'GET' ? 'Les documents n’ont pas pu être chargés. Réessayez.' : 'Enregistrement non confirmé. Rechargez la page avant de réessayer.');
  return response.json();
}
/** What the browser sees: never the private Airtable link. */
function describe(record, user) {
  const { fields } = record, file = fields.File[0];
  return { id: record.id, name: fields.Name || file.filename, description: fields.Description || '', filename: file.filename, size: file.size || 0, addedBy: fields['Added By'] || '', addedAt: record.createdTime, canEdit: canEdit(user, record) };
}
/** The file itself, read again each time because Airtable links expire. Also used by Mailing. */
export async function readInformationFile(id, env) {
  if (!validId(id)) throw authError(400, 'Document invalide.');
  const file = (await airtable(`/${id}`, env)).fields?.File?.[0];
  if (!file) throw authError(404, 'Ce document n’a pas de fichier.');
  const unreadable = () => authError(503, 'Le fichier n’a pas pu être lu. Réessayez.');
  const url = new URL(file.url);
  if (url.protocol !== 'https:' || url.username || url.password || !/^(?:[a-z0-9-]+\.)*(?:airtableusercontent\.com|dl\.airtable\.com)$/.test(url.hostname)) throw unreadable();
  const download = await fetch(url.href, { redirect: 'error', signal: AbortSignal.timeout(20000) });
  if (!download.ok || Number(download.headers.get('content-length')) > MAX_DOCUMENT_BYTES) throw unreadable();
  const chunks = []; let size = 0;
  for await (const chunk of download.body) { size += chunk.length; if (size > MAX_DOCUMENT_BYTES) throw unreadable(); chunks.push(Buffer.from(chunk)); }
  return { filename: file.filename, buffer: Buffer.concat(chunks) };
}
function readText({ name, description }) {
  if (typeof name !== 'string' || !name.trim() || name.trim().length > MAX_NAME) throw authError(400, `Donnez un nom au document (${MAX_NAME} caractères maximum).`);
  if (typeof description !== 'string' || description.trim().length > MAX_DESCRIPTION) throw authError(400, `Description trop longue (${MAX_DESCRIPTION} caractères maximum).`);
  return { Name: name.trim(), Description: description.trim() };
}
function checkFile({ filename, content }) {
  if (typeof filename !== 'string' || filename.length > 200 || /[\r\n/\\]/.test(filename) || !fileKind(filename)) throw authError(400, `Choisissez un fichier ${ACCEPTED_TEXT}.`);
  if (typeof content !== 'string' || !content || content.length % 4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(content)) throw authError(400, 'Fichier invalide.');
  const buffer = Buffer.from(content, 'base64');
  if (buffer.length > MAX_DOCUMENT_BYTES) throw authError(400, 'Ce fichier dépasse 3 Mo.');
  const { start, label } = fileKind(filename);
  if (start ? !buffer.toString('hex', 0, 16).startsWith(start) : buffer.includes(0)) throw authError(400, `Le contenu de ce fichier ne correspond pas à son extension (${label}). Ouvrez-le, enregistrez-le de nouveau, puis réessayez.`);
}
async function add(body, user, env) {
  const text = readText(body); checkFile(body);
  const saved = await airtable('', env, 'POST', { ...text, 'Added By': user.displayName || user.username, 'Added By ID': user.id });
  let uploaded = false;
  try {
    uploaded = (await fetch(`https://content.airtable.com/v0/${BASE_ID}/${saved.id}/${INFORMATION_FILE_FIELD}/uploadAttachment`, { method: 'POST', headers: { Authorization: `Bearer ${env.AIRTABLE_API_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ contentType: fileKind(body.filename).type, filename: body.filename, file: body.content }), signal: AbortSignal.timeout(30000) })).ok;
  } catch { /* Removed below. */ }
  if (!uploaded) {
    await airtable(`/${saved.id}`, env, 'DELETE').catch(() => {}); // without a file it stays hidden from the list anyway
    throw authError(503, 'Le document n’a pas été ajouté : l’envoi du fichier a échoué. Réessayez.');
  }
  const record = await airtable(`/${saved.id}`, env).catch(() => null);
  if (!record?.fields?.File?.length) throw authError(503, 'Document enregistré, mais pas encore visible. Rechargez la page avant de réessayer.');
  return describe(record, user);
}
export default async function handler(req, res, env = process.env) {
  res.setHeader('Cache-Control', 'no-store');
  if (!['GET', 'POST'].includes(req.method)) return res.status(405).json({ error: 'Method not allowed.' });
  try {
    const { user } = await requireUser(req, env, { allowCommercial: true });
    if (req.method === 'GET') {
      const params = new URL(req.url, 'http://internal').searchParams;
      if (params.has('file')) {
        const { filename, buffer } = await readInformationFile(params.get('file'), env), kind = fileKind(filename);
        res.setHeader('Content-Type', kind?.type || 'application/octet-stream');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Content-Disposition', `${params.has('download') || !kind?.view ? 'attachment' : 'inline'}; filename="${filename.replace(/[^\w .()-]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(filename).replace(/['()*]/g, char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)}`);
        return res.send(buffer);
      }
      const records = []; let offset;
      do { const page = await airtable(`?${new URLSearchParams({ pageSize: '100', ...(offset ? { offset } : {}) })}`, env); records.push(...page.records); offset = page.offset; } while (offset);
      return res.json({ canAdd: canAdd(user), documents: records.filter(record => record.fields?.File?.length).sort((a, b) => b.createdTime.localeCompare(a.createdTime)).map(record => describe(record, user)) });
    }
    checkOrigin(req, env);
    if (!canAdd(user)) throw authError(403, 'Seuls les Admin et les Editor peuvent ajouter ou modifier un document.');
    const body = req.body || {};
    if (body.action === 'add') return res.json({ document: await add(body, user, env) });
    if (!['update', 'delete'].includes(body.action) || !validId(body.id)) throw authError(400, 'Action invalide.');
    const record = await airtable(`/${body.id}`, env);
    if (!canEdit(user, record)) throw authError(403, 'Vous pouvez modifier ou supprimer seulement les documents que vous avez ajoutés.');
    if (body.action === 'delete') { await airtable(`/${body.id}`, env, 'DELETE'); return res.json({ deleted: body.id }); }
    return res.json({ document: describe(await airtable(`/${body.id}`, env, 'PATCH', readText(body)), user) });
  } catch (error) { return sendAuthError(res, error); }
}
