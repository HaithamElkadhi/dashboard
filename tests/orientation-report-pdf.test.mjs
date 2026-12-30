import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { courseCounts, recommend, scoreWith } from '../src/lib/orientationItaly/recommend.js';
import { toOrientationProfile } from '../src/lib/orientationItaly/orientationMapping.js';
import { buildOrientationPdf, reportContent, reportFilename } from '../src/lib/orientationItaly/reportPdf.js';
import { ACADEMIC_LEVEL_OPTIONS } from '../src/lib/proposalItaly/academicProfile.js';
import { NOW, file, licence } from './fixtures/orientation-file.mjs';

const assetLoader = async (path) => (await readFile(new URL(`../public${path}`, import.meta.url))).toString('base64');
const course = (code, language) => { const r = []; r[0] = 'rec'; r[6] = language; r[12] = code; return r; };
const COUNTS = courseCounts([course('LM-16', 'EN'), course('LM-16', 'IT'), course('LM-56', 'IT')]);

function input(data, { excluded = new Set(), counts = COUNTS } = {}) {
  const profile = toOrientationProfile(data, NOW), rec = recommend(data);
  return { profile, rec, excluded, counts, score: scoreWith(profile, rec, excluded, NOW), now: NOW };
}
const example = (over = {}) => file({ student: { currentStatus: 'Unemployed' }, ...over });

async function pdfText(doc) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const pdf = await getDocument({ data: new Uint8Array(doc.output('arraybuffer')), verbosity: 0 }).promise;
  const pages = [];
  for (let i = 1; i <= pdf.numPages; i++) pages.push((await (await pdf.getPage(i)).getTextContent()).items.map((x) => x.str).join(' '));
  return pages;
}

test('content of the worked example, in both languages', () => {
  const en = reportContent(input(example()));
  assert.deepEqual(en.fields.map((f) => [f.code, f.fit]), [['LM-16', 90], ['LM-56', 80], ['LM-77', 60], ['LM-83', 40]]);
  assert.equal(en.score.total, input(example()).score.total);
  assert.equal(en.title, 'Orientation report');
  assert.equal(en.fields[0].reason, 'Direct link with Licence, Économie finance.');
  assert.equal(en.fields[2].reason, 'Close to Licence, Économie finance.');
  assert.equal(en.fields[3].reason, 'Partial link with Licence, Économie finance: check the prerequisites.');
  assert.equal(en.fields[0].counts, '2 courses in the JEEXPERT catalogue, 1 in English');
  assert.equal(en.fields[2].counts, 'No course in the JEEXPERT catalogue');
  assert.match(en.disclaimer, /^The match shows how well a field fits/);
  assert.match(JSON.stringify(en.facts), /Finance and accounting/);

  const fr = reportContent(input(example({ reportLanguage: 'French' })));
  assert.equal(fr.title, 'Rapport d’orientation');
  assert.equal(fr.fields[0].reason, 'Lien direct avec : Licence, Économie finance.');
  assert.equal(fr.fields[0].counts, '2 cours dans le catalogue JEEXPERT, dont 1 en anglais');
  assert.equal(fr.fields[1].counts, '1 cours dans le catalogue JEEXPERT, aucun en anglais');
  assert.match(fr.disclaimer, /Ce n’est pas une chance d’admission/);
  assert.equal(fr.fields.length, 4);
});

test('unticked fields and missing counts are left out; weak fields say why', () => {
  const c = reportContent(input(example(), { excluded: new Set(['LM-16']), counts: null }));
  assert.deepEqual(c.fields.map((f) => f.code), ['LM-56', 'LM-77', 'LM-83']);
  assert.ok(c.fields.every((f) => f.counts === ''));
  assert.doesNotMatch(JSON.stringify(c), /catalogue/i);
  const law = (level) => reportContent(input(example({ wish: 'Droit', level, diplomas: [licence({ name: 'Informatique' })] }))).fields.find((f) => /^LM\/SC-GIUR|^LMG/.test(f.code));
  assert.equal(law('master').weak, 'Insufficient prerequisites');
  assert.equal(law('bachelor').weak, 'Weak link with the previous studies');
  const dev = reportContent(input(example({ experiences: [{ role: 'Développeur web', org: 'Acme', from: '2025', to: '', desc: '' }] })));
  assert.deepEqual(dev.career.map((f) => f.code).sort(), ['LM-18', 'LM-32']);
  assert.match(dev.career[0].reason, /work experience/);
});

