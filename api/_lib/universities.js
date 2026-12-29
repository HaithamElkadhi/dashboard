import { BASE_ID } from '../../src/lib/config.js';
import { parseVerification, todayKey, verificationResult, verificationText } from '../../src/lib/universities.js';
import { buildPlan, nameKey, parseSource, SOURCE_URL } from '../../src/lib/universitySource.js';
import { authError, checkOrigin, digest, requireAdmin, requireUser, sendAuthError } from './auth.js';

const UNIVERSITIES_TABLE = 'tblIFAWo1BkhmssDO';
const SESSIONS_TABLE = 'tblhzlQZzb3zRqVHk'; // "Hussein DB": also contains formations, never read nor written here
const U = {
  name: 'fldl5u5qmzaNbg3pi', source: 'fldpifVxNZ3aH2qG1', frenchName: 'fld24RvDjUHxe7lnl', city: 'fldlGHrq1Xbm1s398', region: 'fld5TmTsOlidbpucB',
  official: 'fldpgtA5HOfwU8AYe', result: 'fld28EFHmCuRNBagV', summary: 'flddtEvEebteifEjg', verifiedAt: 'fldbSDwGUtJWrdCTE',
};
const S = {
  title: 'fldMwJWPiPlrjRPo0', type: 'fldYkxpXwRI1TDF9V', sourceName: 'fldw2mDuRGa4PmriK', university: 'fldzsVa1hXMO3ybVa', call: 'fldR0jUhkl4zsaSCW',
  opening: 'fldTMGTstbdvu3Hu8', deadline: 'fldiqz9iqZMZOBiJ1', estimated: 'fldbBRIC5SuwdBbSI', alreadyOpen: 'fldfRYErCj5gsUtT6', note: 'fldJIMvyMMoOyBzia',
  openingText: 'fld3zaIH27AgnAgC9', deadlineText: 'fldAHWw4DrrZNHPyf', fees: 'flddDRfjfWAOlUJKA', feesText: 'fldlExjwBsI6Hz859',
  english: 'fldeBlU1RQZl88iUQ', englishText: 'fldkvOlt5pgeOE9eh', cgpa: 'fld0kvFmT5xtzWC5s', cgpaText: 'fldqqZjxotKiV5DN9', cimea: 'fldvHhv5JW3WFvOp4',
  link: 'fld4m2Adut6alcJns', linkType: 'fld43RDYiQHr4F1nT', guide: 'fld2AwPnZH5ez1SFL', method: 'fldKKkE88qBGfrkiq', notes: 'fldH9tOPAcuHrZtPu',
  links: 'fldV9rYM4cLnbdDdF', year: 'fldvRHwI2qPhxPMGS', sourceUrl: 'fld0Lz8eeKQwDy7Fm', sourceId: 'fldcvJ6uUE4wTDTgt', trust: 'fldw2DmtXxhJ7Wekn',
  checkedAt: 'fldQTsuABENQw7hp5', history: 'fldNmal4d83cU1kLi',
};
const HIDDEN = ['title', 'type', 'links', 'year', 'sourceUrl', 'sourceId', 'trust'];
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

