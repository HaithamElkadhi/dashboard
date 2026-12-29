import assert from 'node:assert/strict';
import test from 'node:test';
import handler from '../api/_lib/universities.js';
import { callStatus, compareCalls, countdown, cycleStart, EMPTY_FILTERS, feesLabel, matchesFilters, parseAdmissionDate, parseVerification, safeUniversityUrl, universitySearchKey, verificationPrompt, verificationResult } from '../src/lib/universities.js';
import { averageLabel, buildPlan, englishCategory, feesValue, linkType, parseSource, readDates, readName } from '../src/lib/universitySource.js';

const TODAY = '2026-12-29';
const id = name => 'rec' + name.replace(/[^A-Za-z0-9]/g, '').padEnd(14, 'A').slice(0, 14);

test('statuses follow the two dates, in the order of the specification', () => {
  const status = (opening, deadline, extra) => callStatus({ opening, deadline, ...extra }, TODAY);
  assert.equal(status('2026-12-01', '2026-12-28'), 'closed');
  assert.equal(status('2026-12-01', TODAY), 'open');
  assert.equal(status(TODAY, '2027-01-15', { estimated: true }), 'open');
  assert.equal(status('2026-12-01'), 'check');
  assert.equal(status(undefined, undefined, { alreadyOpen: true }), 'check');
  assert.equal(status('2027-01-28'), 'soon');
  assert.equal(status('2027-01-29', '2027-02-10'), 'later');
  assert.equal(status('2027-04-03', undefined, { estimated: true }), 'later');
  assert.equal(status(), 'unknown');
});

test('countdown, fees, cycle and order', () => {
  assert.deepEqual(countdown({ deadline: TODAY }, 'open', TODAY), { text: 'Ferme aujourd’hui', urgent: true });
  assert.equal(countdown({ deadline: '2027-01-11' }, 'open', TODAY).urgent, true);
  assert.deepEqual(countdown({ deadline: '2027-01-12' }, 'open', TODAY), { text: 'Ferme dans 14 j', urgent: false });
  assert.deepEqual([{ fees: 0 }, { fees: 49.9 }, { feesText: 'No Fee / 20 / 50' }].map(feesLabel), ['Gratuit', '49,9 €', 'Gratuit / 20 / 50']);
  assert.deepEqual([cycleStart(TODAY), cycleStart('2027-07-31'), cycleStart('2027-08-01')], [2026, 2026, 2027]);
  const rows = [['A', 'closed'], ['B', 'soon', '2027-01-20'], ['C', 'open', '2026-01-01', '2027-03-01'], ['D', 'check', '2026-12-01'], ['E', 'open', '2026-12-01', '2027-01-05'], ['F', 'soon', '2027-01-02']]
    .map(([name, status, opening, deadline]) => ({ name, status, opening, deadline }));
  assert.equal(rows.sort(compareCalls).map(row => row.name).join(''), 'ECDFBA');
});

test('filters add up and the search ignores case and accents', () => {
  const call = { name: 'Université de Gênes', sourceName: 'University of Genoa', city: 'Gênes', region: 'Nord', fees: 0, english: 'IELTS obligatoire', cgpa: '3,3 min.' };
  const match = filters => matchesFilters(call, 'check', { ...EMPTY_FILTERS, ...filters });
  for (const filters of [{}, { query: ' GENES' }, { query: 'genoa' }, { status: 'now' }, { status: 'check', free: true, region: 'Nord' }]) assert.equal(match(filters), true);
  for (const filters of [{ query: 'rome' }, { status: 'open' }, { region: 'Centre' }, { noIelts: true }, { noAverage: true }, { free: true, region: 'Centre' }]) assert.equal(match(filters), false);
  assert.equal(universitySearchKey('  Università '), 'universita');
  assert.equal(safeUniversityUrl('javascript:alert(1)'), null);
});

