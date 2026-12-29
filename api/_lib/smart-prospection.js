import { requireUser, checkOrigin, authError, sendAuthError, airtable, publicUser, USERS_TABLE } from './auth.js';
import {
  FACEBOOK_ADS_BASE, FACEBOOK_ADS_TABLE, FACEBOOK_ADS_FIELDS as F, FACEBOOK_CALLS_TABLE,
  facebookLeadFromRecord, callFromRecord, normalizeSource, splitHistory,
} from '../../src/lib/facebookAds.js';
import { CAMPAIGNS_TABLE, CAMPAIGN_FIELDS as K, campaignFromRecord, campaignError, isOpenLead, distribute, assignError, isRunning, campaignSources, hasSource } from '../../src/lib/smartProspection.js';

const recordId = value => /^rec[A-Za-z0-9]{14}$/.test(value || '');
const cleanAgents = agents => (Array.isArray(agents) ? agents : [])
  .filter(agent => recordId(agent?.id)).map(agent => ({
    id: agent.id, name: String(agent.name || '').trim().slice(0, 100),
    ...(agent.goalCalls !== undefined && agent.goalCalls !== '' ? { goalCalls: Number(agent.goalCalls) } : {}),
    ...(agent.goalInterested !== undefined && agent.goalInterested !== '' ? { goalInterested: Number(agent.goalInterested) } : {}),
    ...(agent.goalBooked !== undefined && agent.goalBooked !== '' ? { goalBooked: Number(agent.goalBooked) } : {}),
  }))
  .filter((agent, index, list) => list.findIndex(other => other.id === agent.id) === index);
const WAITING = Symbol('waiting');
const day = value => (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : '');

function campaignInput(input = {}) {
  return {
    name: String(input.name || '').trim().slice(0, 100), source: [...new Set(campaignSources(input).map(normalizeSource))].join(', '), agents: cleanAgents(input.agents),
    goalCalls: Number(input.goalCalls), goalInterested: Number(input.goalInterested || 0),
    start: day(input.start), end: day(input.end), status: input.status,
    includeRecalls: input.includeRecalls !== false,
    mode: 'manual', // leads never join a task by themselves; also read by versions that still had the automatic mode
  };
}
const campaignFields = campaign => ({
  [K.name]: campaign.name, [K.source]: campaign.source, [K.agents]: JSON.stringify(campaign.agents),
  [K.goalCalls]: campaign.goalCalls, [K.goalInterested]: campaign.goalInterested,
  [K.start]: campaign.start || null, [K.end]: campaign.end || null, [K.status]: campaign.status,
  [K.mode]: campaign.mode === 'manual' ? 'Manuelle' : 'Automatique', [K.noRecalls]: !campaign.includeRecalls,
});

