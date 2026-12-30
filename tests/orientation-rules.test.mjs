import test from 'node:test';
import assert from 'node:assert/strict';
import { DOMAINS, DOMAIN_EN, FIELDS } from '../src/lib/orientationItaly/fieldRules.js';
import { courseCounts, englishWarning, fieldReason, loadCourseCounts, recognizeDomains, recommend, keptIds, reportCode, reportStale, scoreWith } from '../src/lib/orientationItaly/recommend.js';
import { emptyOrientationData, toOrientationProfile } from '../src/lib/orientationItaly/orientationMapping.js';
import { emptyProposalData } from '../src/lib/proposalItaly/initialData.js';
import { reportFilename } from '../src/lib/orientationItaly/reportPdf.js';
import { NOW, file, licence } from './fixtures/orientation-file.mjs';

const ids = (items) => items.map((x) => x.field.id);
const titles = (rec) => rec.alerts.map((a) => a.title.en);
const DEV = { role: 'Développeur web', org: 'Acme', from: '2025', to: '', desc: '' };

test('recognises domains, and never guesses', () => {
  assert.deepEqual(recognizeDomains('Économie finance'), ['Économie', 'Finance et comptabilité']);
  assert.deepEqual(recognizeDomains('GENIE INFORMATIQUE'), ['Génie informatique']);
  assert.deepEqual(recognizeDomains('Computer science'), ['Informatique']);
  assert.deepEqual(recognizeDomains('Bac Math'), ['Mathématiques']);
  assert.deepEqual(recognizeDomains('Bac Économie-gestion'), ['Économie', 'Gestion et management']);
  for (const x of ['V', '', undefined, 'Licence']) assert.deepEqual(recognizeDomains(x), []);
  DOMAINS.forEach((d) => assert.deepEqual(recognizeDomains(d), [d]));
  DOMAINS.forEach((d) => assert.deepEqual(recognizeDomains(DOMAIN_EN[d]), [d]));
});

test('the degree table is complete', () => {
  assert.equal(DOMAINS.length, 35);
  assert.equal(FIELDS.length, 76);
  assert.equal(new Set(FIELDS.map((f) => f.id)).size, FIELDS.length);
  for (const f of FIELDS) {
    for (const t of [f.name.fr, f.name.en, f.about.fr, f.about.en, f.italian]) assert.ok(t, f.id);
    assert.ok(f.jobs.length, f.id);
    const links = [...f.direct, ...f.close, ...f.partial];
    assert.equal(new Set(links).size, links.length, f.id);
    links.forEach((d) => assert.ok(DOMAINS.includes(d), `${f.id}: ${d}`));
    assert.match(f.code, f.level === 'bachelor' ? /^(L-\d+|L\/SNT\d|LM-(13|41|42|46)|LMG\/01)$/ : /^(LM-(\d+|Data)|LM\/(SNT\d|SC-GIUR))$/);
  }
  for (const d of DOMAINS) {
    assert.ok(DOMAIN_EN[d], d);
    for (const level of ['bachelor', 'master']) assert.ok(FIELDS.some((f) => f.level === level && [...f.direct, ...f.close].includes(d)), `${level}: ${d}`);
  }
});

test('worked example of the spec', () => {
  const rec = recommend(file(), NOW);
  assert.deepEqual(rec.fields.map((x) => [x.field.id, x.fit]), [['LM-16', 90], ['LM-56', 80], ['LM-77', 60], ['LM-83', 40]]);
  assert.deepEqual(rec.needs, []);
  assert.deepEqual(rec.alerts, []);
});

test('an unclear answer is asked, never guessed', () => {
  assert.deepEqual(recommend(file({ wish: 'V' }), NOW).needs, ['wish']);
  const unnamed = recommend(file({ diplomas: [licence({ name: '' })] }), NOW);
  assert.deepEqual(unnamed.needs, ['diploma']);
  assert.deepEqual(unnamed.fields, []);
  assert.deepEqual(recommend(file({ diplomas: [licence({ name: '', domains: ['Économie'] })] }), NOW).needs, []);
  // The counsellor's choice wins over the text; an unclear second diploma or choice does not block.
  assert.deepEqual(recommend(file({ diplomas: [licence({ domains: ['Droit'] })] }), NOW).diplomas[0].domains, ['Droit']);
  assert.deepEqual(recommend(file({ second: 'V', diplomas: [licence(), licence({ name: 'V' })] }), NOW).needs, []);
});