test('reads published dates; whatever is guessed is marked and explained', () => {
  for (const value of ['Nov 15. 2026', '6 Nov, 2026', 'April 9, 2027', '2026-11-10']) assert.notEqual(parseAdmissionDate(value), null, value);
  for (const value of ['3 Apr', 'May', 'Feb 30, 2027', '12–18 Nov 2026', '2026-13-01', 'Foo 3, 2027']) assert.equal(parseAdmissionDate(value), null, value);
  assert.deepEqual(readDates('3 Apr', '', TODAY), { opening: '2027-04-03', deadline: null, estimated: true, note: 'Année ou jour déduit (publié : « 3 Apr »)' });
  assert.deepEqual(readDates('May', '', TODAY), { opening: '2027-05-01', deadline: null, estimated: true, note: 'Ouverture annoncée en mai' });
  assert.deepEqual(readDates('Nov 26, 2026', 'Jan 15. 2026', TODAY), { opening: '2026-11-26', deadline: '2027-01-15', estimated: true, note: 'Année de la date limite corrigée (coquille de la source)' });
  assert.deepEqual(readDates('Dec 1, 2026', 'Feb 17, 2027', TODAY), { opening: '2026-12-01', deadline: '2027-02-17', estimated: false, note: null });
  assert.equal(readDates('Dec 3, 2026', 'Dec 22, 2027', TODAY).estimated, true);
  assert.deepEqual(readDates('', 'soon', TODAY), { opening: null, deadline: null, estimated: false, note: null });
});

test('reads the wording of the source', () => {
  assert.deepEqual(readName('University of Bergamo (Second Call) *'), { name: 'University of Bergamo', call: '2e appel', cimea: true });
  assert.deepEqual(readName('Politecnico di Milano 2nd Call (Architecture and Design)'), { name: 'Politecnico di Milano', call: '2e appel, architecture et design', cimea: false });
  assert.deepEqual(['No Fee', '€49.9', 'No Fee / 20 / 50', ''].map(feesValue), [0, 49.9, null, null]);
  assert.deepEqual(['English Proficiency', 'IELTS Required', 'English Proficiency / IELTS', 'Different for each program / English Proficiency / IELTS', ''].map(englishCategory),
    ['Attestation (MOI) acceptée', 'IELTS obligatoire', 'Attestation ou IELTS', 'Selon le cursus', null]);
  assert.deepEqual(['NO CGPA REQUIREMENT', 'MINIMUM CGPA 3.3 FOR PAKISTAN', 'MINIMUM 2.65 CGPA REQUIRED', '70% for bachelor and 3 CGPA for master', '75% to 82% REQUIRED', 'MINIMUM 70% FOR PAKISTAN', 'DIFFERENT CGPA REQUIREMENTS', 'Contact Us'].map(averageLabel),
    [null, '3,3 min.', '2,65 min.', '70 % licence, 3,0 master', '75 à 82 %', '70 % min.', 'Variable', 'Non précisé']);
  assert.deepEqual([['https://youtu.be/x', ''], ['https://a.it/', 'Link'], ['', 'Fill out the Form'], ['', 'Send email to program coordinator/ Direct Pre Enrollment on Universitaly'], ['', 'Direct Pre Enrollment on Universitaly'], ['', 'Link']].map(args => linkType(...args)),
    ['Tutoriel vidéo', 'Portail', 'Formulaire', 'E-mail ou Universitaly', 'Universitaly', 'Aucun lien']);
});

// ---- A small source page and the matching Airtable ----
const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const filler = [...letters.slice(0, 22)].map((letter, index) => [index + 10, `University of ${letter}city`, 'Link', '', '€30', 'English Proficiency', 'Feb 10, 2027', '', '', 'NO CGPA REQUIREMENT']);
const page = rows => `<table id="ad"><tr><td>x</td></tr></table><table><tr>${['#', 'Universities', 'Link', 'Blogs', 'Fees', 'English', 'Estimated', 'Deadline', 'Status', 'CGPA'].map(cell => `<th>${cell}</th>`).join('')}</tr>${rows.map(row => `<tr>${row.map(cell => `<td>${cell}</td>`).join('')}</tr>`).join('')}</table>`;
const base = [
  [1, 'University of L&#8217;Aquila', '<a href="https://apply.example.it/?a=1&amp;b=2">Link</a>', '<a href="https://blog.example.it/">Blog</a>', '<span>€20</span>', 'English Proficiency', 'Dec 1, 2026', 'Feb 17, 2027', 'Open', 'NO CGPA REQUIREMENT'],
  ['WhatsApp', 'WhatsApp Channel', 'Facebook Group', 'Facebook', '', '', '', '', '', ''],
  [2, 'University of Messina', 'Link', '', '€40', 'IELTS Required', 'Dec 1, 2026', 'Dec 20, 2026', '', 'NO CGPA REQUIREMENT'],
  ['', 'University of Messina', 'Link', '', '€40', 'IELTS Required', 'Feb 1, 2027', '', '', 'NO CGPA REQUIREMENT'],
  ['', '', '', '', '', '', '', '', '', ''],
];
const F = { type: 'fldYkxpXwRI1TDF9V', name: 'fldw2mDuRGa4PmriK', uni: 'fldzsVa1hXMO3ybVa', call: 'fldR0jUhkl4zsaSCW', opening: 'fldTMGTstbdvu3Hu8', deadline: 'fldiqz9iqZMZOBiJ1', openingText: 'fld3zaIH27AgnAgC9', deadlineText: 'fldAHWw4DrrZNHPyf',
  fees: 'flddDRfjfWAOlUJKA', feesText: 'fldlExjwBsI6Hz859', english: 'fldkvOlt5pgeOE9eh', cgpa: 'fldqqZjxotKiV5DN9', method: 'fldKKkE88qBGfrkiq', link: 'fld4m2Adut6alcJns', guide: 'fld2AwPnZH5ez1SFL', notes: 'fldH9tOPAcuHrZtPu', history: 'fldNmal4d83cU1kLi', checked: 'fldQTsuABENQw7hp5', frenchCgpa: 'fld0kvFmT5xtzWC5s' };