test('an old, half-empty file never prints undefined, null or NaN', async () => {
  const data = example({
    diplomas: [{ diploma: 'Bac' }, licence({ institute: undefined, start: undefined, graduation: null, score: null, desc: undefined })],
    experiences: [{ role: 'Stage' }, { org: 'Acme', from: '2024' }, {}],
  });
  data.studentName = undefined;
  data.studentProfile.languageRecords = [{ language: 'English' }];
  const inp = input(data);
  for (const lang of ['en', 'fr']) {
    inp.profile.form.rlang = lang;
    assert.doesNotMatch(JSON.stringify(reportContent(inp)), /undefined|null|NaN/);
    assert.doesNotMatch((await pdfText(await buildOrientationPdf(inp, { assetLoader }))).join(' '), /undefined|null|NaN/);
  }
});

test('the PDF is branded, readable and small enough to upload', async () => {
  const doc = await buildOrientationPdf(input(example({ reportLanguage: 'French', diplomas: [licence({ institute: 'Institut des beaux-arts', desc: 'Étude d’une œuvre, mathématiques 15' })] })), { assetLoader });
  const raw = Buffer.from(doc.output('arraybuffer'));
  assert.equal(raw.subarray(0, 5).toString(), '%PDF-');
  assert.ok(raw.includes('Poppins'));
  assert.ok(raw.length < 5 * 1024 * 1024);
  const text = (await pdfText(doc)).join(' ');
  for (const expected of ['Économie finance', 'œuvre', 'Test Étudiant', 'LM-16', '90%', 'Finance']) assert.ok(text.includes(expected), expected);
});

test('long texts continue on more pages, with nothing lost', async () => {
  const desc = Array.from({ length: 1500 }, (_, i) => `mot${i}`).join(' ');
  const data = example({
    acLevel: 'Bac +3 accompli (Licence)', wish: 'Architecture',
    diplomas: [{ diploma: 'Bac', name: 'Math', desc: 'mot '.repeat(60) }, licence({ graduation: 'ongoing', desc })],
    experiences: [{ role: 'Vendeur' }],
  });
  const inp = input(data);
  assert.ok(inp.score.alerts.length >= 6);
  const pages = await pdfText(await buildOrientationPdf(inp, { assetLoader }));
  assert.ok(pages.length > 2);
  const words = new Set(pages.join(' ').split(/\s+/));
  for (const i of [0, 700, 1499]) assert.ok(words.has(`mot${i}`), `mot${i}`);
});

test('file name', () => {
  assert.equal(reportFilename('Zoé Ben Ali'), 'JEEXPERT_Orientation_Zoe_Ben_Ali.pdf');
  for (const empty of ['', undefined, '  ', 'سارة']) assert.equal(reportFilename(empty), 'JEEXPERT_Orientation_student.pdf');
});

test('pasted tabs and symbols do not cut the text', async () => {
  const desc = 'Math\t15\tphysique\u0007 → 12 ★ fin 🎓 ok';
  const text = (await pdfText(await buildOrientationPdf(input(example({ diplomas: [licence({ desc })] })), { assetLoader }))).join(' ');
  for (const word of ['Math', '15', 'physique', '12', 'fin', 'ok']) assert.ok(text.includes(word), word);
});

test('letters the PDF cannot print stop the report, with the text to correct', async () => {
  const data = example();
  data.studentName = 'سارة بن علي';
  await assert.rejects(buildOrientationPdf(input(data), { assetLoader }), (err) => err.code === 'letters' && err.text === 'سارة بن علي');
  data.studentName = 'Zoé Çelik Łukasz Nguyễn';
  assert.ok((await pdfText(await buildOrientationPdf(input(example()), { assetLoader }))).length);
});

test('an English report has no French labels', () => {
  for (const { value } of ACADEMIC_LEVEL_OPTIONS) {
    const [, label] = reportContent(input(example({ acLevel: value }))).facts[1];
    assert.doesNotMatch(label, /en cours|accompli|équivalent|^Pre Bac$/, value);
    assert.notEqual(label, '—');
  }
  const other = example({ student: { currentStatus: 'Student', languageRecords: [{ language: 'English', level: 'B2', certificate: 'Autre certificat' }] } });
  assert.match(JSON.stringify(reportContent(input(other)).facts), /English B2 \(other certificate\)/);
});

test('the latest diploma in the summary is the highest one when years are missing', () => {
  const c = reportContent(input(example({ diplomas: [{ diploma: 'Bac', name: 'Math', graduation: '2019', score: '12' }, licence({ start: '', graduation: '', score: '14' })] })));
  assert.match(c.summary[0], /^Latest diploma: Licence, Économie finance \(14\/20\)/);
});