test('Master: the Bac does not count when there is another diploma', () => {
  const diplomas = [{ diploma: 'Bac', name: 'Math' }, licence({ name: 'Droit' })];
  const master = recommend(file({ wish: 'Droit', diplomas }), NOW);
  assert.ok([...master.fields, ...master.career].every((x) => x.domain !== 'Mathématiques'));
  assert.equal(master.fields.some((x) => x.field.id === 'LM-40'), false);
  assert.ok(ids(recommend(file({ wish: 'Droit', diplomas, level: 'bachelor' }), NOW).fields).includes('L-35'));
  assert.ok(ids(recommend(file({ diplomas: diplomas.slice(0, 1) }), NOW).fields).includes('LM-40'));
});

test('a choice without a link to the studies is shown, marked weak, with an alert', () => {
  const rec = recommend(file({ wish: 'Droit' }), NOW);
  const law = rec.fields.find((x) => x.field.id === 'LM/SC-GIUR');
  assert.equal(law.fit, 20);
  assert.equal(law.weak, true);
  assert.deepEqual(rec.alerts.map((a) => a.level), ['high']);
  // Veterinary has no direct Master: its closest one is still shown.
  assert.ok(ids(recommend(file({ wish: 'Médecine vétérinaire' }), NOW).fields).includes('LM-86'));
});

test('six fields at most, highest first, then studies link, then name', () => {
  const rec = recommend(file({ level: 'bachelor', wish: 'Mathématiques', diplomas: [{ diploma: 'Bac', name: 'Math' }] }), NOW);
  assert.equal(rec.fields.length, 6);
  const many = recommend(file({ level: 'bachelor', wish: 'Droit', diplomas: [{ diploma: 'Bac', name: 'Math' }] }), NOW);
  const strong = many.fields.filter((x) => !x.weak);
  assert.equal(strong.length, 6);
  assert.deepEqual(ids(many.fields.slice(6)).sort(), ['L-14', 'LMG/01']);
  for (const { fields } of [rec, { fields: strong }]) fields.slice(1).forEach((b, i) => {
    const a = fields[i];
    assert.ok(a.fit > b.fit || (a.fit === b.fit && (a.study > b.study || (a.study === b.study && a.field.name.fr.localeCompare(b.field.name.fr, 'fr') <= 0))), `${a.field.id} ${b.field.id}`);
  });
});

test('work experience: points, career change and incomplete rows', () => {
  const items = (rec) => [...rec.fields, ...rec.career];
  const roleOnly = recommend(file({ experiences: [{ role: 'Développeur web', org: '', from: '', to: '', desc: '' }] }), NOW);
  assert.ok(items(roleOnly).every((x) => x.job === 0));
  assert.deepEqual(titles(roleOnly), ['Incomplete work experience']);
  for (const answer of ['Maybe', 'Yes', '']) {
    const rec = recommend(file({ experiences: [DEV], openToCareerChange: answer }), NOW);
    assert.deepEqual(ids(rec.career).sort(), ['LM-18', 'LM-32']);
    assert.ok(rec.career.every((x) => x.job === 10 && x.study === 0));
  }
  assert.deepEqual(recommend(file({ experiences: [DEV], openToCareerChange: 'No' }), NOW).career, []);
  // "Software engineer" is computing work, not engineering in general.
  const software = recommend(file({ level: 'bachelor', experiences: [{ ...DEV, role: 'Software engineer' }], diplomas: [licence({ name: 'Physique' })] }), NOW);
  assert.equal(software.fields.find((x) => x.field.id === 'L-9')?.job, 0);
  assert.equal(software.fields.find((x) => x.field.id === 'L-8')?.job, 10);
});

test('other levels and empty files do not break', () => {
  const phd = recommend(file({ level: 'phd' }), NOW);
  assert.equal(phd.supported, false);
  assert.deepEqual([phd.fields, phd.career, phd.needs], [[], [], []]);
  const blank = { ...emptyProposalData(), orientation: emptyOrientationData() };
  assert.equal(recommend(blank, NOW).supported, false);
  const rec = recommend(file({ wish: '', diplomas: [{}], experiences: [{}, { role: null }] }), NOW);
  assert.deepEqual(rec.needs, ['diploma', 'wish']);
  assert.deepEqual(rec.alerts, []);
});

