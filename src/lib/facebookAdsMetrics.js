import { qualification } from './facebookAds.js';

export const PERIODS = Object.freeze([
  { id: 'today', label: 'Aujourd’hui', days: 1 },
  { id: '7d', label: '7 jours', days: 7 },
  { id: '30d', label: '30 jours', days: 30 },
  { id: 'all', label: 'Tout', days: null },
]);

const localDay = value => new Date(value).toLocaleDateString('sv-SE');

/** First local day (YYYY-MM-DD) included in the period, or null for "all". */
export function periodStart(periodId, now = new Date()) {
  const period = PERIODS.find(item => item.id === periodId);
  if (!period?.days) return null;
  const start = new Date(now);
  start.setDate(start.getDate() - (period.days - 1));
  return localDay(start);
}

const percent = (part, total) => total ? Math.round((part / total) * 100) : null;

/**
 * Manager metrics. Activity (new leads, calls, reachability, per-agent) follows the period;
 * the pipeline (status, qualification, never contacted) is the current state of every lead.
 */
export function computeMetrics(leads, periodId = 'all', now = new Date()) {
  const from = periodStart(periodId, now);
  const today = localDay(now);
  const inPeriod = value => !!value && (!from || localDay(value) >= from);

  const calls = leads.flatMap(lead => (lead.history || []).map(call => ({ ...call, lead })));
  const periodCalls = calls.filter(call => inPeriod(call.at));
  const reachable = periodCalls.filter(call => call.reachable === 'Joignable').length;
  const talked = periodCalls.filter(call => call.detail === 'Disponible pour parler').length;
  const contactedLeads = new Set(periodCalls.map(call => call.lead.id)).size;

  // A recall is still pending when it is the lead's latest attempt and its date is today or later.
  const upcomingRecalls = leads.filter(lead => {
    const latest = lead.history?.[0];
    return latest?.detail === 'Rappeler' && latest.recallDate >= today;
  }).length;

  const status = { 'Intéressé': 0, 'Hésite': 0, 'Non intéressé': 0 };
  const qualif = { qualified: 0, unqualified: 0, incomplete: 0 };
  for (const lead of leads) {
    if (Object.hasOwn(status, lead.status)) status[lead.status] += 1;
    qualif[qualification(lead)] += 1;
  }
  const qualifiedInterested = leads.filter(lead => lead.status === 'Intéressé' && qualification(lead) === 'qualified').length;

  const agents = new Map();
  const agent = name => {
    const key = name || '—';
    if (!agents.has(key)) agents.set(key, { name: key, added: 0, calls: 0, reachable: 0, interested: 0, recalls: 0 });
    return agents.get(key);
  };
  for (const lead of leads) if (inPeriod(lead.createdAt)) agent(lead.registeredBy).added += 1;
  for (const call of periodCalls) {
    const row = agent(call.calledBy);
    row.calls += 1;
    if (call.reachable === 'Joignable') row.reachable += 1;
    if (call.status === 'Intéressé') row.interested += 1;
    if (call.detail === 'Rappeler') row.recalls += 1;
  }

  return {
    newLeads: leads.filter(lead => inPeriod(lead.createdAt)).length,
    calls: periodCalls.length,
    contactedLeads,
    reachable,
    reachableRate: percent(reachable, periodCalls.length),
    talked,
    upcomingRecalls,
    totalLeads: leads.length,
    neverContacted: leads.filter(lead => !lead.history?.length).length,
    status,
    qualification: qualif,
    qualifiedRate: percent(qualif.qualified, qualif.qualified + qualif.unqualified),
    qualifiedInterested,
    agents: [...agents.values()].sort((a, b) => b.calls - a.calls || b.added - a.added || a.name.localeCompare(b.name, 'fr')),
  };
}
