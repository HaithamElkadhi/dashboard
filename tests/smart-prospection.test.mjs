import test from 'node:test';
import assert from 'node:assert/strict';
import {
  tunisDay, tunisNow, campaignFromRecord, campaignError, isOpenLead, distribute, buildQueue, dayStats,
  CAMPAIGN_FIELDS as K,
} from '../src/lib/smartProspection.js';
import { callFromRecord, FACEBOOK_CALL_FIELDS as C } from '../src/lib/facebookAds.js';

const AMEL = { id: 'recAmelAAAAAAAAAA', name: 'Amel' };
const BILEL = { id: 'recBilelAAAAAAAAA', name: 'Bilel' };
// "now" = 2026-12-21 10:00 in Tunis (UTC+1) = 09:00 UTC.
const NOW = '2026-12-21T10:00';
const NOW_MS = Date.parse('2026-12-21T09:00:00.000Z');
const hoursAgo = h => new Date(NOW_MS - h * 3600e3).toISOString();
const lead = (id, extra = {}) => ({ id, assignedToId: AMEL.id, assignedTo: AMEL.name, status: '', convertedStudentId: '', createdAt: '2026-12-01T00:00:00.000Z', history: [], ...extra });
const call = (extra = {}) => ({ reachable: 'Joignable', detail: 'Disponible pour parler', at: hoursAgo(24), recallDate: '', recallTime: '', recallAssignee: '', status: '', ...extra });
const queueOf = (leads, agent = AMEL, booked = new Set()) => buildQueue(leads, { agent, now: NOW, nowMs: NOW_MS, booked });

test('tunisDay crosses midnight', () => {
  assert.equal(tunisDay('2026-12-21T23:30:00.000Z'), '2026-12-22');
  assert.equal(tunisDay('2026-12-21T10:00:00.000Z'), '2026-12-21');
});

test('tunisNow formats local time', () => {
  assert.equal(tunisNow(new Date(NOW_MS)), NOW);
});

test('queue order: recall, follow-up, retry, new', () => {
  const leads = [
    lead('recNew'),
    lead('recRetry', { history: [call({ reachable: 'Injoignable', detail: 'Sonne', at: hoursAgo(5) })] }),
    lead('recHesite', { status: 'Hésite', history: [call({ status: 'Hésite' })] }),
    lead('recRecall', { history: [call({ detail: 'Rappeler', recallDate: '2026-12-21', recallTime: '09:00', recallAssignee: 'Amel' })] }),
  ];
  const queue = queueOf(leads);
  assert.deepEqual(queue.map(item => item.kind), ['recall', 'followup', 'retry', 'new']);
  assert.deepEqual(queue.map(item => item.lead.id), ['recRecall', 'recHesite', 'recRetry', 'recNew']);
  assert.equal(queue[2].attempt, 2);
  assert.equal(queue[0].recallAt, '2026-12-21T09:00');
});

test('recall goes to recall assignee only', () => {
  const leads = [lead('recL', { history: [call({ detail: 'Rappeler', recallDate: '2026-12-21', recallTime: '08:00', recallAssignee: 'Bilel' })] })];
  assert.equal(queueOf(leads, AMEL).length, 0);
  const forBilel = queueOf(leads, BILEL);
  assert.equal(forBilel.length, 1);
  assert.equal(forBilel[0].kind, 'recall');
});

test('future recall and exclusions', () => {
  const leads = [
    lead('recFuture', { history: [call({ detail: 'Rappeler', recallDate: '2026-12-21', recallTime: '15:00', recallAssignee: 'Amel' })] }),
    lead('recNon', { status: 'Non intéressé' }),
    lead('recConverted', { convertedStudentId: 'recStudentAAAAAAA' }),
    lead('recBooked'),
    lead('recDead', { history: [1, 2, 3].map(h => call({ reachable: 'Injoignable', detail: 'Sonne', at: hoursAgo(10 * h) })) }),
    lead('recTooSoon', { history: [call({ reachable: 'Injoignable', detail: 'Ne sonne pas', at: hoursAgo(2) })] }),
    lead('recOther', { assignedToId: BILEL.id, assignedTo: 'Bilel' }),
  ];
  assert.deepEqual(queueOf(leads, AMEL, new Set(['recBooked'])), []);
});

test('interested without recall stays in queue', () => {
  const queue = queueOf([lead('recI', { status: 'Intéressé', history: [call({ status: 'Intéressé' })] })]);
  assert.equal(queue.length, 1);
  assert.equal(queue[0].kind, 'followup');
});

