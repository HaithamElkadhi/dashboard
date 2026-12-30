import test from 'node:test';
import assert from 'node:assert/strict';
import { agentMatches, bookingAgent, defaultAgentId, indexLeadAgents, leadAgent } from '../src/lib/bookings/agents.js';

const users = [{ id: 'amal', displayName: 'Amal' }, { id: 'me', displayName: 'JEEXPERT' }], me = users[1];
const index = indexLeadAgents([{ phone: '+216 20 000 001', studentId: 'recS', id: 'amal', name: 'Amal' }, { phone: '20000002', studentId: '', id: 'gone', name: 'Ancien' }]);

test('new booking: the agent of the lead, else the person creating it', () => {
  assert.equal(defaultAgentId({ phone: '20000001' }, index, users, me), 'amal');
  assert.equal(defaultAgentId({ phone: '', prospectRecordIds: ['recS'] }, index, users, me), 'amal');
  assert.equal(defaultAgentId({ phone: '29999999' }, index, users, me), 'me');
  assert.equal(defaultAgentId({ phone: '' }, index, users, me), 'me');
  // The lead's agent has no active account any more: nothing is saved, the lead's agent is shown.
  assert.equal(defaultAgentId({ phone: '20000002' }, index, users, me), '');
});

test('saved booking: its own agent first, then the lead’s one, else nobody', () => {
  assert.deepEqual(bookingAgent({ assignedToId: 'me', assignedTo: 'JEEXPERT', phone: '20000001' }, index), { id: 'me', name: 'JEEXPERT' });
  assert.deepEqual(bookingAgent({ phone: '20000001' }, index), { id: 'amal', name: 'Amal' });
  assert.equal(bookingAgent({ phone: '29999999', prospectRecordIds: [] }, index), null);
  assert.equal(leadAgent({ phone: '12' }, index), null);
});

test('filter', () => {
  assert.deepEqual(['', 'none', 'me'].map(filter => agentMatches(null, filter)), [true, true, false]);
  assert.deepEqual(['', 'none', 'me'].map(filter => agentMatches({ id: 'me' }, filter)), [true, false, true]);
});
