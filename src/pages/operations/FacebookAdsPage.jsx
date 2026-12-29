import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { usePageRefreshRegistration } from '../../contexts/PageRefreshContext.jsx';
import { usePagination } from '../../hooks/usePagination.js';
import Pagination from '../../components/Pagination.jsx';
import Modal from '../../components/Modal.jsx';
import ActionsMenu from '../../components/ActionsMenu.jsx';
import ContactModal from '../../components/facebookAds/ContactModal.jsx';
import { StatusBadge, QualificationBadge, STATUS_STYLES } from '../../components/facebookAds/badges.jsx';
import DocumentsToolModal from '../../components/facebookAds/DocumentsToolModal.jsx';
import LeadModal from '../../components/facebookAds/LeadModal.jsx';
import { ChartBarIcon, UsersIcon, FileTextIcon, ReceiptIcon, PencilIcon, TrashIcon, PhoneIcon, WhatsAppIcon, CalendarIcon, MailIcon, MapPinIcon, VideoIcon, SearchIcon, ChevronDownIcon, CheckIcon, ClockIcon, PlusIcon, XIcon, ExternalLinkIcon } from '../../components/icons.jsx';
import QuickBookingModal from '../../components/bookings/QuickBookingModal.jsx';
import StudentFileModal from '../../components/facebookAds/StudentFileModal.jsx';
import QualificationModal from '../../components/facebookAds/QualificationModal.jsx';
import BookingCancelDialog from '../../components/bookings/BookingCancelDialog.jsx';
import AssignToMe from '../../components/facebookAds/AssignToMe.jsx';
import AssignModal from '../../components/facebookAds/AssignModal.jsx';
import ActivityForm from '../../components/facebookAds/ActivityForm.jsx';
import LeadFields from '../../components/facebookAds/LeadFields.jsx';
import { fetchBookings, fetchPaiements, fetchStudentsForMatching, updateBooking } from '../../lib/airtable.js';
import { indexStudents, findExistingStudent, bookingsForLead, mainBooking, bookingStage } from '../../lib/facebookAdsMatching.js';
import { formatBookingWhen, isInPerson } from '../../lib/bookings/mode.js';
import SendFormModal from '../../components/operations/orientationItaly/SendFormModal.jsx';
import DayReport from '../../components/facebookAds/DayReport.jsx';
import { ErrorMessage, inputClass, buttonClass, primaryClass } from '../../components/prospection/controls.jsx';
import { emptyFacebookLead, LOST_SOURCE, LEAD_SOURCES, SOURCE_NAMES, sourceLabel, normalizeFacebookInput, facebookLeadError, STATUSES, CRM_STATUSES, crmStatus, hasPaid, conversionMissing, isStudentLead, paymentTotals, qualification, ACTIVITY_CHANNEL, leadTimeline } from '../../lib/facebookAds.js';
import WhatsAppCheckModal from '../../components/facebookAds/WhatsAppCheckModal.jsx';
import ImportModal from '../../components/facebookAds/ImportModal.jsx';
import EmailModal from '../../components/prospection/EmailModal.jsx';
import CampaignsPanel, { smartProspectionApi } from '../../components/smartProspection/CampaignsPanel.jsx';
import MyTasks, { TaskHeader } from '../../components/smartProspection/MyTasks.jsx';
import { tunisDay, tunisNow, isRunning, agentTask, campaignSources, hasSource, pendingRecalls } from '../../lib/smartProspection.js';
import { formatMoney } from '../../lib/format.js';
import { pageCache } from '../../lib/pageCache.js';
import { NEED_LABELS } from '../../lib/orientationItaly/orientationSteps.js';