test('oldest overdue recall first', () => {
  const recall = (id, time) => lead(id, { history: [call({ detail: 'Rappeler', recallDate: '2026-12-21', recallTime: time, recallAssignee: 'Amel' })] });
  assert.deepEqual(queueOf([recall('recLate', '09:30'), recall('recEarly', '08:00')]).map(item => item.lead.id), ['recEarly', 'recLate']);
});

test('new leads newest first', () => {
  const leads = [lead('recOld', { createdAt: '2026-12-01T00:00:00.000Z' }), lead('recYoung', { createdAt: '2026-12-20T00:00:00.000Z' })];
  assert.deepEqual(queueOf(leads).map(item => item.lead.id), ['recYoung', 'recOld']);
});

test('isOpenLead', () => {
  assert.equal(isOpenLead(lead('a')), true);
  assert.equal(isOpenLead(lead('a', { status: 'Non intéressé' })), false);
  assert.equal(isOpenLead(lead('a', { convertedStudentId: 'recS' })), false);
  assert.equal(isOpenLead(lead('a', { history: [1, 2, 3].map(() => call({ reachable: 'Injoignable', detail: 'Sonne' })) })), false);
});

test('distribute balances load', () => {
  const load = new Map([[AMEL.id, 2], [BILEL.id, 0]]);
  const result = distribute(['r1', 'r2', 'r3', 'r4', 'r5'], [AMEL, BILEL], load);
  assert.equal(result.size, 5);
  const counts = [...result.values()].reduce((map, agent) => map.set(agent.id, (map.get(agent.id) || 0) + 1), new Map());
  assert.ok(counts.get(BILEL.id) >= 3 && counts.get(BILEL.id) <= 4);
  assert.ok(Math.abs(load.get(AMEL.id) - load.get(BILEL.id)) <= 1);
});

test('distribute with no agents throws', () => {
  assert.throws(() => distribute(['r1'], [], new Map()), /Aucun agent/);
});

test('campaignFromRecord parses agents JSON', () => {
  const campaign = campaignFromRecord({ id: 'recCamp', fields: { [K.name]: 'FB01 – Janvier', [K.source]: 'FB01', [K.agents]: JSON.stringify([AMEL]), [K.goalCalls]: 40, [K.status]: 'Active' } });
  assert.deepEqual(campaign, { id: 'recCamp', name: 'FB01 – Janvier', source: 'FB01', agents: [AMEL], goalCalls: 40, goalInterested: 0, start: '', end: '', status: 'Active', createdBy: '', mode: 'auto', includeRecalls: true });
  assert.deepEqual(campaignFromRecord({ id: 'x', fields: { [K.agents]: 'not json' } }).agents, []);
});

test('campaignError', () => {
  const ok = { name: 'FB01 – Janvier', source: 'FB01', agents: [AMEL], goalCalls: 40, goalInterested: 5, status: 'Active' };
  assert.equal(campaignError(ok, { campaigns: [] }), '');
  assert.match(campaignError({ ...ok, agents: [] }, { campaigns: [] }), /agent/i);
  assert.match(campaignError({ ...ok, goalCalls: 0 }, { campaigns: [] }), /objectif/i);
  assert.match(campaignError({ ...ok, name: ' ' }, { campaigns: [] }), /nom/i);
  assert.match(campaignError(ok, { campaigns: [{ ...ok, id: 'recOther' }] }), /active/i);
  assert.equal(campaignError({ ...ok, id: 'recSame' }, { campaigns: [{ ...ok, id: 'recSame' }] }), '');
  assert.equal(campaignError({ ...ok, status: 'En pause' }, { campaigns: [{ ...ok, id: 'recOther' }] }), '');
});

test('dayStats counts only that agent on that Tunis day', () => {
  const calls = [
    call({ calledById: AMEL.id, at: '2026-12-21T08:00:00.000Z', status: 'Intéressé' }),
    call({ calledById: AMEL.id, at: '2026-12-21T09:00:00.000Z', reachable: 'Injoignable', detail: 'Sonne' }),
    call({ calledById: AMEL.id, at: '2026-12-20T22:30:00.000Z' }), // 23:30 on the 20th in Tunis
    call({ calledById: BILEL.id, at: '2026-12-21T08:00:00.000Z' }),
  ];
  assert.deepEqual(dayStats(calls, { agentId: AMEL.id, day: '2026-12-21', bookedToday: 1 }), { calls: 2, reached: 1, interested: 1, booked: 1 });
});

