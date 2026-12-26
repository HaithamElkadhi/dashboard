import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildConversationPrompt, computeScore } from '../src/lib/orientationItaly/orientationEngine.js';
import {
  OF,
  emptyOrientationData,
  missingForPrompt,
  toOrientationProfile,
} from '../src/lib/orientationItaly/orientationMapping.js';
import { emptyProposalData } from '../src/lib/proposalItaly/initialData.js';
import {
  fetchOrientationFromProspect,
  fetchOrientationRequests,
  normalizeProposalRecord,
  saveOrientationToAirtable,
} from '../src/lib/airtable.js';
import { PF } from '../src/lib/config.js';
import { proposalSections } from '../src/lib/proposalItaly/sections.js';
import { buildProposalEmailBody } from '../src/lib/proposalItaly/emailBody.js';

const originalFetch = globalThis.fetch;
globalThis.window ??= { dispatchEvent() {} };
globalThis.Event ??= class Event { constructor(type) { this.type = type; } };
test.afterEach(() => { globalThis.fetch = originalFetch; });

const NOW = new Date('2026-12-11T10:00:00');
const [SAMIR] = JSON.parse(readFileSync(new URL('./fixtures/orientation_profile_samir.json', import.meta.url), 'utf8'));

// Fake Airtable: PATCH merges into one record, GET returns it.
function fakeAirtable(initialFields = {}) {
  const record = { id: 'recTEST', fields: { ...initialFields } };
  const writes = [];
  globalThis.fetch = async (url, opts = {}) => {
    const method = opts.method || 'GET';
    if (method === 'GET' && String(url).includes('/recTEST')) {
      return { ok: true, status: 200, json: async () => structuredClone(record) };
    }
    if (method === 'PATCH') {
      const body = JSON.parse(opts.body);
      writes.push(body.fields);
      Object.assign(record.fields, body.fields);
      return { ok: true, status: 200, json: async () => structuredClone(record) };
    }
    throw new Error(`Unexpected ${method} ${url}`);
  };
  return { record, writes };
}

function samirPageState() {
  const data = { ...emptyProposalData(), orientation: emptyOrientationData(), prospectRecordId: 'recTEST' };
  data.studentName = 'Samir Trabelsi';
  data.email = 'samir@example.com';
  data.nationality = 'Tunisia'; // Save maps demonyms to the country name (Nationality holds countries)
  data.studentProfile = {
    ...data.studentProfile,
    currentStatus: 'Employed',
    academicLevel: 'Bac +3 accompli (Licence)',
    obtainedDiploma: ['Bac', 'Licence'],
    languages: ['English', 'Italian'],
    languageRecords: [
      { language: 'English', level: 'C1', certificate: 'IELTS' },
      // Not 'None': the shared Language Record Description hides "None", so it reloads as ''.
      { language: 'Italian', level: 'B1', certificate: '' },
    ],
    note: 'Wants Milan',
  };
  data.studyPreferences = {
    ...data.studyPreferences,
    targetDegreeLevel: 'master',
    intendedIntake: '2027/2028',
    fieldOfStudyPrimary: 'Computer Science',
    alternativeField: 'Data Science',
    programLanguages: ['EN'],
    cityPreferenceType: 'large_international',
    preferredCityUniversity: 'Milan',
  };
  data.orientation = {
    ...data.orientation,
    declaredAge: '22',
    countryOfResidence: 'Tunisia',
    diplomas: [
      { diploma: 'Bac', name: 'Bac Math', institute: 'Lycée Chabbi', start: '', graduation: '2023', score: '17', maxScore: '20', desc: '' },
      { diploma: 'Licence', name: 'Computer science', institute: "ENET'Com Sfax", start: '2023', graduation: 'ongoing', score: '3.4', maxScore: '4', desc: 'Algorithms 16' },
    ],
    experiences: [{ role: 'Web developer', org: 'SAGEMCOM', from: '2026', to: '', desc: 'Web' }],
    studyGoal: 'AI',
    openToCareerChange: 'No',
  };
  return data;
}

