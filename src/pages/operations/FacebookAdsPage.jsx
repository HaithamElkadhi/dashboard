import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { usePageRefreshRegistration } from '../../contexts/PageRefreshContext.jsx';
import { usePagination } from '../../hooks/usePagination.js';
import Pagination from '../../components/Pagination.jsx';
import Modal from '../../components/Modal.jsx';
import ContactModal from '../../components/facebookAds/ContactModal.jsx';
import { StatusBadge, QualificationBadge } from '../../components/facebookAds/badges.jsx';
import { CheckGroup, StatusPicker } from '../../components/facebookAds/ProfileFields.jsx';
import { PencilIcon, TrashIcon, PhoneIcon, PlusIcon, ChartBarIcon, WhatsAppIcon, CalendarIcon, UserIcon, MailIcon } from '../../components/icons.jsx';
import QuickBookingModal from '../../components/bookings/QuickBookingModal.jsx';
import AddLeadModal from '../../components/prospects/AddLeadModal.jsx';
import { fetchBookings, fetchStudentsForMatching } from '../../lib/airtable.js';
import { indexStudents, findExistingStudent, bookingsForLead } from '../../lib/facebookAdsMatching.js';
import { formatBookingWhen, isInPerson } from '../../lib/bookings/mode.js';
import FacebookAdsDashboard from '../../components/facebookAds/Dashboard.jsx';
import { Field, ErrorMessage, inputClass, buttonClass, primaryClass, actionClasses } from '../../components/prospection/controls.jsx';
import { facebookLeadToLeadForm, emptyFacebookLead, LOST_SOURCE, normalizeFacebookInput, facebookLeadError, profileExtrasError, DIPLOMAS, STUDY_FIELDS, STATUSES } from '../../lib/facebookAds.js';
import WhatsAppCheckModal from '../../components/facebookAds/WhatsAppCheckModal.jsx';
import ImportModal from '../../components/facebookAds/ImportModal.jsx';
import EmailModal from '../../components/prospection/EmailModal.jsx';
import CampaignsPanel, { smartProspectionApi } from '../../components/smartProspection/CampaignsPanel.jsx';
import SmartSession from '../../components/smartProspection/SmartSession.jsx';
import { tunisDay, tunisNow, isRunning, buildQueue } from '../../lib/smartProspection.js';