test('calls carry caller id and campaign', () => {
  const mapped = callFromRecord({ id: 'recC', fields: { [C.calledById]: AMEL.id, [C.campaignId]: 'recCamp' } });
  assert.equal(mapped.calledById, AMEL.id);
  assert.equal(mapped.campaignId, 'recCamp');
});

test('pickAssignee ignores paused campaigns', async () => {
  const { pickAssignee } = await import('../src/lib/smartProspection.js');
  const paused = { id: 'recCamp', source: 'FB01', status: 'En pause', agents: [AMEL, BILEL] };
  assert.equal(pickAssignee([paused], 'FB01', new Map()), null);
  assert.equal(pickAssignee([{ ...paused, status: 'Active' }], 'LOST2026', new Map()), null);
});

test('pickAssignee picks least loaded agent', async () => {
  const { pickAssignee } = await import('../src/lib/smartProspection.js');
  const active = { id: 'recCamp', source: 'FB01', status: 'Active', agents: [AMEL, BILEL] };
  const load = new Map([[AMEL.id, 3], [BILEL.id, 1]]);
  const picked = pickAssignee([active], 'FB01', load);
  assert.equal(picked.campaign.id, 'recCamp');
  assert.deepEqual(picked.agent, BILEL);
  assert.equal(load.get(BILEL.id), 2);
});

test('a follow-up called today waits until tomorrow', () => {
  const calledToday = lead('recToday', { status: 'Hésite', history: [call({ status: 'Hésite', at: hoursAgo(1) })] });
  assert.deepEqual(queueOf([calledToday]), []);
});

test('a recall assigned to a non-agent falls back to the lead owner', () => {
  const leads = [lead('recL', { history: [call({ detail: 'Rappeler', recallDate: '2026-12-21', recallTime: '08:00', recallAssignee: 'Boss' })] })];
  const agentNames = new Set(['Amel', 'Bilel']);
  assert.equal(buildQueue(leads, { agent: AMEL, now: NOW, nowMs: NOW_MS, booked: new Set(), agentNames }).length, 1);
  assert.equal(buildQueue(leads, { agent: BILEL, now: NOW, nowMs: NOW_MS, booked: new Set(), agentNames }).length, 0);
});

test('unreachable attempts reset after a real conversation', () => {
  const history = [
    call({ reachable: 'Injoignable', detail: 'Sonne', at: hoursAgo(30) }),
    call({ status: 'Intéressé', at: hoursAgo(60) }),
    call({ reachable: 'Injoignable', detail: 'Sonne', at: hoursAgo(90) }),
    call({ reachable: 'Injoignable', detail: 'Sonne', at: hoursAgo(120) }),
  ];
  const interested = lead('recI', { status: 'Intéressé', history });
  assert.equal(isOpenLead(interested), true);
  const queue = queueOf([interested]);
  assert.equal(queue[0].kind, 'retry');
  assert.equal(queue[0].attempt, 2);
});

test('pickAssignee ignores campaigns outside their dates', async () => {
  const { pickAssignee } = await import('../src/lib/smartProspection.js');
  const ended = { id: 'recCamp', source: 'FB01', status: 'Active', agents: [AMEL], start: '2026-11-01', end: '2026-11-30' };
  assert.equal(pickAssignee([ended], 'FB01', new Map(), '2026-12-21'), null);
  assert.equal(pickAssignee([{ ...ended, start: '2026-12-25', end: '' }], 'FB01', new Map(), '2026-12-21'), null);
  assert.ok(pickAssignee([{ ...ended, end: '' }], 'FB01', new Map(), '2026-12-21'));
});

test('isRunning checks status and dates', async () => {
  const { isRunning } = await import('../src/lib/smartProspection.js');
  const campaign = { status: 'Active', start: '2026-12-01', end: '2026-12-31' };
  assert.equal(isRunning(campaign, '2026-12-21'), true);
  assert.equal(isRunning(campaign, '2027-01-01'), false);
  assert.equal(isRunning({ ...campaign, status: 'En pause' }, '2026-12-21'), false);
  assert.equal(isRunning({ status: 'Active', start: '', end: '' }, '2026-12-21'), true);
});

