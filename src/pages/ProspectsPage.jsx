import { STUDY_PROJECT_FILTERS } from '../lib/studyProject.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useDashboardData } from '../hooks/useDashboardData.js';
import { usePageRefreshRegistration } from '../contexts/PageRefreshContext.jsx';
import ProspectsTable from '../components/ProspectsTable.jsx';
import ProspectEditModal from '../components/prospects/ProspectEditModal.jsx';
import ScholarshipModal from '../components/prospects/ScholarshipModal.jsx';
import ClientFicheModal from '../components/prospects/ClientFicheModal.jsx';
import ContactLogModal from '../components/prospects/ContactLogModal.jsx';
import WhatsAppModal from '../components/prospects/WhatsAppModal.jsx';
import FavoriteCoursesModal from '../components/prospects/FavoriteCoursesModal.jsx';
import ApplicationsModal from '../components/applications/ApplicationsModal.jsx';
import AssignCounsellorModal from '../components/prospects/AssignCounsellorModal.jsx';
import AdmissionStatusTabs from '../components/prospects/AdmissionStatusTabs.jsx';
import { NO_ADMISSION, admissionStatusCounts, candidateAdmission, candidateAdmissionColors, counsellorOptions, matchesAdmissionStatus, matchesCounsellor } from '../lib/candidateStatuses.js';
import { matchesMissingSteps, preparationStages } from '../lib/preparationCohort.js';
import PreparationModal from '../components/prospects/PreparationModal.jsx';
import PreCandidaturesModal from '../components/prospects/PreCandidaturesModal.jsx';
import { studentFolderUrl } from '../lib/documentFolders.js';
import SituationFilter from '../components/prospects/SituationFilter.jsx';
import Toast from '../components/Toast.jsx';
import { normalizeIntake, updateInterestLevel } from '../lib/airtable.js';
import { useAuth } from '../contexts/AuthContext.jsx';
import { fetchCrmSources } from '../lib/studentSource.js';
import { isStudentLead } from '../lib/facebookAds.js';
import { ErrorState } from '../components/states.jsx';
import { LOST_REASONS, SITUATION_CHOICES, ADMITTED_SITUATION } from '../lib/config.js';
import { chipStyle } from '../lib/colors.js';
import { formatEUR, formatTND } from '../lib/format.js';
import { RefreshIcon, SearchIcon } from '../components/icons.jsx';

// Newest first by the date the student was added to Airtable; the "Date Lead"
// field is the fallback for records without a creation time.
const dateAdded = (p) => p.createdTime || p.dateLead || '';
function sortByDateAdded(rows) {
  return [...rows].sort((a, b) => dateAdded(b).localeCompare(dateAdded(a)));
}

// Situation tab pinned first / last regardless of the Airtable option order.
const FIRST_SITUATION_TAB = 'Lead';
const LAST_SITUATION_TAB = 'Lost';

const UNKNOWN = 'Unknown';

// These tabs show the proposal columns (interest, proposal progress).
const PROPOSAL_TABS = ['Lead', 'Prospect'];

// School-year filter (Intended Intake), available on every tab.
const NO_INTAKE = '__none__';

// Admission filter — only on the Candidate tab (admission work starts there).
const ADMISSION_TAB = 'Candidate';
const CANDIDATURE_TWO_TAB = 'Candidature 2';
const DEFAULT_CANDIDATE_INTAKE = '2027/2028';

// Only "Lead": neither Prospect nor further, nor Lost.
const isLeadOnly = (p) => p.situations.length > 0 && isStudentLead(p);

function inTab(p, tab) {
  if (tab === 'all') return true;
  if (tab === FIRST_SITUATION_TAB) return isLeadOnly(p);
  if (tab === UNKNOWN) return p.situations.length === 0;
  return p.situations.includes(tab === CANDIDATURE_TWO_TAB ? ADMISSION_TAB : tab);
}

function KPICard({ label, value, loading }) {
  return (
    <div className="rounded-2xl border border-border bg-surface p-3 sm:p-4">
      <p className="text-[11px] font-medium uppercase tracking-wide text-text-muted sm:text-xs">
        {label}
      </p>
      <p className="mt-1.5 text-xl font-semibold tabular-nums text-text-strong sm:text-2xl">
        {loading ? <span className="text-text-muted">—</span> : value}
      </p>
    </div>
  );
}

function MoneyKPICard({ label, eur, tnd, loading }) {
  return (
    <div className="rounded-2xl border border-border bg-surface p-3 sm:p-4">
      <p className="text-[11px] font-medium uppercase tracking-wide text-text-muted sm:text-xs">
        {label}
      </p>
      {loading ? (
        <p className="mt-1.5 text-xl font-semibold text-text-muted sm:text-2xl">—</p>
      ) : (
        <div className="mt-1.5 flex flex-col leading-tight">
          <span className="text-xl font-semibold tabular-nums text-text-strong sm:text-2xl">
            {formatEUR(eur)}
          </span>
          <span className="mt-0.5 text-xl font-semibold tabular-nums text-text-strong sm:text-2xl">
            {formatTND(tnd)}
          </span>
        </div>
      )}
    </div>
  );
}

