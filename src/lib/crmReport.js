import { tunisNow } from './smartProspection.js';

/** Calendar arithmetic on 'YYYY-MM-DD'. */
export function addDays(day, count) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}
export const dayName = (day, options = { weekday: 'long', day: 'numeric', month: 'long' }) => new Date(`${day}T12:00:00Z`).toLocaleDateString('fr-FR', { timeZone: 'UTC', ...options });
export const plural = (count, one, many = `${one}s`) => `${count.toLocaleString('fr-FR')} ${count > 1 ? many : one}`;
const moment = value => (value && !Number.isNaN(Date.parse(value)) ? tunisNow(new Date(value)) : '');

/**
 * Everything dated that happened in the CRM, newest first: { kind, when: 'YYYY-MM-DDTHH:MM' in Tunis, lead, … }.
 * `bookings`: [{ booking, lead }], `invoices`: [{ payment, lead }], one line per booking or invoice.
 */
export function crmEvents({ leads, bookings = [], invoices = [] }) {
  return [
    ...leads.map(lead => ({ kind: 'lead', id: lead.id, when: moment(lead.createdAt), lead, by: lead.registeredBy })),
    ...leads.flatMap(lead => (lead.history || []).map(call => ({ kind: 'call', id: call.id, when: moment(call.at), lead, by: call.calledBy, call }))),
    ...leads.flatMap(lead => (lead.activities || []).map(call => ({ kind: 'activity', id: call.id, when: moment(call.at), lead, by: call.calledBy, call }))),
    ...bookings.map(({ booking, lead }) => ({ kind: 'booking', id: booking.id, when: moment(booking.createdTime), lead, booking })),
    ...invoices.map(({ payment, lead }) => ({ kind: 'invoice', id: payment.id, when: moment(payment.createdTime), lead })),
  ].filter(event => event.when).sort((a, b) => b.when.localeCompare(a.when) || (a.kind === 'lead') - (b.kind === 'lead')); // same minute: a lead is added before it is called
}

const people = calls => new Set(calls.map(event => event.lead.id)).size;
const isReached = event => event.call.reachable === 'Joignable';

function totals(events) {
  const of = kind => events.filter(event => event.kind === kind), calls = of('call');
  // The last status noted for each person that day (events are newest first).
  const noted = new Map();
  for (const event of calls) if (event.call.status && !noted.has(event.lead.id)) noted.set(event.lead.id, event.call.status);
  const status = name => [...noted.values()].filter(value => value === name).length;
  const called = people(calls), reached = people(calls.filter(isReached));
  return {
    calls: calls.length, called, reached, reachedRate: called ? Math.round((reached / called) * 100) : null,
    interested: status('Intéressé'), hesitant: status('Hésite'), refused: status('Non intéressé'), lost: status('Perdu'),
    bookings: of('booking').length, newLeads: of('lead').length, invoices: of('invoice').length, activities: of('activity').length,
  };
}

/**
 * The report of one day. It is compared with the last day before it that had calls (up to a week back),
 * and for today only up to the same time, so that a day still going on is not compared with a full one.
 */
