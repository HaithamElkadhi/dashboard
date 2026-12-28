import assert from 'node:assert/strict';
import test from 'node:test';
import { ageWithFile, fileFromLead, leadForm, leadMissing, withLeadChanges } from '../src/lib/leadFile.js';
import { orientationCompletion } from '../src/lib/orientationItaly/orientationMapping.js';

const lead = { source: 'FB01', phone: '+21620000000', firstName: 'Med Aziz', lastName: 'Test', email: '', age: 21, city: '', diplomas: ['Bac'], studyFields: ['Informatique'], note: '', status: '' };

test('the lead window lists what is still empty, and nothing once complete', () => {
  assert.deepEqual(leadMissing(leadForm(lead)), ['Email', 'Ville', 'Statut']);
  assert.deepEqual(leadMissing(leadForm({ ...lead, email: 'a@example.test', city: 'Tunis', status: 'Hésite' })), []);
  assert.equal(leadMissing(leadForm({ source: 'FB01', phone: '+21620000000' })).length, 8);
});

test('a new student file starts with what the CRM already knows', () => {
  const file = fileFromLead(lead), { missing } = orientationCompletion(file);
  assert.equal(file.studentName, 'Med Aziz Test');
  for (const known of ['Full name', 'Birthday or declared age', 'Primary field', 'At least one diploma']) assert.ok(!missing.includes(known), known);
  assert.ok(missing.includes('Nationality'));
});

test('lead changes reach the student file without replacing its other answers', () => {
  const before = leadForm(lead), file = { ...fileFromLead(lead), email: 'students@example.test', phone: '+39000000000' };
  assert.deepEqual(withLeadChanges(file, before, before), file);
  const next = withLeadChanges(file, before, { ...before, phone: '+21621111111', firstName: 'Aziz', age: '22' });
  assert.deepEqual([next.phone, next.studentName, next.email, next.orientation.declaredAge], ['+21621111111', 'Aziz Test', 'students@example.test', '22']);
  assert.equal(withLeadChanges({ ...file, email: '' }, before, { ...before, email: 'new@example.test' }).email, 'new@example.test');
  // Emptying a field in the CRM never empties the student file.
  assert.equal(withLeadChanges(file, before, { ...before, phone: '' }).phone, '+39000000000');
});

test('the birthday of the student file gives the age the lead did not have', () => {
  const file = { orientation: { birthday: '2000-01-01' } };
  assert.ok(Number(ageWithFile({ age: '' }, file)) >= 26);
  assert.equal(ageWithFile({ age: 30 }, file), 30);
  assert.equal(ageWithFile({ age: '' }, null), '');
});