test('campaignFromRecord reads manual mode and recall option', () => {
  const campaign = campaignFromRecord({ id: 'recCamp', fields: { [K.mode]: 'Manuelle', [K.noRecalls]: true } });
  assert.equal(campaign.mode, 'manual');
  assert.equal(campaign.includeRecalls, false);
});

test('without recalls, a lead with a pending recall leaves the queue', () => {
  const leads = [
    lead('recRecall', { history: [call({ detail: 'Rappeler', recallDate: '2026-12-21', recallTime: '09:00', recallAssignee: 'Amel' })] }),
    lead('recNew'),
  ];
  const queue = buildQueue(leads, { agent: AMEL, now: NOW, nowMs: NOW_MS, booked: new Set(), includeRecalls: false });
  assert.deepEqual(queue.map(item => item.lead.id), ['recNew']);
});

test('pickAssignee skips manual campaigns', async () => {
  const { pickAssignee } = await import('../src/lib/smartProspection.js');
  const manual = { id: 'recCamp', source: 'FB01', status: 'Active', agents: [AMEL], mode: 'manual' };
  assert.equal(pickAssignee([manual], 'FB01', new Map(), '2026-12-21'), null);
});

test('assignError checks the agent belongs to the running campaign of each lead source', async () => {
  const { assignError } = await import('../src/lib/smartProspection.js');
  const campaigns = [{ id: 'recCamp', source: 'FB01', status: 'Active', agents: [AMEL], start: '', end: '' }];
  const leads = [{ id: 'recA', source: 'FB01' }, { id: 'recB', source: 'LOST2026' }];
  assert.equal(assignError([leads[0]], AMEL.id, campaigns, '2026-12-21'), '');
  assert.match(assignError([leads[0]], BILEL.id, campaigns, '2026-12-21'), /agent/i);
  assert.match(assignError(leads, AMEL.id, campaigns, '2026-12-21'), /LOST2026/);
  assert.equal(assignError(leads, null, campaigns, '2026-12-21'), '');
});

test('agents keep their own goals, others fall back to the campaign goal', async () => {
  const { agentGoal } = await import('../src/lib/smartProspection.js');
  const campaign = campaignFromRecord({ id: 'recCamp', fields: { [K.agents]: JSON.stringify([{ ...AMEL, goalCalls: 60, goalInterested: 8 }, BILEL]), [K.goalCalls]: 40, [K.goalInterested]: 5 } });
  assert.deepEqual(campaign.agents[0], { ...AMEL, goalCalls: 60, goalInterested: 8 });
  assert.deepEqual(agentGoal(campaign, AMEL.id), { calls: 60, interested: 8, booked: 0 });
  assert.deepEqual(agentGoal(campaign, BILEL.id), { calls: 40, interested: 5, booked: 0 });
});

test('campaignError refuses a bad agent goal', () => {
  const ok = { name: 'FB01', source: 'FB01', agents: [{ ...AMEL, goalCalls: 0 }], goalCalls: 40, goalInterested: 5, status: 'Active' };
  assert.match(campaignError(ok, { campaigns: [] }), /Amel/);
  assert.equal(campaignError({ ...ok, agents: [{ ...AMEL, goalCalls: 30, goalInterested: 0 }] }, { campaigns: [] }), '');
});

test('leadBuckets groups the open leads of a source by status, newest first', async () => {
  const { leadBuckets } = await import('../src/lib/smartProspection.js');
  const leads = [
    lead('new1', { source: 'FB01', createdAt: '2026-12-01T00:00:00.000Z' }),
    lead('new2', { source: 'FB01', createdAt: '2026-12-05T00:00:00.000Z' }),
    lead('int', { source: 'FB01', status: 'Intéressé', history: [call()] }),
    lead('hes', { source: 'FB01', status: 'Hésite', history: [call()] }),
    lead('rec', { source: 'FB01', status: 'Intéressé', history: [call({ detail: 'Rappeler', recallDate: '2026-12-22' })] }),
    lead('unr', { source: 'FB01', history: [call({ reachable: 'Injoignable', detail: 'Sonne' })] }),
    lead('oth', { source: 'FB01', history: [call()] }),
    lead('no', { source: 'FB01', status: 'Non intéressé', history: [call()] }),
    lead('fb2', { source: 'FB02' }),
  ];
  const buckets = leadBuckets(leads, 'FB01');
  assert.deepEqual(buckets.map(bucket => [bucket.key, bucket.leads.map(item => item.id)]), [
    ['new', ['new2', 'new1']], ['recall', ['rec']], ['interested', ['int']], ['hesitant', ['hes']], ['unreachable', ['unr']], ['other', ['oth']],
  ]);
  assert.ok(buckets.every(bucket => bucket.label));
});