test('the best selected field sets the project score', () => {
  const data = file(), rec = recommend(data, NOW), profile = toOrientationProfile(data, NOW);
  const field = (r) => r.criteria[2].p;
  assert.equal(field(scoreWith(profile, rec, new Set(), NOW)), 18);
  assert.equal(field(scoreWith(profile, rec, new Set(['LM-16']), NOW)), 16);
  const none = scoreWith(profile, rec, new Set(ids(rec.fields)), NOW);
  assert.equal(field(none), 10);
  assert.doesNotMatch(none.criteria[2].n, /AI/);
});

test('alerts: contradictory diploma and entrance test', () => {
  const ongoing = file({ acLevel: 'Bac +3 accompli (Licence)', diplomas: [licence({ graduation: 'ongoing' })] });
  assert.deepEqual(titles(recommend(ongoing, NOW)), ['Contradictory diploma status']);
  assert.deepEqual(titles(recommend(file({ acLevel: 'Bac +3 accompli (Licence)' }), NOW)), []);

  const data = file({ wish: 'Architecture', diplomas: [licence({ name: 'Architecture' })], reportLanguage: 'French' });
  const rec = recommend(data, NOW), profile = toOrientationProfile(data, NOW);
  const has = (excluded) => scoreWith(profile, rec, new Set(excluded), NOW).alerts.some((a) => a.title === 'Test d’entrée');
  assert.equal(has([]), true);
  assert.equal(has(['LM-4']), false);
});

test('catalogue counts per class, and English warning', () => {
  const row = (code, language) => { const r = []; r[0] = 'rec'; r[6] = language; r[12] = code; return r; };
  const counts = courseCounts([row('LM-16', 'EN'), row('LM-16', 'IT'), row('LM-56', 'mu'), [], null, undefined, 'x']);
  assert.deepEqual(counts.get('LM-16'), { total: 2, english: 1 });
  assert.deepEqual(counts.get('LM-56'), { total: 1, english: 0 });
  assert.equal(counts.size, 2);
  assert.equal(courseCounts(undefined).size, 0);
  const rec = recommend(file());
  assert.deepEqual(englishWarning(rec, counts, 'en'), ['LM-56', 'LM-77', 'LM-83']);
  assert.deepEqual(englishWarning(rec, counts, 'it'), []);
  assert.deepEqual(englishWarning(rec, null, 'en'), []);
});

test('the catalogue never blocks the report', async () => {
  const row = []; row[0] = 'rec'; row[6] = 'EN'; row[12] = 'LM-16';
  const reply = (ok, body) => async () => ({ ok, json: async () => body });
  assert.deepEqual((await loadCourseCounts(reply(true, { courses: [row] }))).get('LM-16'), { total: 1, english: 1 });
  assert.equal(await loadCourseCounts(reply(false, { error: 'Accès refusé' })), null);
  assert.equal(await loadCourseCounts(reply(true, { courses: [] })), null);
  assert.equal(await loadCourseCounts(async () => { throw new TypeError('offline'); }), null);
  assert.equal(await loadCourseCounts(async () => ({ ok: true, json: async () => { throw new SyntaxError('html'); } })), null);
  const hangs = (url, { signal }) => new Promise((resolve, reject) => { signal.addEventListener('abort', () => reject(signal.reason)); });
  const alive = setTimeout(() => {}, 5000);
  assert.equal(await loadCourseCounts(hangs, 20), null);
  clearTimeout(alive);
});

