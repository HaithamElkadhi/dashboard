import test from 'node:test';
import assert from 'node:assert/strict';
import { ACADEMIC_LEVEL_OPTIONS, ACADEMIC_LEVEL_LABELS, normalizeAcademicLevel } from '../src/lib/proposalItaly/academicProfile.js';
import { normalizeProposalRecord, saveOrientationToAirtable, fetchDashboardData } from '../src/lib/airtable.js';
import { PF, TABLES } from '../src/lib/config.js';
import { emptyOrientationData } from '../src/lib/orientationItaly/orientationMapping.js';

const originalFetch = globalThis.fetch;
globalThis.window ??= { dispatchEvent() {} };
test.afterEach(() => { globalThis.fetch = originalFetch; });

test('Proposal normalizes all shared academic levels through the same Airtable mappings', () => {
  assert.equal(ACADEMIC_LEVEL_OPTIONS.length, 11);
  for (const { value } of ACADEMIC_LEVEL_OPTIONS) {
    for (const raw of [value, ACADEMIC_LEVEL_LABELS[value]]) {
      const fields = { [PF.lastAcademicLevel]: raw };
      assert.equal(normalizeProposalRecord({ fields }).studentProfile.academicLevel, value);
    }
  }
  assert.equal(normalizeAcademicLevel('Master'), 'Bac +5 accompli (Master)');
  assert.equal(normalizeAcademicLevel('Autre'), '');
});

test('previous studies is a shared text field, independent of academic level, with legacy Background fallback', () => {
  for (const [fields, expected] of [
    [{ [PF.lastAcademicLevel]: 'Bac +3 (Licence)', [PF.previousStudies]: 'Informatique et robotique', [PF.background]: ['Economics'] }, 'Informatique et robotique'],
    [{ [PF.lastAcademicLevel]: 'Bac +3 (Licence)', [PF.background]: ['Civil Engineering', 'Other field'] }, 'Civil Engineering'],
  ]) {
    const proposal = normalizeProposalRecord({ fields }).studentProfile;
    assert.equal(proposal.fieldOfPreviousStudies, expected);
    assert.equal(proposal.academicLevel, 'Bac +3 accompli (Licence)');
    assert.notEqual(proposal.fieldOfPreviousStudies, proposal.academicLevel);
  }
  const cleared = { [PF.previousStudies]: '', [PF.background]: ['Economics'] };
  assert.equal(normalizeProposalRecord({ fields: cleared }).studentProfile.fieldOfPreviousStudies, '');
});

test('Proposal writes arbitrary previous-study text to the shared field, without creating select options', async () => {
  let fields;
  globalThis.fetch = async (_url, init) => {
    assert.equal(init.method, 'PATCH'); fields = JSON.parse(init.body).fields;
    return { ok: true, json: async () => ({ id: 'recStudent', fields }) };
  };
  const data = { orientation: emptyOrientationData(), prospectRecordId: 'recStudent', studentName: 'Test Student', email: 'test@example.com', studentProfile: { academicLevel: 'Bac +3 accompli (Licence)', fieldOfPreviousStudies: 'Robotique et systèmes embarqués', obtainedDiploma: ['Bac', 'Licence'] } };
  await saveOrientationToAirtable(data);
  assert.equal(fields[PF.previousStudies], 'Robotique et systèmes embarqués');
  assert.equal(fields[PF.background], undefined);
  assert.equal(fields[PF.lastAcademicLevel], 'Bac +3 (Licence)');
  data.studentProfile.fieldOfPreviousStudies = '';
  await saveOrientationToAirtable(data);
  assert.equal(fields[PF.previousStudies], '');
  assert.deepEqual(fields[PF.background], [], 'Clearing the domain must not resurrect the legacy value');
});

test('Proposal percentage is the Orientation Italy one', async () => {
  const fields = {
    [PF.fullName]: 'Amal Test', [PF.orientationDeclaredAge]: 21, [PF.nationality]: ['Tunisia'], [PF.currentStatus]: 'Student',
    [PF.lastAcademicLevel]: 'Bac accompli', [PF.entryLevel]: ['Bachelor'], [PF.primaryFieldOfStudy]: 'Economics',
    [PF.languages]: ['English'], [PF.orientationDiplomas]: JSON.stringify([{ diploma: 'Bac', score: '14', maxScore: '20' }]),
  };
  // Only the fields the students list asks for are returned: they must be enough.
  const completeness = async (values) => {
    globalThis.fetch = async (url) => {
      const asked = new URL(String(url), 'http://x').searchParams.getAll('fields[]');
      return { ok: true, json: async () => ({ tables: [], records: String(url).includes(TABLES.prospects)
        ? [{ id: 'recStudent', fields: Object.fromEntries(Object.entries(values).filter(([id]) => asked.includes(id))) }] : [] }) };
    };
    return (await fetchDashboardData()).prospects[0].proposal;
  };
  // Complete without any finance, service or date.
  assert.deepEqual(await completeness(fields), { percent: 100, missing: [] });
  assert.deepEqual(await completeness({ ...fields, [PF.orientationDiplomas]: '[{"diploma":"Bac","score":""}]' }), { percent: 90, missing: ['Diploma average'] });
  assert.equal((await completeness({})).percent, 0);
});
