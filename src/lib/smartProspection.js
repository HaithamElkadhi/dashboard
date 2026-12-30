// Smart Prospection: tasks ("campaigns") giving chosen CRM leads to agents,
// and the per-agent call queue. Shared by the API and the CRM page.
import { LEAD_SOURCES, qualification } from './facebookAds.js';

export const CAMPAIGNS_TABLE = 'tbl1e0SdWPVcQDGRx';
export const CAMPAIGN_FIELDS = Object.freeze({
  name: 'fldO2fStoHII2Ue6k',
  source: 'fldAx2NewJHtMCdi6',
  agents: 'fldGbKQfAuIuqcmtV',
  goalCalls: 'fldxixJ8tnnm1F47L',
  goalInterested: 'fld1pmTMVv9MDdE2F',
  start: 'fldqKzMf9eiF3W3Fl',
  end: 'fldhsUmD09vG0rySo',
  status: 'fldxuFBRs3UfEtFB5',
  createdBy: 'fld1HPk1WxQIaTb2T',
  mode: 'fld5HqruPV2nfzncP', // 'Automatique' (or empty) / 'Manuelle'
  noRecalls: 'fldopqMVP3jAYyQUW', // checked = recalls stay out of the queue
});
export const CAMPAIGN_STATUSES = Object.freeze(['Active', 'En pause', 'Terminée']);

// A task holds the leads carrying its id, whatever their source: two tasks can use the same source.
/** The sources its leads come from, for display only, stored as "FB01, FB02". */
export const campaignSources = campaign => String(campaign?.source || '').split(',').map(item => item.trim()).filter(Boolean);

export const TASK_STATUSES = Object.freeze({ planned: 'Programmé', running: 'En cours', done: 'Fait' });
/** What people see: Airtable keeps Active / En pause / Terminée, and the dates count too. */
export function taskStatus(campaign, today = tunisDay(new Date().toISOString())) {
  if (campaign.status === 'Terminée') return 'done';
  if (campaign.status !== 'Active') return 'planned';
  if (campaign.end && campaign.end < today) return 'done';
  return campaign.start && campaign.start > today ? 'planned' : 'running';
}
/** Fields to save for a chosen status. "En cours" means now, so dates that would contradict it follow. */
export function statusChange(campaign, status, today = tunisDay(new Date().toISOString())) {
  if (status !== 'running') return { status: status === 'done' ? 'Terminée' : 'En pause' };
  return { status: 'Active', start: campaign.start && campaign.start > today ? today : campaign.start, end: campaign.end && campaign.end < today ? '' : campaign.end };
}
const NAMED_STATUSES = { 'Intéressé': 'Intéressés', 'Hésite': 'Hésitants', 'Facturé': 'Facturés', 'Payé': 'Payés' };
/** Name written from what was chosen: "FB01 · Intéressés · Amel · 30/12". `taken`: names of the other tasks. */
export function taskName({ leads, statusOf = lead => lead.status, agents, start, taken = [] }) {
  const short = (items, word) => (items.length > 2 ? `${items.length} ${word}` : items.join(' + '));
  const sources = [...new Set(leads.map(lead => lead.source))].map(source => LEAD_SOURCES[source] || source);
  const same = read => (leads.length && leads.every(lead => read(lead) === read(leads[0])) ? read(leads[0]) : null);
  const kind = NAMED_STATUSES[same(statusOf)] || (same(lead => !!lead.history?.length) === false ? 'Jamais appelés' : same(qualification) === 'qualified' ? 'Qualifiés' : '');
  const base = [short(sources, 'sources'), kind, short(agents.map(agent => agent.name.trim().split(/\s+/)[0]), 'agents'), start && dayMonth(start)].filter(Boolean).join(' · ').slice(0, 90);
  let name = base;
  for (let count = 2; name && taken.includes(name); count += 1) name = `${base} (${count})`;
  return name;
}

