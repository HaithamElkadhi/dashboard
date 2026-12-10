import test from 'node:test';
import assert from 'node:assert/strict';
import { phoneMatchKey, nameMatchKey, indexStudents, findExistingStudent, bookingsForLead } from '../src/lib/facebookAdsMatching.js';

test('phones match whatever the prefix and formatting', () => {
  assert.equal(phoneMatchKey('216 53 388 632'), '53388632');
  assert.equal(phoneMatchKey('+216 53388632'), '53388632');
  assert.equal(phoneMatchKey('0021653388632'), '53388632');
  assert.equal(phoneMatchKey('12345'), '');
});

test('names match in any order, case and accents', () => {
  assert.equal(nameMatchKey('Sami', 'Ben Ali'), nameMatchKey('ben ali sami'));
  assert.equal(nameMatchKey('Chérif', 'Chérif'), nameMatchKey('cherif cherif'));
  assert.equal(nameMatchKey('Sami'), '');
});

test('a lead already in Students is found by phone, then by name', () => {
  const index = indexStudents([
    { id: 'recA', fullName: 'Someone Else', phone: '', whatsapp: '+216 53 388 632' },
    { id: 'recB', fullName: 'Sami Ben Ali', phone: '' },
  ]);
  assert.equal(findExistingStudent({ phone: '216 53 388 632', firstName: 'x', lastName: 'y' }, index).student.id, 'recA');
  assert.deepEqual(findExistingStudent({ phone: '99 999 999', firstName: 'Ben Ali', lastName: 'Sami' }, index), { student: { id: 'recB', fullName: 'Sami Ben Ali', phone: '' }, by: 'name' });
  assert.equal(findExistingStudent({ phone: '99 999 999', firstName: 'Sami', lastName: '' }, index), null);
});

test('bookings are found by phone, name or linked student, newest first', () => {
  const bookings = [
    { id: 'b1', phone: '+21653388632', dateTime: '2026-12-01T10:00:00Z' },
    { id: 'b2', studentName: 'cherif cherif', dateTime: '2026-12-12T10:00:00Z' },
    { id: 'b3', prospectRecordIds: ['recS'], dateTime: '2026-12-05T10:00:00Z' },
    { id: 'b4', phone: '11111111', studentName: 'other person' },
  ];
  const lead = { phone: '216 53 388 632', firstName: 'Cherif', lastName: 'Chérif' };
  assert.deepEqual(bookingsForLead(lead, bookings, ['recS']).map(b => b.id), ['b2', 'b3', 'b1']);
  assert.deepEqual(bookingsForLead({ phone: '22 222 222', firstName: 'Nobody', lastName: 'Here' }, bookings), []);
});