// Changes saved from this page. Data asked for before a change may not contain it: it is asked for again.
let changes = 0;
const changed = async work => { changes += 1; try { return await work(); } finally { changes += 1; } };
async function latest(load) {
  for (let attempt = 1; ; attempt += 1) {
    const before = changes, result = await load();
    if (before === changes || attempt === 3) return result;
  }
}
const facebookAdsApi = body => changed(async () => {
  const response = await fetch('/api/facebook-ads', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Impossible d’enregistrer.');
  return result;
});
const REFRESH_MS = 10 * 60e3; // while the page is on screen
const UPDATING = 'Mise à jour en cours, réessayez dans quelques secondes';

const NO_STATUS = '__none__';
// The Orientation file is kept on the Students record. It opens in its own tab, so the CRM keeps its filters.
const orientationUrl = studentId => `/operations/proposal-italy?prospect=${encodeURIComponent(studentId)}&from=crm`;
// Status strip above the table: dot, colors of the open tab, and the heading of the list.
const TAB_STYLES = {
  all: { dot: 'bg-[#06284A]', open: 'bg-[#E4F4FC] text-[#06284A] shadow-[inset_0_-4px_0_#06284A]', title: ['lead', 'leads'] },
  'Intéressé': { dot: 'bg-[#217A50]', open: 'bg-[#E1F3E8] text-[#17603D] shadow-[inset_0_-4px_0_#217A50]', title: ['lead intéressé', 'leads intéressés'] },
  'Hésite': { dot: 'bg-[#EDB02B]', open: 'bg-[#FFF4DB] text-[#6B4300] shadow-[inset_0_-4px_0_#EDB02B]', title: ['lead qui hésite', 'leads qui hésitent'] },
  'Non intéressé': { dot: 'bg-[#CF4A4A]', open: 'bg-[#FBE9EA] text-[#8F1F2B] shadow-[inset_0_-4px_0_#CF4A4A]', title: ['lead non intéressé', 'leads non intéressés'] },
  'Facturé': { dot: 'bg-[#2C7FB8]', open: 'bg-[#E3F0FA] text-[#0B4A78] shadow-[inset_0_-4px_0_#2C7FB8]', title: ['lead facturé, en attente de paiement', 'leads facturés, en attente de paiement'] },
  'Payé': { dot: 'bg-[#0F5132]', open: 'bg-[#D5EEDF] text-[#0F5132] shadow-[inset_0_-4px_0_#0F5132]', title: ['lead qui a payé', 'leads qui ont payé'] },
  'Perdu': { dot: 'bg-[#5B6775]', open: 'bg-[#E6EAEE] text-[#3B4754] shadow-[inset_0_-4px_0_#5B6775]', title: ['lead perdu', 'leads perdus'] },
  [NO_STATUS]: { dot: 'bg-[#AAB7CC]', open: 'bg-[#EDF1F6] text-[#23384C] shadow-[inset_0_-4px_0_#8397A9]', title: ['lead sans statut', 'leads sans statut'] },
};
const share = (count, total) => (total ? Math.round((count / total) * 100) : 0);

// Compact filter, as wide as its current choice where the browser allows it.
function FilterSelect({ label, value, onChange, children }) {
  return <span className="relative flex min-w-0 grow basis-[45%] sm:grow-0 sm:basis-auto">
    <select aria-label={label} value={value} onChange={event => onChange(event.target.value)}
      className={`h-11 w-full min-w-0 cursor-pointer appearance-none truncate rounded-lg border bg-surface pl-3 pr-8 text-[13px] text-text-strong outline-none [field-sizing:content] focus:border-brand focus:ring-2 focus:ring-brand/15 ${['all', 'created'].includes(value) ? 'border-border-strong' : 'border-brand font-semibold'}`}>
      {children}
    </select>
    <ChevronDownIcon size={14} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-text-muted" />
  </span>;
}

function Gauge({ label, count, total }) {
  return <div className="flex items-center gap-2.5 whitespace-nowrap text-sm text-text-strong">
    <dt>{label}</dt>
    <dd className="flex items-center gap-2.5"><b className="text-lg font-semibold">{count}</b>
      <span className="h-1.5 w-20 overflow-hidden rounded-full bg-border" aria-hidden="true"><span className="block h-full rounded-full bg-[#66C6EE]" style={{ width: `${share(count, total)}%` }} /></span>
      <span className="text-text-muted">{share(count, total)} %</span></dd>
  </div>;
}

const sourceBadge = source => source === LOST_SOURCE ? 'border-amber-200 bg-amber-50 text-amber-800' : source === 'FB01' ? 'border-blue-200 bg-blue-50 text-blue-800' : 'border-violet-200 bg-violet-50 text-violet-800';

// Share of the orientation file filled in; opens the file in a new tab. What is missing shows on hover.
// `start`: what a click offers while there is no file yet.
function OrientationProgress({ student, name, start }) {
  if (!student?.orientation) return start ? <ActionsMenu text="Pas commencée" label={`Commencer la fiche de ${name}`} triggerClass={`${cellClass} !whitespace-normal text-text-muted [&>svg]:shrink-0`} groups={start} />
    : <span className="text-text-muted">Pas commencée</span>;
  const { percent, missing } = student.orientation;
  const [bar, text] = percent >= 80 ? ['bg-emerald-500', 'text-emerald-700'] : percent >= 40 ? ['bg-amber-500', 'text-amber-700'] : ['bg-red-500', 'text-red-600'];
  return <a href={orientationUrl(student.id)} target="_blank" rel="noopener noreferrer" className="flex w-24 items-center gap-2 rounded hover:opacity-75"
    aria-label={`Fiche étudiant de ${name} : ${percent} %`} title={missing.length ? `Il manque : ${missing.map(item => NEED_LABELS[item] || item).join(', ')}` : 'Fiche complète'}>
    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-canvas"><span className={`block h-full rounded-full ${bar}`} style={{ width: `${percent}%` }} /></span>
    <span className={`w-11 whitespace-nowrap text-right text-sm font-semibold tabular-nums ${text}`}>{percent} %</span>
  </a>;
}

const PAYMENT_LABELS = { paid: ['Payé', 'text-emerald-700'], due: ['À payer', 'text-amber-800'], late: ['En retard', 'text-red-700'] };
// "Prospect · À payer 350 €": stage in Students and invoices of a CRM lead.
function StudentStage({ student, payments = [] }) {
  const stage = student && !isStudentLead(student) ? student.situations.filter(item => item !== 'Lead').join(', ') : '';
  const totals = paymentTotals(payments, tunisDay(new Date().toISOString()));
  if (!stage && !totals.length) return null;
  return <div className="mt-1 whitespace-nowrap text-xs font-medium">
    {stage && <p className="text-text-strong">{stage}</p>}
    {totals.map(({ kind, currency, amount }) => <p key={kind + currency} className={PAYMENT_LABELS[kind][1]}>{PAYMENT_LABELS[kind][0]} {formatMoney(amount, currency)}</p>)}
  </div>;
}

// Table cells changed with a click. The arrow says so.
const cellClass = 'inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg text-left transition hover:opacity-75 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-50';
const STATUS_TONES = { 'Intéressé': 'text-emerald-700', 'Hésite': 'text-amber-700', 'Non intéressé': 'text-red-700', 'Perdu': 'text-slate-600' };
const BOOKING_STEPS = [['Scheduled', 'Prévu', CalendarIcon, 'text-violet-700'], ['Completed', 'Fait', CheckIcon, 'text-emerald-700'], ['No-show', 'Absent', XIcon, 'text-amber-700']];
const stepLabel = status => ({ Completed: 'Fait', 'No-show': 'Absent' })[status];
// "Booking" button on top: [stage, label, title of the filtered list, hint, icon, tone].
const BOOKING_STAGES = [
  ['upcoming', 'À venir', 'à venir', '', CalendarIcon, 'text-violet-700'],
  ['past', 'Passé', 'passé, résultat à noter', 'Date passée, résultat à noter', ClockIcon, 'text-sky-700'],
  ['done', 'Fait', 'fait', '', CheckIcon, 'text-emerald-700'],
  ['absent', 'Absent', 'marqué absent', '', XIcon, 'text-amber-700'],
  ['cancelled', 'Annulé', 'annulé', '', XIcon, 'text-red-700'],
];

// "Booké" with Online / En présence, and every booking's date in a hover tooltip.
// `groups`: what a click offers; without it the cell is only read.
function BookingCell({ bookings, groups, name }) {
  const latest = mainBooking(bookings), cancelled = latest.bookingStatus === 'Cancelled';
  const details = [isInPerson(latest) ? 'En présence' : 'Online', stepLabel(latest.bookingStatus)].filter(Boolean);
  const summary = `${cancelled ? 'Annulé' : 'Booké'} : ${bookings.map(b => formatBookingWhen(b)).join(', ')}`;
  const content = <span className="flex items-center gap-3 whitespace-nowrap">
      <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg ${cancelled ? 'bg-canvas text-text-muted' : isInPerson(latest) ? 'bg-[#06284A] text-white' : 'bg-[#66C6EE] text-[#06284A]'}`}>
        {isInPerson(latest) ? <MapPinIcon size={18} /> : <VideoIcon size={18} />}
      </span>
      <span>
        <span className="block font-semibold text-text-strong">{cancelled ? 'Annulé' : 'Booké'}{bookings.length > 1 ? ` (${bookings.length})` : ''}</span>
        <span className="block text-xs text-text-muted">{details.join(' · ')}</span>
      </span>
    </span>;
  return <div className="group relative inline-block" tabIndex={groups ? undefined : 0} aria-label={groups ? undefined : summary}>
    {groups ? <ActionsMenu text={content} label={`Changer le booking de ${name}. ${summary}`} triggerClass={cellClass} groups={groups} /> : content}
    <div role="tooltip" className="pointer-events-none absolute left-0 top-full z-30 mt-1 hidden w-64 rounded-lg border border-border bg-surface p-2.5 text-xs shadow-lg group-hover:block group-focus:block [.group:has([aria-expanded=true])_&]:!hidden">
      <ul className="space-y-2">
        {bookings.map(b => <li key={b.id}>
          <p className="font-semibold text-text-strong">{formatBookingWhen(b)}</p>
          <p className="text-text-muted">{[isInPerson(b) ? 'En présence' : 'Online', isInPerson(b) ? b.motif : b.meetingType, b.bookingStatus].filter(Boolean).join(' · ')}</p>
        </li>)}
      </ul>
      {bookings.length > 1 && <p className="mt-2 border-t border-border pt-1.5 text-text-muted">{bookings.length} bookings</p>}
    </div>
  </div>;
}

const dangerClass = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-red-700 bg-red-700 px-3 py-2 text-sm font-medium text-white transition hover:bg-red-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/50 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50';

const dotClass = call => call.channel === ACTIVITY_CHANNEL ? 'bg-violet-500' : call.reachable === 'Injoignable' ? 'bg-red-500' : call.detail === 'Rappeler' ? 'bg-amber-500' : 'bg-emerald-500';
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

// First step of every timeline: who added the lead, and when.
function AddedEntry({ lead }) {
  return <li className="relative">
    <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-brand ring-2 ring-surface" aria-hidden="true" />
    <p className="font-medium text-text-strong">Lead ajouté{lead.registeredBy ? ` par ${lead.registeredBy}` : ''}</p>
    <p className="text-xs text-text-muted">{displayDate(lead.createdAt)}{lead.source ? ' · ' + (LEAD_SOURCES[lead.source] || lead.source) : ''}</p>
  </li>;
}

// Compact cell: the latest call or activity only, with the recall still to do; the full timeline opens in a window.
function LastContact({ lead, late, onOpen }) {
  const history = leadTimeline(lead), recall = lead.history?.[0];
  if (!history.length) return <div className="whitespace-nowrap">
    <p className="text-text-muted">Jamais contacté</p>
    <button type="button" className="mt-1 text-xs font-medium text-brand hover:underline" onClick={onOpen}>Détails</button>
  </div>;
  const [latest] = history;
  return <div className="max-w-60">
    <p className="flex items-center gap-2 font-medium text-text-strong">
      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${dotClass(latest)}`} aria-hidden="true" />
      <span className="truncate" title={latest.label}>{latest.detail || latest.label}</span>
    </p>
    <p className="truncate text-xs text-text-muted">{displayDate(latest.at)}{latest.calledBy ? ' · ' + latest.calledBy : ''}</p>
    {recall?.recallDate && <p className={`truncate text-xs ${late ? 'font-medium text-red-700' : 'text-amber-800'}`} title={recallText(recall)}>{late && 'En retard · '}{recallText(recall)}</p>}
    <button type="button" className="mt-1 text-xs font-medium text-brand hover:underline" onClick={onOpen}>
      {history.length > 1 ? `Historique (${history.length})` : 'Détails'}
    </button>
  </div>;
}

// Latest call or activity of a lead (ISO string), or '' if never contacted.
const lastActivityAt = lead => leadTimeline(lead)[0]?.at || lead.lastContactAt || '';
// Start of today / this week (Monday) / this month, in local time.
function rangeStart(range) {
  const start = new Date(); start.setHours(0, 0, 0, 0);
  if (range === 'week') start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  if (range === 'month') start.setDate(1);
  return start;
}

const displayDate = value => value ? new Date(value).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—';

function countSources(leads) {
  const counts = new Map();
  for (const lead of leads) counts.set(lead.source, (counts.get(lead.source) || 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]);
}