const TZ = 'Africa/Tunis';
// One formatter for the module: building an Intl.DateTimeFormat per call is slow on large call lists.
const FORMAT = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const parts = date => Object.fromEntries(FORMAT.formatToParts(date).map(part => [part.type, part.value]));
/** Tunis calendar day ('YYYY-MM-DD') of an ISO timestamp. */
export function tunisDay(iso) {
  const p = parts(new Date(iso));
  return `${p.year}-${p.month}-${p.day}`;
}
/** Tunis local date-time 'YYYY-MM-DDTHH:MM' (comparable with a recall date + time). */
export function tunisNow(date = new Date()) {
  const p = parts(date);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

function parseAgents(value) {
  try {
    const list = JSON.parse(value || '[]');
    return Array.isArray(list) ? list.filter(agent => agent && typeof agent.id === 'string').map(({ id, name, goalCalls, goalInterested, goalBooked }) => ({
      id, name: String(name || ''),
      ...(Number.isFinite(goalCalls) ? { goalCalls } : {}), ...(Number.isFinite(goalInterested) ? { goalInterested } : {}),
      ...(Number.isFinite(goalBooked) ? { goalBooked } : {}),
    })) : [];
  } catch { return []; }
}
export function campaignFromRecord(record) {
  const f = record.fields || {};
  const K = CAMPAIGN_FIELDS;
  return {
    id: record.id, name: f[K.name] || '', source: f[K.source] || '', agents: parseAgents(f[K.agents]),
    goalCalls: Number.isFinite(f[K.goalCalls]) ? f[K.goalCalls] : 0, goalInterested: Number.isFinite(f[K.goalInterested]) ? f[K.goalInterested] : 0,
    start: f[K.start] || '', end: f[K.end] || '', status: f[K.status] || '', createdBy: f[K.createdBy] || '',
    mode: f[K.mode] === 'Manuelle' ? 'manual' : 'auto', includeRecalls: f[K.noRecalls] !== true,
  };
}
/** '' when the campaign can be saved; otherwise the message to show. */
export function campaignError(campaign) {
  const { name, agents, goalCalls, goalInterested = 0, status } = campaign || {};
  if (!String(name || '').trim()) return 'Donnez un nom à la task.';
  if (!Array.isArray(agents) || !agents.length) return 'Choisissez au moins un agent.';
  if (!Number.isInteger(goalCalls) || goalCalls < 1) return 'L’objectif d’appels doit être un nombre entier ≥ 1.';
  if (!Number.isInteger(goalInterested) || goalInterested < 0) return 'L’objectif d’intéressés doit être un nombre entier ≥ 0.';
  for (const agent of agents) {
    if (agent.goalCalls !== undefined && (!Number.isInteger(agent.goalCalls) || agent.goalCalls < 1)) return `Objectif d’appels de ${agent.name} : un nombre entier ≥ 1.`;
    if (agent.goalInterested !== undefined && (!Number.isInteger(agent.goalInterested) || agent.goalInterested < 0)) return `Objectif d’intéressés de ${agent.name} : un nombre entier ≥ 0.`;
    if (agent.goalBooked !== undefined && (!Number.isInteger(agent.goalBooked) || agent.goalBooked < 0)) return `Objectif de bookings de ${agent.name} : un nombre entier ≥ 0.`;
  }
  if (!CAMPAIGN_STATUSES.includes(status)) return 'Statut de task invalide.';
  return '';
}

const MAX_UNREACHABLE = 3;
const RETRY_AFTER_MS = 4 * 3600e3;
// Consecutive unreachable attempts since the last time the lead was reached (history is newest first).
function unreachableCount(lead) {
  let count = 0;
  for (const call of lead.history || []) { if (call.reachable !== 'Injoignable') break; count += 1; }
  return count;
}
// `lead.lost`: "Perdu" as the CRM shows it (it knows the invoices and Students). Without it, not qualified = lost.
const isGone = lead => lead.status === 'Non intéressé' || lead.status === 'Perdu' || (lead.lost ?? qualification(lead) === 'unqualified');
/** Still worth calling: not refused or lost, not converted, not 3 times unreachable in a row. */
export const isOpenLead = lead => !isGone(lead) && !lead.convertedStudentId && unreachableCount(lead) < MAX_UNREACHABLE;

/** Gives each lead to the least-loaded agent (ties: order of `agents`); updates `load`. */
export function distribute(leadIds, agents, load) {
  if (!agents.length) throw new Error('Aucun agent pour recevoir les leads.');
  const result = new Map();
  for (const leadId of leadIds) {
    const agent = agents.reduce((best, candidate) => ((load.get(candidate.id) || 0) < (load.get(best.id) || 0) ? candidate : best));
    result.set(leadId, agent);
    load.set(agent.id, (load.get(agent.id) || 0) + 1);
  }
  return result;
}

const recallAt = call => `${call.recallDate}T${call.recallTime || '00:00'}`;
const pendingRecall = lead => { const latest = lead.history?.[0]; return latest?.detail === 'Rappeler' && latest.recallDate ? latest : null; };
/** Recalls still to make: lead id → { at: 'YYYY-MM-DDTHH:MM', late }. A newer call clears a recall, a refused or lost lead too. */
export const pendingRecalls = (leads, now) => new Map(leads.flatMap(lead => {
  const recall = !isGone(lead) && pendingRecall(lead);
  return recall ? [[lead.id, { at: recallAt(recall), late: recallAt(recall) <= now }]] : [];
}));
const KIND_ORDER = { recall: 0, followup: 1, retry: 2, new: 3 };

/** The agent's call queue, in the order the calls should be made. `lead.history` is newest first. */
// `agentNames`: names of the campaign's agents. A recall assigned to anyone else (a non-agent,
// a former agent) stays with the lead's owner, so a due recall never falls out of every queue.
// `includeRecalls: false`: leads with a pending recall stay out (the recall lives in the Rappel to-do).
export function buildQueue(leads, options) {
  return queueItems(leads, options).due;
}

/** The agent's leads that are held back for now, each with why and when it returns (soonest first). */
export function laterQueue(leads, options) {
  return queueItems(leads, options).later;
}

/** Queue, held-back leads and closed leads (booked, refused, converted, unreachable 3 times) of the agent, each with a reason. */
export function queueOverview(leads, options) {
  return queueItems(leads, options);
}

/** 'Déjà booké', with the meeting type and day when `booked` is a Map of lead id → booking. */
export function bookedReason(booking) {
  if (!booking || typeof booking !== 'object') return 'Déjà booké';
  const day = booking.dateTime ? dayMonth(tunisDay(booking.dateTime)) : '';
  const what = [booking.meetingType, day && `du ${day}`].filter(Boolean).join(' ');
  return what ? `Déjà booké : ${what}` : 'Déjà booké';
}
/** Why a lead that is not open is not to be called. */
export const closedReason = lead => (isGone(lead) ? (lead.status === 'Non intéressé' ? lead.status : qualification(lead) === 'unqualified' ? 'Perdu : non qualifié' : 'Perdu') : lead.convertedStudentId ? 'Déjà converti en lead Students' : `Injoignable ${MAX_UNREACHABLE} fois de suite`);

const dayMonth = date => `${date.slice(8, 10)}/${date.slice(5, 7)}`;
function queueItems(leads, { agent, now, nowMs, booked = new Set(), agentNames, includeRecalls = true }) {
  const items = [], later = [], closed = [];
  for (const lead of leads) {
    // Leads given to this agent never vanish: when out of the queue, say why.
    const given = lead.assignedToId === agent.id;
    if (booked.has(lead.id)) { if (given) closed.push({ lead, reason: bookedReason(booked.get?.(lead.id)) }); continue; }
    if (!isOpenLead(lead)) { if (given) closed.push({ lead, reason: closedReason(lead) }); continue; }
    const recall = pendingRecall(lead);
    if (recall && !includeRecalls) { if (given) later.push({ lead, dueAt: recallAt(recall), reason: `Rappel prévu le ${dayMonth(recallAt(recall))} à ${recallAt(recall).slice(11, 16)} (to-do Rappel)` }); continue; }
    const recallToAgent = recall?.recallAssignee && (!agentNames || agentNames.has(recall.recallAssignee));
    const owner = recallToAgent ? recall.recallAssignee === agent.name : given;
    if (!owner) { if (given) later.push({ lead, dueAt: recallAt(recall), reason: `Rappel confié à ${recall.recallAssignee}` }); continue; }
    const latest = lead.history?.[0];
    if (recall) {
      const at = recallAt(recall);
      if (at <= now) items.push({ lead, kind: 'recall', recallAt: at, sort: at });
      else later.push({ lead, dueAt: at, reason: `Rappel prévu le ${dayMonth(at)} à ${at.slice(11, 16)}` });
    } else if (!latest) {
      items.push({ lead, kind: 'new', sort: lead.createdAt || '' });
    } else if (latest.reachable === 'Injoignable') {
      const retryMs = Date.parse(latest.at) + RETRY_AFTER_MS;
      if (nowMs > retryMs) items.push({ lead, kind: 'retry', attempt: unreachableCount(lead) + 1, sort: latest.at });
      else { const at = tunisNow(new Date(retryMs)); later.push({ lead, dueAt: at, reason: `Injoignable, nouvel essai vers ${at.slice(11, 16)}` }); }
    } else if (tunisDay(latest.at) < now.slice(0, 10)) {
      // Reached before today (hot lead or no status yet): follow up. A saved call never comes straight back.
      items.push({ lead, kind: 'followup', sort: latest.at || '' });
    } else {
      later.push({ lead, dueAt: `${now.slice(0, 10)}T99`, reason: 'Appelé aujourd’hui, relance demain' });
    }
  }
  // Oldest first, except new leads: newest first.
  items.sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || (a.kind === 'new' ? b.sort.localeCompare(a.sort) : a.sort.localeCompare(b.sort)));
  later.sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  return { due: items.map(({ sort, ...item }) => item), later, closed };
}

