import test from 'node:test';
import assert from 'node:assert/strict';
import { ADMISSION_REQUIREMENTS_FIELD } from '../src/lib/admissionRequirements.js';
import { DEPOSIT_FIELDS } from '../src/lib/preparationDeposit.js';
import { preparation } from '../api/_lib/preparation.js';
import { FOLDER_STATUSES, FOLDER_STATUS_FIELD, readFolderStatus, validateFolderStatus } from '../src/lib/admissionFolder.js';

test('the folder status is automatic until one is chosen by hand', () => {
  assert.equal(readFolderStatus({}).status, 'No folder');
  assert.equal(readFolderStatus({ [ADMISSION_REQUIREMENTS_FIELD]: '{}' }).status, 'Missing documents');
  const complete = { [DEPOSIT_FIELDS.done]: true };
  assert.deepEqual(readFolderStatus(complete), { status: 'Complete', automatic: 'Complete', forced: '' });
  assert.deepEqual(readFolderStatus({ ...complete, fldStatus: 'No folder' }, 'fldStatus'), { status: 'No folder', automatic: 'Complete', forced: 'No folder' });
  assert.equal(readFolderStatus({ fldStatus: 'unknown' }, 'fldStatus').status, 'No folder');
});
test('only the known statuses, or automatic, can be saved', () => {
  for (const forced of ['', ...FOLDER_STATUSES]) assert.deepEqual(validateFolderStatus({ forced }), { forced });
  for (const invalid of [undefined, {}, { forced: 'Done' }, { forced: '', other: 1 }]) assert.throws(() => validateFolderStatus(invalid));
});
test('choosing a status writes only its field, and a stale page is refused', { skip: !FOLDER_STATUS_FIELD && 'field not created yet' }, async () => {
  const record = { fields: { [DEPOSIT_FIELDS.done]: true } }, writes = [];
  const request = async (method = 'GET', fields) => { if (method === 'PATCH') { writes.push(fields); Object.assign(record.fields, fields); } return structuredClone(record); };
  const save = async (forced, expected) => { let body; await preparation({ method: 'POST', body: { action: 'save-folder-status', studentId: 'recA', input: { forced }, expected: { forced: expected } } }, { json: value => { body = value; } }, { request, studentId: 'recA' }); return body.folder; };
  assert.deepEqual(await save('Missing documents', ''), { status: 'Missing documents', automatic: 'Complete', forced: 'Missing documents' });
  await assert.rejects(save('No folder', ''), /changé/);
  assert.equal((await save('', 'Missing documents')).status, 'Complete');
  assert.deepEqual(writes, [{ [FOLDER_STATUS_FIELD]: 'Missing documents' }, { [FOLDER_STATUS_FIELD]: '' }]);
});