test('a PDF is out of date when the answers or the kept degrees change, also on a later visit', () => {
  const code = (data, now = NOW) => reportCode(toOrientationProfile(data, now), recommend(data));
  const before = file({ student: { languageRecords: [{ language: 'English', level: 'B2', certificate: 'None' }] } }), rec = recommend(before);
  const sent = { id: 'a', filename: reportFilename('Zoé Ben Ali', code(before)) };
  const kept = keptIds(rec, new Set());
  assert.match(sent.filename, /^JEEXPERT_Orientation_Zoe_Ben_Ali-[0-9a-z]{7}\.pdf$/);
  // Later visit: only the file name tells what the PDF was made from.
  assert.equal(reportStale({ latest: sent, made: null, code: code(before), kept }), false);
  const better = file({ diplomas: [licence({ score: '14' })] });
  assert.equal(reportStale({ latest: sent, made: null, code: code(better), kept }), true);
  assert.notEqual(code(file({ diplomas: [licence({ domains: ['Droit'] })] })), code(file()));
  assert.notEqual(code(file({ reportLanguage: 'French' })), code(file()));
  // What the PDF does not say, and what Airtable writes differently, changes nothing.
  const same = file({ otherInterests: 'Football', student: { note: 'Rappeler lundi', languageRecords: [{ language: 'English', level: 'B2', certificate: '' }] } });
  same.studentName = ' Test Étudiant ';
  assert.equal(code(same), code(before));
  const born = file({ birthday: '2000-01-15' });
  assert.equal(code(born), code(born, new Date('2027-02-01T10:00:00')), 'a birthday');
  // Same visit: the degrees unticked since are known too.
  const made = { id: 'a', code: code(before), kept };
  assert.equal(reportStale({ latest: sent, made, code: code(before), kept: keptIds(rec, new Set([rec.fields[0].field.id])) }), true);
  // An imported PDF: compared with the answers seen when it was added or opened.
  const imported = { id: 'b', filename: 'rapport.pdf' };
  assert.equal(reportStale({ latest: imported, made, code: code(better), kept }), false);
  assert.equal(reportStale({ latest: imported, made: { id: 'b', code: code(before), kept: null }, code: code(better), kept }), true);
  assert.equal(reportStale({ latest: undefined, made: null, code: code(before), kept }), false);
});

test('the reason names the chosen domain when the diploma text is unclear', () => {
  const [best] = recommend(file({ diplomas: [licence({ name: 'V', domains: ['Économie'] })] })).fields;
  assert.equal(fieldReason(best, 'fr'), 'Lien direct avec : Licence, Économie.');
  assert.equal(fieldReason(best, 'en'), 'Direct link with Licence, Economics.');
  assert.equal(fieldReason(recommend(file()).fields[0], 'fr'), 'Lien direct avec : Licence, Économie finance.');
});

test('common diploma names are not read as another domain', () => {
  const cases = {
    'Technologies de l’information et de la communication': ['Informatique'],
    TIC: ['Informatique'],
    'Systèmes de communication': ['Génie électrique et électronique'],
    'Ingénierie financière': ['Finance et comptabilité'],
    'Baccalauréat de l’enseignement secondaire': [],
    'Enseignement général': [],
    'Computer architecture': ['Informatique'],
    'Architecture des systèmes informatiques': ['Informatique'],
    'Commerce électronique': ['Gestion et management'],
    'Arts et métiers': [],
    'Arts culinaires': ['Tourisme et hôtellerie'],
    'Art dentaire': ['Dentisterie'],
    'Assurance qualité': ['Génie industriel et management'],
    'Préparation physique': ['Sciences du sport'],
    'Formation en mode alternance': [],
    'Génie informatique, école de génie informatique': ['Génie informatique'],
  };
  for (const [text, expected] of Object.entries(cases)) assert.deepEqual(recognizeDomains(text), expected, text);
});

test('a word in the tasks does not invent a career change', () => {
  const career = (over) => ids(recommend(file({ experiences: [{ ...DEV, ...over }] })).career);
  const dev = career({});
  for (const desc of ['Configuration d’un serveur web', 'Site d’un centre commercial', 'Assister le manager']) assert.deepEqual(career({ desc }), dev, desc);
  assert.deepEqual(career({ role: 'Comptabilité d’un hôtel' }), []);
  assert.deepEqual(career({ role: 'Serveur' }), ['LM-49']);
  const community = { role: 'Community manager', desc: 'Community manager pour une marque' };
  assert.deepEqual(career(community), career({ role: 'Community manager' }));
});

test('without years, the highest diploma is the latest one', () => {
  const data = file({ diplomas: [{ diploma: 'Bac', name: 'Math', graduation: '2019', score: '12', maxScore: '20' }, licence({ start: '', graduation: '', score: '14' })] });
  assert.match(scoreWith(toOrientationProfile(data, NOW), recommend(data), new Set(), NOW).criteria[0].n, /^14 \/ 20/);
});

test('an unreadable number is empty', () => {
  const p = toOrientationProfile(file({ diplomas: [licence({ score: '.', start: '09/2020', graduation: 'présent' })], experiences: [{ role: 'Stage', from: 'x', to: '.' }] }), NOW);
  assert.deepEqual([p.diplomas[0].gpa, p.diplomas[0].start, p.diplomas[0].end, p.experiences[0].from, p.experiences[0].to], ['', '', '', '', '']);
});