test('allocate gives the first N leads to each agent and the rest waits', async () => {
  const { allocate } = await import('../src/lib/smartProspection.js');
  const result = allocate(['a', 'b', 'c', 'd', 'e'], [[AMEL.id, 2], [BILEL.id, 1]]);
  assert.deepEqual([...result], [['a', AMEL.id], ['b', AMEL.id], ['c', BILEL.id], ['d', null], ['e', null]]);
  assert.deepEqual([...allocate(['a'], [[AMEL.id, 5], [BILEL.id, 5]])], [['a', AMEL.id]]);
});

test('evenSplit shares a total between agents', async () => {
  const { evenSplit } = await import('../src/lib/smartProspection.js');
  assert.deepEqual(evenSplit(5, [AMEL.id, BILEL.id]), { [AMEL.id]: 3, [BILEL.id]: 2 });
  assert.deepEqual(evenSplit(0, [AMEL.id]), { [AMEL.id]: 0 });
});

test('sessionPace estimates the finish time from today calls', async () => {
  const { sessionPace } = await import('../src/lib/smartProspection.js');
  // 10 calls between 09:00 and 10:00 Tunis, goal 40, now 10:00 Tunis → 10/h, 30 left → 13:00.
  const start = Date.parse('2026-12-21T08:00:00.000Z');
  const times = Array.from({ length: 10 }, (_, i) => new Date(start + i * 400e3).toISOString());
  assert.deepEqual(sessionPace(times, 40, NOW_MS), { perHour: 10, finishAt: '13:00' });
  assert.equal(sessionPace(times.slice(0, 1), 40, NOW_MS), null);
  assert.deepEqual(sessionPace(times, 10, NOW_MS), { perHour: 10, finishAt: null });
});

test('milestoneCrossed reports 25/50/75/100 % steps', async () => {
  const { milestoneCrossed } = await import('../src/lib/smartProspection.js');
  assert.equal(milestoneCrossed(9, 10, 40), 25);
  assert.equal(milestoneCrossed(10, 11, 40), null);
  assert.equal(milestoneCrossed(39, 40, 40), 100);
  assert.equal(milestoneCrossed(0, 1, 0), null);
});

test('picked prospects: even spread to the least loaded agent, grouped for sending', async () => {
  const { spreadEvenly, choiceGroups } = await import('../src/lib/smartProspection.js');
  const spread = spreadEvenly(['a', 'b', 'c'], ['u1', 'u2'], new Map([['u1', 2]]));
  assert.deepEqual([...spread], [['a', 'u2'], ['b', 'u2'], ['c', 'u1']]);
  assert.deepEqual([...spreadEvenly(['a'], [])], [['a', null]]);
  assert.deepEqual(choiceGroups(new Map([['a', 'u1'], ['b', null], ['c', 'u1']])), [{ agentId: 'u1', leadIds: ['a', 'c'] }, { agentId: null, leadIds: ['b'] }]);
});

test('a reached lead with no status comes back the next day, and laterQueue says when each held lead returns', async () => {
  const { buildQueue, laterQueue } = await import('../src/lib/smartProspection.js');
  const agent = { id: 'u1', name: 'Nada' };
  const now = '2026-12-24T15:00', nowMs = Date.parse('2026-12-24T14:00:00.000Z');
  const mine = extra => ({ source: 'X', assignedToId: 'u1', status: '', createdAt: '2026-12-01', ...extra });
  const leads = [
    mine({ id: 'noStatusYesterday', history: [{ at: '2026-12-23T09:00:00.000Z', reachable: 'Joignable', detail: 'Disponible pour parler' }] }),
    mine({ id: 'noStatusToday', history: [{ at: '2026-12-24T09:00:00.000Z', reachable: 'Joignable', detail: 'Disponible pour parler' }] }),
    mine({ id: 'hotToday', status: 'Intéressé', history: [{ at: '2026-12-24T09:00:00.000Z', reachable: 'Joignable', detail: 'Disponible pour parler' }] }),
    mine({ id: 'unreachableNow', history: [{ at: '2026-12-24T13:00:00.000Z', reachable: 'Injoignable', detail: 'Sonne' }] }),
    mine({ id: 'recallLater', history: [{ at: '2026-12-24T09:00:00.000Z', reachable: 'Joignable', detail: 'Rappeler', recallDate: '2026-12-26', recallTime: '10:00' }] }),
  ];
  assert.deepEqual(buildQueue(leads, { agent, now, nowMs }).map(item => item.lead.id), ['noStatusYesterday']);
  const later = laterQueue(leads, { agent, now, nowMs });
  assert.deepEqual(later.map(item => [item.lead.id, item.reason]), [
    ['unreachableNow', 'Injoignable, nouvel essai vers 18:00'],
    ['noStatusToday', 'Appelé aujourd’hui, relance demain'],
    ['hotToday', 'Appelé aujourd’hui, relance demain'],
    ['recallLater', 'Rappel prévu le 26/12 à 10:00'],
  ]);
});