const SESSIONS = 'tblhzlQZzb3zRqVHk', UNIVERSITIES = 'tblIFAWo1BkhmssDO';
const USER = id('User');

function world(source = page([...base, ...filler]), role = 'Admin') {
  const session = (key, name, values) => ({ id: id(key), fields: { [F.type]: 'Admissions', [F.name]: name, [F.uni]: [id(`U${name.split(' ').pop()}`)], [F.english]: 'English Proficiency', [F.cgpa]: 'NO CGPA REQUIREMENT', [F.method]: 'Link', ...values } });
  const state = { writes: [], sessions: [
    session('Aquila', "University of L'Aquila", { [F.openingText]: 'Dec 1, 2026', [F.opening]: '2026-12-01', [F.feesText]: '€20', [F.fees]: 20, [F.link]: 'https://old.example.it/', [F.guide]: 'https://blog.example.it/', [F.notes]: 'Pas de lien publié', [F.history]: 'avant', [F.frenchCgpa]: 'corrigé à la main' }),
    session('Mess2', 'University of Messina', { [F.call]: '2e appel', [F.openingText]: 'Feb 1, 2027', [F.opening]: '2027-02-01', [F.feesText]: '€40', [F.english]: 'IELTS Required' }),
    session('Mess1', 'University of Messina', { [F.call]: '1er appel', [F.openingText]: 'Nov 24, 2026', [F.opening]: '2026-11-24', [F.feesText]: '€40', [F.english]: 'IELTS Required' }),
    ...filler.slice(1).map(row => session(`F${row[0]}`, row[1], { [F.openingText]: 'Feb 10, 2027', [F.opening]: '2027-02-10', [F.feesText]: '€30' })),
    session('Gone', 'University of Gone', { [F.openingText]: 'Feb 10, 2027' }),
    { id: id('Formation'), fields: { [F.type]: 'Formations', [F.name]: 'University of Messina' } },
  ] };
  state.universities = [...new Map(state.sessions.filter(record => record.fields[F.uni]).map(record => [record.fields[F.uni][0], { id: record.fields[F.uni][0], fields: { fldl5u5qmzaNbg3pi: record.fields[F.name] } }])).values(), { id: id('NoCall'), fields: { fldl5u5qmzaNbg3pi: 'GSSI' } }];
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
  state.fetch = async (url, init = {}) => {
    const path = decodeURIComponent(String(url)), method = init.method || 'GET', body = init.body && JSON.parse(init.body);
    if (path.includes('tblJ85bJE0loqwNvU')) return json({ records: [{ id: 'recS', fields: { user: [USER], expires_at: new Date(Date.now() + 60000).toISOString() } }] });
    if (path.endsWith(`/${USER}`)) return json({ id: USER, fields: { username: 'a', is_active: true, role } });
    if (path.startsWith('https://hussainsilat.com')) return new Response(source, { status: state.sourceStatus || 200 });
    if (state.airtableStatus) return json({}, state.airtableStatus);
    const rows = path.includes(SESSIONS) ? 'sessions' : 'universities';
    if (method === 'GET') { if (rows === 'universities') return json({ records: state.universities }); const half = 15; return json(path.includes('offset=next') ? { records: state.sessions.slice(half) } : { records: state.sessions.slice(0, half), offset: 'next' }); }
    state.writes.push({ rows, method, body, path });
    if (state.failAt === state.writes.length) return json({}, 429);
    if (method === 'DELETE') { const ids = path.match(/rec[A-Za-z0-9]{14}/g); state.sessions = state.sessions.filter(record => !ids.includes(record.id)); return json({ records: ids.map(key => ({ id: key, deleted: true })) }); }
    if (method === 'POST') { const made = body.records.map((record, index) => ({ id: id(`N${state.writes.length}x${index}`), fields: record.fields })); state[rows].push(...made); return json({ records: made }); }
    for (const record of body.records ?? [{ id: path.split('/').pop(), fields: body.fields }]) Object.assign(state[rows].find(item => item.id === record.id).fields, record.fields);
    return json({ records: body.records ?? [] });
  };
  return state;
}
async function call(state, method, body, headers = {}) {
  const original = globalThis.fetch; globalThis.fetch = state.fetch;
  const res = { code: 200, setHeader() {}, status(code) { this.code = code; return this; }, json(data) { this.body = data; return this; } };
  try { await handler({ method, url: '/api/universities', body, headers: { host: 'd.example', origin: 'https://d.example', cookie: 'jeexpert_session=' + 'ab'.repeat(32), ...headers } }, res, { AIRTABLE_API_KEY: 'k', NODE_ENV: 'production', APP_ORIGIN: 'https://d.example' }); }
  finally { globalThis.fetch = original; }
  return res;
}