async function facebookAdsApi(body) {
  const response = await fetch('/api/facebook-ads', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Impossible d’enregistrer.');
  return result;
}

// `sources`: [[code, number of leads]] already in the CRM, offered in the Source field (a new code can still be typed).
function LeadFields({ value, onChange, className, sources = [] }) {
  const set = key => event => onChange({ ...value, [key]: event.target.value });
  const listId = useId();
  const current = String(value.source ?? '').trim().toUpperCase();
  return <div className={className}>
    <Field label="Source">
      <input className={`${inputClass} uppercase`} maxLength={20} placeholder="FB01" list={listId} autoComplete="off" value={value.source ?? ''} onChange={set('source')} />
      <datalist id={listId}>{sources.map(([code, count]) => <option key={code} value={code}>{count} lead(s)</option>)}</datalist>
      {sources.length > 0 && <div className="mt-1.5 flex flex-wrap gap-1.5" aria-label="Sources existantes">
        {sources.slice(0, 8).map(([code]) => <button key={code} type="button" onClick={() => onChange({ ...value, source: code })}
          className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${current === code ? 'border-brand bg-brand text-white' : 'border-border bg-canvas text-text-muted hover:text-text-strong'}`}>{code}</button>)}
      </div>}
    </Field>
    <Field label="Téléphone *"><input className={inputClass} type="tel" inputMode="tel" autoComplete="off" placeholder="+216 …" value={value.phone} onChange={set('phone')} required /></Field>
    <Field label="Nom"><input className={inputClass} value={value.lastName} onChange={set('lastName')} /></Field>
    <Field label="Prénom"><input className={inputClass} value={value.firstName} onChange={set('firstName')} /></Field>
    <Field label="Email"><input className={inputClass} type="email" autoComplete="off" value={value.email ?? ''} onChange={set('email')} /></Field>
    <Field label="Âge"><input className={inputClass} type="number" inputMode="numeric" min="10" max="99" value={value.age} onChange={set('age')} /></Field>
    <Field label="Ville"><input className={inputClass} value={value.city} onChange={set('city')} /></Field>
  </div>;
}

const NO_STATUS = '__none__';
const SOURCE_NAMES = { FB01: 'Facebook Ads', [LOST_SOURCE]: 'Ancienne page Prospection' };
const sourceBadge = source => source === LOST_SOURCE ? 'border-amber-200 bg-amber-50 text-amber-800' : source === 'FB01' ? 'border-blue-200 bg-blue-50 text-blue-800' : 'border-violet-200 bg-violet-50 text-violet-800';

// "Booké" with Online / En présence, and every booking's date in a hover tooltip.
function BookingCell({ bookings }) {
  if (!bookings.length) return <span className="inline-flex whitespace-nowrap rounded-full border border-border bg-canvas px-2.5 py-1 text-xs font-semibold text-text-muted">Non booké</span>;
  const [latest] = bookings;
  const modes = [...new Set(bookings.map(b => (isInPerson(b) ? 'En présence' : 'Online')))];
  return <div className="group relative inline-block" tabIndex={0} aria-label={`Booké : ${bookings.map(b => formatBookingWhen(b)).join(', ')}`}>
    <span className="inline-flex cursor-default whitespace-nowrap rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
      Booké{bookings.length > 1 ? ` (${bookings.length})` : ''}
    </span>
    <p className="mt-1 whitespace-nowrap text-xs text-text-muted">{modes.join(' · ')}</p>
    <div role="tooltip" className="pointer-events-none absolute left-0 top-full z-30 mt-1 hidden w-64 rounded-lg border border-border bg-surface p-2.5 text-xs shadow-lg group-hover:block group-focus:block">
      <ul className="space-y-2">
        {bookings.map(b => <li key={b.id}>
          <p className="font-semibold text-text-strong">{formatBookingWhen(b)}</p>
          <p className="text-text-muted">{[isInPerson(b) ? 'En présence' : 'Online', isInPerson(b) ? b.motif : b.meetingType, b.bookingStatus].filter(Boolean).join(' · ')}</p>
        </li>)}
      </ul>
      {latest && bookings.length > 1 && <p className="mt-2 border-t border-border pt-1.5 text-text-muted">{bookings.length} bookings</p>}
    </div>
  </div>;
}

// Compact square icon buttons for the table rows.
const rowIcon = '!min-h-8 h-8 w-8 !px-0 !py-0';

const dangerClass = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-red-700 bg-red-700 px-3 py-2 text-sm font-medium text-white transition hover:bg-red-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/50 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50';

const dotClass = call => call.reachable === 'Injoignable' ? 'bg-red-500' : call.detail === 'Rappeler' ? 'bg-amber-500' : 'bg-emerald-500';
const recallText = call => call.recallDate ? `Rappel ${new Date(call.recallDate + 'T12:00:00').toLocaleDateString('fr-FR', { dateStyle: 'short' })}${call.recallTime ? ' à ' + call.recallTime : ''}${call.recallAssignee ? ' · ' + call.recallAssignee : ''}` : '';

function TimelineEntry({ call }) {
  return <li className="relative">
    <span className={`absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full ring-2 ring-surface ${dotClass(call)}`} aria-hidden="true" />
    <p className="font-medium text-text-strong">{call.label || `${call.reachable} – ${call.detail}`}</p>
    <p className="text-xs text-text-muted">{displayDate(call.at)}{call.calledBy ? ' · ' + call.calledBy : ''}</p>
    {call.recallDate && <p className="text-xs text-amber-800">{recallText(call)}</p>}
    {call.status && <p className="mt-1"><StatusBadge status={call.status} /></p>}
    {call.note && <p className="mt-1 whitespace-pre-line text-sm text-text-strong">{call.note}</p>}
  </li>;
}

// Compact cell: the latest attempt only; the full timeline opens in a window.
function LastContact({ history, onOpen }) {
  if (!history?.length) return <span className="text-text-muted">—</span>;
  const [latest] = history;
  return <div className="max-w-60">
    <p className="flex items-center gap-2 font-medium text-text-strong">
      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${dotClass(latest)}`} aria-hidden="true" />
      <span className="truncate" title={latest.label}>{latest.detail || latest.label}</span>
    </p>
    <p className="truncate text-xs text-text-muted">{displayDate(latest.at)}{latest.calledBy ? ' · ' + latest.calledBy : ''}</p>
    {latest.recallDate && <p className="truncate text-xs text-amber-800">{recallText(latest)}</p>}
    <button type="button" className="mt-1 text-xs font-medium text-brand hover:underline" onClick={onOpen}>
      {history.length > 1 ? `Historique (${history.length})` : 'Détails'}
    </button>
  </div>;
}

// Latest contact attempt of a lead (ISO string), or '' if never contacted.
const lastActivityAt = lead => lead.history?.[0]?.at || lead.lastContactAt || '';
// Start of today / this week (Monday) / this month, in local time.
function rangeStart(range) {
  const start = new Date(); start.setHours(0, 0, 0, 0);
  if (range === 'week') start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  if (range === 'month') start.setDate(1);
  return start;
}

const displayDate = value => value ? new Date(value).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—';

export default function FacebookAdsPage() {
  const { canWrite, user } = useAuth();
  const [leads, setLeads] = useState([]), [loading, setLoading] = useState(true), [error, setError] = useState(''), [lastUpdated, setLastUpdated] = useState(null);
  const [form, setForm] = useState(emptyFacebookLead), [saving, setSaving] = useState(false), [formError, setFormError] = useState(''), [adding, setAdding] = useState(false), [showDashboard, setShowDashboard] = useState(false), [viewingHistory, setViewingHistory] = useState(null), [whatsappFor, setWhatsappFor] = useState(null);
  const [query, setQuery] = useState(''), [statusTab, setStatusTab] = useState('all');
  const [bookedFilter, setBookedFilter] = useState('all'), [convertedFilter, setConvertedFilter] = useState('all');
  const [sortBy, setSortBy] = useState('created'), [activityRange, setActivityRange] = useState('all');
  const [editing, setEditing] = useState(null), [deleting, setDeleting] = useState(null), [busy, setBusy] = useState(false), [modalError, setModalError] = useState('');
  const [contacting, setContacting] = useState(null), [notice, setNotice] = useState('');
  const [booking, setBooking] = useState(null), [booked, setBooked] = useState(null);
  const [bookingChoice, setBookingChoice] = useState(null); // CRM lead with no Students record: create the lead first, or book without it
  const [converting, setConverting] = useState(null), [converted, setConverted] = useState(null);
  const [emailFor, setEmailFor] = useState(null), [importing, setImporting] = useState(false);
  const [campaigns, setCampaigns] = useState([]), [view, setView] = useState('leads'); // 'leads' | 'campaigns' | 'session'
  // Manual assignment (admin): selected lead ids, the "Assigné à" filter and the target agent.
  const [selected, setSelected] = useState(() => new Set()), [assignedFilter, setAssignedFilter] = useState('all'), [assignTo, setAssignTo] = useState(''), [assigning, setAssigning] = useState(false);
  // ?source=LOST2026 (old /operations/prospection links) preselects the source filter.
  const [params] = useSearchParams();
  const [sourceFilter, setSourceFilter] = useState(() => params.get('source')?.toUpperCase() || 'all');

  const refresh = useCallback(async signal => {
    setLoading(true); setError('');
    try {
      const response = await fetch('/api/facebook-ads', { signal }); const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Impossible de charger les leads.');
      setLeads(result.leads); setLastUpdated(new Date());
    } catch (err) { if (!signal?.aborted) setError(err.message); }
    finally { if (!signal?.aborted) setLoading(false); }
  }, []);
  useEffect(() => { const controller = new AbortController(); refresh(controller.signal); return () => controller.abort(); }, [refresh]);
  // Smart Prospection campaigns (admin-configured; agents see their own active one).
  const loadCampaigns = useCallback(async () => {
    try {
      const response = await fetch('/api/smart-prospection'); const result = await response.json();
      if (response.ok) setCampaigns(result.campaigns);
    } catch { /* the CRM still works without campaigns */ }
  }, []);
  useEffect(() => { loadCampaigns(); }, [loadCampaigns]);

  // Bookings and Students, to show who is booked and who already exists as a student.
  const [bookings, setBookings] = useState([]), [students, setStudents] = useState([]);
  const loadMatches = useCallback(async () => {
    const [nextBookings, nextStudents] = await Promise.all([fetchBookings().catch(() => null), fetchStudentsForMatching().catch(() => null)]);
    if (nextBookings) setBookings(nextBookings);
    if (nextStudents) setStudents(nextStudents);
  }, []);
  useEffect(() => {
    loadMatches();
    const reload = () => loadMatches();
    window.addEventListener('bookings-changed', reload);
    window.addEventListener('students-changed', reload);
    return () => { window.removeEventListener('bookings-changed', reload); window.removeEventListener('students-changed', reload); };
  }, [loadMatches]);
  const refreshSession = useCallback(() => { refresh(); loadCampaigns(); loadMatches(); }, [refresh, loadCampaigns, loadMatches]);
  const studentIndex = useMemo(() => indexStudents(students), [students]);
  // Why "Convertir en lead" is unavailable, or '' when it can be used.
  const convertBlocked = lead => {
    if (lead.convertedStudentId) return `Déjà converti en lead${lead.convertedBy ? ' par ' + lead.convertedBy : ''}`;
    const existing = findExistingStudent(lead, studentIndex);
    if (existing) return `Existe déjà dans Students : ${existing.student.fullName || 'fiche sans nom'} (${existing.by === 'phone' ? 'même téléphone' : 'même nom et prénom'})`;
    return '';
  };
  const matchOf = useCallback(lead => {
    const existing = findExistingStudent(lead, studentIndex);
    return { existing, bookings: bookingsForLead(lead, bookings, [lead.convertedStudentId, existing?.student.id]) };
  }, [studentIndex, bookings]);
  usePageRefreshRegistration({ lastUpdated, refresh, loading });
  // ?lead=<id> (links from the Home activity block) opens that lead's history.
  const requestedLead = params.get('lead');
  useEffect(() => {
    if (!requestedLead) return;
    const lead = leads.find(item => item.id === requestedLead);
    if (lead) setViewingHistory(lead);
  }, [requestedLead, leads]);

  async function register(event) {
    event.preventDefault();
    if (saving) return;
    const lead = normalizeFacebookInput(form);
    const invalid = facebookLeadError(lead);
    if (invalid) { setFormError(invalid); return; }
    setSaving(true); setFormError(''); setNotice('');
    try {
      const result = await facebookAdsApi({ action: 'create', lead: form });
      setLeads(previous => [{ ...result.lead, history: [] }, ...previous]);
      setForm(emptyFacebookLead());
      setAdding(false);
      setNotice(`${result.lead.phone} enregistré.`);
    } catch (err) { setFormError(err.message); } finally { setSaving(false); }
  }

  async function saveEdit(event) {
    event.preventDefault();
    if (busy) return;
    const invalid = facebookLeadError(normalizeFacebookInput(editing.form)) || profileExtrasError(editing.form);
    if (invalid) { setModalError(invalid); return; }
    setBusy(true); setModalError('');
    try {
      const { lead } = await facebookAdsApi({ action: 'update', id: editing.id, lead: editing.form });
      setLeads(previous => previous.map(item => item.id === lead.id ? { ...lead, history: item.history } : item));
      setEditing(null);
    } catch (err) { setModalError(err.message); } finally { setBusy(false); }
  }
  async function remove() {
    if (busy) return;
    setBusy(true); setModalError('');
    try {
      await facebookAdsApi({ action: 'delete', id: deleting.id });
      setLeads(previous => previous.filter(item => item.id !== deleting.id));
      setDeleting(null);
    } catch (err) { setModalError(err.message); } finally { setBusy(false); }
  }
  const openEdit = lead => { setModalError(''); setEditing({ id: lead.id, form: { source: lead.source, phone: lead.phone, lastName: lead.lastName, firstName: lead.firstName, email: lead.email || '', age: lead.age ?? '', city: lead.city,
    diplomas: lead.diplomas || [], studyFields: lead.studyFields || [], note: lead.note || '', status: lead.status || '' } }); };
  const setEditField = (key, value) => setEditing(previous => ({ ...previous, form: { ...previous.form, [key]: value } }));
  const label = lead => [lead.firstName, lead.lastName].filter(Boolean).join(' ') || lead.phone;
  // Same booking form as the Bookings page, pre-filled from the CRM lead and linked to its Students record,
  // so a booking never adds a second lead: an existing student is linked, otherwise the lead is created first.
  const bookingFor = (lead, student) => ({ studentName: label(lead), phone: lead.phone || '', email: lead.email || '', notes: 'Lead CRM', selected: { name: label(lead) },
    prospect: { key: `prospect:${student.id}`, recordId: student.id, fullName: student.fullName || label(lead), badgeId: '', source: 'Prospect' } });
  const openBooking = lead => {
    setNotice(''); setBooked(null); setConverted(null);
    if (!lead) { setBooking({ notes: 'Lead CRM' }); return; }
    const full = leads.find(item => item.id === lead.id) || lead;
    const studentId = full.convertedStudentId || findExistingStudent(full, studentIndex)?.student.id;
    if (studentId) { setBooking(bookingFor(full, students.find(student => student.id === studentId) || { id: studentId })); return; }
    setBookingChoice(full);
  };

  // Tabs: all leads first, then one per status, then leads without a status.
  const sources = useMemo(() => {
    const counts = new Map();
    for (const lead of leads) counts.set(lead.source, (counts.get(lead.source) || 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1]);
  }, [leads]);
  const bySource = useMemo(() => sourceFilter === 'all' ? leads : leads.filter(lead => lead.source === sourceFilter), [leads, sourceFilter]);
  const statusTabs = useMemo(() => {
    const leads = bySource;
    const count = id => leads.filter(lead => (id === NO_STATUS ? !STATUSES.includes(lead.status) : lead.status === id)).length;
    return [{ id: 'all', label: 'Tous', count: leads.length },
      ...STATUSES.map(id => ({ id, label: id, count: count(id) })),
      { id: NO_STATUS, label: 'Sans statut', count: count(NO_STATUS) }];
  }, [bySource]);
  // Booked = has at least one booking; converted = converted from here, or already in Students.
  const flags = useMemo(() => new Map(leads.map(lead => {
    const match = matchOf(lead);
    return [lead.id, { booked: match.bookings.length > 0, converted: !!(lead.convertedStudentId || match.existing) }];
  })), [leads, matchOf]);
  // Running campaigns that include the signed-in user; the session works on the first one.
  const myCampaigns = useMemo(() => campaigns.filter(campaign => isRunning(campaign) && campaign.agents.some(agent => agent.id === user?.id)), [campaigns, user]);
  // Leads with a booking that is not cancelled → their latest booking. Smart Prospection keeps them out of the queue and says why.
  const bookedIds = useMemo(() => new Map(leads.flatMap(lead => {
    if (!flags.get(lead.id)?.booked) return [];
    const live = matchOf(lead).bookings.find(booking => booking.bookingStatus !== 'Cancelled');
    return live ? [[lead.id, live]] : [];
  })), [leads, flags, matchOf]);
  // Leads waiting in my queue for each of my campaigns.
  const myQueueSizes = useMemo(() => new Map(myCampaigns.map(campaign => [campaign.id, buildQueue(leads.filter(lead => lead.source === campaign.source), {
    agent: { id: user?.id, name: user?.displayName }, now: tunisNow(), nowMs: Date.now(), booked: bookedIds,
    agentNames: new Set(campaign.agents.map(agent => agent.name)), includeRecalls: campaign.includeRecalls,
  }).length])), [myCampaigns, leads, user, bookedIds]);
  // The campaign the agent picked, else the first one with someone to call.
  const [sessionCampaignId, setSessionCampaignId] = useState('');
  const myCampaign = myCampaigns.find(campaign => campaign.id === sessionCampaignId) || myCampaigns.find(campaign => myQueueSizes.get(campaign.id)) || myCampaigns[0];
  // Bookings created today (Tunis) on each agent's assigned leads.
  const bookedTodayByAgent = useMemo(() => {
    const today = tunisDay(new Date().toISOString()), counts = new Map();
    for (const lead of leads) {
      if (!lead.assignedToId) continue;
      const count = matchOf(lead).bookings.filter(b => b.createdTime && tunisDay(b.createdTime) === today).length;
      if (count) counts.set(lead.assignedToId, (counts.get(lead.assignedToId) || 0) + count);
    }
    return counts;
  }, [leads, matchOf]);
  const tabLeads = useMemo(() => bySource.filter(lead => statusTab === 'all' || (statusTab === NO_STATUS ? !STATUSES.includes(lead.status) : lead.status === statusTab)), [bySource, statusTab]);
  const tabMetrics = useMemo(() => ({
    total: tabLeads.length,
    booked: tabLeads.filter(lead => flags.get(lead.id)?.booked).length,
    converted: tabLeads.filter(lead => flags.get(lead.id)?.converted).length,
  }), [tabLeads, flags]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    // Phone matching ignores spaces and separators: "88888 8888", "888888888" and "88-888-8888" all match.
    const stripPhone = value => String(value || '').replace(/[\s().-]/g, '');
    const qPhone = /\d/.test(q) ? stripPhone(q) : '';
    const keep = (filter, value) => filter === 'all' || (filter === 'yes') === !!value;
    const since = activityRange === 'all' || activityRange === 'none' ? null : rangeStart(activityRange);
    const inRange = lead => {
      const at = lastActivityAt(lead);
      if (activityRange === 'none') return !at;
      return !since || (!!at && new Date(at) >= since);
    };
    const assignedOk = lead => assignedFilter === 'all' || (assignedFilter === 'none' ? !lead.assignedToId : lead.assignedToId === assignedFilter);
    const rows = tabLeads.filter(lead => assignedOk(lead) && keep(bookedFilter, flags.get(lead.id)?.booked) && keep(convertedFilter, flags.get(lead.id)?.converted) && inRange(lead)
      && (`${lead.source} ${lead.phone} ${lead.email} ${lead.lastName} ${lead.firstName} ${lead.city}`.toLowerCase().includes(q)
        || (qPhone && stripPhone(lead.phone).includes(qPhone))));
    // Most recent activity first; leads never contacted go last, newest added first.
    if (sortBy === 'activity') rows.sort((a, b) => lastActivityAt(b).localeCompare(lastActivityAt(a)) || (b.createdAt || '').localeCompare(a.createdAt || ''));
    return rows;
  }, [tabLeads, flags, query, bookedFilter, convertedFilter, sortBy, activityRange, assignedFilter]);
  const pagination = usePagination(filtered, { resetKey: `${sourceFilter}|${statusTab}|${query}|${bookedFilter}|${convertedFilter}|${sortBy}|${activityRange}|${assignedFilter}` });
  // Agents seen on leads, for the "Assigné à" filter.
  const assignees = useMemo(() => [...new Map(leads.filter(lead => lead.assignedToId).map(lead => [lead.assignedToId, lead.assignedTo || lead.assignedToId]))].sort((a, b) => a[1].localeCompare(b[1], 'fr')), [leads]);
  // Assignment targets: agents of the running campaign of the selected source.
  // Running campaigns of the selected leads' sources: one campaign = its agents can be chosen.
  const selectionCampaigns = useMemo(() => {
    const sources = new Set(leads.filter(lead => selected.has(lead.id)).map(lead => lead.source));
    return campaigns.filter(campaign => isRunning(campaign) && sources.has(campaign.source));
  }, [leads, selected, campaigns]);
  const selectionUncovered = useMemo(() => leads.some(lead => selected.has(lead.id) && !campaigns.some(campaign => isRunning(campaign) && campaign.source === lead.source)), [leads, selected, campaigns]);
  const selectionCampaign = selectionCampaigns.length === 1 && !selectionUncovered ? selectionCampaigns[0] : null;
  const visibleIds = filtered.map(lead => lead.id);
  const allSelected = visibleIds.length > 0 && visibleIds.every(id => selected.has(id));
  const toggleSelected = id => setSelected(previous => { const next = new Set(previous); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  async function assignSelected(agentId) {
    if (assigning || !selected.size) return;
    setAssigning(true); setError(''); setNotice('');
    try {
      const { assigned } = await smartProspectionApi({ action: 'assign', leadIds: [...selected], agentId });
      const agent = agentId && selectionCampaign?.agents.find(item => item.id === agentId);
      setNotice(agentId === '*' ? `${assigned} client(s) répartis entre les agents.` : agent ? `${assigned} client(s) assigné(s) à ${agent.name}.` : `${assigned} client(s) désassigné(s).`);
      setSelected(new Set());
      refresh();
    } catch (err) { setError(err.message); } finally { setAssigning(false); }
  }
  const percent = count => tabMetrics.total ? ` · ${Math.round((count / tabMetrics.total) * 100)} %` : '';

  return <div className="mx-auto max-w-[1500px] space-y-5 px-4 py-5 sm:px-6">
    <Link to="/operations" className="text-sm text-brand hover:underline">← Operations</Link>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="ml-auto flex flex-wrap gap-2">
        <button type="button" aria-expanded={showDashboard} aria-controls="fb-dashboard" className={`${buttonClass} gap-2 ${showDashboard ? 'border-brand text-brand' : ''}`} onClick={() => setShowDashboard(value => !value)}><ChartBarIcon size={18} />{showDashboard ? 'Masquer le tableau de bord' : 'Tableau de bord'}</button>
        {canWrite && <button type="button" className={buttonClass} onClick={() => { setNotice(''); setImporting(true); }}>Importer Excel</button>}
        {canWrite && <button type="button" className={`${primaryClass} gap-2`} onClick={() => { setForm(emptyFacebookLead()); setFormError(''); setAdding(true); }}><PlusIcon size={18} />Ajouter</button>}
      </div>
    </div>

    {(user?.isAdmin || (canWrite && myCampaign)) && <div role="tablist" aria-label="Vue du CRM" className="flex flex-wrap gap-1 rounded-xl bg-canvas p-1">
      {[['leads', 'Leads', true], ['campaigns', `Campagnes${campaigns.length ? ` (${campaigns.length})` : ''}`, user?.isAdmin], ['session', `Ma prospection (${myCampaigns.length})`, canWrite && myCampaign]]
        .filter(([, , shown]) => shown).map(([id, text]) => <button key={id} type="button" role="tab" aria-selected={view === id} onClick={() => { setNotice(''); setView(id); }}
          className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${view === id ? 'bg-surface text-brand shadow-sm' : 'text-text-muted hover:text-text-strong'}`}>{text}</button>)}
    </div>}

    {view === 'session' && myCampaign ? <SmartSession key={myCampaign.id} campaign={myCampaign} campaigns={myCampaigns} queueSizes={myQueueSizes} onSwitchCampaign={setSessionCampaignId} leads={leads} booked={bookedIds} bookedToday={bookedTodayByAgent.get(user.id) || 0} currentUser={user}
      notice={<>
        {booked && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">Booking créé pour {booked.studentName || 'ce lead'}. <Link to={`/bookings?booking=${booked.id}`} className="font-medium underline">Voir le booking</Link></p>}
        {converted && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{converted.name} ajouté comme lead dans Students.{converted.id && <> <Link to={`/prospects?open=${converted.id}`} className="font-medium underline">Voir la fiche</Link></>}</p>}
      </>}
      canConvert={lead => !convertBlocked(lead)} onConvert={lead => { setBooked(null); setConverted(null); setConverting({ ...leads.find(item => item.id === lead.id), ...lead }); }}
      onRefresh={refreshSession}
      onLeadSaved={({ lead, call }) => setLeads(previous => previous.map(item => item.id === lead.id ? { ...lead, history: [call, ...(item.history || [])] } : item))}
      onBook={openBooking} onWhatsApp={setWhatsappFor} onClose={() => setView('leads')} />
    : view === 'campaigns' && user?.isAdmin ? <CampaignsPanel campaigns={campaigns} leads={leads} sources={sources} booked={bookedIds} bookedTodayByAgent={bookedTodayByAgent}
      onChanged={() => { loadCampaigns(); refresh(); }} /> : <>
    {showDashboard && <div id="fb-dashboard"><FacebookAdsDashboard leads={leads} loading={loading} /></div>}

    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filtrer par source">
      <span className="text-sm font-medium text-text-muted">Source :</span>
      {[['all', leads.length], ...sources].map(([id, count]) => <button key={id} type="button" aria-pressed={sourceFilter === id} onClick={() => setSourceFilter(id)}
        title={SOURCE_NAMES[id] || undefined}
        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${sourceFilter === id ? 'border-brand bg-brand text-white' : 'border-border bg-surface text-text-strong hover:bg-canvas'}`}>
        {id === 'all' ? 'Toutes' : id}<span className={sourceFilter === id ? 'text-white/80' : 'text-text-muted'}>{count}</span>
      </button>)}
    </div>

    <div role="tablist" aria-label="Filtrer par statut" className="flex flex-wrap gap-1 border-b border-border">
      {statusTabs.map(tab => <button key={tab.id} type="button" role="tab" aria-selected={statusTab === tab.id} onClick={() => setStatusTab(tab.id)}
        className={`-mb-px inline-flex items-center gap-2 border-b-2 px-3 py-2 text-sm font-medium transition ${statusTab === tab.id ? 'border-brand text-brand' : 'border-transparent text-text-muted hover:text-text-strong'}`}>
        {tab.label}<span className={`rounded-full px-1.5 py-0.5 text-xs ${statusTab === tab.id ? 'bg-brand/10 text-brand' : 'bg-canvas text-text-muted'}`}>{tab.count}</span>
      </button>)}
    </div>

    <dl className="grid grid-cols-3 gap-3 sm:max-w-xl" aria-label="Indicateurs de l’onglet">
      {[['Leads', tabMetrics.total, '', 'text-text-strong'], ['Bookés', tabMetrics.booked, percent(tabMetrics.booked), 'text-emerald-700'], ['Convertis', tabMetrics.converted, percent(tabMetrics.converted), 'text-brand']].map(([name, value, share, color]) =>
        <div key={name} className="rounded-xl border border-border bg-surface px-3 py-2">
          <dt className="text-xs font-medium text-text-muted">{name}</dt>
          <dd className={`text-lg font-semibold ${color}`}>{value}<span className="text-xs font-normal text-text-muted">{share}</span></dd>
        </div>)}
    </dl>

    <div className="flex flex-wrap gap-3 rounded-xl border border-border bg-surface p-4">
      <input aria-label="Rechercher" placeholder="Source, téléphone, email, nom, ville…" value={query} onChange={event => setQuery(event.target.value)} className={`${inputClass} sm:max-w-sm`} />
      <select aria-label="Filtrer par booking" value={bookedFilter} onChange={event => setBookedFilter(event.target.value)} className={`${inputClass} sm:w-44`}>
        <option value="all">Booking : tous</option><option value="yes">Booké</option><option value="no">Non booké</option>
      </select>
      <select aria-label="Filtrer par conversion" value={convertedFilter} onChange={event => setConvertedFilter(event.target.value)} className={`${inputClass} sm:w-44`}>
        <option value="all">Conversion : tous</option><option value="yes">Converti</option><option value="no">Non converti</option>
      </select>
 {user?.isAdmin && <select aria-label="Filtrer par agent assigné" value={assignedFilter} onChange={event => setAssignedFilter(event.target.value)} className={`${inputClass} sm:w-48`}>
        <option value="all">Assigné à : tous</option><option value="none">Non assignés</option>
        {assignees.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>}
      <select aria-label="Filtrer par activité" value={activityRange} onChange={event => setActivityRange(event.target.value)} className={`${inputClass} sm:w-48`}>
        <option value="all">Activité : toutes</option><option value="today">Aujourd’hui</option><option value="week">Cette semaine</option><option value="month">Ce mois</option><option value="none">Jamais contacté</option>
      </select>
      <select aria-label="Trier" value={sortBy} onChange={event => setSortBy(event.target.value)} className={`${inputClass} sm:w-52`}>
        <option value="created">Tri : ajout récent</option><option value="activity">Tri : activité récente</option>
      </select>
      <button className={buttonClass} disabled={loading} onClick={() => { refresh(); loadMatches(); }}>{loading ? 'Chargement…' : 'Actualiser'}</button>
    </div>
    <ErrorMessage>{error}</ErrorMessage>
    {notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
    {converted && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{converted.name} ajouté comme lead dans Students.{converted.id && <> <Link to={`/prospects?open=${converted.id}`} className="font-medium underline">Voir la fiche</Link></>}</p>}
    {booked && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">Booking créé pour {booked.studentName || 'ce lead'}. <Link to={`/bookings?booking=${booked.id}`} className="font-medium underline">Voir le booking</Link></p>}
    <p className="text-sm text-text-muted">{filtered.length} leads{loading ? ' · Chargement…' : ''}</p>
    {user?.isAdmin && selected.size > 0 && <div role="region" aria-label="Assignation" className="sticky top-2 z-20 flex flex-wrap items-center gap-2 rounded-xl border border-brand/30 bg-brand/5 p-3">
      <span className="text-sm font-semibold text-text-strong">{selected.size} sélectionné(s)</span>
      {selectionCampaign ? <>
        <span className="text-sm text-text-muted">→ campagne « {selectionCampaign.name} »</span>
        <select aria-label="Agent" value={assignTo} onChange={event => setAssignTo(event.target.value)} className={`${inputClass} sm:w-48`}>
          <option value="">Choisir un agent…</option>
          {selectionCampaign.agents.map(agent => <option key={agent.id} value={agent.id}>{agent.name} ({leads.filter(lead => lead.campaignId === selectionCampaign.id && lead.assignedToId === agent.id).length})</option>)}
        </select>
        <button type="button" className={primaryClass} disabled={!assignTo || assigning} onClick={() => assignSelected(assignTo)}>{assigning ? 'Assignation…' : 'Assigner'}</button>
        <button type="button" className={buttonClass} disabled={assigning} onClick={() => assignSelected('*')}>Répartir équitablement</button>
      </> : <span className="text-sm text-text-muted">{selectionCampaigns.length > 1 ? 'Ces clients sont dans plusieurs campagnes : assignez-les depuis l’onglet Campagnes.' : 'Aucune campagne en cours pour ces clients : créez-en une dans l’onglet Campagnes.'}</span>}
      <button type="button" className={buttonClass} disabled={assigning} onClick={() => assignSelected(null)}>Retirer de la campagne</button>
      <button type="button" className={`${buttonClass} ml-auto`} onClick={() => setSelected(new Set())}>Désélectionner</button>
    </div>}
    {!loading && !filtered.length ? <p className="rounded-xl border border-border bg-surface p-8 text-center text-text-muted">{!leads.length ? 'Aucun lead pour l’instant.' : query.trim() || bookedFilter !== 'all' || convertedFilter !== 'all' || activityRange !== 'all' ? 'Aucun lead ne correspond à la recherche ou aux filtres.' : 'Aucun lead dans cet onglet.'}</p> :
      <div className="overflow-x-auto rounded-xl border border-border bg-surface">
        <table className="w-full min-w-[1180px] text-left text-sm">
          <thead className="bg-canvas text-xs uppercase text-text-muted"><tr>
            {user?.isAdmin && <th className="px-3 py-3"><input type="checkbox" aria-label="Tout sélectionner (leads filtrés)" checked={allSelected}
              onChange={() => setSelected(allSelected ? new Set() : new Set(visibleIds))} /></th>}
            {['Source', 'Téléphone', 'Nom et prénom', 'Ville', 'Statut / Qualification', 'Booking', 'Historique', 'Ajouté par', ...(canWrite ? ['Actions'] : [])].map(label => <th key={label} className="px-4 py-3 font-medium">{label}</th>)}
          </tr></thead>
          <tbody className="divide-y divide-border">
            {pagination.pageItems.map(lead => <tr key={lead.id} className={selected.has(lead.id) ? 'bg-brand/5' : undefined}>
              {user?.isAdmin && <td className="px-3 py-3"><input type="checkbox" aria-label={`Sélectionner ${label(lead)}`} checked={selected.has(lead.id)} onChange={() => toggleSelected(lead.id)} /></td>}
              <td className="px-4 py-3"><span className={`inline-flex rounded-md border px-2 py-0.5 text-xs font-bold tracking-wide ${sourceBadge(lead.source)}`} title={SOURCE_NAMES[lead.source] || lead.source}>{lead.source}</span><p className="mt-1 whitespace-nowrap text-xs text-text-muted">{displayDate(lead.createdAt)}</p></td>
              <td className="px-4 py-3 font-medium text-text-strong"><a href={`tel:${lead.phone.replace(/[^\d+]/g, '')}`} className="whitespace-nowrap hover:underline">{lead.phone}</a>{lead.email && <p className="max-w-52 truncate text-xs font-normal text-text-muted" title={lead.email}>{lead.email}</p>}</td>
              <td className="px-4 py-3">
                <p className="font-medium text-text-strong">{[lead.firstName, lead.lastName].filter(Boolean).join(' ') || '—'}</p>
                {lead.assignedTo && <p className="mt-0.5 text-xs font-medium text-violet-700">→ {lead.assignedTo}</p>}
                {(lead.age != null || lead.diplomas?.length > 0) && <p className="mt-0.5 text-xs text-text-muted">{[lead.age != null && `${lead.age} ans`, ...(lead.diplomas || [])].filter(Boolean).join(' · ')}</p>}
              </td>
              <td className="px-4 py-3">{lead.city || '—'}</td>
              <td className="px-4 py-3"><div className="flex flex-col items-start gap-1.5"><StatusBadge status={lead.status} /><QualificationBadge lead={lead} /></div></td>
              <td className="px-4 py-3"><BookingCell bookings={matchOf(lead).bookings} /></td>
              <td className="px-4 py-3"><LastContact history={lead.history} onOpen={() => setViewingHistory(lead)} /></td>
              <td className="px-4 py-3"><p className="whitespace-nowrap text-text-strong">{lead.registeredBy || '—'}</p></td>
              {canWrite && <td className="px-4 py-3"><div className="flex gap-1">
                <button type="button" className={`${actionClasses.whatsapp} ${rowIcon}`} title="WhatsApp" aria-label={`WhatsApp ${label(lead)}`} onClick={() => setWhatsappFor(lead)}><WhatsAppIcon size={14} /></button>
                <button type="button" disabled={!lead.email} className={lead.email ? `${actionClasses.edit} ${rowIcon}` : `${buttonClass} ${rowIcon} !bg-canvas !text-text-muted !opacity-100`}
                  title={lead.email ? `Envoyer un email à ${lead.email}` : 'Pas d’email — ajoutez-le dans Modifier'} aria-label={`Email ${label(lead)}`} onClick={() => setEmailFor(lead)}><MailIcon size={14} /></button>
                <button type="button" disabled={!!convertBlocked(lead)}
                  className={convertBlocked(lead) ? `${buttonClass} ${rowIcon} !bg-canvas !text-text-muted !opacity-100` : `${actionClasses.activity} ${rowIcon}`}
                  title={convertBlocked(lead) || 'Convertir en lead'}
                  aria-label={convertBlocked(lead) ? `${label(lead)} : ${convertBlocked(lead)}` : `Convertir ${label(lead)} en lead`}
                  onClick={() => { setNotice(''); setBooked(null); setConverted(null); setConverting(lead); }}><UserIcon size={14} /></button>
                <button type="button" className={`${actionClasses.import} ${rowIcon}`} title="Booking" aria-label={`Créer un booking pour ${label(lead)}`} onClick={() => openBooking(lead)}><CalendarIcon size={14} /></button>
                <button type="button" className={`${actionClasses.activity} ${rowIcon}`} title="Contacter" aria-label={`Contacter ${label(lead)}`} onClick={() => { setNotice(''); setContacting(lead); }}><PhoneIcon size={14} /></button>
                <button type="button" className={`${actionClasses.edit} ${rowIcon}`} title="Modifier" aria-label={`Modifier ${label(lead)}`} onClick={() => openEdit(lead)}><PencilIcon size={14} /></button>
                <button type="button" className={`${actionClasses.delete} ${rowIcon}`} title="Supprimer" aria-label={`Supprimer ${label(lead)}`} onClick={() => { setModalError(''); setDeleting(lead); }}><TrashIcon size={14} /></button>
              </div></td>}
            </tr>)}
          </tbody>
        </table>
      </div>}
    {filtered.length > 0 && <Pagination {...pagination} onPageChange={pagination.setPage} onPageSizeChange={pagination.setPageSize} />}
    </>}
    {whatsappFor && <WhatsAppCheckModal lead={whatsappFor} canWrite={canWrite} onClose={() => setWhatsappFor(null)}
      onSaved={lead => setLeads(previous => previous.map(item => item.id === lead.id ? { ...lead, history: item.history } : item))} />}
    {viewingHistory && <Modal title="Historique des contacts" subtitle={`${label(viewingHistory)} · ${viewingHistory.phone}`} onClose={() => setViewingHistory(null)}>
      <ol className="relative ml-1.5 space-y-4 border-l border-border pl-4">
        {viewingHistory.history.map(call => <TimelineEntry key={call.id} call={call} />)}
      </ol>
    </Modal>}
    {adding && <Modal title="Ajouter un lead" onClose={() => { if (!saving) setAdding(false); }}>
      <form onSubmit={register} className="space-y-4" noValidate>
        <LeadFields className="grid grid-cols-1 gap-3 sm:grid-cols-2" sources={sources} value={form} onChange={setForm} />
        <ErrorMessage>{formError}</ErrorMessage>
        <div className="flex justify-end gap-2"><button type="button" className={buttonClass} disabled={saving} onClick={() => setAdding(false)}>Annuler</button><button type="submit" className={primaryClass} disabled={saving}>{saving ? 'Enregistrement…' : 'Enregistrer'}</button></div>
      </form>
    </Modal>}
    {converting && <AddLeadModal title={converting.thenBook ? 'Créer le lead avant le booking' : 'Convertir en lead'} initial={facebookLeadToLeadForm(converting)} onClose={() => setConverting(null)}
      onSaved={async id => {
        const source = converting;
        setConverted({ id, name: label(source) }); setConverting(null);
        if (!id) return;
        if (source.thenBook) setBooking(bookingFor(source, { id, fullName: label(source) }));
        try {
          const { lead } = await facebookAdsApi({ action: 'converted', id: source.id, studentId: id });
          setLeads(previous => previous.map(item => item.id === lead.id ? { ...lead, history: item.history } : item));
        } catch (err) { setError(`Lead créé, mais le statut « converti » n’a pas été enregistré : ${err.message}`); }
      }} />}
    {emailFor && <EmailModal endpoint="/api/facebook-ads" lead={{ ...emailFor, name: label(emailFor) }} onClose={() => setEmailFor(null)} />}
    {importing && <ImportModal onClose={() => setImporting(false)} onImported={created => setLeads(previous => [...created.map(lead => ({ ...lead, history: [] })), ...previous])} />}
    {bookingChoice && <Modal title="Booking pour un prospect CRM" subtitle={`${label(bookingChoice)} · ${bookingChoice.phone}`} onClose={() => setBookingChoice(null)}>
      <div className="space-y-3">
        <p className="text-sm text-text-muted">Ce prospect n’existe pas encore dans Students.</p>
        <button type="button" className="block w-full rounded-xl border border-border p-4 text-left hover:bg-canvas"
          onClick={() => { const lead = bookingChoice; setBookingChoice(null); setConverting({ ...lead, thenBook: true }); }}>
          <span className="block font-semibold text-text-strong">Créer le lead puis booker</span>
          <span className="mt-1 block text-sm text-text-muted">Le prospect est ajouté dans Students et le booking lui est lié. Conseillé s’il est intéressé.</span>
        </button>
        <button type="button" className="block w-full rounded-xl border border-border p-4 text-left hover:bg-canvas"
          onClick={() => { const lead = bookingChoice; setBookingChoice(null); setBooking({ studentName: label(lead), phone: lead.phone || '', email: lead.email || '', notes: 'Prospect CRM (pas encore dans Students)', selected: { name: label(lead), note: 'Prospect CRM, sans fiche Students' } }); }}>
          <span className="block font-semibold text-text-strong">Booker sans créer de lead</span>
          <span className="mt-1 block text-sm text-text-muted">Le booking garde le nom et le téléphone, sans fiche Students. Le CRM le reconnaît quand même comme booké.</span>
        </button>
      </div>
    </Modal>}
    {booking && <QuickBookingModal initial={booking} onClose={() => setBooking(null)} onCreated={created => setBooked(created)} />}
    {contacting && <ContactModal lead={contacting} currentUser={user} canConvert={lead => !convertBlocked(lead)} onClose={() => setContacting(null)} onSaved={({ lead, call, task }, { convert } = {}) => {
      setLeads(previous => previous.map(item => item.id === lead.id ? { ...lead, history: [call, ...(item.history || [])] } : item));
      setContacting(null);
      if (convert) { setBooked(null); setConverted(null); setConverting({ ...lead, history: [call, ...(contacting.history || [])] }); }
      setNotice(task ? `Contact enregistré. Tâche « ${task.title} » ajoutée dans Rappel pour ${task.assignee}.` : `Contact enregistré : ${lead.lastContact}.`);
    }} />}
    {editing && <Modal title="Modifier le lead" size="lg" onClose={() => { if (!busy) setEditing(null); }}>
      <form onSubmit={saveEdit} className="space-y-4" noValidate>
        <LeadFields className="grid grid-cols-1 gap-3 sm:grid-cols-2" sources={sources} value={editing.form} onChange={next => setEditing(previous => ({ ...previous, form: next }))} />
        <CheckGroup legend="Diplômes" options={DIPLOMAS} value={editing.form.diplomas} onChange={value => setEditField('diplomas', value)} />
        <CheckGroup legend="Domaine d’étude" options={STUDY_FIELDS} value={editing.form.studyFields} onChange={value => setEditField('studyFields', value)} />
        <Field label="Note"><textarea className={`${inputClass} min-h-24`} value={editing.form.note} onChange={event => setEditField('note', event.target.value)} /></Field>
        <StatusPicker allowClear value={editing.form.status} onChange={value => setEditField('status', value)} />
        <ErrorMessage>{modalError}</ErrorMessage>
        <div className="flex justify-end gap-2"><button type="button" className={buttonClass} disabled={busy} onClick={() => setEditing(null)}>Annuler</button><button type="submit" className={primaryClass} disabled={busy}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button></div>
      </form>
    </Modal>}
    {deleting && <Modal title="Supprimer ce numéro ?" onClose={() => { if (!busy) setDeleting(null); }}>
      <div className="space-y-4">
        <p className="text-sm">Le lead « {label(deleting)} » ({deleting.phone}) sera supprimé de Airtable.</p>
        <ErrorMessage>{modalError}</ErrorMessage>
        <div className="flex justify-end gap-2"><button className={buttonClass} disabled={busy} onClick={() => setDeleting(null)}>Annuler</button><button className={dangerClass} disabled={busy} onClick={remove}>{busy ? 'Suppression…' : 'Supprimer'}</button></div>
      </div>
    </Modal>}
  </div>;
}