/** Active, and today (Tunis 'YYYY-MM-DD') within its optional start / end dates. */
export const isRunning = (campaign, today = tunisDay(new Date().toISOString())) =>
  campaign.status === 'Active' && (!campaign.start || campaign.start <= today) && (!campaign.end || today <= campaign.end);

/** Daily goals of one agent: their own, or the campaign's default. */
export function agentGoal(campaign, agentId) {
  const agent = campaign.agents.find(item => item.id === agentId) || {};
  return { calls: agent.goalCalls ?? campaign.goalCalls, interested: agent.goalInterested ?? campaign.goalInterested, booked: agent.goalBooked ?? 0 };
}

/** Over the whole task: of the clients given to this agent, how many were called, are interested, are booked. */
export function agentProgress(campaign, agentId, leads, booked) {
  const mine = leads.filter(lead => lead.campaignId === campaign.id && lead.assignedToId === agentId);
  const goal = agentGoal(campaign, agentId), since = campaign.start || '';
  const called = mine.filter(lead => (lead.history || []).some(call => call.at && tunisDay(call.at) >= since));
  const progress = {
    called: called.length,
    // Only after a call of this task: many chosen leads were already interested before it.
    interested: called.filter(lead => lead.status === 'Intéressé' || lead.convertedStudentId).length,
    booked: mine.filter(lead => booked.has(lead.id)).length,
  };
  const targets = { called: mine.length, interested: goal.interested || 0, booked: goal.booked || 0 };
  return { total: mine.length, progress, targets, reached: mine.length > 0 && Object.keys(targets).every(key => progress[key] >= targets[key]) };
}

