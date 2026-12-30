// Who a booking is for: the agent saved on it, else the agent of the CRM lead (same student file, or same phone).
import { phoneMatchKey } from '../facebookAdsMatching.js';

/** `leads`: [{ phone, studentId, id, name }], the leads that have an agent. */
export function indexLeadAgents(leads = []) {
  const students = new Map(), phones = new Map();
  for (const { phone, studentId, id, name } of leads) {
    const key = phoneMatchKey(phone);
    if (studentId && !students.has(studentId)) students.set(studentId, { id, name });
    if (key && !phones.has(key)) phones.set(key, { id, name });
  }
  return { students, phones };
}

/** The agent of the lead behind a booking, or null. */
export function leadAgent({ phone, prospectRecordIds = [] }, index) {
  for (const id of prospectRecordIds) if (index.students.has(id)) return index.students.get(id);
  return index.phones.get(phoneMatchKey(phone)) || null;
}

/** { id, name } of the agent of a saved booking, or null. */
export const bookingAgent = (booking, index) => (booking.assignedToId ? { id: booking.assignedToId, name: booking.assignedTo || 'Agent' } : leadAgent(booking, index));

/** Agent proposed for a new booking: the lead's one, else the person creating it. '' when the lead's agent has no active account. */
export function defaultAgentId(draft, index, users, me) {
  const agent = leadAgent(draft, index);
  if (agent) return users.some(user => user.id === agent.id) ? agent.id : '';
  return me?.id || '';
}

/** `filter`: '' (everybody), 'none', or a user id. */
export const agentMatches = (agent, filter) => !filter || (filter === 'none' ? !agent : agent?.id === filter);
