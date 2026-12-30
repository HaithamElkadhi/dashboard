import test from 'node:test';
import assert from 'node:assert/strict';
import { commissionAgents, commissionError, commissionForm, commissionInput, commissionOf, defaultCommission } from '../src/lib/finance/commission.js';

const base = { netARecevoir: 300, soldeConfirme: false };
const team = { status: 'ready', users: [{ id: 'amal', commercial: true }, { id: 'boss' }] };

test('same calculation for Moez and for a Commercial', () => {
  for (const p of [{ ...base, moezType: '%', moezValeur: 15 }, { ...base, agentId: 'amal', agentType: '%', agentValeur: 15 }]) assert.equal(commissionOf(p).amount, 45);
  for (const p of [{ ...base, moezType: 'Fixe', moezValeur: 50 }, { ...base, agentId: 'amal', agentType: 'Fixe', agentValeur: 50 }]) assert.equal(commissionOf(p).amount, 50);
  assert.equal(commissionOf({ ...base, agentId: 'amal', agentType: '%' }).undecided, true);
  assert.equal(commissionOf({ ...base, moezType: 'Aucune', moezValeur: 9 }), null);
  assert.equal(commissionOf(base), null);
});

test('one person per payment: choosing one removes the other', () => {
  assert.deepEqual(commissionInput({ to: 'amal', type: '%', value: '12,5' }), { moezType: 'Aucune', moezValeur: 0, agentId: 'amal', agentType: '%', agentValeur: 12.5 });
  assert.deepEqual(commissionInput({ to: 'moez', type: 'Fixe', value: '40' }), { moezType: 'Fixe', moezValeur: 40, agentId: '', agentType: 'Aucune', agentValeur: 0 });
  assert.deepEqual(commissionInput({ to: '', type: '%', value: '40' }), { moezType: 'Aucune', moezValeur: 0, agentId: '', agentType: 'Aucune', agentValeur: 0 });
});

test('form: proposed for the Commercial of the lead, never with an amount', () => {
  assert.deepEqual(defaultCommission(team, 'amal'), { to: 'amal', type: '%', value: '' });
  assert.equal(defaultCommission(team, 'boss').to, '');
  assert.equal(defaultCommission(team, undefined).to, '');
  const unknown = defaultCommission({ status: 'error', users: [] }, 'amal');
  assert.equal(unknown.to, null); assert.notEqual(commissionError(unknown), '');
  assert.deepEqual(['', '20', '101', '-1', 'x'].map(value => !commissionError({ to: 'amal', type: '%', value })), [true, true, false, false, false]);
  assert.deepEqual(commissionForm({ ...base, moezType: 'Fixe', moezValeur: 20 }), { to: 'moez', type: 'Fixe', value: '20' });
});

test('Commercials with a commission, once each', () => {
  assert.deepEqual(commissionAgents([{ agentId: 'b', agentName: 'Bilel' }, { agentId: 'a', agentName: 'Amal' }, { agentId: 'b', agentName: 'Bilel' }, {}]), [{ id: 'a', name: 'Amal' }, { id: 'b', name: 'Bilel' }]);
});