test('parity: Samir acceptance profile gives the artifact prompt and score', () => {
  const prompt = buildConversationPrompt(SAMIR, { now: NOW });
  assert.equal(prompt.length, 5430);
  const score = computeScore(SAMIR, { now: NOW });
  assert.equal(score.total, 90);
  assert.equal(score.band, 'Strong match');
  assert.equal(computeScore(SAMIR, { now: NOW, ai: { fieldFit: 88 } }).total, 98);
});

test('the prompt ends with one JEEXPERT_PROFILE line holding valid JSON', () => {
  const lines = buildConversationPrompt(SAMIR, { now: NOW }).split('\n');
  const profileLines = lines.filter((l) => l.startsWith('JEEXPERT_PROFILE: '));
  assert.equal(profileLines.length, 1);
  assert.equal(lines.at(-1), profileLines[0]);
  const parsed = JSON.parse(profileLines[0].slice('JEEXPERT_PROFILE: '.length));
  assert.equal(parsed.form.name, 'Samir Trabelsi');
});

test('page state maps to the engine profile (status, intake, language, cities, notes)', () => {
  const p = toOrientationProfile(samirPageState(), NOW);
  assert.equal(p.form.status, 'work');
  assert.equal(p.form.intake, '2027');
  assert.equal(p.form.tlang, 'en');
  assert.equal(p.form.age, '22');
  assert.equal(p.openToCareerChange, 'no');
  assert.equal(p.preferredCities, 'Large international city (Milan, Rome, Turin) · Milan');
  assert.equal(p.notes, 'Wants Milan');
  assert.deepEqual(p.diplomas[1], { type: 'Licence', name: 'Computer science', inst: "ENET'Com Sfax", start: 2023, end: '', ongoing: true, gpa: 3.4, scale: '4', desc: 'Algorithms 16' });
});

test('missingForPrompt lists what blocks Generate', () => {
  const empty = { ...emptyProposalData(), orientation: emptyOrientationData() };
  assert.deepEqual(missingForPrompt(empty), [
    'Full name', 'Birthday or declared age', 'Nationality', 'Current status', 'Academic level',
    'Degree level', 'Primary field', 'At least one diploma', 'Language profile',
  ]);
  assert.deepEqual(missingForPrompt(samirPageState()), []);
});

test('round trip: save then load gives back every orientation field', async () => {
  const { writes } = fakeAirtable({ [PF.name]: 'Samir', [PF.surname]: 'Trabelsi', [PF.availableBudget]: 9000 });
  const data = samirPageState();
  await saveOrientationToAirtable(data);
  const fields = writes[0];
  // Never writes the Proposal-only financial / services / date fields.
  for (const key of ['availableBudget', 'financingPlan', 'selectedServices', 'servicesNote', 'proposalDate', 'validUntil']) {
    assert.equal(PF[key] in fields, false, key);
  }
  assert.deepEqual(fields[PF.obtainedDiplomas], ['Bac', 'Licence']);
  assert.equal(fields[OF.declaredAge], 22);

  const loaded = await fetchOrientationFromProspect('recTEST');
  assert.deepEqual(loaded.orientation.diplomas, data.orientation.diplomas);
  assert.deepEqual(loaded.orientation.experiences, data.orientation.experiences);
  for (const k of ['declaredAge', 'countryOfResidence', 'studyGoal', 'openToCareerChange', 'reportLanguage']) {
    assert.equal(loaded.orientation[k], data.orientation[k], k);
  }
  assert.equal(loaded.studyPreferences.fieldOfStudyPrimary, 'Computer Science');
  assert.equal(loaded.studyPreferences.intendedIntake, '2027/2028');
  assert.deepEqual(loaded.studentProfile.languageRecords, data.studentProfile.languageRecords);
  assert.equal(buildConversationPrompt(toOrientationProfile(loaded, NOW), { now: NOW }),
    buildConversationPrompt(toOrientationProfile(data, NOW), { now: NOW }));
});