/** `admissionOnly`: the Admission page — the Candidate tab alone, with one button per admission status on top. */
export default function ProspectsPage({ admissionOnly = false }) {
  const { user } = useAuth();
  const commercial = !!user?.isCommercial; // sees only the candidates given to them
  const { prospects: everyone, schema, status, error, lastUpdated, activityWarnings, refresh, update, remove, patchLocal } =
    useDashboardData({ admission: admissionOnly, ownFilesOnly: commercial });
  usePageRefreshRegistration({ lastUpdated, refresh, loading: status === 'loading' });
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  // Tab, search and filters to restore when coming back from a student's Proposal.
  const view = useLocation().state?.studentsView || {};
  const refreshedOpenId = useRef(null);
  // Active situation tab — 'all' shows everyone; otherwise filter by that situation.
  const [activeTab, setActiveTab] = useState(admissionOnly ? ADMISSION_TAB : view.activeTab || 'all');
  const [lostReasonFilter, setLostReasonFilter] = useState(view.lostReasonFilter || '');
  const [favoritesFor, setFavoritesFor] = useState(null);
  const [applicationsFor, setApplicationsFor] = useState(null);
  const [favoriteCounts, setFavoriteCounts] = useState(null);
  const [favoriteCountsError, setFavoriteCountsError] = useState(false);
  const [preparationSummary, setPreparationSummary] = useState({ students: new Map(), error: false, loaded: false });
  const isLostTab = activeTab === LAST_SITUATION_TAB;
  const [ficheFor, setFicheFor] = useState(null);
  const [contactFor, setContactFor] = useState(null);
  const [whatsappFor, setWhatsappFor] = useState(null);
  const [preparationFor, setPreparationFor] = useState(null);
  const [candidatureFor, setCandidatureFor] = useState(null);
  const [generalIntake, setGeneralIntake] = useState(view.generalIntake || 'all');
  const [candidateIntake, setCandidateIntake] = useState(view.candidateIntake || (commercial ? 'all' : DEFAULT_CANDIDATE_INTAKE));
  const [studyFilters, setStudyFilters] = useState(view.studyFilters || {});
  const isCandidateView = activeTab === ADMISSION_TAB || activeTab === CANDIDATURE_TWO_TAB;
  const intakeFilter = isCandidateView ? candidateIntake : generalIntake;
  const setIntakeFilter = isCandidateView ? setCandidateIntake : setGeneralIntake;
  const [admissionFilter, setAdmissionFilter] = useState(view.admissionFilter || 'all');
  // Admission page only: the counsellor who follows the file.
  const [counsellorFilter, setCounsellorFilter] = useState(view.counsellorFilter || 'all');
  // Admission page only: preparation steps still to do (empty = all students).
  const [missingFilter, setMissingFilter] = useState(view.missingFilter || []);
  const [assignFor, setAssignFor] = useState(null);
  // Tous tab only: combine several situations (empty = all).
  const [situationFilter, setSituationFilter] = useState(view.situationFilter || []);
  const isProposalTab = PROPOSAL_TABS.includes(activeTab);
  const isLeadTab = activeTab === FIRST_SITUATION_TAB;
  // Source of the leads converted from the CRM: null while loading, false when unavailable.
  const [crmSources, setCrmSources] = useState(null);
  useEffect(() => {
    if (status !== 'ready') return undefined;
    let active = true;
    fetchCrmSources().then(sources => active && setCrmSources(sources), () => active && setCrmSources(previous => previous || false));
    return () => { active = false; };
  }, [status, lastUpdated]);
  // Students starts at Prospect: leads linked to the CRM are followed there. The others stay visible here.
  const inCrm = useMemo(() => crmSources ? everyone.filter((p) => isLeadOnly(p) && p.id in crmSources) : [], [everyone, crmSources]);
  const prospects = useMemo(() => {
    const hidden = new Set(inCrm.map((p) => p.id));
    return everyone.filter((p) => !hidden.has(p.id));
  }, [everyone, inCrm]);
  const [query, setQuery] = useState(view.query || '');
  // Keeps the filters on this history entry, so that coming back finds them again.
  const rememberView = () => {
    const studentsView = { activeTab, lostReasonFilter, generalIntake, candidateIntake, studyFilters, admissionFilter, counsellorFilter, missingFilter, situationFilter, query };
    navigate(admissionOnly ? '/admission' : '/prospects', { replace: true, state: { studentsView } });
    return studentsView;
  };
  const openFolder = (prospect, folder) => {
    const studentsView = rememberView();
    navigate(studentFolderUrl(prospect.id, { folder, from: admissionOnly ? 'admission' : 'students' }), { state: { studentsView } });
  };
  const openProposal = (prospect) => {
    rememberView();
    navigate(`/operations/proposal-italy?prospect=${encodeURIComponent(prospect.id)}`, { state: { from: 'Students' } });
  };
  const [editing, setEditing] = useState(null);
  const [bourseEditing, setBourseEditing] = useState(null);
  const [toast, setToast] = useState('');

  // Année scolaire options: one per year, saved as an EXISTING Airtable option
  // (Airtable has "26 - 27 " and "2026/2027" style duplicates).
  const intakeOptionByYear = useMemo(() => {
    const byYear = new Map();
    (schema?.intake?.order || []).forEach((raw) => {
      const year = normalizeIntake(raw);
      if (!year) return;
      const current = byYear.get(year);
      if (!current || (raw.includes('/') && !current.includes('/'))) byYear.set(year, raw);
    });
    return byYear;
  }, [schema]);
  const intakeYears = useMemo(() => [...intakeOptionByYear.keys()].sort(), [intakeOptionByYear]);

  // Inline edits from the table: shown at once, rolled back if Airtable refuses.
  const saveInline = async (p, localPatch, input, previous, errorMsg) => {
    patchLocal(p.id, localPatch);
    try {
      await update(p.id, input);
    } catch (err) {
      patchLocal(p.id, previous);
      showToast(err.message || errorMsg);
    }
  };

  const handleIntakeChange = (p, years) => {
    const raw = years.map((y) => intakeOptionByYear.get(y) || y);
    saveInline(
      p,
      { intakes: years, intakeRaw: raw },
      { intendedIntake: raw },
      { intakes: p.intakes, intakeRaw: p.intakeRaw },
      "Impossible d'enregistrer l'année scolaire"
    );
  };

  const handleDateChange = (p, field, value) => {
    saveInline(p, { [field]: value }, { [field]: value || null }, { [field]: p[field] }, "Impossible d'enregistrer la date");
  };

  // Optimistic: show the new level at once, roll back if Airtable refuses.
  const handleInterestChange = async (p, value) => {
    const previous = p.interestLevel || '';
    patchLocal(p.id, { interestLevel: value });
    try {
      await updateInterestLevel(p.id, value);
    } catch (err) {
      patchLocal(p.id, { interestLevel: previous });
      showToast(err.message || "Impossible d'enregistrer le niveau d'intérêt");
    }
  };

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 4500);
  };

  // Deep-link from Booking (and elsewhere): /prospects?open=<recordId>
  useEffect(() => {
    const openId = searchParams.get('open');
    if (!openId) { refreshedOpenId.current = null; return; }

    // Wait for student data, keeping the link intact if loading fails.
    if (status !== 'ready') return;

    const match = everyone.find((p) => p.id === openId);
    if (!match && refreshedOpenId.current !== openId) {
      refreshedOpenId.current = openId;
      refresh();
      return;
    }
    if (match) setEditing(match);
    else if (status === 'ready') showToast('Prospect introuvable');

    const next = new URLSearchParams(searchParams);
    next.delete('open');
    setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, everyone, status]);

  const handleDelete = async (prospect) => {
    const ok = window.confirm(
      `Supprimer « ${prospect.fullName || prospect.prospectId} » ? Cette action est définitive.`
    );
    if (!ok) return;
    try {
      await remove(prospect.id);
      showToast('Prospect supprimé');
    } catch (err) {
      showToast(err.message || 'Suppression impossible');
    }
  };

  const loading = status === 'loading';
  const kpiLoading = loading || status === 'idle';

  const kpis = useMemo(() => {
    let admis = 0;
    for (const p of prospects) {
      if (p.situations.includes(ADMITTED_SITUATION)) admis += 1;
    }
    return { total: prospects.length, admis };
  }, [prospects]);

  // Situation choices + colors come from the Airtable schema (fully dynamic).
  // Fall back to a static list if the schema couldn't be loaded.
  const situationOrder = useMemo(
    () =>
      schema?.situation?.order?.length
        ? schema.situation.order
        : SITUATION_CHOICES,
    [schema]
  );
  const situationColors = schema?.situation?.colors || {};

  const editChoices = useMemo(
    () => ({
      situation: situationOrder,
      admission: schema?.admission?.order || [],
      scholarship: schema?.scholarship?.order || [],
      visa: schema?.visa?.order || [],
      universitaly: schema?.universitaly?.order || [],
      scholarshipType: schema?.scholarshipType?.order || [],
      scholarshipPayment: schema?.scholarshipPayment?.order || [],
      regionAuthority: schema?.regionAuthority?.order || [],
      intake: schema?.intake?.order || [],
    }),
    [situationOrder, schema]
  );

  const situationCounts = useMemo(() => {
    const counts = {};
    let unknown = 0;
    for (const p of prospects) {
      if (p.situations.length === 0) unknown += 1;
      for (const s of p.situations) {
        if (s === FIRST_SITUATION_TAB && !isLeadOnly(p)) continue;
        counts[s] = (counts[s] || 0) + 1;
      }
    }
    counts[UNKNOWN] = unknown;
    return counts;
  }, [prospects]);

  // Tabs: Lead first, then schema order, any extra situations present in data,
  // Unknown, and Lost always last.
  const situationTabs = useMemo(() => {
    const ordered = [
      ...situationOrder.filter((s) => s === FIRST_SITUATION_TAB && situationCounts[s] > 0),
      ...situationOrder.filter((s) => s !== FIRST_SITUATION_TAB && s !== LAST_SITUATION_TAB),
    ];
    const extras = Object.keys(situationCounts).filter(
      (c) =>
        c !== UNKNOWN &&
        c !== LAST_SITUATION_TAB &&
        !situationOrder.includes(c) &&
        situationCounts[c] > 0
    );
    const tabs = [...ordered, ...extras].map((name) => ({
      id: name,
      label: name === FIRST_SITUATION_TAB ? 'Leads hors CRM' : name,
      count: situationCounts[name] || 0,
      color: chipStyle(situationColors[name]),
    }));
    const candidateIndex = tabs.findIndex(tab => tab.id === ADMISSION_TAB);
    const followup = { id: CANDIDATURE_TWO_TAB, label: CANDIDATURE_TWO_TAB, count: situationCounts[ADMISSION_TAB] || 0 };
    tabs.splice(candidateIndex < 0 ? tabs.length : candidateIndex + 1, 0, followup);
    if (situationCounts[UNKNOWN] > 0) {
      tabs.push({
        id: UNKNOWN,
        label: 'Unknown',
        count: situationCounts[UNKNOWN],
        color: { bg: '#F1EFE8', text: '#5F5E5A' },
      });
    }
    if (situationOrder.includes(LAST_SITUATION_TAB) || situationCounts[LAST_SITUATION_TAB] > 0) {
      tabs.push({
        id: LAST_SITUATION_TAB,
        label: LAST_SITUATION_TAB,
        count: situationCounts[LAST_SITUATION_TAB] || 0,
        color: chipStyle(situationColors[LAST_SITUATION_TAB]),
      });
    }
    return tabs;
  }, [situationOrder, situationCounts, situationColors]);

  // School years present in the current tab (+ how many have none), newest first.
  const intakeOptions = useMemo(() => {
    const counts = {};
    let none = 0;
    for (const p of prospects) {
      if (!inTab(p, activeTab)) continue;
      const intakes = p.intakes || [];
      if (!intakes.length) none += 1;
      intakes.forEach((y) => {
        counts[y] = (counts[y] || 0) + 1;
      });
    }
    const years = Object.keys(counts)
      .sort((a, b) => b.localeCompare(a))
      .map((y) => ({ id: y, label: y, count: counts[y] }));
    if (none) years.push({ id: NO_INTAKE, label: 'Non renseigné', count: none });
    return years;
  }, [prospects, activeTab]);

  useEffect(() => {
    if (activeTab !== ADMISSION_TAB || preparationFor || status !== 'ready') return;
    const controller = new AbortController();
    fetch('/api/preparation-list?year=all', { signal: controller.signal, cache: 'no-store' })
      .then(async response => {
        if (!response.ok) throw new Error('Preparation unavailable');
        const result = await response.json();
        if (!controller.signal.aborted) {
          setPreparationSummary({ students: new Map(result.students.map(student => [student.id, student])), error: false, loaded: true });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setPreparationSummary({ students: new Map(), error: true, loaded: true });
      });
    return () => controller.abort();
  }, [activeTab, lastUpdated, preparationFor, status]);

  useEffect(() => {
    if (activeTab !== ADMISSION_TAB || admissionOnly || status !== 'ready') return;
    const controller = new AbortController();
    fetch('/api/courses?favoriteCounts=1', { signal: controller.signal, cache: 'no-store' })
      .then(async response => {
        if (!response.ok) throw new Error('Favorite counts unavailable');
        const { counts } = await response.json();
        if (!controller.signal.aborted) {
          setFavoriteCounts(counts);
          setFavoriteCountsError(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setFavoriteCounts(null);
          setFavoriteCountsError(true);
        }
      });
    return () => controller.abort();
  }, [activeTab, admissionOnly, lastUpdated, status]);

  // Use the same admission statuses for the Candidate table and its filter.
  const admissionOptions = useMemo(() => {
    if (activeTab !== ADMISSION_TAB) return [];
    const counts = {};
    let none = 0;
    for (const p of prospects) {
      if (!inTab(p, activeTab)) continue;
      if (intakeFilter !== 'all') {
        const intakes = p.intakes || [];
        if (intakeFilter === NO_INTAKE ? intakes.length : !intakes.includes(intakeFilter)) continue;
      }
      const statuses = candidateAdmission(p.admissionStatus);
      if (!statuses.length) none += 1;
      statuses.forEach((a) => {
        counts[a] = (counts[a] || 0) + 1;
      });
    }
    const names = Object.keys(candidateAdmissionColors).filter(status => counts[status]);
    const opts = names.map((a) => ({ id: a, label: a, count: counts[a] }));
    if (none) opts.push({ id: NO_ADMISSION, label: 'Aucun statut', count: none });
    return opts;
  }, [prospects, activeTab, intakeFilter]);

  // The Admission filter is only visible on Candidate — clear it when leaving
  // so it never filters another tab silently.
  useEffect(() => {
    if (activeTab !== ADMISSION_TAB) setAdmissionFilter('all');
    if (activeTab !== LAST_SITUATION_TAB) setLostReasonFilter('');
    if (activeTab !== 'all') setSituationFilter([]);
  }, [activeTab]);

  // Keep active tab valid if situations change after a refresh.
  useEffect(() => {
    if (admissionOnly || activeTab === 'all') return;
    if (!situationTabs.some((t) => t.id === activeTab)) setActiveTab('all');
  }, [admissionOnly, activeTab, situationTabs]);

  // Admission page: candidates of the chosen year and study project, counted by the filters.
  const admissionScope = useMemo(() => admissionOnly ? prospects.filter((p) => {
    const intakes = p.intakes || [];
    return inTab(p, ADMISSION_TAB)
      && (intakeFilter === 'all' || (intakeFilter === NO_INTAKE ? !intakes.length : intakes.includes(intakeFilter)))
      && Object.entries(studyFilters).every(([key, value]) => !value || p[key]?.includes(value));
  }) : [], [admissionOnly, prospects, intakeFilter, studyFilters]);
  const admissionCounts = useMemo(() => admissionStatusCounts(admissionScope.filter((p) => matchesCounsellor(p, counsellorFilter)
    && matchesMissingSteps(preparationSummary.students.get(p.id)?.preparationMissing, missingFilter))), [admissionScope, counsellorFilter, preparationSummary.students, missingFilter]);
  // Each step with the number of students who still have to do it, among those of the other filters.
  const stepOptions = useMemo(() => {
    const scope = admissionScope.filter((p) => matchesCounsellor(p, counsellorFilter) && matchesAdmissionStatus(p.admissionStatus, admissionFilter));
    return preparationStages.map(({ key, label }) => ({ id: key, label,
      count: scope.filter((p) => preparationSummary.students.get(p.id)?.preparationMissing?.includes(key)).length }));
  }, [admissionScope, counsellorFilter, admissionFilter, preparationSummary.students]);
  const counsellors = useMemo(() => {
    const options = counsellorOptions(admissionScope);
    if (counsellorFilter === 'all' || options.some((o) => o.id === counsellorFilter)) return options;
    // Keep the chosen counsellor listed even without a file in this year.
    const known = counsellorOptions(prospects).find((o) => o.id === counsellorFilter);
    return [...options, { id: counsellorFilter, label: known?.label || 'Conseiller', count: 0 }];
  }, [admissionScope, prospects, counsellorFilter]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    // Phone search ignores spaces and separators: "22 333 444" finds "+216 22333444".
    const stripPhone = (value) => String(value || '').replace(/[\s().+-]/g, '');
    const qPhone = /\d/.test(q) ? stripPhone(q) : '';
    return sortByDateAdded(prospects.filter((p) => {
      if (!inTab(p, activeTab)) return false;
      if (isCandidateView && Object.entries(studyFilters).some(([key, value]) => value && !p[key]?.includes(value))) return false;
      if (isLostTab && lostReasonFilter && (p.lostReason || '__missing__') !== lostReasonFilter) return false;
      if (activeTab === 'all' && situationFilter.length) {
        if (!situationFilter.some((s) => inTab(p, s))) return false;
      }
      if (intakeFilter !== 'all') {
        const intakes = p.intakes || [];
        const matchesIntake =
          intakeFilter === NO_INTAKE ? intakes.length === 0 : intakes.includes(intakeFilter);
        if (!matchesIntake) return false;
      }
      if (activeTab === ADMISSION_TAB && admissionFilter !== 'all') {
        if (!matchesAdmissionStatus(p.admissionStatus, admissionFilter)) return false;
      }
      if (admissionOnly && !matchesCounsellor(p, counsellorFilter)) return false;
      if (admissionOnly && !matchesMissingSteps(preparationSummary.students.get(p.id)?.preparationMissing, missingFilter)) return false;
      if (!q) return true;
      return (
        p.fullName.toLowerCase().includes(q) ||
        p.prospectId.toLowerCase().includes(q) ||
        (qPhone.length >= 3 && [p.phone, p.whatsappNumber].some((phone) => stripPhone(phone).includes(qPhone)))
      );
    }));
  }, [prospects, activeTab, isLostTab, lostReasonFilter, situationFilter, intakeFilter, admissionFilter, query, isCandidateView, studyFilters, admissionOnly, counsellorFilter, preparationSummary.students, missingFilter]);

  const candidateRows = useMemo(() => activeTab === ADMISSION_TAB
    ? filtered.map(prospect => {
        const summary = preparationSummary.students.get(prospect.id);
        return {
          ...prospect,
          admissionFolder: summary?.admissionFolder,
          preparationPercent: summary?.preparationPercent,
          preparationDone: summary?.preparationDone,
          preparationTotal: summary?.preparationTotal,
          favoriteCount: favoriteCounts ? favoriteCounts[prospect.id] ?? 0 : null,
        };
      })
    : filtered, [activeTab, filtered, preparationSummary.students, favoriteCounts]);

  const lostReasons = useMemo(() => [...new Set([
    ...LOST_REASONS,
    ...prospects.filter((p) => inTab(p, LAST_SITUATION_TAB) && p.lostReason).map((p) => p.lostReason),
  ])], [prospects]);

  // Payé / Restant follow the current filters + search, not the whole dataset.
  const moneyKpis = useMemo(() => {
    let eurPaid = 0;
    let tndPaid = 0;
    let eurDue = 0;
    let tndDue = 0;
    for (const p of filtered) {
      eurPaid += p.pay.eurPaid;
      tndPaid += p.pay.tndPaid;
      eurDue += p.pay.eurDue;
      tndDue += p.pay.tndDue;
    }
    return { eurPaid, tndPaid, eurDue, tndDue };
  }, [filtered]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-5 sm:px-6 sm:py-6">
      <div>
        {admissionOnly ? (
          <AdmissionStatusTabs counts={admissionCounts} value={admissionFilter} onChange={setAdmissionFilter} loading={kpiLoading} />
        ) : (
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
          <KPICard label="Total Clients" value={kpis.total} loading={kpiLoading} />
          <KPICard label="Admis" value={kpis.admis} loading={kpiLoading} />
          <MoneyKPICard
            label="Payé"
            eur={moneyKpis.eurPaid}
            tnd={moneyKpis.tndPaid}
            loading={kpiLoading}
          />
          <MoneyKPICard
            label="Restant"
            eur={moneyKpis.eurDue}
            tnd={moneyKpis.tndDue}
            loading={kpiLoading}
          />
        </div>
        )}

        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          {!admissionOnly && (
          <div className="max-w-full overflow-x-auto scroll-thin">
            <div className="inline-flex min-w-min gap-1 rounded-xl border border-border bg-surface p-1">
              <button
                type="button"
                onClick={() => setActiveTab('all')}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
                  activeTab === 'all'
                    ? 'bg-brand text-white shadow-sm'
                    : 'text-text-muted hover:text-text-strong'
                }`}
              >
                Tous
                <span
                  className={`rounded-full px-1.5 text-xs tabular-nums ${
                    activeTab === 'all' ? 'bg-black/15' : 'bg-canvas text-text-muted'
                  }`}
                >
                  {prospects.length}
                </span>
              </button>
              {situationTabs.map((tab) => {
                const active = activeTab === tab.id;
                const style =
                  active && tab.color
                    ? { backgroundColor: tab.color.bg, color: tab.color.text }
                    : undefined;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    style={style}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
                      active
                        ? 'shadow-sm'
                        : 'text-text-muted hover:text-text-strong'
                    }`}
                  >
                    {tab.label}
                    <span
                      className={`rounded-full px-1.5 text-xs tabular-nums ${
                        active ? 'bg-black/10' : 'bg-canvas text-text-muted'
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          )}

          <div className="relative w-full max-w-sm shrink-0">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted">
              <SearchIcon size={15} />
            </span>
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Rechercher par nom, ID prospect ou téléphone…"
              className="w-full rounded-xl border border-border bg-surface py-2.5 pl-9 pr-3 text-sm text-text-strong outline-none transition placeholder:text-text-muted focus:border-border-strong"
            />
          </div>
        </div>

        {!admissionOnly && inCrm.length > 0 && (
          <p className="mt-2 text-sm text-text-muted">
            Les leads sont suivis dans le <Link to="/operations/crm" className="font-medium text-brand underline">CRM</Link> ({inCrm.length}). Ils arrivent ici dès la première facture.
          </p>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {activeTab === 'all' && (
            <SituationFilter options={situationTabs.filter(tab => tab.id !== CANDIDATURE_TWO_TAB)} value={situationFilter} onChange={setSituationFilter} />
          )}
          <label
            className={`inline-flex items-center gap-2 rounded-xl border bg-surface py-1 pl-3 pr-1 text-sm transition ${
              intakeFilter === 'all' ? 'border-border' : 'border-brand'
            }`}
          >
            <span className="whitespace-nowrap text-text-muted">Année scolaire</span>
            <select
              value={intakeFilter}
              onChange={(e) => setIntakeFilter(e.target.value)}
              className="cursor-pointer rounded-lg bg-transparent py-1.5 pr-1 text-sm font-medium text-text-strong outline-none"
            >
              <option value="all">Toutes</option>
              {/* Keep the chosen year listed even if the current tab has none. */}
              {intakeFilter !== 'all' && !intakeOptions.some((o) => o.id === intakeFilter) && (
                <option value={intakeFilter}>
                  {intakeFilter === NO_INTAKE ? 'Non renseigné' : intakeFilter} (0)
                </option>
              )}
              {intakeOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label} ({opt.count})
                </option>
              ))}
            </select>
          </label>
          {admissionOnly && !commercial && (
            <label
              className={`inline-flex items-center gap-2 rounded-xl border bg-surface py-1 pl-3 pr-1 text-sm transition ${
                counsellorFilter === 'all' ? 'border-border' : 'border-brand'
              }`}
            >
              <span className="whitespace-nowrap text-text-muted">Conseiller</span>
              <select
                value={counsellorFilter}
                onChange={(e) => setCounsellorFilter(e.target.value)}
                className="cursor-pointer rounded-lg bg-transparent py-1.5 pr-1 text-sm font-medium text-text-strong outline-none"
              >
                <option value="all">Tous</option>
                {counsellors.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label} ({opt.count})
                  </option>
                ))}
              </select>
            </label>
          )}
          {admissionOnly && (
            <SituationFilter title="Étape non faite" hint="Candidats à qui il manque au moins une des étapes cochées." width="w-80"
              options={stepOptions} value={missingFilter} onChange={setMissingFilter} />
          )}
          {activeTab === ADMISSION_TAB && !admissionOnly && (
            <label
              className={`inline-flex items-center gap-2 rounded-xl border bg-surface py-1 pl-3 pr-1 text-sm transition ${
                admissionFilter === 'all' ? 'border-border' : 'border-brand'
              }`}
            >
              <span className="whitespace-nowrap text-text-muted">Admission</span>
              <select
                value={admissionFilter}
                onChange={(e) => setAdmissionFilter(e.target.value)}
                className="cursor-pointer rounded-lg bg-transparent py-1.5 pr-1 text-sm font-medium text-text-strong outline-none"
              >
                <option value="all">Tous</option>
                {admissionFilter !== 'all' && !admissionOptions.some((o) => o.id === admissionFilter) && (
                  <option value={admissionFilter}>
                    {admissionFilter === NO_ADMISSION ? 'Aucun statut' : admissionFilter} (0)
                  </option>
                )}
                {admissionOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label} ({opt.count})
                  </option>
                ))}
              </select>
            </label>
          )}
          {isLostTab && (
            <label className="inline-flex items-center gap-2 rounded-xl border border-border bg-surface px-3 py-1 text-sm">
              <span className="whitespace-nowrap text-text-muted">Motif Lost</span>
              <select
                value={lostReasonFilter}
                onChange={(e) => setLostReasonFilter(e.target.value)}
                className="rounded-lg bg-transparent py-1.5 text-sm font-medium text-text-strong"
              >
                <option value="">Tous les motifs</option>
                <option value="__missing__">Sans motif</option>
                {lostReasons.map((reason) => <option key={reason} value={reason}>{reason}</option>)}
              </select>
            </label>
          )}
          {isCandidateView && STUDY_PROJECT_FILTERS.map(({ key, label, choices }) => (
            <select key={key} aria-label={label} value={studyFilters[key] || ''}
              className="max-w-56 rounded-lg border border-border bg-surface px-2 py-1.5 text-sm"
              onChange={event => setStudyFilters(previous => ({ ...previous, [key]: event.target.value }))}>
              <option value="">{label}</option>
              {choices.map(choice => <option key={choice}>{choice}</option>)}
            </select>
          ))}
          {(intakeFilter !== 'all' || admissionFilter !== 'all' || counsellorFilter !== 'all' || missingFilter.length > 0 || lostReasonFilter || situationFilter.length > 0 || (isCandidateView && Object.values(studyFilters).some(Boolean))) && (
            <button
              type="button"
              onClick={() => {
                setIntakeFilter('all');
                setStudyFilters({});
                setAdmissionFilter('all');
                setCounsellorFilter('all');
                setMissingFilter([]);
                setLostReasonFilter('');
                setSituationFilter([]);
              }}
              className="text-xs font-medium text-text-muted underline-offset-2 transition hover:text-text-strong hover:underline"
            >
              Effacer
            </button>
          )}
        </div>

        {status === 'error' && (
          <ErrorState message={error} onRetry={refresh} />
        )}

        <div className="mt-4 overflow-hidden rounded-2xl border border-border bg-surface">
          <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
            <span className="text-sm text-text-muted">
              {status === 'idle'
                ? 'Aucune donnée chargée'
                : loading
                  ? 'Chargement…'
                  : `${filtered.length} ${admissionOnly ? 'candidat' : 'client'}${filtered.length > 1 ? 's' : ''}`}
            </span>
          </div>
          {activityWarnings.length > 0 && <p role="alert" className="mb-3 text-xs text-amber-800">{activityWarnings.join(" ")}</p>}
          {activeTab === ADMISSION_TAB && preparationSummary.error && (
            <p role="alert" className="p-3 text-sm text-red-700">Preparation progress and folder status are temporarily unavailable.</p>
          )}
          {activeTab === ADMISSION_TAB && favoriteCountsError && (
            <p role="alert" className="p-3 text-sm text-red-700">Favorite course counts are temporarily unavailable.</p>
          )}
          {status === 'idle' ? (
            <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
              <RefreshIcon size={26} className="text-text-muted" />
              <p className="text-sm font-medium text-text-muted">
                Aucune donnée chargée. Cliquez pour charger les clients depuis
                Airtable.
              </p>
              <button
                onClick={refresh}
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white transition hover:opacity-90"
              >
                <RefreshIcon size={14} />
                Charger les données
              </button>
            </div>
          ) : (
            <ProspectsTable
              rows={candidateRows}
              emptyText={commercial && !prospects.some((p) => inTab(p, ADMISSION_TAB)) ? 'Aucun candidat ne vous est assigné pour l’instant. Un admin peut vous en assigner un.' : undefined}
              loading={loading || (missingFilter.length > 0 && !preparationSummary.loaded)}
              showSituation={activeTab === 'all'}
              showLostDetails={isLostTab}
              proposalMode={isProposalTab}
              showSource={isLeadTab}
              crmSources={crmSources}
              colors={{
                situation: schema?.situation?.colors,
                scholarship: schema?.scholarship?.colors,
                visa: schema?.visa?.colors,
                admission: schema?.admission?.colors,
                universitaly: schema?.universitaly?.colors,
              }}
              actions={{
                onAssign: admissionOnly && !commercial ? setAssignFor : undefined,
                onFiche: setFicheFor,
                onEdit: setEditing,
                onContact: admissionOnly ? undefined : setContactFor,
                onHistory: admissionOnly ? setContactFor : undefined,
                onWhatsApp: setWhatsappFor,
                onProposal: openProposal,
                onDossier: (prospect) => openFolder(prospect),
                onAdmissionFolder: (prospect) => openFolder(prospect, 'Academic'),
                onFavorites: setFavoritesFor,
                onApplications: setApplicationsFor,
                onCandidature: setCandidatureFor,
                onPreparation: setPreparationFor,
                onBourse: setBourseEditing,
                onDelete: commercial ? undefined : handleDelete,
              }}
              onStudyProject={(prospect, input) => update(prospect.id, input)}
              onInterest={handleInterestChange}
              candidateView={admissionOnly ? 'admission' : activeTab === ADMISSION_TAB ? 'overview' : activeTab === CANDIDATURE_TWO_TAB ? 'followup' : undefined}
              onIntakeChange={handleIntakeChange}
              onDateChange={handleDateChange}
              intakeYears={intakeYears}
            />
          )}
        </div>
      </div>

      {preparationFor && (
        <PreparationModal prospect={preparationFor} onClose={() => setPreparationFor(null)} />
      )}
      {applicationsFor && (
        <ApplicationsModal key={applicationsFor.id} prospect={applicationsFor} onClose={() => setApplicationsFor(null)}
          onCount={(nbrApplications) => patchLocal(applicationsFor.id, { nbrApplications })} />
      )}
      {favoritesFor && (
        <FavoriteCoursesModal key={favoritesFor.id} prospect={favoritesFor} onClose={() => setFavoritesFor(null)} />
      )}
      {candidatureFor && (
        <PreCandidaturesModal key={candidatureFor.id} prospect={candidatureFor} onClose={() => setCandidatureFor(null)} />
      )}

      {assignFor && (
        <AssignCounsellorModal
          prospect={assignFor}
          onClose={() => setAssignFor(null)}
          onSubmit={async (counsellorId) => {
            const saved = await update(assignFor.id, { counsellorId });
            showToast(saved.counsellor ? `Dossier assigné à ${saved.counsellor}` : 'Dossier sans conseiller');
          }}
        />
      )}

      {whatsappFor && (
        <WhatsAppModal
          prospect={whatsappFor}
          onClose={() => setWhatsappFor(null)}
          onSaved={(id, patch) => {
            patchLocal(id, patch);
            showToast('Numéro WhatsApp enregistré');
          }}
        />
      )}

      {contactFor && (
        <ContactLogModal
          title={admissionOnly ? 'Historique des échanges' : undefined}
          prospect={everyone.find(p => p.id === contactFor.id) || contactFor}
          onClose={() => setContactFor(null)}
          onSaved={(id, saved) => {
            patchLocal(id, saved);
            showToast('Contact ajouté à l’historique');
          }}
        />
      )}

      {ficheFor && (
        <ClientFicheModal
          prospect={ficheFor}
          onClose={() => setFicheFor(null)}
          onSaved={(fiche) =>
            patchLocal(fiche.id, {
              fullName: fiche.fullName,
              firstName: fiche.name,
              lastName: fiche.surname,
              photoUrl: fiche.photoUrl,
            })
          }
        />
      )}

      {editing && (
        <ProspectEditModal
          prospect={editing}
          choices={editChoices}
          onClose={() => setEditing(null)}
          onSubmit={async (payload) => {
            await update(editing.id, payload);
            showToast('Prospect mis à jour');
          }}
        />
      )}

      {bourseEditing && (
        <ScholarshipModal
          prospect={bourseEditing}
          choices={editChoices}
          onClose={() => setBourseEditing(null)}
          onSubmit={async (payload) => {
            await update(bourseEditing.id, payload);
            showToast('Dossier Bourse mis à jour');
          }}
        />
      )}

      <Toast message={toast} onClose={() => setToast('')} />
    </div>
  );
}