export function dayReport(events, day, now) {
  const today = now.slice(0, 10), isToday = day === today;
  const on = date => events.filter(event => event.when.startsWith(date));
  const list = on(day), calls = list.filter(event => event.kind === 'call');
  const callsByDay = new Map();
  for (const event of events) if (event.kind === 'call') callsByDay.set(event.when.slice(0, 10), (callsByDay.get(event.when.slice(0, 10)) || 0) + 1);

  const previousDay = [1, 2, 3, 4, 5, 6, 7].map(back => addDays(day, -back)).find(date => callsByDay.has(date)) || '';
  const previous = previousDay ? totals(on(previousDay).filter(event => !isToday || event.when.slice(11) <= now.slice(11))) : null;

  const byHour = new Map();
  for (const event of calls) {
    const hour = Number(event.when.slice(11, 13)), row = byHour.get(hour) || { calls: 0, reached: 0 };
    byHour.set(hour, { calls: row.calls + 1, reached: row.reached + (isReached(event) ? 1 : 0) });
  }
  const first = Math.min(8, ...byHour.keys()), last = Math.max(18, ...byHour.keys());
  const hours = Array.from({ length: last - first + 1 }, (_, index) => ({ hour: first + index, calls: 0, reached: 0, ...byHour.get(first + index) }));

  const byAgent = new Map();
  for (const event of calls) { const name = event.by || 'Sans nom'; byAgent.set(name, [...(byAgent.get(name) || []), event]); }
  const agents = [...byAgent].map(([name, own]) => ({ name, calls: own.length, reached: people(own.filter(isReached)), interested: people(own.filter(event => event.call.status === 'Intéressé')) }))
    .sort((a, b) => b.calls - a.calls || a.name.localeCompare(b.name, 'fr'));

  // A week ending today, or on the day read when it is older.
  const end = day > addDays(today, -7) ? today : day;
  const week = Array.from({ length: 7 }, (_, index) => addDays(end, index - 6)).map(date => ({ day: date, calls: callsByDay.get(date) || 0 }));

  // Leads added together (an Excel import) make one line.
  const timeline = [];
  for (const event of list) {
    const latest = timeline[timeline.length - 1];
    if (event.kind === 'lead' && latest?.kind === 'lead' && latest.when === event.when && latest.by === event.by && latest.lead.source === event.lead.source) latest.count += 1;
    else timeline.push({ ...event, count: 1 });
  }
  return { day, isToday, ...totals(list), previousDay, previous, hours, agents, week, timeline };
}

/** The day in two or three sentences. */
export function daySentences(report) {
  const { calls, called, reached, reachedRate, interested, bookings, newLeads, invoices, activities, previous, isToday, hours } = report;
  if (!calls && !newLeads && !bookings && !invoices && !activities) return [isToday ? 'Rien d’enregistré pour l’instant aujourd’hui.' : 'Aucune activité enregistrée ce jour-là.'];
  const lines = [calls ? `${plural(calls, 'appel')} et ${plural(reached, 'personne jointe', 'personnes jointes')} sur ${called.toLocaleString('fr-FR')} (${reachedRate} %).` : isToday ? 'Aucun appel pour l’instant.' : 'Aucun appel ce jour-là.'];
  const results = [interested && plural(interested, 'intéressé'), bookings && plural(bookings, 'booking'), newLeads && plural(newLeads, 'nouveau lead', 'nouveaux leads'), invoices && plural(invoices, 'facture')].filter(Boolean);
  if (results.length) lines.push(`Résultat : ${results.length > 1 ? `${results.slice(0, -1).join(', ')} et ${results.at(-1)}` : results[0]}.`);
  if (calls && previous) {
    const gap = calls - previous.calls, label = compareLabel(report), base = label.startsWith('hier') ? `qu’${label}` : `que ${label}`;
    lines.push(gap ? `${plural(Math.abs(gap), 'appel')} de ${gap > 0 ? 'plus' : 'moins'} ${base}.` : `Autant d’appels ${base}.`);
  }
  const best = hours.reduce((top, row) => (row.reached > top.reached ? row : top), { reached: 0 });
  if (best.reached > 1) lines.push(`Meilleur moment pour joindre : ${best.hour} h – ${best.hour + 1} h.`);
  return lines;
}
/** 'hier à la même heure', 'vendredi', … */
export function compareLabel({ day, isToday, previousDay }) {
  if (!previousDay) return '';
  const name = previousDay === addDays(day, -1) ? (isToday ? 'hier' : 'la veille') : dayName(previousDay, { weekday: 'long' });
  return isToday ? `${name} à la même heure` : name;
}
/** Plain text for WhatsApp: numbers and the team only, no student name. */
export function reportText(report, person = '') {
  const { agents } = report;
  return [`*Rapport CRM – ${dayName(report.day)}*`, ...(person ? [`Seulement les ${person}`] : []), '', ...daySentences(report),
    ...(agents.length ? ['', '*Équipe*', ...agents.map(agent => `• ${agent.name} : ${plural(agent.calls, 'appel')}, ${plural(agent.reached, 'joint')}, ${plural(agent.interested, 'intéressé')}`)] : [])].join('\n');
}