export default function FacebookAdsPage() {
  const { canWrite, user } = useAuth();
  // The server only sends a Commercial their own leads: "Leads" and "Mes leads" are the same list.
  const commercial = !!user?.isCommercial;
  const [assignToMe, setAssignToMe] = useState(false); // a Commercial adding a lead: keep it for themselves?
  // Shown at once after a refresh, then replaced by the current data.
  const [cache] = useState(() => pageCache('crm', user));
  const [cached] = useState(() => Object.fromEntries(['leads', 'campaigns', 'bookings', 'students', 'payments'].map(name => [name, cache.read(name)])));
  const [leads, setLeads] = useState(cached.leads?.data || []), [loading, setLoading] = useState(true), [error, setError] = useState(''), [lastUpdated, setLastUpdated] = useState(cached.leads ? new Date(cached.leads.at) : null);
  const [form, setForm] = useState(emptyFacebookLead), [saving, setSaving] = useState(false), [formError, setFormError] = useState(''), [adding, setAdding] = useState(false), [showReport, setShowReport] = useState(false), [viewingHistory, setViewingHistory] = useState(null), [addingActivity, setAddingActivity] = useState(false), [whatsappFor, setWhatsappFor] = useState(null), [giving, setGiving] = useState(null);
  const [query, setQuery] = useState(''), [statusTab, setStatusTab] = useState('all');
  const [bookedFilter, setBookedFilter] = useState('all'), [convertedFilter, setConvertedFilter] = useState('all');
  const [sortBy, setSortBy] = useState('created'), [activityRange, setActivityRange] = useState('all');
  const [editing, setEditing] = useState(null), [deleting, setDeleting] = useState(null), [busy, setBusy] = useState(false), [modalError, setModalError] = useState('');
  const [contacting, setContacting] = useState(null), [notice, setNotice] = useState('');
  const [booking, setBooking] = useState(null), [booked, setBooked] = useState(null);
  // Window creating the Students record of a lead ({ lead, invoice, student }), then what it did.
  const [fileFor, setFileFor] = useState(null), [done, setDone] = useState(null), [sendingForm, setSendingForm] = useState(null);
  const [documentsOpen, setDocumentsOpen] = useState(false);
  // Changes made straight in the table: the lead being qualified, the booking to cancel, the rows being saved.
  const [qualifying, setQualifying] = useState(null), [cancelling, setCancelling] = useState(null), [savingRows, setSavingRows] = useState(() => new Set());
  const [emailFor, setEmailFor] = useState(null), [importing, setImporting] = useState(false);
  const [campaigns, setCampaigns] = useState(cached.campaigns?.data || []), [view, setView] = useState('leads'); // 'leads' | 'campaigns' | 'session'
  // Manual assignment (admin): selected lead ids, the "Assigné à" filter and the target agent.
  const [selected, setSelected] = useState(() => new Set()), [assignedFilter, setAssignedFilter] = useState('all'), [assignTo, setAssignTo] = useState(''), [assigning, setAssigning] = useState(false);
  // ?source=LOST2026 (old /operations/prospection links) preselects the source filter.
  const [params] = useSearchParams();
  const [sourceFilter, setSourceFilter] = useState(() => params.get('source')?.toUpperCase() || 'all');
  const [qualificationFilter, setQualificationFilter] = useState('all');
  const [quick, setQuick] = useState(''); // button on top: '' | 'invoice' | 'recall' | a booking stage
  // The "Mes leads" tab: the same list as "Leads", with only the ones given to me.
  const [mineOnly, setMineOnly] = useState(false);
  // "Ma prospection": the open task, and its students shown in the CRM table.
  const [openTaskId, setOpenTaskId] = useState('');

  const refresh = useCallback(async signal => {
    setLoading(true); setError('');
    try {
      const result = await latest(async () => {
        const response = await fetch('/api/facebook-ads', { signal }), body = await response.json();
        if (!response.ok) throw new Error(body.error || 'Impossible de charger les leads.');
        return body;
      });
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
  const [bookings, setBookings] = useState(cached.bookings?.data || []), [bookingsLoaded, setBookingsLoaded] = useState(!!cached.bookings), [students, setStudents] = useState(cached.students?.data || []), [studentsLoaded, setStudentsLoaded] = useState(!!cached.students);
  const [payments, setPayments] = useState(cached.payments?.data || []), [paymentsLoaded, setPaymentsLoaded] = useState(!!cached.payments);
  // The cache is only for reading: a file or an invoice waits for the current data, so that nobody is created twice.
  const [matchesCurrent, setMatchesCurrent] = useState(false);
  const loadMatches = useCallback(async () => {
    const [nextBookings, nextStudents, nextPayments] = await latest(() => Promise.all([fetchBookings().catch(() => null), fetchStudentsForMatching().catch(() => null), fetchPaiements().catch(() => null)]));
    if (nextPayments) { setPayments(nextPayments); setPaymentsLoaded(true); }
    if (nextBookings) { setBookings(nextBookings); setBookingsLoaded(true); }
    if (nextStudents) { setStudents(nextStudents); setStudentsLoaded(true); }
    if (nextBookings && nextStudents) setMatchesCurrent(true);
  }, []);
  useEffect(() => {
    loadMatches();
    const reload = () => loadMatches();
    window.addEventListener('bookings-changed', reload);
    window.addEventListener('students-changed', reload);
    return () => { window.removeEventListener('bookings-changed', reload); window.removeEventListener('students-changed', reload); };
  }, [loadMatches]);
  const refreshSession = useCallback(() => { refresh(); loadCampaigns(); loadMatches(); }, [refresh, loadCampaigns, loadMatches]);
  // Kept for the next refresh, with the changes made here since.
  const savedAt = lastUpdated?.getTime();
  useEffect(() => { if (savedAt) cache.write('leads', leads, savedAt); }, [cache, leads, savedAt]);
  useEffect(() => { if (savedAt && campaigns.length) cache.write('campaigns', campaigns, savedAt); }, [cache, campaigns, savedAt]);
  useEffect(() => { if (matchesCurrent) cache.write('bookings', bookings, Date.now()); }, [cache, bookings, matchesCurrent]);
  useEffect(() => { if (matchesCurrent) cache.write('students', students, Date.now()); }, [cache, students, matchesCurrent]);
  useEffect(() => { if (paymentsLoaded && matchesCurrent) cache.write('payments', payments, Date.now()); }, [cache, payments, paymentsLoaded, matchesCurrent]);
  const studentIndex = useMemo(() => indexStudents(students), [students]);
  const existsText = ({ student, by }) => `Existe déjà dans Students : ${student.fullName || 'fiche sans nom'} (${by === 'phone' ? 'même téléphone' : 'même nom et prénom'})`;
  // The Students record of this lead: the one it was linked to, else the same person.
  const studentOf = lead => (lead.convertedStudentId && students.find(student => student.id === lead.convertedStudentId)) || findExistingStudent(lead, studentIndex)?.student || null;
  // Stage in Students and what was paid, shown under the CRM status. Read live, nothing is copied.
  const paymentsByStudent = useMemo(() => {
    const map = new Map();
    for (const payment of payments) for (const id of payment.prospectRecordIds) map.set(id, [...(map.get(id) || []), payment]);
    return map;
  }, [payments]);
  // Already a Prospect or further in Students (or linked to a record that cannot be found).
  const isInvoiced = lead => { const student = studentOf(lead); return student ? !isStudentLead(student) : !!lead.convertedStudentId; };
  // Shown as "Facturé": has an invoice, or a stage reached after one (a lost lead without invoice does not count).
  const hasInvoice = lead => paymentsByStudent.has(studentIdOf(lead)) || (studentOf(lead)?.situations || []).some(item => item !== 'Lead' && item !== 'Lost');
  const missingFor = lead => {
    if (!bookingsLoaded || !studentsLoaded) return 'Bookings et Students pas encore chargés';
    const missing = conversionMissing(lead, matchOf(lead).bookings.some(booking => booking.bookingStatus !== 'Cancelled'));
    return missing.length ? `Il manque : ${missing.join(', ')}` : '';
  };
  // Why "Facturer" is unavailable, or '' when it can be used.
  const invoiceBlocked = lead => {
    if (!bookingsLoaded || !studentsLoaded || !isInvoiced(lead)) return missingFor(lead);
    const student = studentOf(lead);
    return student ? `Déjà ${student.situations.join(', ')} dans Students` : 'Fiche Students introuvable';
  };
  const matchOf = useCallback(lead => {
    const existing = findExistingStudent(lead, studentIndex);
    return { existing, bookings: bookingsForLead(lead, bookings, [lead.convertedStudentId, existing?.student.id]) };
  }, [studentIndex, bookings]);
  const refreshAll = useCallback(() => { refresh(); loadMatches(); }, [refresh, loadMatches]);
  usePageRefreshRegistration({ lastUpdated, refresh: refreshAll, loading });
  // Other people write too: update every 10 minutes while the page is on screen, and when coming back to it after that long.
  const updatedAt = useRef(0);
  updatedAt.current = loading ? Date.now() : Math.max(updatedAt.current, lastUpdated?.getTime() || 0);
  useEffect(() => {
    const update = () => { if (document.visibilityState === 'visible' && Date.now() - updatedAt.current >= REFRESH_MS) { updatedAt.current = Date.now(); refreshSession(); } };
    const clock = setInterval(update, 60000);
    document.addEventListener('visibilitychange', update);
    return () => { clearInterval(clock); document.removeEventListener('visibilitychange', update); };
  }, [refreshSession]);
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
    // Never guessed: an empty source would be saved as FB01.
    const invalid = form.source ? facebookLeadError(lead) : 'Choisissez la source.';
    if (invalid) { setFormError(invalid); return; }
    setSaving(true); setFormError(''); setNotice('');
    try {
      const result = await facebookAdsApi({ action: 'create', lead: form, ...(commercial ? { assignToMe } : {}) });
      const listed = !commercial || assignToMe;
      if (listed) setLeads(previous => [{ ...result.lead, history: [] }, ...previous]);
      setForm(emptyFacebookLead());
      setAdding(false);
      setNotice(!commercial ? `${result.lead.phone} enregistré.` : listed ? `Lead ajouté : ${result.lead.phone} vous est assigné.`
        : `Lead ajouté dans le CRM : ${result.lead.phone}. Il ne s’affiche pas chez vous, car il ne vous est pas assigné.`);
    } catch (err) { setFormError(err.message); } finally { setSaving(false); }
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
  const studentIdOf = lead => studentOf(lead)?.id || lead.convertedStudentId || '';
  const liveBookings = lead => matchOf(lead).bookings.filter(booking => booking.bookingStatus !== 'Cancelled');
  // The booking was checked before the window opened; the rest is checked again with what is typed there.
  // Orientation is open to every lead; only an invoice needs booked, qualified and interested.
  const draftProblem = (draft, invoice) => {
    const existing = findExistingStudent(draft, studentIndex);
    if (existing) return existsText(existing);
    if (!invoice) return '';
    const missing = conversionMissing(draft, true);
    return missing.length ? `Il manque : ${missing.join(', ')}` : '';
  };
  // Record found by name only: could be somebody else, so the window asks to check before using it.
  const isSameNameOnly = lead => { const student = studentOf(lead); return !!student && student.id !== lead.convertedStudentId && findExistingStudent(lead, studentIndex)?.by !== 'phone'; };
  const openFile = (lead, invoice, send = false) => { setNotice(''); setError(''); setBooked(null); setDone(null); setFileFor({ lead, invoice, send, student: studentOf(lead), sameNameOnly: isSameNameOnly(lead) });
  };
  const keepLead = lead => { changes += 1; setLeads(previous => previous.map(item => item.id === lead.id ? { ...item, ...lead, history: item.history } : item)); };
  const openHistory = lead => { setAddingActivity(false); setViewingHistory(lead); };
  const viewedLead = viewingHistory && (leads.find(item => item.id === viewingHistory.id) || viewingHistory);
  // The Students record exists: remember it on the CRM lead and give it the bookings taken before. Never throws.
  async function linkStudent(lead, id) {
    const unlinked = liveBookings(lead).filter(item => !item.prospectRecordIds?.length);
    const problems = [];
    if (lead.convertedStudentId !== id) {
      try { keepLead((await facebookAdsApi({ action: 'converted', id: lead.id, studentId: id })).lead); }
      catch (err) { problems.push(`le lead CRM n’a pas été relié à sa fiche (${err.message})`); }
    }
    for (const item of unlinked) {
      try { await updateBooking(item.id, { prospectRecordIds: [id] }); }
      catch (err) { problems.push(`le booking n’a pas été rattaché à la fiche (${err.message})`); }
    }
    if (problems.length) setError(`Fiche Students créée, mais ${problems.join(' et ')}.`);
  }
  function finishFile({ id, name, email, phone, payment }) {
    setDone({ id, name, paymentId: payment?.id }); setFileFor(null);
    if (fileFor?.send) { setSendingForm({ prospectRecordId: id, studentName: name, email, phone }); loadMatches(); return; }
    // The browser may block this tab when saving took long: the message above the table has the link too.
    if (!payment) window.open(orientationUrl(id), '_blank', 'noopener');
    loadMatches();
  }
  async function saveRow(lead, work) {
    if (savingRows.has(lead.id)) return;
    setSavingRows(previous => new Set(previous).add(lead.id)); setError(''); setNotice('');
    try { setNotice(await work()); } catch (err) { setError(`${label(lead)} : ${err.message || 'modification non enregistrée.'}`); }
    finally { setSavingRows(previous => { const next = new Set(previous); next.delete(lead.id); return next; }); }
  }
  // `text`: what to say when the CRM shows another status than the saved one ("Facturé").
  const changeStatus = (lead, status, text = status) => status !== (lead.status || '') && saveRow(lead, async () => {
    keepLead((await facebookAdsApi({ action: 'quick', id: lead.id, changes: { status } })).lead);
    return `${label(lead)} : ${text || 'statut retiré'}.`;
  });
  const changeBooking = (lead, item, bookingStatus, text) => bookingStatus !== item.bookingStatus && saveRow(lead, async () => {
    await changed(() => updateBooking(item.id, { bookingStatus }));
    setBookings(previous => previous.map(row => (row.id === item.id ? { ...row, bookingStatus } : row)));
    return `Booking de ${label(lead)} : ${text.toLowerCase()}.`;
  });
  // Invoiced: the invoice decides, only "Perdu" can be chosen, and undone.
  const statusActions = lead => flags.get(lead.id)?.status === 'Perdu' && flags.get(lead.id).why ? [
    [{ key: 'lost', label: 'Perdu', hint: `Automatique : ${flags.get(lead.id).why}`, icon: STATUS_STYLES.Perdu.icon, tone: STATUS_TONES.Perdu, current: true }],
    ...(qualification(lead) === 'unqualified' ? [[{ key: 'qualify', label: 'Changer la qualification', icon: PencilIcon, tone: 'text-sky-700', onSelect: () => setQualifying(lead) }]]
      : commercial ? [] : [[{ key: 'student', label: 'Ouvrir dans Students', hint: 'Pour changer « Lost »', icon: ExternalLinkIcon, tone: 'text-sky-700', href: `/prospects?open=${studentIdOf(lead)}` }]]),
  ] : flags.get(lead.id)?.invoiced ? [[
    { key: 'invoiced', label: 'Facturé', hint: 'Passe en Payé au premier paiement', icon: ReceiptIcon, tone: 'text-sky-700', current: lead.status !== 'Perdu', onSelect: () => { if (lead.status === 'Perdu') changeStatus(lead, 'Intéressé', 'Facturé'); } },
    { key: 'Perdu', label: 'Perdu', hint: 'A abandonné', icon: STATUS_STYLES.Perdu.icon, tone: STATUS_TONES.Perdu, current: lead.status === 'Perdu', onSelect: () => changeStatus(lead, 'Perdu') },
  ]] : [
    STATUSES.map(status => ({ key: status, label: status, icon: STATUS_STYLES[status].icon, tone: STATUS_TONES[status], current: lead.status === status, onSelect: () => changeStatus(lead, status) })),
    ...(lead.status ? [[{ key: 'none', label: 'Retirer le statut', icon: XIcon, tone: 'text-text-muted', onSelect: () => changeStatus(lead, '') }]] : []),
  ];
  const bookingActions = lead => {
    const item = mainBooking(matchOf(lead).bookings), cancelled = item.bookingStatus === 'Cancelled';
    return [
      [
        ...BOOKING_STEPS.map(([status, text, icon, tone]) => ({ key: status, label: text, icon, tone, current: item.bookingStatus === status, onSelect: () => changeBooking(lead, item, status, text) })),
        { key: 'cancel', label: cancelled ? 'Annulé' : 'Annuler le booking', icon: XIcon, tone: 'text-red-700', current: cancelled, onSelect: () => { if (!cancelled) setCancelling({ lead, item }); } },
      ],
      [
        ...(commercial ? [] : [{ key: 'open', label: 'Ouvrir le booking', hint: formatBookingWhen(item), icon: ExternalLinkIcon, tone: 'text-sky-700', href: `/bookings?booking=${item.id}` }]),
        { key: 'new', label: 'Nouveau booking', icon: PlusIcon, tone: 'text-violet-700', onSelect: () => openBooking(lead) },
      ],
    ];
  };
  // "Pas commencée": the student fills in the form, or the team does. Both create the file, after a check of the information.
  const startActions = lead => {
    const hint = matchesCurrent ? '' : UPDATING;
    return [[
      { key: 'send', label: 'Envoyer le formulaire', hint: hint || 'Son lien personnel, par mail ou WhatsApp', icon: MailIcon, tone: 'text-sky-700', disabled: !!hint, onSelect: () => openFile(lead, false, true) },
      { key: 'open', label: 'Ouvrir le formulaire', hint: hint || 'Pour le remplir vous-même', icon: FileTextIcon, tone: 'text-indigo-700', disabled: !!hint, onSelect: () => openFile(lead, false) },
    ]];
  };
  // Same "Actions" list as in Students, for one row of the table.
  const rowActions = lead => {
    const studentId = studentIdOf(lead), invoiceHint = matchesCurrent ? invoiceBlocked(lead) : UPDATING, loadingHint = studentId || matchesCurrent ? '' : UPDATING;
    return [
      [
        { key: 'contact', label: 'Contacter', icon: PhoneIcon, tone: 'text-teal-700', onSelect: () => { setNotice(''); setContacting(lead); } },
        { key: 'whatsapp', label: 'WhatsApp', icon: WhatsAppIcon, tone: 'text-green-700', onSelect: () => setWhatsappFor(lead) },
        { key: 'email', label: 'Email', icon: MailIcon, tone: 'text-sky-700', disabled: !lead.email, hint: lead.email ? '' : 'Pas d’email : ajoutez-le dans Modifier', onSelect: () => setEmailFor(lead) },
      ],
      [
        { key: 'booking', label: 'Booking', icon: CalendarIcon, tone: 'text-violet-700', onSelect: () => openBooking(lead) },
        { key: 'orientation', label: 'Orientation (Proposal)', icon: FileTextIcon, tone: 'text-indigo-700', href: studentId && !isSameNameOnly(lead) && orientationUrl(studentId), disabled: !!loadingHint, hint: loadingHint, onSelect: () => openFile(lead, false) },
        { key: 'invoice', label: 'Facturer', icon: ReceiptIcon, tone: 'text-emerald-700', disabled: !!invoiceHint, hint: invoiceHint, onSelect: () => openFile(lead, true) },
        ...(user?.isAdmin ? [{ key: 'assign', label: 'Assigner', icon: UsersIcon, tone: 'text-violet-700', hint: lead.assignedTo ? `À ${lead.assignedTo}` : '', onSelect: () => { setNotice(''); setGiving(lead); } }] : []),
        { key: 'edit', label: 'Modifier', icon: PencilIcon, tone: 'text-sky-700', onSelect: () => openEdit(lead) },
      ],
      ...(commercial ? [] : [[{ key: 'delete', label: 'Supprimer', icon: TrashIcon, tone: 'text-red-700', danger: true, onSelect: () => { setModalError(''); setDeleting(lead); } }]]),
    ];
  };
  // The lead window: read, correct and complete everything known about this person.
  const openEdit = lead => { setNotice(''); setEditing({ lead, studentId: studentIdOf(lead), doubt: isSameNameOnly(lead), autoStatus: flags.get(lead.id) }); };
  // Why a lead, with what is typed in its window, cannot have its own Students record.
  const fileBlocked = draft => (matchesCurrent ? draftProblem(draft, false) : UPDATING);
  const label = lead => [lead.firstName, lead.lastName].filter(Boolean).join(' ') || lead.phone;
  // Same booking form as the Bookings page, pre-filled from the CRM lead and linked to its Students record,
  // when there is one; booking never creates a Students record.
  const bookingFor = (lead, student) => ({ studentName: label(lead), phone: lead.phone || '', email: lead.email || '', notes: 'Lead CRM', selected: { name: label(lead) },
    prospect: { key: `prospect:${student.id}`, recordId: student.id, fullName: student.fullName || label(lead), badgeId: '', source: 'Prospect' } });
  const bookWithoutLead = lead => setBooking({ studentName: label(lead), phone: lead.phone || '', email: lead.email || '', notes: 'Prospect CRM (pas encore dans Students)', selected: { name: label(lead), note: 'Prospect CRM, sans fiche Students' } });
  const openBooking = lead => {
    setNotice(''); setBooked(null); setDone(null);
    if (!lead) { setBooking({ notes: 'Lead CRM' }); return; }
    const full = leads.find(item => item.id === lead.id) || lead;
    const studentId = studentIdOf(full);
    if (studentId) { setBooking(bookingFor(full, students.find(student => student.id === studentId) || { id: studentId })); return; }
    // No Students record yet: the booking keeps the name and phone, and is linked when the record is created.
    bookWithoutLead(full);
  };

  // Tabs: all leads first, then one per status, then leads without a status.
  const sources = useMemo(() => countSources(leads), [leads]);
  // Booked = has at least one booking that is not cancelled; converted = has an invoice, or Prospect and further in Students.
  const flags = useMemo(() => new Map(leads.map(lead => {
    const match = matchOf(lead);
    // Found by name only: could be somebody else, so no automatic status.
    const converted = hasInvoice(lead), invoiced = converted && !isSameNameOnly(lead);
    const lostInStudents = !isSameNameOnly(lead) && !!studentOf(lead)?.situations.includes('Lost');
    const shown = crmStatus(lead, { invoiced, paid: invoiced && hasPaid(paymentsByStudent.get(studentIdOf(lead))), lostInStudents });
    return [lead.id, { booked: match.bookings.some(booking => booking.bookingStatus !== 'Cancelled'), converted, invoiced, ...shown }];
  })), [leads, matchOf, students, paymentsByStudent]);
  const shownStatus = lead => flags.get(lead.id)?.status || '';
  // Lost leads leave the calls and the recalls.
  const callLeads = useMemo(() => leads.map(lead => ({ ...lead, lost: flags.get(lead.id)?.status === 'Perdu' })), [leads, flags]);
  // Running campaigns that include the signed-in user; the session works on the first one.
  const myCampaigns = useMemo(() => campaigns.filter(campaign => isRunning(campaign) && campaign.agents.some(agent => agent.id === user?.id)), [campaigns, user]);
  // Leads with a booking that is not cancelled → their latest booking. Smart Prospection keeps them out of the queue and says why.
  const bookedIds = useMemo(() => new Map(leads.flatMap(lead => {
    if (!flags.get(lead.id)?.booked) return [];
    const live = matchOf(lead).bookings.find(booking => booking.bookingStatus !== 'Cancelled');
    return live ? [[lead.id, live]] : [];
  })), [leads, flags, matchOf]);
  // Recalls become due as time passes, and other people write too: keep an open "Ma prospection" fresh.
  const [minute, setMinute] = useState(0);
  useEffect(() => {
    const clock = setInterval(() => setMinute(value => value + 1), 60000);
    return () => clearInterval(clock);
  }, []);
  useEffect(() => {
    if (view !== 'session') return undefined;
    const reload = setInterval(refreshSession, 180000);
    return () => clearInterval(reload);
  }, [view, refreshSession]);
  // "Rappels": every recall still to make, late ones included.
  const recalls = useMemo(() => pendingRecalls(callLeads, tunisNow()), [callLeads, minute]); // eslint-disable-line react-hooks/exhaustive-deps
  // Lead id → stage and date of its booking, the one shown in the table.
  const stages = useMemo(() => new Map(leads.flatMap(lead => {
    const { bookings: found } = matchOf(lead);
    return found.length ? [[lead.id, { stage: bookingStage(mainBooking(found), Date.now()), at: mainBooking(found).dateTime || '' }]] : [];
  })), [leads, matchOf, minute]); // eslint-disable-line react-hooks/exhaustive-deps
  const stageCount = id => [...stages.values()].filter(item => item.stage === id).length;
  const quickStage = BOOKING_STAGES.find(([id]) => id === quick);
  const lateCount = [...recalls.values()].filter(item => item.late).length;
  // My tasks, each with my students and my goals; opening one shows the CRM table with these students only.
  const myTasks = useMemo(() => myCampaigns.map(campaign => agentTask(campaign, { id: user?.id, name: user?.displayName }, callLeads, { booked: bookedIds, now: tunisNow(), nowMs: Date.now() })),
    [myCampaigns, callLeads, user, bookedIds, minute]); // eslint-disable-line react-hooks/exhaustive-deps
  const task = (view === 'session' && myTasks.find(item => item.campaign.id === openTaskId)) || null;
  const myLeads = useMemo(() => leads.filter(lead => commercial || (user?.id && lead.assignedToId === user.id)), [leads, user, commercial]);
  const mine = (mineOnly || commercial) && !task;
  const scope = task ? task.leads : mine ? myLeads : leads;
  const scopeSources = task || mine ? countSources(scope) : sources;
  const bySource = useMemo(() => sourceFilter === 'all' ? scope : scope.filter(lead => lead.source === sourceFilter), [scope, sourceFilter]);
  const statusTabs = useMemo(() => {
    const leads = bySource;
    const count = id => leads.filter(lead => shownStatus(lead) === (id === NO_STATUS ? '' : id)).length;
    return [{ id: 'all', label: 'Tous', count: leads.length },
      ...CRM_STATUSES.map(id => ({ id, label: id, count: count(id) })),
      { id: NO_STATUS, label: 'Sans statut', count: count(NO_STATUS) }];
  }, [bySource, flags]); // eslint-disable-line react-hooks/exhaustive-deps
  // "À facturer": booked, qualified and interested leads without an invoice yet.
  const waitingIds = useMemo(() => new Set(leads.filter(lead => !invoiceBlocked(lead)).map(lead => lead.id)), [leads, matchOf, students, bookingsLoaded, studentsLoaded]);
  const tabLeads = useMemo(() => bySource.filter(lead => statusTab === 'all' || shownStatus(lead) === (statusTab === NO_STATUS ? '' : statusTab)), [bySource, statusTab, flags]); // eslint-disable-line react-hooks/exhaustive-deps
  const matching = useMemo(() => {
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
    const rows = tabLeads.filter(lead => assignedOk(lead) && (qualificationFilter === 'all' || qualification(lead) === qualificationFilter) && keep(bookedFilter, flags.get(lead.id)?.booked) && keep(convertedFilter, flags.get(lead.id)?.converted) && inRange(lead)
      && (`${lead.source} ${lead.phone} ${lead.email} ${lead.lastName} ${lead.firstName} ${lead.city}`.toLowerCase().includes(q)
        || (qPhone && stripPhone(lead.phone).includes(qPhone))));
    // In a task, `rows` already starts with the students to call, in call order.
    if (sortBy === 'created' && task) rows.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    // Most recent activity first; leads never contacted go last, newest added first.
    if (sortBy === 'activity') rows.sort((a, b) => lastActivityAt(b).localeCompare(lastActivityAt(a)) || (b.createdAt || '').localeCompare(a.createdAt || ''));
    if (sortBy === 'recall') rows.sort((a, b) => (recalls.get(a.id)?.at || '9').localeCompare(recalls.get(b.id)?.at || '9'));
    // Coming bookings: the next one first; the others: the latest first.
    if (sortBy === 'booking') rows.sort((a, b) => (stages.get(b.id)?.at || '').localeCompare(stages.get(a.id)?.at || '') * (quick === 'upcoming' ? -1 : 1));
    return rows;
  }, [tabLeads, task, flags, recalls, stages, quick, query, bookedFilter, convertedFilter, sortBy, activityRange, assignedFilter, qualificationFilter]);
  const filtered = !quick ? matching : matching.filter(lead => (quickStage ? stages.get(lead.id)?.stage === quick : (quick === 'recall' ? recalls : waitingIds).has(lead.id)));
  // The buttons on top count what the list below can show: every lead, or mine.
  const inList = useMemo(() => new Set((mineOnly ? myLeads : leads).map(lead => lead.id)), [mineOnly, myLeads, leads]);
  const listRecalls = [...recalls].filter(([id]) => inList.has(id)), listLate = listRecalls.filter(([, item]) => item.late).length;
  const listWaiting = [...waitingIds].filter(id => inList.has(id)).length;
  const listStage = id => [...stages].filter(([lead, item]) => item.stage === id && inList.has(lead)).length;
  const clearFilters = () => { setQuery(''); setSourceFilter('all'); setStatusTab('all'); setQualificationFilter('all'); setBookedFilter('all'); setConvertedFilter('all'); setAssignedFilter('all'); setActivityRange('all'); setQuick(''); setSelected(new Set()); };
  // Opens a task ('' = back to the cards). The table filters start clean on the way in and out.
  const openTask = id => { clearFilters(); setSortBy(id ? 'queue' : 'created'); setNotice(''); setError(''); setBooked(null); setDone(null); setOpenTaskId(id); };
  const openView = id => {
    const toMine = id === 'mine';
    if (openTaskId) openTask('');
    else if (toMine !== mineOnly) { clearFilters(); setSortBy('created'); }
    setMineOnly(toMine); setNotice(''); setView(toMine ? 'leads' : id);
  };
  const openTab = view === 'leads' && (mineOnly || commercial) ? 'mine' : view;
  const filteredLate = filtered.filter(lead => recalls.get(lead.id)?.late).length;
  const quickOn = id => quick === id && view === 'leads';
  const toggleQuick = id => {
    const next = quickOn(id) ? '' : id;
    // Start from every lead, so that no other filter hides one that is waiting.
    if (openTaskId) openTask('');
    else if (next) clearFilters();
    setQuick(next); setSortBy(next === 'recall' ? 'recall' : BOOKING_STAGES.some(([stage]) => stage === next) ? 'booking' : 'created');
    setNotice(''); setView('leads');
  };
  // For the day report: each booking and invoice of a CRM lead once, and what is left to do (a click shows these leads).
  const reportBookings = useMemo(() => !showReport ? [] : [...new Map(leads.flatMap(lead => matchOf(lead).bookings.map(booking => [booking.id, { booking, lead }]))).values()], [showReport, leads, matchOf]);
  const reportInvoices = useMemo(() => !showReport || !paymentsLoaded ? null
    : [...new Map(leads.flatMap(lead => (paymentsByStudent.get(studentIdOf(lead)) || []).map(payment => [payment.id, { payment, lead }]))).values()], [showReport, paymentsLoaded, leads, paymentsByStudent, students]); // eslint-disable-line react-hooks/exhaustive-deps
  const showOnly = apply => { setShowReport(false); if (openTaskId) openTask(''); else clearFilters(); setMineOnly(false); setSortBy('created'); setNotice(''); setView('leads'); apply(); };
  const showQuick = id => showOnly(() => { setQuick(id); setSortBy(id === 'recall' ? 'recall' : id === 'past' ? 'booking' : 'created'); });
  const neverContacted = leads.filter(lead => !lastActivityAt(lead)).length;
  const reportTodo = [
    { key: 'recall', label: lateCount ? `${recalls.size > 1 ? 'rappels' : 'rappel'}, dont ${lateCount} en retard` : recalls.size > 1 ? 'rappels à faire' : 'rappel à faire', count: recalls.size, onSelect: () => showQuick('recall') },
    { key: 'past', label: stageCount('past') > 1 ? 'réunions passées, résultat à noter' : 'réunion passée, résultat à noter', count: stageCount('past'), onSelect: () => showQuick('past') },
    { key: 'new', label: neverContacted > 1 ? 'leads jamais contactés' : 'lead jamais contacté', count: neverContacted, onSelect: () => showOnly(() => setActivityRange('none')) },
    { key: 'invoice', label: waitingIds.size > 1 ? 'leads à facturer' : 'lead à facturer', count: waitingIds.size, onSelect: () => showQuick('invoice') },
  ];
  // Booked and converted among the leads listed below, filters included.
  const listed = useMemo(() => ({
    booked: filtered.filter(lead => flags.get(lead.id)?.booked).length,
    converted: filtered.filter(lead => flags.get(lead.id)?.converted).length,
  }), [filtered, flags]);
  const pagination = usePagination(filtered, { resetKey: `${task ? openTaskId : ''}|${mineOnly}|${quick}|${sourceFilter}|${statusTab}|${query}|${bookedFilter}|${convertedFilter}|${sortBy}|${activityRange}|${assignedFilter}|${qualificationFilter}` });
  // Agents seen on leads, for the "Assigné à" filter.
  const assignees = useMemo(() => [...new Map(leads.filter(lead => lead.assignedToId).map(lead => [lead.assignedToId, lead.assignedTo || lead.assignedToId]))].sort((a, b) => a[1].localeCompare(b[1], 'fr')), [leads]);
  // Assignment targets: agents of the running campaign of the selected source.
  // Running campaigns of the selected leads' sources: one campaign = its agents can be chosen.
  const selectionCampaigns = useMemo(() => {
    const sources = new Set(leads.filter(lead => selected.has(lead.id)).map(lead => lead.source));
    return campaigns.filter(campaign => isRunning(campaign) && campaignSources(campaign).some(source => sources.has(source)));
  }, [leads, selected, campaigns]);
  const selectionUncovered = useMemo(() => leads.some(lead => selected.has(lead.id) && !campaigns.some(campaign => isRunning(campaign) && hasSource(campaign, lead.source))), [leads, selected, campaigns]);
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
  const doneNotice = done && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{done.paymentId
    ? <>Facture créée. {done.name} est maintenant Prospect, en attente de paiement. <Link to={`/finance/paiements/${done.paymentId}/document`} className="font-medium underline">Voir la facture</Link></>
    : <>Dossier de {done.name} prêt.</>}
    {!commercial && <>{' · '}<Link to={`/prospects?open=${done.id}`} className="font-medium underline">Voir la fiche</Link></>}{' · '}<a href={orientationUrl(done.id)} target="_blank" rel="noopener noreferrer" className="font-medium underline">Ouvrir l’orientation</a></p>;

  return <div className="mx-auto max-w-[1500px] space-y-5 px-4 py-5 sm:px-6">
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b border-border">
      <div role="tablist" aria-label="Vue du CRM" className="-mb-px flex flex-wrap gap-x-6">
        {[['leads', 'Leads', 0, !commercial], ['campaigns', 'Tasks', campaigns.length, user?.isAdmin], ['mine', 'Mes leads', myLeads.length, true], ['session', 'Ma prospection', myCampaigns.length, canWrite && myTasks.length > 0]]
          .filter(([, , , shown]) => shown).map(([id, text, count]) => <button key={id} type="button" role="tab" aria-selected={openTab === id} onClick={() => openView(id)}
            className={`inline-flex min-h-11 items-center gap-2 border-b-[3px] pb-2 pt-1 text-base transition ${openTab === id ? 'border-[#06284A] font-semibold text-[#06284A]' : 'border-transparent font-medium text-text-muted hover:text-text-strong'}`}>
            {text}{count > 0 && <span className="rounded-md bg-[#DCE5ED] px-1.5 py-0.5 text-xs font-semibold text-text-strong">{count}</span>}</button>)}
      </div>
      <div className="flex flex-wrap gap-2 pb-2">
        <button type="button" className={`${buttonClass} gap-2`} onClick={() => { refreshAll(); setShowReport(true); }}><ChartBarIcon size={16} />Rapport</button>
        {(listRecalls.length > 0 || quickOn('recall')) && <button type="button" aria-pressed={quickOn('recall')} title={listLate ? `${listLate} en retard, ${listRecalls.length - listLate} à venir` : 'Rappels à venir'} onClick={() => toggleQuick('recall')}
          className={`${buttonClass} gap-2 ${quickOn('recall') ? '!border-amber-600 !bg-amber-50 !text-amber-900' : ''}`}>
          Rappels<span className={`rounded-md px-1.5 py-0.5 text-xs font-semibold text-white ${listLate ? 'bg-red-700' : 'bg-amber-700'}`}>{listRecalls.length}</span></button>}
        {bookingsLoaded && <ActionsMenu label={`Filtrer par booking${quickStage && quickOn(quick) ? ` : ${quickStage[1]}` : ''}`}
          text={quickStage && quickOn(quick) ? <>Booking : {quickStage[1]}</> : <>Booking<span className="rounded-md bg-violet-700 px-1.5 py-0.5 text-xs font-semibold text-white" title="À venir">{listStage('upcoming')}</span></>}
          triggerClass={`${buttonClass} gap-2 ${quickStage && quickOn(quick) ? '!border-violet-600 !bg-violet-50 !text-violet-900' : ''}`} groups={[
            BOOKING_STAGES.map(([id, text, , hint, icon, tone]) => ({ key: id, label: `${text} (${listStage(id)})`, hint, icon, tone, current: quickOn(id), onSelect: () => { if (!quickOn(id)) toggleQuick(id); } })),
            ...(quickStage && quickOn(quick) ? [[{ key: 'all', label: 'Retirer le filtre', icon: XIcon, tone: 'text-text-muted', onSelect: () => toggleQuick(quick) }]] : []),
          ]} />}
        <button type="button" aria-pressed={quickOn('invoice')} title="Bookés, qualifiés et intéressés, sans facture pour l’instant" onClick={() => toggleQuick('invoice')}
          className={`${buttonClass} gap-2 ${quickOn('invoice') ? '!border-[#217A50] !bg-[#E1F3E8] !text-[#17603D]' : ''}`}>
          À facturer<span className="rounded-md bg-[#217A50] px-1.5 py-0.5 text-xs font-semibold text-white">{listWaiting}</span></button>
        <ActionsMenu text="Outils" label="Outils du CRM" triggerClass={`${buttonClass} gap-2`} groups={[[
          { key: 'documents', label: 'Documents requis', hint: 'Liste par diplôme, en PDF ou par mail', icon: FileTextIcon, tone: 'text-indigo-700', onSelect: () => setDocumentsOpen(true) },
        ]]} />
        {canWrite && <button type="button" className={buttonClass} onClick={() => { setNotice(''); setImporting(true); }}>Importer Excel</button>}
        {canWrite && <button type="button" className={`${primaryClass} !bg-[#06284A] hover:!bg-[#0D3B69]`} onClick={() => { setForm({ ...emptyFacebookLead(), source: '' }); setFormError(''); setNotice(''); setAssignToMe(false); setAdding(true); }}>Ajouter un lead</button>}
      </div>
    </div>

    {view === 'session' && !task && myTasks.length ? <MyTasks tasks={myTasks} onOpen={openTask} />
    : view === 'campaigns' && user?.isAdmin ? <CampaignsPanel campaigns={campaigns} leads={callLeads} sources={sources} booked={bookedIds}
      onChanged={() => { loadCampaigns(); refresh(); }} /> : <>
    {task && <TaskHeader task={task} onBack={() => openTask('')} />}

    <div role="tablist" aria-label="Filtrer par statut" className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-4 xl:grid-cols-8">
      {statusTabs.map(tab => {
        const style = TAB_STYLES[tab.id], open = !quick && statusTab === tab.id;
        return <button key={tab.id} type="button" role="tab" aria-selected={open} onClick={() => { setQuick(''); if (['recall', 'booking'].includes(sortBy)) setSortBy('created'); setStatusTab(tab.id); }}
          className={`px-3.5 py-3 text-left transition focus-visible:relative focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand ${open ? style.open : 'bg-surface text-text-strong hover:bg-canvas'}`}>
          <span className={`flex items-center gap-2 text-sm ${open ? 'font-semibold' : 'font-medium'}`}><span className={`h-2.5 w-2.5 rounded-[3px] ${style.dot}`} aria-hidden="true" />{tab.label}</span>
          <span className="mt-1 flex items-baseline gap-2"><b className="text-2xl font-semibold leading-tight text-[#06284A]">{tab.count}</b>
            {tab.id !== 'all' && <span className="text-xs font-normal text-text-muted">{share(tab.count, bySource.length)} %</span>}</span>
        </button>;
      })}
    </div>

    <div className="flex flex-wrap gap-2">
      <label className="relative min-w-0 grow basis-full sm:basis-48">
        <SearchIcon size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted" />
        <input type="search" aria-label="Rechercher" placeholder="Nom, téléphone, email, ville" value={query} onChange={event => setQuery(event.target.value)} className={`${inputClass} h-11 !border-border-strong !pl-10`} />
      </label>
      {(!task || scopeSources.length > 1) && <FilterSelect label="Filtrer par source" value={sourceFilter} onChange={setSourceFilter}>
        <option value="all">Source : toutes</option>
        {sourceFilter !== 'all' && !scopeSources.some(([id]) => id === sourceFilter) && <option value={sourceFilter}>{sourceFilter} (0)</option>}
        {scopeSources.map(([id, count]) => <option key={id} value={id}>{sourceLabel(id)} ({count})</option>)}
      </FilterSelect>}
      <FilterSelect label="Filtrer par qualification" value={qualificationFilter} onChange={setQualificationFilter}>
        <option value="all">Qualification : toutes</option><option value="qualified">Qualifié</option><option value="unqualified">Non qualifié</option><option value="incomplete">À qualifier</option>
      </FilterSelect>
      <FilterSelect label="Filtrer par booking" value={bookedFilter} onChange={setBookedFilter}>
        <option value="all">Booking : tous</option><option value="yes">Booké</option><option value="no">Non booké</option>
      </FilterSelect>
      <FilterSelect label="Filtrer par facturation" value={convertedFilter} onChange={setConvertedFilter}>
        <option value="all">Facturation : tous</option><option value="yes">Facturé</option><option value="no">Non facturé</option>
      </FilterSelect>
      {user?.isAdmin && !task && !mine && <FilterSelect label="Filtrer par agent assigné" value={assignedFilter} onChange={setAssignedFilter}>
        <option value="all">Assigné à : tous</option><option value="none">Non assignés</option>
        {assignees.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </FilterSelect>}
      <FilterSelect label="Filtrer par activité" value={activityRange} onChange={setActivityRange}>
        <option value="all">Activité : toutes</option><option value="today">Aujourd’hui</option><option value="week">Cette semaine</option><option value="month">Ce mois</option><option value="none">Jamais contacté</option>
      </FilterSelect>
      <FilterSelect label="Trier" value={sortBy} onChange={setSortBy}>
        {task && <option value="queue">Tri : à appeler d’abord</option>}{(quick === 'recall' || sortBy === 'recall') && <option value="recall">Tri : date de rappel</option>}{(quickStage || sortBy === 'booking') && <option value="booking">Tri : date du booking</option>}<option value="created">Tri : ajout récent</option><option value="activity">Tri : activité récente</option>
      </FilterSelect>
    </div>
    <ErrorMessage>{error}</ErrorMessage>
    {notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
    {doneNotice}
    {booked && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">Booking créé pour {booked.studentName || 'ce lead'}. {!commercial && <Link to={`/bookings?booking=${booked.id}`} className="font-medium underline">Voir le booking</Link>}</p>}
    <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-2">
      <h2 className="text-xl font-semibold text-[#06284A]">{filtered.length} {quick === 'recall' ? `${filtered.length > 1 ? 'rappels' : 'rappel'} à faire${filteredLate ? `, dont ${filteredLate} en retard` : ''}` : quickStage ? `${filtered.length > 1 ? 'leads' : 'lead'} · booking ${quickStage[2]}` : quick ? (filtered.length > 1 ? 'leads à facturer' : 'lead à facturer') : TAB_STYLES[statusTab].title[filtered.length > 1 ? 1 : 0]}{loading && <span className="ml-3 text-sm font-normal text-text-muted">{leads.length ? 'Mise à jour…' : 'Chargement…'}</span>}</h2>
      <dl className="flex flex-wrap gap-x-8 gap-y-1"><Gauge label="Bookés" count={listed.booked} total={filtered.length} /><Gauge label="Facturés" count={listed.converted} total={filtered.length} /></dl>
    </div>
    {user?.isAdmin && selected.size > 0 && <div role="region" aria-label="Assignation" className="sticky top-2 z-20 flex flex-wrap items-center gap-2 rounded-xl border border-brand/30 bg-brand/5 p-3">
      <span className="text-sm font-semibold text-text-strong">{selected.size} sélectionné(s)</span>
      {selectionCampaign ? <>
        <span className="text-sm text-text-muted">→ task « {selectionCampaign.name} »</span>
        <select aria-label="Agent" value={assignTo} onChange={event => setAssignTo(event.target.value)} className={`${inputClass} sm:w-48`}>
          <option value="">Choisir un agent…</option>
          {selectionCampaign.agents.map(agent => <option key={agent.id} value={agent.id}>{agent.name} ({leads.filter(lead => lead.campaignId === selectionCampaign.id && lead.assignedToId === agent.id).length})</option>)}
        </select>
        <button type="button" className={primaryClass} disabled={!assignTo || assigning} onClick={() => assignSelected(assignTo)}>{assigning ? 'Assignation…' : 'Assigner'}</button>
        <button type="button" className={buttonClass} disabled={assigning} onClick={() => assignSelected('*')}>Répartir équitablement</button>
      </> : <span className="text-sm text-text-muted">{selectionCampaigns.length > 1 ? 'Ces clients sont dans plusieurs tasks : assignez-les depuis l’onglet Tasks.' : 'Aucune task en cours pour ces clients : créez-en une dans l’onglet Tasks.'}</span>}
      <button type="button" className={buttonClass} disabled={assigning} onClick={() => assignSelected(null)}>Retirer de la task</button>
      <button type="button" className={`${buttonClass} ml-auto`} onClick={() => setSelected(new Set())}>Désélectionner</button>
    </div>}
    {!loading && !filtered.length ? <p className="rounded-xl border border-border bg-surface p-8 text-center text-text-muted">{task && !scope.length ? 'Aucun étudiant de cette task ne vous est encore attribué. L’admin peut en ajouter dans l’onglet Tasks.' : !leads.length && !commercial ? 'Aucun lead pour l’instant.' : mine && !myLeads.length ? 'Aucun lead ne vous est assigné pour l’instant.' : quick === 'recall' && !listRecalls.length ? 'Aucun rappel à faire.' : quickStage && !listStage(quick) ? `Aucun booking ${quickStage[2]}.` : quick === 'invoice' && !listWaiting ? 'Aucun lead à facturer : il faut être booké, qualifié et intéressé.' : query.trim() || qualificationFilter !== 'all' || bookedFilter !== 'all' || convertedFilter !== 'all' || activityRange !== 'all' ? 'Aucun lead ne correspond à la recherche ou aux filtres.' : 'Aucun lead dans cet onglet.'}</p> :
      <div className="overflow-x-auto rounded-xl border border-border bg-surface">
        <table className="w-full min-w-[1020px] text-left text-sm">
          <thead className="bg-surface text-sm text-text-strong"><tr>
            {user?.isAdmin && <th className="px-3 py-3"><input type="checkbox" aria-label="Tout sélectionner (leads filtrés)" checked={allSelected}
              onChange={() => setSelected(allSelected ? new Set() : new Set(visibleIds))} /></th>}
            {['Source', 'Contact', 'Lead', 'Fiche étudiant', 'Qualification', 'Statut', 'Booking', 'Historique'].map(label => <th key={label} className={`px-2.5 py-3 font-semibold ${label === 'Fiche étudiant' ? 'w-24 leading-tight' : 'whitespace-nowrap'}`}>{label}</th>)}
            {/* Stays in view when the table scrolls sideways. */}
            {canWrite && <th className="bg-surface md:sticky md:-right-1 md:shadow-[inset_1px_0_0_#D9E3EC] px-3 py-3 font-semibold">Actions</th>}
          </tr></thead>
          <tbody className="divide-y divide-border">
            {pagination.pageItems.map(lead => <tr key={lead.id} aria-busy={savingRows.has(lead.id)} className={`${selected.has(lead.id) ? 'bg-brand/5' : ''} ${savingRows.has(lead.id) ? 'opacity-60' : ''}`}>
              {user?.isAdmin && <td className="px-2.5 py-3"><input type="checkbox" aria-label={`Sélectionner ${label(lead)}`} checked={selected.has(lead.id)} onChange={() => toggleSelected(lead.id)} /></td>}
              <td className="px-2.5 py-3"><span className={`inline-flex rounded-md border px-2 py-0.5 text-xs font-bold tracking-wide ${sourceBadge(lead.source)}`} title={SOURCE_NAMES[lead.source] || lead.source}>{LEAD_SOURCES[lead.source] || lead.source}</span><p className="mt-1 whitespace-nowrap text-xs text-text-muted">{displayDate(lead.createdAt)}</p></td>
              <td className="px-2.5 py-3 font-medium text-text-strong"><a href={`tel:${lead.phone.replace(/[^\d+]/g, '')}`} className="whitespace-nowrap hover:underline">{lead.phone}</a>{lead.email && <p className="max-w-40 truncate text-xs font-normal text-text-muted" title={lead.email}>{lead.email}</p>}</td>
              <td className="px-2.5 py-3">
                <button type="button" className="text-left font-medium text-text-strong hover:text-brand hover:underline" title="Voir et compléter ses informations" onClick={() => openEdit(lead)}>{[lead.firstName, lead.lastName].filter(Boolean).join(' ') || 'Sans nom'}</button>
                {lead.city && <p className="mt-0.5 text-xs text-text-muted">{lead.city}</p>}
                {task ? <p className={`mt-0.5 text-xs font-medium ${task.why.get(lead.id)?.due ? 'text-teal-700' : 'text-text-muted'}`}>{task.why.get(lead.id)?.text}</p>
                  : lead.assignedTo && <p className="mt-0.5 text-xs font-medium text-violet-700">→ {lead.assignedTo}</p>}
                {(lead.age != null || lead.diplomas?.length > 0) && <p className="mt-0.5 text-xs text-text-muted">{[lead.age != null && `${lead.age} ans`, ...(lead.diplomas || [])].filter(Boolean).join(' · ')}</p>}
              </td>
              <td className="px-2.5 py-3"><OrientationProgress student={isSameNameOnly(lead) ? null : studentOf(lead)} name={label(lead)} start={canWrite && startActions(lead)} /></td>
              <td className="px-2.5 py-3">{canWrite ? <button type="button" className={cellClass} aria-haspopup="dialog" aria-label={`Changer la qualification de ${label(lead)}`} onClick={() => setQualifying(lead)}><QualificationBadge lead={lead} /><ChevronDownIcon size={14} className="text-text-muted" /></button> : <QualificationBadge lead={lead} />}</td>
              <td className="px-2.5 py-3">{shownStatus(lead) === 'Payé' ? <span title="Automatique : un paiement est reçu"><StatusBadge status="Payé" /></span> : canWrite ? <ActionsMenu text={<StatusBadge status={shownStatus(lead)} />} label={`Changer le statut de ${label(lead)}`} triggerClass={cellClass} groups={statusActions(lead)} /> : <StatusBadge status={shownStatus(lead)} />}<StudentStage student={studentOf(lead)} payments={paymentsByStudent.get(studentIdOf(lead))} /></td>
              <td className="px-2.5 py-3">{matchOf(lead).bookings.length ? <BookingCell bookings={matchOf(lead).bookings} name={label(lead)} groups={canWrite && bookingActions(lead)} />
                : canWrite && bookingsLoaded ? <button type="button" className={`${cellClass} text-text-muted`} aria-label={`Créer un booking pour ${label(lead)}`} onClick={() => openBooking(lead)}>Non booké<PlusIcon size={14} /></button>
                : <span className="whitespace-nowrap text-text-muted">{bookingsLoaded ? 'Non booké' : '…'}</span>}</td>
              <td className="px-2.5 py-3"><LastContact lead={lead} late={recalls.get(lead.id)?.late} onOpen={() => openHistory(lead)} /></td>
              {canWrite && <td className="bg-surface md:sticky md:-right-1 md:shadow-[inset_1px_0_0_#D9E3EC] px-3 py-3"><ActionsMenu label={`Actions pour ${label(lead)}`} groups={rowActions(lead)} /></td>}
            </tr>)}
          </tbody>
        </table>
      </div>}
    {filtered.length > 0 && <Pagination {...pagination} onPageChange={pagination.setPage} onPageSizeChange={pagination.setPageSize} />}
    </>}
    {whatsappFor && <WhatsAppCheckModal lead={whatsappFor} canWrite={canWrite} onClose={() => setWhatsappFor(null)}
      onSaved={keepLead} />}
    {giving && <AssignModal lead={giving} name={label(giving)} currentUserId={user?.id} api={smartProspectionApi} onClose={() => setGiving(null)}
      task={campaigns.find(campaign => campaign.id === giving.campaignId)} counts={new Map(assignees.map(([id]) => [id, leads.filter(lead => lead.assignedToId === id).length]))}
      onSaved={(fields, person) => { changes += 1; setLeads(previous => previous.map(item => (item.id === giving.id ? { ...item, ...fields } : item))); setGiving(null); setNotice(person ? `${label(giving)} est assigné à ${person.displayName}.` : `${label(giving)} n’est plus assigné.`); }} />}
    {showReport && <DayReport leads={leads} bookings={reportBookings} invoices={reportInvoices} loading={loading} todo={reportTodo}
      onOpenLead={lead => { setShowReport(false); openHistory(lead); }} onClose={() => setShowReport(false)} />}
    {viewedLead && <Modal title="Historique" subtitle={`${label(viewedLead)} · ${viewedLead.phone}`} onClose={() => setViewingHistory(null)}>
      {canWrite && <div className="mb-5">{addingActivity
        ? <ActivityForm leadId={viewedLead.id} api={facebookAdsApi} onCancel={() => setAddingActivity(false)}
          onSaved={call => { setLeads(previous => previous.map(item => item.id === viewedLead.id ? { ...item, activities: [call, ...(item.activities || [])] } : item)); setAddingActivity(false); }} />
        : <button type="button" className={`${buttonClass} gap-2`} onClick={() => setAddingActivity(true)}><PlusIcon size={16} />Ajouter une activité</button>}</div>}
      <ol className="relative ml-1.5 space-y-4 border-l border-border pl-4">
        {leadTimeline(viewedLead).map(call => <TimelineEntry key={call.id} call={call} />)}
        <AddedEntry lead={viewedLead} />
      </ol>
    </Modal>}
    {adding && <Modal title="Ajouter un lead" onClose={() => { if (!saving) setAdding(false); }}>
      <form onSubmit={register} className="space-y-4" noValidate>
        <LeadFields className="grid grid-cols-1 gap-3 sm:grid-cols-2" sourceRequired sources={sources} value={form} onChange={setForm} />
        {commercial && <AssignToMe checked={assignToMe} disabled={saving} onChange={setAssignToMe} />}
        <ErrorMessage>{formError}</ErrorMessage>
        <div className="flex justify-end gap-2"><button type="button" className={buttonClass} disabled={saving} onClick={() => setAdding(false)}>Annuler</button><button type="submit" className={primaryClass} disabled={saving}>{saving ? 'Enregistrement…' : 'Enregistrer'}</button></div>
      </form>
    </Modal>}
    {fileFor && <StudentFileModal {...fileFor} sources={sources} bookings={liveBookings(fileFor.lead)} problem={draft => draftProblem(draft, fileFor.invoice)} api={facebookAdsApi}
      onClose={() => { setFileFor(null); loadMatches(); }} onLeadUpdated={keepLead} onLinked={linkStudent} onDone={finishFile} />}
    {sendingForm && <SendFormModal data={sendingForm} onClose={() => setSendingForm(null)}
      onSent={(to, warning) => { setSendingForm(null); setNotice(warning ? `Formulaire envoyé à ${to}, mais absent de l’historique. Ne le renvoyez pas.` : `Formulaire envoyé à ${to}.`); }} />}
    {qualifying && <QualificationModal lead={qualifying} name={label(qualifying)} api={facebookAdsApi} onClose={() => setQualifying(null)}
      onSaved={lead => { keepLead(lead); setError(''); setNotice(`${label(lead)} : qualification enregistrée.`); setQualifying(null); }} />}
    {cancelling && <BookingCancelDialog booking={cancelling.item} onClose={() => setCancelling(null)}
      onConfirm={async () => { await changeBooking(cancelling.lead, cancelling.item, 'Cancelled', 'annulé'); setCancelling(null); }} />}
    {emailFor && <EmailModal endpoint="/api/facebook-ads" lead={{ ...emailFor, name: label(emailFor) }} onClose={() => setEmailFor(null)} />}
    {documentsOpen && <DocumentsToolModal leads={leads} canWrite={!!canWrite} onClose={() => setDocumentsOpen(false)} />}
    {importing && <ImportModal commercial={commercial} onClose={() => setImporting(false)} onImported={created => { changes += 1; setLeads(previous => [...created.map(lead => ({ ...lead, history: [] })), ...previous]); }} />}
    {booking && <QuickBookingModal initial={booking} onClose={() => setBooking(null)} onCreated={created => setBooked(created)} />}
    {contacting && <ContactModal lead={contacting} currentUser={user} canConvert={lead => matchesCurrent && !invoiceBlocked(lead)} onClose={() => setContacting(null)} onSaved={({ lead, call, task }, { convert } = {}) => {
      changes += 1;
      setLeads(previous => previous.map(item => item.id === lead.id ? { ...item, ...lead, history: [call, ...(item.history || [])] } : item));
      setContacting(null);
      if (convert) openFile({ ...lead, history: [call, ...(contacting.history || [])] }, true);
      setNotice(task ? `Contact enregistré. Tâche « ${task.title} » ajoutée dans Rappel pour ${task.assignee}.` : `Contact enregistré : ${lead.lastContact}.`);
    }} />}
    {editing && <LeadModal {...editing} sources={sources} canWrite={!!canWrite} blocked={fileBlocked} api={facebookAdsApi} fileUrl={orientationUrl}
      onClose={() => { setEditing(null); loadMatches(); }} onLeadUpdated={keepLead} onLinked={linkStudent}
      onSaved={name => { setEditing(null); setNotice(`${name} : informations enregistrées.`); loadMatches(); }} />}
    {deleting && <Modal title="Supprimer ce numéro ?" onClose={() => { if (!busy) setDeleting(null); }}>
      <div className="space-y-4">
        <p className="text-sm">Le lead « {label(deleting)} » ({deleting.phone}) sera supprimé de Airtable.</p>
        <ErrorMessage>{modalError}</ErrorMessage>
        <div className="flex justify-end gap-2"><button className={buttonClass} disabled={busy} onClick={() => setDeleting(null)}>Annuler</button><button className={dangerClass} disabled={busy} onClick={remove}>{busy ? 'Suppression…' : 'Supprimer'}</button></div>
      </div>
    </Modal>}
  </div>;
}