export default async function smartProspection(req, res, env = process.env) {
  res.setHeader('Cache-Control', 'no-store');
  if (!['GET', 'POST'].includes(req.method)) return res.status(405).json({ error: 'Method not allowed.' });
  try {
    const { user } = await requireUser(req, env, { allowCommercial: true });
    if (req.method === 'POST') {
      checkOrigin(req, env);
      if (!user.isAdmin) throw authError(403, 'Accès réservé aux administrateurs.');
    }
    const token = env.AIRTABLE_PROSPECTION_TOKEN || env.AIRTABLE_API_KEY;
    if (!token) throw authError(503, 'Connexion Airtable non configurée.');
    const request = async (path, method = 'GET', body) => {
      const response = await fetch(`https://api.airtable.com/v0/${FACEBOOK_ADS_BASE}/${path}`, {
        method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(20000),
      });
      if (!response.ok) throw authError(503, response.status === 403 ? 'Le token Airtable doit avoir accès à la base Prospection.' : 'Airtable indisponible. Réessayez.');
      return response.json();
    };
    const listRecords = async table => {
      const records = []; let offset;
      do {
        const query = new URLSearchParams({ pageSize: '100', returnFieldsByFieldId: 'true' });
        if (offset) query.set('offset', offset);
        const page = await request(`${table}?${query}`);
        records.push(...page.records); offset = page.offset;
      } while (offset);
      return records;
    };
    const campaigns = async () => (await listRecords(CAMPAIGNS_TABLE)).map(campaignFromRecord);
    if (req.method === 'GET') {
      const every = await campaigns();
      // A Commercial sees their own tasks, without the goals of the others.
      return res.json({ campaigns: !user.isCommercial ? every : every.filter(item => item.agents.some(agent => agent.id === user.id))
        .map(item => ({ ...item, agents: item.agents.map(agent => (agent.id === user.id ? agent : { id: agent.id, name: agent.name })) })) });
    }

    // Leads with their call history (newest first), as the CRM page sees them.
    const leadsWithHistory = async () => {
      const [leadRecords, callRecords] = await Promise.all([listRecords(FACEBOOK_ADS_TABLE), listRecords(FACEBOOK_CALLS_TABLE)]);
      const entries = splitHistory(callRecords.map(callFromRecord));
      return leadRecords.map(facebookLeadFromRecord).map(lead => ({ ...lead, history: [], ...entries.get(lead.id) }));
    };
    // agent null = out of the campaign; WAITING = in the campaign, no agent yet.
    const assign = async (assignments, campaign) => {
      const records = [...assignments].map(([id, agent]) => ({ id, fields: agent === WAITING
        ? { [F.assignedToId]: null, [F.assignedTo]: null, [F.campaignId]: campaign.id }
        : agent
          ? { [F.assignedToId]: agent.id, [F.assignedTo]: agent.name, [F.campaignId]: campaign.id }
          : { [F.assignedToId]: null, [F.assignedTo]: null, [F.campaignId]: null } }));
      for (let index = 0; index < records.length; index += 10)
        await request(FACEBOOK_ADS_TABLE, 'PATCH', { typecast: false, records: records.slice(index, index + 10) });
      return records.length;
    };
    const share = (leadIds, agents, leads, campaign) => {
      try {
        const load = new Map(agents.map(agent => [agent.id, leads.filter(lead => lead.campaignId === campaign.id && lead.assignedToId === agent.id && !leadIds.includes(lead.id)).length]));
        return distribute(leadIds, agents, load);
      } catch (error) { throw authError(400, error.message); }
    };
    // After a save: open leads of an agent removed from the campaign go back to waiting.
    // Nothing else is dealt out: the admin picks the leads (attach); a new lead never joins a task by itself.
    const rebalance = async campaign => {
      const agentIds = new Set(campaign.agents.map(agent => agent.id));
      const orphans = (await leadsWithHistory()).filter(lead => lead.campaignId === campaign.id && lead.assignedToId && !agentIds.has(lead.assignedToId) && isOpenLead(lead));
      await assign(new Map(orphans.map(lead => [lead.id, WAITING])), campaign);
      return 0;
    };

    const body = req.body || {};
    if (!['create', 'update', 'reassign', 'assign', 'delete', 'attach', 'give'].includes(body.action)) throw authError(400, 'Action inconnue.');
    const existing = await campaigns();
    // Give: chosen leads go to one person, with or without a task (userId null = to nobody).
    // A lead stays in its task only when that person works on it.
    if (body.action === 'give') {
      const ids = Array.isArray(body.leadIds) ? [...new Set(body.leadIds)].filter(recordId) : [];
      if (!ids.length || ids.length > 500) throw authError(400, 'Sélectionnez entre 1 et 500 leads.');
      let person = null;
      if (body.userId) {
        const record = recordId(body.userId) && await airtable(`${USERS_TABLE}/${body.userId}`, { env });
        if (!record?.fields?.is_active) throw authError(400, 'Cette personne n’a pas de compte actif.');
        person = { id: record.id, name: publicUser(record).displayName };
      }
      const wanted = new Set(ids);
      const leads = (await listRecords(FACEBOOK_ADS_TABLE)).map(facebookLeadFromRecord).filter(lead => wanted.has(lead.id));
      if (leads.length !== ids.length) throw authError(404, 'Certains leads sont introuvables.');
      const kept = new Map(); // task id, or null → its leads
      for (const lead of leads) {
        const task = person && existing.find(item => item.id === lead.campaignId && item.agents.some(agent => agent.id === person.id));
        kept.set(task?.id || null, [...(kept.get(task?.id || null) || []), lead.id]);
      }
      let assigned = 0;
      for (const [id, leadIds] of kept) assigned += await assign(new Map(leadIds.map(leadId => [leadId, person])), { id });
      return res.json({ assigned });
    }
    // Attach: chosen leads of the campaign's source join it, each with an agent or waiting (agentId null).
    if (body.action === 'attach') {
      const campaign = existing.find(item => item.id === body.id);
      if (!campaign) throw authError(404, 'Task introuvable.');
      const groups = (Array.isArray(body.groups) ? body.groups : []).map(group => ({ agentId: group?.agentId || null, ids: (Array.isArray(group?.leadIds) ? group.leadIds : []).filter(recordId) }));
      const ids = [...new Set(groups.flatMap(group => group.ids))];
      if (!ids.length || ids.length > 500 || ids.length !== groups.reduce((sum, group) => sum + group.ids.length, 0)) throw authError(400, 'Envoyez entre 1 et 500 leads, chacun une seule fois.');
      if (groups.some(group => group.agentId && !campaign.agents.some(agent => agent.id === group.agentId))) throw authError(400, `Cet agent ne fait pas partie de la task « ${campaign.name} ».`);
      const wanted = new Set(ids);
      const leads = (await listRecords(FACEBOOK_ADS_TABLE)).map(facebookLeadFromRecord).filter(lead => wanted.has(lead.id));
      if (leads.length !== ids.length) throw authError(404, 'Certains leads sont introuvables.');
      if (leads.some(lead => !hasSource(campaign, lead.source))) throw authError(400, `Tous les leads doivent venir de la source ${campaign.source}.`);
      const assignments = new Map();
      for (const group of groups) {
        const agent = group.agentId ? campaign.agents.find(item => item.id === group.agentId) : WAITING;
        for (const id of group.ids) assignments.set(id, agent);
      }
      const attached = await assign(assignments, campaign);
      return res.json({ attached, assigned: [...assignments.values()].filter(agent => agent !== WAITING).length });
    }
    // Delete: every lead of the campaign goes back to "unassigned" (calls are kept), then the record is removed.
    if (body.action === 'delete') {
      const campaign = existing.find(item => item.id === body.id);
      if (!campaign) throw authError(404, 'Task introuvable.');
      const leads = (await listRecords(FACEBOOK_ADS_TABLE)).map(facebookLeadFromRecord).filter(lead => lead.campaignId === campaign.id);
      const unassigned = await assign(new Map(leads.map(lead => [lead.id, null])), campaign);
      await request(`${CAMPAIGNS_TABLE}/${campaign.id}`, 'DELETE');
      return res.json({ unassigned });
    }
    // Manual assignment of chosen leads (agentId null = unassign).
    if (body.action === 'assign') {
      const ids = Array.isArray(body.leadIds) ? [...new Set(body.leadIds)].filter(recordId) : [];
      if (!ids.length || ids.length > 500) throw authError(400, 'Sélectionnez entre 1 et 500 leads.');
      const wanted = new Set(ids);
      const leads = (await listRecords(FACEBOOK_ADS_TABLE)).map(facebookLeadFromRecord).filter(lead => wanted.has(lead.id));
      if (leads.length !== ids.length) throw authError(404, 'Certains leads sont introuvables.');
      const agentId = body.agentId || null;
      const spread = agentId === '*'; // share the chosen leads evenly between the campaign's agents
      const invalid = spread ? leads.map(lead => existing.some(item => isRunning(item) && hasSource(item, lead.source)) ? '' : `Aucune task en cours pour la source ${lead.source}.`).find(Boolean) || ''
        : assignError(leads, agentId, existing);
      if (invalid) throw authError(400, invalid);
      if (!agentId) return res.json({ assigned: await assign(new Map(leads.map(lead => [lead.id, null])), {}) });
      // Grouped by campaign so the writes go out in batches of 10.
      const groups = new Map();
      for (const lead of leads) {
        const campaign = existing.find(item => isRunning(item) && hasSource(item, lead.source));
        if (!groups.has(campaign.id)) groups.set(campaign.id, { campaign, ids: [] });
        groups.get(campaign.id).ids.push(lead.id);
      }
      const everyLead = spread ? (await listRecords(FACEBOOK_ADS_TABLE)).map(facebookLeadFromRecord) : [];
      let assigned = 0;
      for (const { campaign, ids: groupIds } of groups.values()) {
        if (spread) {
          const load = new Map(campaign.agents.map(agent => [agent.id, everyLead.filter(lead => lead.campaignId === campaign.id && lead.assignedToId === agent.id && !groupIds.includes(lead.id)).length]));
          assigned += await assign(distribute(groupIds, campaign.agents, load), campaign);
        } else {
          const agent = campaign.agents.find(item => item.id === agentId);
          assigned += await assign(new Map(groupIds.map(id => [id, agent])), campaign);
        }
      }
      return res.json({ assigned });
    }
    if (body.action === 'reassign') {
      const campaign = existing.find(item => item.id === body.id);
      if (!campaign) throw authError(404, 'Task introuvable.');
      const others = campaign.agents.filter(agent => agent.id !== body.fromAgentId);
      if (!others.length) throw authError(400, 'Aucun agent pour recevoir les leads.');
      const leads = await leadsWithHistory();
      const moving = leads.filter(lead => lead.campaignId === campaign.id && lead.assignedToId === body.fromAgentId && isOpenLead(lead)
        && (!body.onlyNew || !lead.history.length)).map(lead => lead.id);
      return res.json({ moved: await assign(share(moving, others, leads, campaign), campaign) });
    }

    const input = campaignInput(body.campaign);
    if (body.action === 'update' && !existing.some(item => item.id === body.id)) throw authError(404, 'Task introuvable.');
    const invalid = campaignError({ ...input, id: body.action === 'update' ? body.id : undefined }, { campaigns: existing });
    if (invalid) throw authError(400, invalid);
    const saved = body.action === 'create'
      ? await request(CAMPAIGNS_TABLE, 'POST', { typecast: false, returnFieldsByFieldId: true, records: [{ fields: { ...campaignFields(input), [K.createdBy]: user.displayName } }] })
      : await request(CAMPAIGNS_TABLE, 'PATCH', { typecast: false, returnFieldsByFieldId: true, records: [{ id: body.id, fields: campaignFields(input) }] });
    const campaign = campaignFromRecord(saved.records[0]);
    return res.json({ campaign, assigned: await rebalance(campaign) });
  } catch (error) {
    return sendAuthError(res, error);
  }
}