test('agents keep a booking goal; agentGoal gives 0 bookings when none is set', async () => {
  const { campaignFromRecord, agentGoal, campaignError, CAMPAIGN_FIELDS: K } = await import('../src/lib/smartProspection.js');
  const campaign = campaignFromRecord({ id: 'recC', fields: { [K.agents]: JSON.stringify([{ id: 'u1', name: 'Nada', goalCalls: 10, goalInterested: 3, goalBooked: 1 }, { id: 'u2', name: 'Amel' }]), [K.goalCalls]: 40, [K.goalInterested]: 5 } });
  assert.deepEqual(agentGoal(campaign, 'u1'), { calls: 10, interested: 3, booked: 1 });
  assert.deepEqual(agentGoal(campaign, 'u2'), { calls: 40, interested: 5, booked: 0 });
  const base = { name: 'C', source: 'X', goalCalls: 1, goalInterested: 0, status: 'Active' };
  assert.equal(campaignError({ ...base, agents: [{ id: 'u1', name: 'Nada', goalBooked: -1 }] }), 'Objectif de bookings de Nada : un nombre entier ≥ 0.');
});

test('every client assigned to the agent is either in the queue, held back, or closed with a reason', async () => {
  const { queueOverview } = await import('../src/lib/smartProspection.js');
  const agent = { id: 'u1', name: 'Nada' };
  const now = '2026-12-24T15:00', nowMs = Date.parse('2026-12-24T14:00:00.000Z');
  const mine = extra => ({ source: 'X', assignedToId: 'u1', status: '', createdAt: '2026-12-01', history: [], ...extra });
  const miss = { at: '2026-12-20T09:00:00.000Z', reachable: 'Injoignable', detail: 'Sonne' };
  const leads = [
    mine({ id: 'booked' }),
    mine({ id: 'refused', status: 'Non intéressé' }),
    mine({ id: 'converted', convertedStudentId: 'recS' }),
    mine({ id: 'threeMisses', history: [miss, miss, miss] }),
    mine({ id: 'recallOther', history: [{ at: '2026-12-23T09:00:00.000Z', reachable: 'Joignable', detail: 'Rappeler', recallDate: '2026-12-24', recallTime: '09:00', recallAssignee: 'Amel' }] }),
    mine({ id: 'someoneElse', assignedToId: 'u2' }),
  ];
  const { due, later, closed } = queueOverview(leads, { agent, now, nowMs, booked: new Set(['booked']), agentNames: new Set(['Nada', 'Amel']) });
  assert.deepEqual(due, []);
  assert.deepEqual(later.map(item => [item.lead.id, item.reason]), [['recallOther', 'Rappel confié à Amel']]);
  assert.deepEqual(closed.map(item => [item.lead.id, item.reason]), [
    ['booked', 'Déjà booké'], ['refused', 'Non intéressé'], ['converted', 'Déjà converti en lead Students'], ['threeMisses', 'Injoignable 3 fois de suite'],
  ]);
});

test('a booked client says which booking keeps it out of the queue', async () => {
  const { queueOverview } = await import('../src/lib/smartProspection.js');
  const agent = { id: 'u1', name: 'Nada' };
  const lead = { id: 'w', source: 'X', assignedToId: 'u1', status: '', history: [], createdAt: '2026-12-01' };
  const booked = new Map([['w', { meetingType: 'Intro Call', dateTime: '2026-11-09T16:00:00.000Z' }]]);
  const { closed } = queueOverview([lead], { agent, now: '2026-12-24T15:00', nowMs: Date.parse('2026-12-24T14:00:00.000Z'), booked });
  assert.deepEqual(closed.map(item => item.reason), ['Déjà booké : Intro Call du 09/11']);
});
