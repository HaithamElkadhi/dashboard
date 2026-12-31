// The filters of the CRM table, shared with the choice of the leads of a task.
import { leadTimeline, qualification } from './facebookAds.js';

export const NO_STATUS = '__none__';
export const NO_FILTERS = Object.freeze({ query: '', source: 'all', status: 'all', qualification: 'all', booked: 'all', converted: 'all', activity: 'all', assigned: 'all' });

/** Ids of the leads "À facturer": nothing blocks their invoice (`blocked(lead)` says why, or '') and they have none yet. */
export const waitingForInvoice = (leads, flags, blocked) => new Set(leads.filter(lead => !flags.get(lead.id)?.invoiced && !blocked(lead)).map(lead => lead.id));

/** Latest call or activity of a lead (ISO string), or '' if never contacted. */
export const lastActivityAt = lead => leadTimeline(lead)[0]?.at || lead.lastContactAt || '';
// Start of today / this week (Monday) / this month, in local time.
function rangeStart(range) {
  const start = new Date(); start.setHours(0, 0, 0, 0);
  if (range === 'week') start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  if (range === 'month') start.setDate(1);
  return start;
}
// Phone matching ignores spaces and separators: "88888 8888", "888888888" and "88-888-8888" all match.
const stripPhone = value => String(value || '').replace(/[\s().-]/g, '');

/** `assigned`: 'all', 'none' or the id of a person. */
export const matchesAssigned = (lead, assigned) => assigned === 'all' || (assigned === 'none' ? !lead.assignedToId : lead.assignedToId === assigned);

/** `flags`: lead id → { status, booked, converted }, as the CRM shows them. */
export function filterLeads(leads, filters, flags) {
  const { query, source, status, qualification: level, booked, converted, activity, assigned } = { ...NO_FILTERS, ...filters };
  const q = query.trim().toLowerCase(), qPhone = /\d/.test(q) ? stripPhone(q) : '';
  const keep = (filter, value) => filter === 'all' || (filter === 'yes') === !!value;
  const since = activity === 'all' || activity === 'none' ? null : rangeStart(activity);
  const inRange = lead => {
    if (activity === 'all') return true;
    const at = lastActivityAt(lead);
    return activity === 'none' ? !at : !!at && new Date(at) >= since;
  };
  return leads.filter(lead => {
    const flag = flags.get(lead.id);
    return matchesAssigned(lead, assigned) && (source === 'all' || lead.source === source) && (status === 'all' || (flag?.status || '') === (status === NO_STATUS ? '' : status))
      && (level === 'all' || qualification(lead) === level) && keep(booked, flag?.booked) && keep(converted, flag?.converted) && inRange(lead)
      && (`${lead.source} ${lead.phone} ${lead.email} ${lead.lastName} ${lead.firstName} ${lead.city}`.toLowerCase().includes(q) || (!!qPhone && stripPhone(lead.phone).includes(qPhone)));
  });
}