test('the page gets every admission joined to its university, never the formations', async () => {
  const state = world(undefined, 'View'), { body } = await call(state, 'GET');
  assert.equal(body.calls.length, 25);
  assert.ok(body.calls.every(item => item.universityId && item.name) && !body.calls.some(item => item.id === id('Formation')));
  state.airtableStatus = 429;
  assert.equal((await call(state, 'GET')).code, 503);
});

test('only an admin of this site can compare, synchronise or save a check', async () => {
  for (const role of ['Editor', 'View', 'Commercial']) for (const action of ['compare', 'sync', 'verify']) {
    const state = world(undefined, role);
    assert.equal((await call(state, 'POST', { action })).code, 403);
    assert.equal(state.writes.length, 0);
  }
  assert.equal((await call(world(undefined, 'Commercial'), 'GET')).code, 403);
  assert.equal((await call(world(), 'POST', { action: 'compare' }, { origin: 'https://evil.example' })).code, 403);
  assert.equal((await call(world(), 'POST', { action: 'other' })).code, 400);
});

test('comparing writes nothing and lists new, changed and removed calls', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(`${TODAY}T10:00:00Z`) });
  const state = world(), { body } = await call(state, 'POST', { action: 'compare' });
  assert.equal(state.writes.length, 0);
  assert.deepEqual([body.read, body.added.map(item => item.name), body.removed.map(item => item.name), body.unchanged], [25, ['University of Acity'], ['University of Gone'], 22]);
  assert.deepEqual(body.changed.map(item => [item.id, item.changes.map(change => change.label).join()]), [[id('Aquila'), 'Date limite,Lien'], [id('Mess1'), 'Ouverture,Date limite']]);
});

test('synchronising twice creates nothing twice, keeps manual corrections and the formations', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(`${TODAY}T10:00:00Z`) });
  const state = world();
  assert.equal((await call(state, 'POST', { action: 'sync', version: 'old' })).code, 409);
  assert.equal(state.writes.length, 0);
  const { version } = (await call(state, 'POST', { action: 'compare' })).body;
  const { body } = await call(state, 'POST', { action: 'sync', version });
  assert.deepEqual(body, { added: 1, changed: 2, unchanged: 22, removed: 0, kept: 1, universities: 1 });
  assert.ok(state.writes.every(write => !write.body?.records || write.body.records.length <= 10));
  const aquila = state.sessions.find(record => record.id === id('Aquila')).fields;
  assert.deepEqual([aquila[F.deadline], aquila[F.link], aquila[F.frenchCgpa], aquila[F.notes], aquila[F.checked]], ['2027-02-17', 'https://apply.example.it/?a=1&b=2', 'corrigé à la main', 'Pas de lien publié', TODAY]);
  assert.match(aquila[F.history], /^2026-12-29 — Date limite : — → Feb 17, 2027 ; .*\navant$/);
  const added = state.sessions.find(record => record.fields[F.name] === 'University of Acity').fields;
  assert.equal(state.universities.find(item => item.id === added[F.uni][0]).fields.fldl5u5qmzaNbg3pi, 'University of Acity');
  assert.deepEqual([added[F.type], added[F.fees], added[F.opening], added[F.deadlineText]], ['Admissions', 30, '2027-02-10', null]);
  assert.deepEqual(state.sessions.find(record => record.id === id('Formation')).fields, { [F.type]: 'Formations', [F.name]: 'University of Messina' });

  const again = (await call(state, 'POST', { action: 'compare' })).body;
  assert.deepEqual([again.added, again.changed, again.removed.length], [[], [], 1]);
  const total = state.sessions.length;
  assert.equal((await call(state, 'POST', { action: 'sync', version: again.version, remove: true })).body.removed, 1);
  assert.equal(state.sessions.length, total - 1);
  assert.ok(!state.sessions.some(record => record.id === id('Gone')) && state.sessions.some(record => record.id === id('Formation')));
});