/** The leads of a task. Those of its other agents are kept for the recalls handed over. */
export const taskLeads = (campaign, leads) => leads.filter(lead => lead.campaignId === campaign.id);

const DUE_REASON = { recall: item => `Rappel à ${item.recallAt.slice(11)}`, followup: () => 'Relance', retry: item => `Relance n°${item.attempt}`, new: () => 'Premier appel' };
/** One task as its agent sees it: every client given to them (to call first, in call order), why, and their goals. */
export function agentTask(campaign, agent, leads, { booked, now, nowMs }) {
  const { due, later, closed } = queueOverview(taskLeads(campaign, leads), {
    agent, now, nowMs, booked, agentNames: new Set(campaign.agents.map(item => item.name)), includeRecalls: campaign.includeRecalls,
  });
  return {
    campaign, due, leads: [...due, ...later, ...closed].map(item => item.lead),
    why: new Map([...due.map(item => [item.lead.id, { due: true, text: `À appeler : ${DUE_REASON[item.kind](item).toLowerCase()}` }]),
      ...[...later, ...closed].map(item => [item.lead.id, { due: false, text: item.reason }])]),
    ...agentProgress(campaign, agent.id, leads, booked),
  };
}

/** `total` shared as evenly as possible, earlier agents get the remainder. */
export function evenSplit(total, agentIds) {
  return Object.fromEntries(agentIds.map((id, index) => [id, Math.floor(total / agentIds.length) + (index < total % agentIds.length ? 1 : 0)]));
}

/** One lead each in turn, up to each agent's number: nobody gets only the newest ones. Returns lead id → agent id. */
export function deal(leadIds, counts) {
  const left = new Map(counts), result = new Map(), ids = [...leadIds];
  while (ids.length && [...left.values()].some(count => count > 0))
    for (const [agentId, count] of left) if (count > 0 && ids.length) { result.set(ids.shift(), agentId); left.set(agentId, count - 1); }
  return result;
}