async function request(path, token, method = 'GET', body) {
  const response = await fetch(`https://api.airtable.com/v0/${BASE_ID}/${path}`, {
    method, headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw authError(503, 'Airtable est momentanément indisponible.');
  return response.json();
}
async function listRecords(table, fields, token, filter) {
  const params = new URLSearchParams({ pageSize: '100', returnFieldsByFieldId: 'true' });
  for (const id of fields) params.append('fields[]', id);
  if (filter) params.set('filterByFormula', filter);
  const records = [];
  do {
    const page = await request(`${table}?${params}`, token);
    records.push(...page.records);
    if (!page.offset) return records;
    params.set('offset', page.offset);
  } while (true);
}

/** Every admission call, already joined to its university. */
export async function loadCalls(token) {
  if (!token) throw authError(503, 'La connexion au répertoire Airtable doit être configurée.');
  const shown = Object.entries(S).filter(([key]) => !HIDDEN.includes(key));
  const [sessions, records] = await Promise.all([
    listRecords(SESSIONS_TABLE, [...shown.map(([, id]) => id), S.type], token, "{Type}='Admissions'"),
    listRecords(UNIVERSITIES_TABLE, Object.values(U), token),
  ]);
  const universities = new Map(records.map(record => [record.id, record.fields]));
  const calls = sessions.filter(record => record.fields[S.type] === 'Admissions').map(record => {
    const { university, ...call } = Object.fromEntries(shown.map(([key, id]) => [key, record.fields[id]]));
    const universityId = university?.[0] ?? null, info = universities.get(universityId) ?? {};
    const sourceName = call.sourceName || info[U.name] || '';
    return { id: record.id, ...call, sourceName, universityId, name: info[U.frenchName] || sourceName || 'Université sans nom', city: info[U.city], region: info[U.region],
      official: info[U.official], result: info[U.result], summary: info[U.summary], verifiedAt: info[U.verifiedAt] };
  });
  return { calls, universities: records.map(record => ({ id: record.id, name: record.fields[U.name] ?? '' })) };
}

async function readSource() {
  let response;
  try {
    response = await fetch(SOURCE_URL, { headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'text/html' }, signal: AbortSignal.timeout(20000) });
  } catch { throw authError(502, 'La page source ne répond pas. Réessayez plus tard. Rien n’a été changé.'); }
  if (!response.ok) throw authError(502, `La page source refuse la lecture (code ${response.status}). Rien n’a été changé.`);
  try { return parseSource(await response.text()); } catch (error) { throw authError(502, `${error.message} Rien n’a été changé.`); }
}
async function comparison(token) {
  const [rows, { calls, universities }] = await Promise.all([readSource(), loadCalls(token)]);
  const today = todayKey();
  let plan;
  try { plan = buildPlan(rows, calls, today); } catch (error) { throw authError(409, error.message); }
  return { plan, calls, universities, today, version: digest(JSON.stringify(plan)) };
}
const forScreen = ({ plan, version }) => ({
  version, read: plan.read, unchanged: plan.unchanged.length, removed: plan.removed,
  added: plan.added.map(({ name, call }) => ({ name, call })),
  changed: plan.changed.map(({ id, name, call, changes }) => ({ id, name, call, changes })),
});

const toFields = values => {
  const { number, ...known } = values;
  const fields = Object.fromEntries(Object.entries(known).map(([key, value]) => [S[key], value === '' ? null : value]));
  if (known.link) fields[S.links] = known.link;
  return fields;
};
async function synchronise(token, { version, remove }) {
  const { plan, calls, universities, today, version: current } = await comparison(token);
  if (version !== current) throw authError(409, 'La source ou Airtable a changé depuis la comparaison. Relancez la synchronisation.');
  let busy = false;
  // Batches of 10, under the limit of 5 requests per second.
  const batches = async (list, send) => {
    const results = [];
    for (let index = 0; index < list.length; index += 10) {
      if (busy) await delay(225);
      busy = true;
      results.push(...(await send(list.slice(index, index + 10))).records);
    }
    return results;
  };
  try {
    const known = new Map(universities.map(item => [nameKey(item.name), item.id]));
    const missing = [...new Map(plan.added.filter(item => !known.has(nameKey(item.name))).map(item => [nameKey(item.name), item.name])).values()];
    const created = await batches(missing, names => request(UNIVERSITIES_TABLE, token, 'POST', { returnFieldsByFieldId: true, records: names.map(name => ({ fields: { [U.name]: name, [U.source]: SOURCE_URL } })) }));
    created.forEach((record, index) => known.set(nameKey(missing[index]), record.id));

    const history = new Map(calls.map(call => [call.id, call.history]));
    const updates = [
      ...plan.changed.map(item => ({ id: item.id, fields: { ...toFields(item.values), [S.checkedAt]: today,
        [S.history]: [`${today} — ${item.changes.map(change => `${change.label} : ${change.from} → ${change.to}`).join(' ; ')}`, history.get(item.id)].filter(Boolean).join('\n') } })),
      ...plan.unchanged.map(id => ({ id, fields: { [S.checkedAt]: today } })),
    ];
    await batches(updates, records => request(SESSIONS_TABLE, token, 'PATCH', { records }));
    const year = Number(today.slice(0, 4)) + (Number(today.slice(5, 7)) < 8 ? 0 : 1);
    await batches(plan.added, items => request(SESSIONS_TABLE, token, 'POST', { records: items.map(({ name, values }) => ({ fields: {
      ...toFields(values), [S.title]: `${name} — admissions`, [S.type]: 'Admissions', [S.university]: [known.get(nameKey(name))], [S.year]: `${year}/${String(year + 1).slice(2)} (titre de page)`,
      [S.sourceUrl]: SOURCE_URL, [S.sourceId]: `main:table1:row${values.number}`, [S.trust]: 'Source tierce — à vérifier officiellement', [S.checkedAt]: today, [S.history]: `${today} — Ajouté depuis la source.`,
    } })) }));
    const removed = remove === true ? await batches(plan.removed, items => request(`${SESSIONS_TABLE}?${new URLSearchParams(items.map(item => ['records[]', item.id]))}`, token, 'DELETE')) : [];
    return { added: plan.added.length, changed: plan.changed.length, unchanged: plan.unchanged.length, removed: removed.length, kept: plan.removed.length - removed.length, universities: missing.length };
  } catch (error) {
    throw authError(503, `La synchronisation s’est arrêtée avant la fin${error.status ? '' : ' (connexion coupée)'}. Attendez 30 secondes puis relancez : rien ne sera créé en double.`);
  }
}

async function saveVerification(token, { id, answer }) {
  if (typeof id !== 'string' || !/^rec[A-Za-z0-9]{14}$/.test(id)) throw authError(400, 'Université introuvable.');
  let check;
  try { check = parseVerification(typeof answer === 'string' ? answer.slice(0, 50000) : ''); } catch (error) { throw authError(400, error.message); }
  const saved = { result: verificationResult(check.fields), summary: verificationText(check), verifiedAt: todayKey(), ...(check.portal ? { official: check.portal } : {}) };
  await request(`${UNIVERSITIES_TABLE}/${id}`, token, 'PATCH', { fields: Object.fromEntries(Object.entries(saved).map(([key, value]) => [U[key], value])) });
  return saved;
}

export default async function handler(req, res, env = process.env) {
  res.setHeader('Cache-Control', 'no-store');
  const token = env.AIRTABLE_API_KEY;
  try {
    if (req.method === 'GET') {
      await requireUser(req, env);
      return res.json({ calls: (await loadCalls(token)).calls });
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'Méthode non autorisée.' });
    checkOrigin(req, env);
    await requireAdmin(req, env);
    const body = req.body ?? {};
    if (body.action === 'compare') return res.json(forScreen(await comparison(token)));
    if (body.action === 'sync') return res.json(await synchronise(token, body));
    if (body.action === 'verify') return res.json(await saveVerification(token, body));
    throw authError(400, 'Action inconnue.');
  } catch (error) {
    return sendAuthError(res, error);
  }
}