test('a synchronisation cut in the middle can be started again without duplicates', async () => {
  const state = world();
  state.failAt = 3;
  const first = (await call(state, 'POST', { action: 'compare' })).body;
  const cut = await call(state, 'POST', { action: 'sync', version: first.version });
  assert.equal(cut.code, 503); assert.match(cut.body.error, /30 secondes/);
  state.failAt = 0;
  const next = (await call(state, 'POST', { action: 'compare' })).body;
  assert.equal((await call(state, 'POST', { action: 'sync', version: next.version })).code, 200);
  assert.equal(state.universities.filter(item => item.fields.fldl5u5qmzaNbg3pi === 'University of Acity').length, 1);
  assert.equal(state.sessions.filter(record => record.fields[F.name] === 'University of Acity').length, 1);
});

test('a partial or unreadable source is refused', async () => {
  for (const source of [page([...base, ...filler.slice(0, 18)]), page(base), '<html>blocked</html>']) {
    const state = world(source), res = await call(state, 'POST', { action: 'compare' });
    assert.ok([409, 502].includes(res.code)); assert.match(res.body.error, /Rien n’a été changé/); assert.equal(state.writes.length, 0);
  }
  const state = world(); state.sourceStatus = 403;
  assert.equal((await call(state, 'POST', { action: 'compare' })).code, 502);
  assert.throws(() => buildPlan(parseSource(page([...base, ...filler])).slice(0, 19), [], TODAY), /partielle/);
});

test('checking a university: prompt, answer and what is saved', async () => {
  const prompt = verificationPrompt({ name: 'Université de Gênes', sourceName: 'University of Genoa', fees: 0, opening: '2026-12-15' }, TODAY);
  assert.match(prompt, /Cycle : 2026\/2027/); assert.match(prompt, /- frais : Gratuit/); assert.match(prompt, /universitaly\.it/);
  const names = ['frais', 'ouverture', 'date limite', 'anglais', 'moyenne', 'portail'];
  const answer = status => 'Voici :\n```json\n' + JSON.stringify({ fields: names.map((field, index) => ({ field, official: 'x', status: index ? 'confirmé' : status, source: index ? 'https://uni.it/' : 'javascript:alert(1)' })), portal: 'https://uni.it/', summary: 'Bon.' }) + '\n```';
  assert.deepEqual(['confirmé', 'Différent', 'introuvable'].map(status => verificationResult(parseVerification(answer(status)).fields)), ['Confirmé', 'Différent', 'Partiel']);
  assert.equal(verificationResult(parseVerification(answer('confirmé')).fields.slice(1)), 'Partiel');
  assert.equal(parseVerification(answer('confirmé')).fields[0].source, '');
  for (const bad of ['', 'bonjour', '{"fields":[', '{"fields":[]}', '{"fields":[null]}']) assert.throws(() => parseVerification(bad));

  const state = world();
  assert.equal((await call(state, 'POST', { action: 'verify', id: '../x', answer: answer('confirmé') })).code, 400);
  assert.equal((await call(state, 'POST', { action: 'verify', id: id('UMessina'), answer: 'non' })).code, 400);
  assert.equal(state.writes.length, 0);
  const { body } = await call(state, 'POST', { action: 'verify', id: id('UMessina'), answer: answer('différent') });
  assert.equal(body.result, 'Différent'); assert.match(body.summary, /^Bon\.\n\n• Frais de dossier – Différent : x\n/);
  assert.deepEqual([state.writes.length, state.writes[0].rows, state.writes[0].method, Object.keys(state.writes[0].body.fields).length], [1, 'universities', 'PATCH', 4]);
});
