import test from 'node:test';
import assert from 'node:assert/strict';
import { studentSource } from '../src/lib/studentSource.js';

test('student source: own source, then CRM code, then the form answer', () => {
  const crm = { recA: 'FB01' };
  assert.equal(studentSource({ id: 'recA', source: 'Instagram', heardAbout: 'Ami' }, crm), 'Instagram');
  assert.equal(studentSource({ id: 'recA', source: '', heardAbout: 'Ami' }, crm), 'FB01');
  assert.equal(studentSource({ id: 'recB', source: '', heardAbout: 'Ami' }, crm), 'Ami');
  assert.equal(studentSource({ id: 'recB', source: '', heardAbout: '' }, null), '');
});
