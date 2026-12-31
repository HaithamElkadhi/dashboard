// Vercel serverless proxy for Airtable (production).
// Requests to /api/airtable/* are rewritten (see vercel.json) to this function
// with the Airtable path captured in the `__p` query param. All other query
// params are the real Airtable query (fields[], pageSize, offset, ...).
// Use `__host=content` (set by the /api/airtable-content rewrite) for the
// attachment upload host at content.airtable.com.
// The Authorization header is injected server-side so the token never reaches
// the browser. Configure AIRTABLE_API_KEY in the Vercel project env variables.

import { requireUser, checkOrigin, sendAuthError, airtable, USERS_TABLE, authError } from './_lib/auth.js';
import { commercialProxy } from './_lib/commercial.js';
import { BASE_ID, BK, FIN, PF, EXPENSES_BASE_ID, TABLES } from '../src/lib/config.js';
import { INFORMATION_FILE_FIELD } from '../src/lib/information.js';
const AIRTABLE_API = 'https://api.airtable.com/v0';
const AIRTABLE_CONTENT = 'https://content.airtable.com/v0';
// Tables with an assigned user: the field with the user ID, and the one with the name.
const ASSIGNED = { [TABLES.tasks]: ['Assigned User ID', 'Assigned User Name'], [TABLES.bookings]: [BK.assignedToId, BK.assignedTo], [TABLES.paiements]: [FIN.agentId, FIN.agent], [TABLES.prospects]: [PF.counsellorId, PF.counsellor] };
const ALLOWED = new Set(['GET', 'POST', 'PATCH', 'DELETE']);

export default async function handler(req, res, env = process.env) {
  res.setHeader('cache-control', 'no-store');
  let user;
  try {
    ({ user } = await requireUser(req, env, { allowCommercial: true }));
    if (req.method !== 'GET') checkOrigin(req, env);
  } catch (error) { return sendAuthError(res, error); }
  const token = env.AIRTABLE_API_KEY;
  if (!token) {
    res
      .status(500)
      .json({ error: { message: 'AIRTABLE_API_KEY is not configured' } });
    return;
  }

  const method = req.method || 'GET';
  if (!ALLOWED.has(method)) {
    res.setHeader('Allow', 'GET, POST, PATCH, DELETE');
    res.status(405).json({ error: { message: `Method ${method} not allowed` } });
    return;
  }

  const url = new URL(req.url, 'http://internal');
  const path = url.searchParams.get('__p') || '';
  const host = url.searchParams.get('__host');
  const parts = path.split('/');
  const schema = method === 'GET' && /^meta\/bases\/(app[A-Za-z0-9]+)\/tables$/.test(path) && [BASE_ID, EXPENSES_BASE_ID].includes(parts[2]);
  const data = host !== 'content' &&
    (parts[0] === BASE_ID ? Object.entries(TABLES).filter(([key]) => key !== 'expenses').map(([, value]) => value).includes(parts[1]) : parts[0] === EXPENSES_BASE_ID && parts[1] === TABLES.expenses) &&
    (parts.length === 2 || (parts.length === 3 && /^rec[A-Za-z0-9]+$/.test(parts[2])));
  const upload = host === 'content' && method === 'POST' && [BASE_ID, EXPENSES_BASE_ID].includes(parts[0]) && parts.length === 4 && /^rec[A-Za-z0-9]+$/.test(parts[1]) && /^fld[A-Za-z0-9]+$/.test(parts[2]) && parts[2] !== INFORMATION_FILE_FIELD && parts[3] === 'uploadAttachment';
  if ((!schema && !data && !upload) || (host && host !== 'content')) return res.status(403).json({ error: 'Accès non autorisé.' });
  url.searchParams.delete('__p');
  url.searchParams.delete('__host');
  if (user.isCommercial) {
    try { return res.json(await commercialProxy({ method, path, content: host === 'content', query: url.searchParams, body: req.body }, user, env)); }
    catch (error) { return res.status(error.status || 503).json({ error: { type: 'ACCESS', message: error.status ? error.message : 'Service indisponible. Réessayez.' } }); }
  }
  // Asked for a Commercial only: Airtable does not know them.
  url.searchParams.delete('scope'); url.searchParams.delete('student');
  const qs = url.searchParams.toString();

  const base = host === 'content' ? AIRTABLE_CONTENT : AIRTABLE_API;
  const target = `${base}/${path}${qs ? `?${qs}` : ''}`;

  const headers = { Authorization: `Bearer ${token}` };
  const init = { method, headers };

  if (method === 'POST' || method === 'PATCH') {
    headers['Content-Type'] = 'application/json';
    let body = req.body;
    if (parts[0] === BASE_ID && ASSIGNED[parts[1]] && body) {
      const [idField, nameField] = ASSIGNED[parts[1]];
      try {
        body = typeof body === 'string' ? JSON.parse(body) : body;
        // Resolve the display name on the server; the browser only chooses a user ID.
        const records = body.records || [body];
        for (const record of records) {
          const fields = record.fields;
          if (!fields || !Object.hasOwn(fields, idField)) continue;
          const id = fields[idField];
          if (!id) { fields[nameField] = ''; continue; }
          if (typeof id !== 'string' || !/^rec[A-Za-z0-9]+$/.test(id)) throw authError(400, 'Choisissez un utilisateur du dashboard.');
          const assignee = await airtable(`${USERS_TABLE}/${id}`, { env });
          if (assignee.fields?.is_active !== true) throw authError(400, 'Cet utilisateur est inactif. Choisissez un utilisateur actif.');
          fields[nameField] = assignee.fields.display_name || assignee.fields.username;
        }
      } catch (error) { return sendAuthError(res, error); }
    }
    init.body =
      body == null || body === ''
        ? undefined
        : typeof body === 'string'
          ? body
          : JSON.stringify(body);
  }

  try {
    init.signal = AbortSignal.timeout(30000);
    const airtableRes = await fetch(target, init);
    const body = await airtableRes.text();
    res.status(airtableRes.status);
    res.setHeader(
      'content-type',
      airtableRes.headers.get('content-type') || 'application/json'
    );
    res.setHeader('cache-control', 'no-store');
    res.send(body);
  } catch (err) {
    res
      .status(502)
      .json({ error: { message: `Proxy error: ${String(err)}` } });
  }
}
