// Mapping used to move the old Prospection leads and calls into the CRM table (source LOST2026).
import { normalizeLead } from './prospection.js';
import { FACEBOOK_ADS_FIELDS as F, FACEBOOK_CALL_FIELDS as C, LOST_SOURCE } from './facebookAds.js';
import { phoneMatchKey } from './facebookAdsMatching.js';

const STATUS = { 'Intéressé': 'Intéressé', 'Non intéressé': 'Non intéressé' };
const reachableOf = interest => interest === 'Injoignable' ? 'Injoignable' : STATUS[interest] ? 'Joignable' : '';
const frDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') ? value.split('-').reverse().join('/') : value;

/** CRM fields for one Prospection lead record. */
export function crmFieldsFromProspection(record) {
  const lead = normalizeLead(record);
  const f = record.fields || {};
  const oldSource = f['Source prospection'] || f['Lead Source'] || '';
  const note = [
    'Repris de Prospection (LOST2026).',
    oldSource && `Ancienne source : ${oldSource}`,
    lead.interest && `Ancien intérêt : ${lead.interest}`,
    lead.followUp && `Date de rappel : ${frDate(lead.followUp)}`,
  ].filter(Boolean).join('\n');
  const fields = {
    [F.source]: LOST_SOURCE,
    [F.prospectionLeadId]: record.id,
    [F.lastName]: lead.lastName || (!lead.firstName ? lead.name : ''),
    [F.firstName]: lead.firstName,
    [F.registeredBy]: 'Prospection (import)',
    [F.createdAt]: record.createdTime,
    [F.note]: note,
  };
  if (lead.phone) fields[F.phone] = lead.phone;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.email)) fields[F.email] = lead.email.trim();
  if (STATUS[lead.interest]) fields[F.status] = STATUS[lead.interest];
  if (lead.interest === 'Injoignable') fields[F.lastContact] = 'Injoignable';
  else if (lead.lastCall && STATUS[lead.interest]) fields[F.lastContact] = `Joignable – ${lead.interest}`;
  if (lead.lastCall) fields[F.lastContactAt] = lead.lastCall;
  return fields;
}

/** CRM call-history fields for one old Prospection call, linked to the CRM lead. */
export function crmCallFields(call, crmLead) {
  const f = call.fields || {};
  const interest = f['Intérêt'] || '';
  const channel = f['Canal of Call'] || '';
  const fields = {
    [C.prospectionCallId]: call.id,
    [C.leadId]: crmLead.id,
    [C.name]: crmLead.name || f['Full Name'] || '',
    [C.result]: [channel === 'WhatsApp' ? 'WhatsApp' : 'Appel', interest].filter(Boolean).join(' – ') || 'Appel',
    [C.calledBy]: f['Called By'] || '',
    [C.calledAt]: f['Date et Heure'] || call.createdTime,
    [C.channel]: channel,
    [C.note]: f.Comment || '',
  };
  const phone = crmLead.phone || f['Phone number'];
  if (phone) fields[C.phone] = phone;
  if (reachableOf(interest)) fields[C.reachable] = reachableOf(interest);
  if (STATUS[interest]) fields[C.status] = STATUS[interest];
  return fields;
}

/**
 * Decide what to create. `existing` are CRM leads ({ id, phone, prospectionLeadId }).
 * Returns { create: [{ record, fields }], duplicates: [{ record, crmLeadId, reason }], already: Set }.
 */
export function planLeads(prospectionRecords, existing) {
  const migrated = new Map(existing.filter(lead => lead.prospectionLeadId).map(lead => [lead.prospectionLeadId, lead.id]));
  const byPhone = new Map();
  for (const lead of existing) {
    const key = phoneMatchKey(lead.phone);
    if (key && !byPhone.has(key)) byPhone.set(key, lead.id);
  }
  const create = [], duplicates = [];
  const target = new Map(migrated); // Prospection lead id → CRM lead id (known so far)
  for (const record of prospectionRecords) {
    if (migrated.has(record.id)) continue;
    const key = phoneMatchKey(normalizeLead(record).phone);
    if (key && byPhone.has(key)) {
      duplicates.push({ record, crmLeadId: byPhone.get(key), reason: 'même téléphone' });
      continue;
    }
    if (key) byPhone.set(key, `pending:${record.id}`);
    create.push({ record, fields: crmFieldsFromProspection(record) });
  }
  return { create, duplicates, target };
}

/** Which Prospection lead an old call belongs to: its Lead ID, or (old calls) phone + name. */
export function callLeadId(call, prospectionRecords) {
  const f = call.fields || {};
  if (f['Lead ID']) return f['Lead ID'];
  const match = prospectionRecords.find(record => {
    const lead = normalizeLead(record);
    return lead.phone && lead.phone === f['Phone number'] && lead.name === f['Full Name'];
  });
  return match?.id || '';
}