test('Proposal compatibility: the diploma text and list stay in step with the Orientation rows', async () => {
  const { record } = fakeAirtable();
  await saveOrientationToAirtable(samirPageState());
  const proposal = normalizeProposalRecord(structuredClone(record));
  assert.deepEqual(proposal.studentProfile.obtainedDiploma, ['Bac', 'Licence']);
  assert.deepEqual(
    proposal.studentProfile.academicRecords.map(({ diploma, score, maxScore }) => ({ diploma, score, maxScore })),
    [{ diploma: 'Bac', score: '17', maxScore: '20' }, { diploma: 'Licence', score: '3.4', maxScore: '4' }]
  );
});

test('migration: a Proposal-only prospect loads one row per diploma with its score/max', async () => {
  fakeAirtable({
    [PF.name]: 'Lina',
    [PF.obtainedDiplomas]: ['Bac', 'Licence'],
    [PF.academicRecordDescription]: 'Bac: 15/20 (GPA: 3.00)\nLicence: 14/20 (GPA: 2.80)',
  });
  const loaded = await fetchOrientationFromProspect('recTEST');
  assert.deepEqual(
    loaded.orientation.diplomas.map(({ diploma, score, maxScore }) => ({ diploma, score, maxScore })),
    [{ diploma: 'Bac', score: '15', maxScore: '20' }, { diploma: 'Licence', score: '14', maxScore: '20' }]
  );
});

test('fetchOrientationRequests lists prospects with orientation answers and no report, newest first', async () => {
  const urls = [];
  globalThis.fetch = async (url) => {
    urls.push(String(url));
    return {
      ok: true,
      json: async () => ({
        records: [
          { id: 'recOld', createdTime: '2026-12-10T09:00:00.000Z', fields: { [PF.name]: 'Ali', [PF.surname]: 'Ben', [PF.email]: 'ali@x.tn', [PF.orientationStudyGoal]: 'informatique' } },
          { id: 'recNew', createdTime: '2026-12-20T09:00:00.000Z', fields: { [PF.name]: 'Sara', [PF.phone]: '+21650000000', [PF.orientationPromptDate]: '2026-12-21' } },
        ],
      }),
    };
  };
  const list = await fetchOrientationRequests();
  const params = new URL(urls[0], 'http://x').searchParams;
  assert.match(params.get('filterByFormula'), /Orientation — Diplomas/);
  assert.match(params.get('filterByFormula'), /NOT\(\{Orientation — Report\}\)/);
  assert.deepEqual(list.map((r) => r.id), ['recNew', 'recOld']);
  const { pct, missing, ...rest } = list[0];
  assert.deepEqual(rest, { id: 'recNew', fullName: 'Sara', contact: '+21650000000', studyGoal: '', receivedAt: '2026-12-20T09:00:00.000Z', promptDate: '2026-12-21' });
  // Same completion as the Orientation file: only the name of the 9 requirements, no score.
  assert.equal(pct, 10);
  assert.ok(missing.includes('Nationality') && !missing.includes('Full name'));
  assert.equal(list[1].fullName, 'Ali Ben');
  assert.equal(list[1].contact, 'ali@x.tn');
});

test('Proposal content follows the Orientation file, without finances, services or dates', () => {
  const data = samirPageState();
  data.studyPreferences.projectBudget = '9000';
  data.services = { selected: ['Visa'], note: 'secret service' };
  data.validUntil = '2027-01-31';
  const sections = proposalSections(data);
  assert.deepEqual(sections.map((s) => s.title), ['Student information', 'Current status', 'Diplomas', 'Professional experience', 'Study project in Italy', 'Languages', 'Note']);
  const rows = Object.fromEntries(sections.flatMap((s) => s.rows));
  assert.equal(rows.Age, '22');
  assert.equal(rows.Licence, "Computer science\nENET'Com Sfax\n2023 - ongoing\nAverage: 3.4 / 4 (GPA 3.40)\nSubjects: Algorithms 16");
  assert.equal(rows['Experience 1'], 'Web developer, SAGEMCOM\n2026 - ongoing\nWeb');
  assert.equal(rows['What the student wants to study'], 'AI');
  assert.doesNotMatch(JSON.stringify(sections) + buildProposalEmailBody(data), /9000|secret service|Visa|2027-01-31|31\/01\/2027/);
});
