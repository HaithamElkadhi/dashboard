import test from 'node:test';
import assert from 'node:assert/strict';
import { preparation } from '../api/_lib/preparation.js';
import { DEPOSIT_FIELDS, depositPlaces, readPreparationDeposit, togglePlace, validatePreparationDeposit } from '../src/lib/preparationDeposit.js';
import { TRANSLATION_FIELDS, TRANSLATION_STATUSES, readPreparationTranslation, translationInput, translationStatus, validatePreparationTranslation } from '../src/lib/preparationTranslation.js';

function setup(fields = {}) {
  const record = { fields }, writes = [];
  const request = async (method = 'GET', values) => { if (method === 'PATCH') { writes.push(values); Object.assign(record.fields, values); } return structuredClone(record); };
  const save = async (action, input, expected) => { let body; await preparation({ method: 'POST', body: { action, studentId: 'recA', input, expected } }, { json: value => { body = value; } }, { request, studentId: 'recA' }); return body; };
  return { writes, save };
}

test('each translation status is saved and read back as the same one', () => {
  const ids = { done: 'fldDone', progress: 'fldProgress' };
  for (const status of TRANSLATION_STATUSES) {
    const input = validatePreparationTranslation(translationInput(status));
    assert.equal(translationStatus(readPreparationTranslation({ fldDone: input.done, fldProgress: input.progress }, ids)), status);
  }
  assert.throws(() => validatePreparationTranslation({ done: true, progress: 'Traduction en cours' }));
  assert.throws(() => validatePreparationTranslation({ done: false, progress: 'autre' }));
});

test('a deposit can be at the office, online, or both', () => {
  let form = { done: false, note: '', place: '' };
  form = togglePlace(form, 'En ligne'); assert.deepEqual(form, { done: true, note: '', place: 'En ligne' });
  form = togglePlace(form, 'Bureau'); assert.equal(form.place, 'Bureau + En ligne');
  assert.deepEqual(depositPlaces(form.place), ['Bureau', 'En ligne']);
  assert.deepEqual(readPreparationDeposit({ d: true, n: 'x', p: form.place }, { done: 'd', note: 'n', place: 'p' }), { ...form, note: 'x' });
  assert.equal(togglePlace(togglePlace(form, 'Bureau'), 'En ligne').place, '');
  assert.throws(() => validatePreparationDeposit({ done: false, note: '', place: 'Bureau' }));
  assert.throws(() => validatePreparationDeposit({ done: true, note: '', place: 'Maison' }));
});

test('only what changed is written, so done and note never depend on the new fields', async () => {
  const { writes, save } = setup();
  const translated = await save('save-translation', { done: true, progress: '' }, { done: false, progress: '' });
  assert.equal(translated.translation.done, true);
  const deposited = await save('save-deposit', { done: true, note: 'ok', place: '' }, { done: false, note: '', place: '' });
  assert.equal(deposited.deposit.note, 'ok');
  assert.deepEqual(writes, [{ [TRANSLATION_FIELDS.done]: true }, { [DEPOSIT_FIELDS.done]: true, [DEPOSIT_FIELDS.note]: 'ok' }]);
});

test('progress and place are saved in their own fields', { skip: !(TRANSLATION_FIELDS.progress && DEPOSIT_FIELDS.place) && 'fields not created yet' }, async () => {
  const { writes, save } = setup();
  await save('save-translation', translationInput('Traduction en cours'), { done: false, progress: '' });
  await save('save-deposit', { done: true, note: '', place: 'Bureau + En ligne' }, { done: false, note: '', place: '' });
  assert.deepEqual(writes, [{ [TRANSLATION_FIELDS.progress]: 'Traduction en cours' }, { [DEPOSIT_FIELDS.done]: true, [DEPOSIT_FIELDS.place]: 'Bureau + En ligne' }]);
});
