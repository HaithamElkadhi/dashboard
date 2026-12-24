import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import './orientationItaly.css';
import ProspectSearchModal from '../../components/operations/proposalItaly/ProspectSearchModal.jsx';
import { emptyProposalData } from '../../lib/proposalItaly/initialData.js';
import { ACADEMIC_LEVEL_OPTIONS } from '../../lib/proposalItaly/academicProfile.js';
import { buildLanguageDescription } from '../../lib/proposalItaly/recordDescriptions.js';
import {
  SCALE_OPTIONS,
  academicLines,
  ageFromBirthday,
  emptyOrientationData,
  orientationCompletion,
  toOrientationProfile,
} from '../../lib/orientationItaly/orientationMapping.js';
import { DIP_TYPES, buildConversationPrompt, computeScore } from '../../lib/orientationItaly/orientationEngine.js';
import { LEVEL_LABELS, STATUS_LABELS, spanLabel, timelineItems } from '../../lib/orientationItaly/orientationView.js';
import {
  fetchClientFicheChoices,
  fetchOrientationFromProspect,
  fetchOrientationRequests,
  markOrientationPromptDate,
  saveOrientationToAirtable,
  uploadOrientationReport,
} from '../../lib/airtable.js';

const DIP_LABEL = { 'Engineering Degree': 'Engineering' };
const STATUS_OPTIONS = [['Student', 'Studying'], ['Employed', 'Employed'], ['Freelancer', 'Freelance'], ['Unemployed', 'Looking for work']];
const INTAKES = ['2026/2027', '2027/2028', 'Flexible'];
const CITY_TYPES = [
  ['large_international', 'Large international city (Milan, Rome, Turin)'],
  ['student_city', 'Student city (Bologna, Padua, Pisa)'],
  ['affordable_south', 'Affordable southern region (Naples, Palermo, Bari)'],
  ['no_preference', 'No preference'],
];
const FIELD_OPTIONS = ['Engineering', 'Computer engineering', 'Mechanical engineering', 'Civil engineering', 'Electrical / electronic engineering', 'Management engineering', 'Computer science', 'Data science & artificial intelligence', 'Mathematics', 'Physics', 'Chemistry', 'Biology & biotechnology', 'Environmental sciences', 'Agriculture & food science', 'Medicine', 'Dentistry', 'Pharmacy', 'Nursing & health professions', 'Veterinary medicine', 'Psychology', 'Economics', 'Business & management', 'Finance & accounting', 'Marketing', 'International relations & political science', 'Law', 'Communication & media', 'Languages & literature', 'Education', 'Tourism & hospitality', 'Architecture', 'Design', 'Fashion', 'Arts, music & performing arts', 'Sports science'];
const LP_LANGS = ['English', 'French', 'Italian', 'Spanish', 'German', 'Arabic', 'Other'];
const LP_LEVELS = ['Aucun', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'Native'];
const LP_CERTS = ['IELTS', 'TOEFL', 'TOEIC', 'Cambridge', 'Duolingo', 'DELF', 'DALF', 'None'];
const THIS_YEAR = new Date().getFullYear();
const YEARS = Array.from({ length: THIS_YEAR + 5 - 1985 + 1 }, (_, i) => String(THIS_YEAR + 5 - i));
const ALERT_TAG = { high: 'High', medium: 'Medium', low: 'Note' };
// missingForPrompt label -> field to outline in orange
const NEED_OF = {
  'Full name': 'name', 'Birthday or declared age': 'age', Nationality: 'nat', 'Current status': 'status',
  'Academic level': 'acLevel', 'Degree level': 'level', 'Primary field': 'primField', 'Language profile': 'langs',
};

const emptyPage = () => ({ ...emptyProposalData(), orientation: emptyOrientationData(), orientationReports: [] });
const emptyDiploma = (diploma) => ({ diploma, name: '', institute: '', start: '', graduation: '', score: '', maxScore: '20', desc: '' });
const dipOrder = (d) => { const k = DIP_TYPES.indexOf(d.diploma); return k < 0 ? 99 : k; };
const tlangOf = (pl = []) => (pl.includes('EN') && pl.includes('IT') ? 'any' : pl.includes('EN') ? 'en' : pl.includes('IT') ? 'it' : '');
const TLANG_TO_PROGRAM = { en: ['EN'], it: ['IT'], any: ['EN', 'IT'], '': [] };

async function copyText(text, textarea) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    if (!textarea) return false;
    textarea.focus();
    textarea.select();
    try { return document.execCommand('copy'); } catch { return false; }
  }
}

export default function OrientationItalyPage() {
  const [data, setData] = useState(emptyPage);
  const [saving, setSaving] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(null);
  const [showNeeds, setShowNeeds] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [promptOpen, setPromptOpen] = useState(false);
  const [promptStatus, setPromptStatus] = useState('');
  const [uploading, setUploading] = useState(false);
  const [countries, setCountries] = useState(null);
  const [resVisible, setResVisible] = useState(false);
  const [requests, setRequests] = useState(null);
  const [requestsError, setRequestsError] = useState('');
  const [requestsOpen, setRequestsOpen] = useState(false);
  const promptRef = useRef(null);
  const fileRef = useRef(null);
  const formRef = useRef(null);
  const resRef = useRef(null);

  const sp = data.studentProfile, pr = data.studyPreferences, o = data.orientation;
  const setTop = (u) => setData((p) => ({ ...p, ...u }));
  const setSp = (u) => setData((p) => ({ ...p, studentProfile: { ...p.studentProfile, ...u } }));
  const setPr = (u) => setData((p) => ({ ...p, studyPreferences: { ...p.studyPreferences, ...u } }));
  const setO = (u) => setData((p) => ({ ...p, orientation: { ...p.orientation, ...u } }));

  const { missing, pct } = useMemo(() => orientationCompletion(data), [data]);
  const profile = useMemo(() => toOrientationProfile(data), [data]);
  const r = useMemo(() => computeScore(profile), [profile]);
  const tl = useMemo(() => timelineItems(r.normalized), [r]);
  const need = (key) => showNeeds && missing.some((m) => NEED_OF[m] === key);
  const fc = (key, extra = '') => `f ${extra} ${need(key) ? 'need' : ''}`;

  const computedAge = ageFromBirthday(o.birthday);

  useEffect(() => {
    let alive = true;
    fetchClientFicheChoices().then((c) => alive && c.countryOfResidence.length && setCountries(c.countryOfResidence)).catch(() => {});
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!resRef.current) return undefined;
    const io = new IntersectionObserver((es) => es.forEach((en) => setResVisible(en.isIntersecting)), { threshold: 0.15 });
    io.observe(resRef.current);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!promptOpen) return undefined;
    const onKey = (e) => e.key === 'Escape' && setPromptOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [promptOpen]);

  // ── received requests (orientation answers, no report yet) ──
  const loadRequests = () => {
    setRequestsError('');
    return fetchOrientationRequests()
      .then(setRequests)
      .catch((err) => setRequestsError(err.message || 'Failed to load the requests.'));
  };
  useEffect(() => { loadRequests(); }, []);

  // ── Airtable ──
  const handleSave = async () => {
    if (!data.studentName?.trim() || (!data.prospectRecordId && !data.email?.trim())) {
      window.alert(data.prospectRecordId ? 'Please fill in the full name first.' : 'Please fill in the full name and email first.');
      return;
    }
    setSaving(true);
    try {
      const res = await saveOrientationToAirtable(data);
      setTop({ prospectRecordId: res.prospectRecordId });
      loadRequests();
      window.alert(res.created ? 'Prospect created in Airtable and orientation saved.' : 'Prospect updated in Airtable and orientation saved.');
    } catch (err) {
      window.alert(err.message || 'Failed to save to Airtable.');
    } finally {
      setSaving(false);
    }
  };

  const handleSelect = async (prospect) => {
    setSearchOpen(false);
    setLoading(true);
    try {
      const next = await fetchOrientationFromProspect(prospect.id);
      setData(next);
      setPrompt('');
      setShowNeeds(true);
      setLoaded(next.studentName || prospect.fullName);
    } catch (err) {
      window.alert(err.message || 'Failed to load the prospect from Airtable.');
    } finally {
      setLoading(false);
    }
  };

  const [searchParams] = useSearchParams();
  const prospectParam = searchParams.get('prospect');
  const autoLoaded = useRef(false);
  useEffect(() => {
    if (!prospectParam || autoLoaded.current) return;
    autoLoaded.current = true;
    handleSelect({ id: prospectParam, fullName: '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prospectParam]);

  // ── prompt ──
  const showPrompt = () => {
    if (missing.length) {
      setShowNeeds(true);
      formRef.current?.querySelector('#oiAnalyse')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    setPrompt(buildConversationPrompt(profile));
    setPromptStatus('');
    setPromptOpen(true);
    if (data.prospectRecordId) {
      markOrientationPromptDate(data.prospectRecordId).catch((err) => console.warn('Could not save the prompt date:', err));
    }
  };
  const handleCopy = async () => {
    const ok = await copyText(prompt, promptRef.current);
    setPromptStatus(ok ? 'Copied. Paste it into Claude.' : 'Copy failed: the prompt is selected, copy it manually.');
  };

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      const reports = await uploadOrientationReport(data.prospectRecordId, file);
      setTop({ orientationReports: reports });
      loadRequests();
    } catch (err) {
      window.alert(err.message || 'Failed to upload the report.');
    } finally {
      setUploading(false);
    }
  };

  // ── lists ──
  const toggleDip = (type) => {
    const next = o.diplomas.some((d) => d.diploma === type)
      ? o.diplomas.filter((d) => d.diploma !== type)
      : [...o.diplomas, emptyDiploma(type)].sort((a, b) => dipOrder(a) - dipOrder(b));
    setData((p) => ({
      ...p,
      orientation: { ...p.orientation, diplomas: next },
      studentProfile: { ...p.studentProfile, obtainedDiploma: [...new Set(next.map((d) => d.diploma))] },
    }));
  };
  const setDip = (i, k, v) => setO({ diplomas: o.diplomas.map((d, j) => (j === i ? { ...d, [k]: v } : d)) });
  const setExp = (i, k, v) => setO({ experiences: o.experiences.map((x, j) => (j === i ? { ...x, [k]: v } : x)) });

  const toggleLang = (lang) => {
    const sel = sp.languages || [];
    const nextSel = (sel.includes(lang) ? sel.filter((l) => l !== lang) : [...sel, lang]).sort((a, b) => LP_LANGS.indexOf(a) - LP_LANGS.indexOf(b));
    const map = new Map((sp.languageRecords || []).map((x) => [x.language, x]));
    const recs = nextSel.map((l) => map.get(l) || { language: l, level: '', certificate: '' });
    setSp({ languages: nextSel, languageRecords: recs, languageDescription: buildLanguageDescription(recs) });
  };
  const setLang = (i, k, v) => {
    const recs = sp.languageRecords.map((x, j) => (j === i ? { ...x, [k]: v } : x));
    setSp({ languageRecords: recs, languageDescription: buildLanguageDescription(recs) });
  };

  // ── results ──
  const d = r.normalized.d;
  const endOf = (x) => (x.ongoing ? 9999 : +x.end || 0);
  const latestGpa = r.normalized.dips.filter((x) => x.gpa !== '' && x.gpa != null && !isNaN(+x.gpa)).sort((a, b) => endOf(b) - endOf(a))[0];
  const chips = [
    d.nat, d.age && `${d.age} yrs`, LEVEL_LABELS[d.level], `Intake ${d.intake}/${+d.intake + 1 - 2000}`,
    latestGpa && `GPA ${latestGpa.gpa}/${latestGpa.scale}`,
    STATUS_LABELS[d.status],
  ].filter(Boolean);
  const arcColor = r.total >= 55 ? 'var(--azure)' : r.total >= 40 ? 'var(--warn)' : 'var(--bad)';
  const dipsByYear = [...r.normalized.dips].sort((a, b) => (a.ongoing ? 9999 : +a.end || 0) - (b.ongoing ? 9999 : +b.end || 0));
  const exps = r.normalized.exps;
  const countryOptions = countries ? [...new Set([...countries, o.countryOfResidence].filter(Boolean))] : null;

  return (
    <div className="oi">
      <header className="top">
        <div>
          <Link to="/operations" className="back">← Operations</Link>
          <h1>Orientation Italy · Student assessment</h1>
          <p>Profile, fields of study, alerts and matchability for Italian public universities</p>
        </div>
        <div className="topBtns">
          <button type="button" className="logoBtn" onClick={() => setSearchOpen(true)} disabled={loading}>
            {loading ? 'Loading…' : 'Search prospect'}
          </button>
          <button type="button" className="logoBtn solid" data-write="" onClick={handleSave} disabled={saving}>
            {saving ? 'Saving…' : 'Save to Airtable'}
          </button>
        </div>
      </header>

      <main className="wrap">
        <section className="card reqs" aria-labelledby="oiReqH">
          <div className="reqHead">
            <button type="button" className="reqToggle" aria-expanded={requestsOpen} onClick={() => setRequestsOpen((v) => !v)}>
              <h2 id="oiReqH">Received requests</h2>
              <span className="bdg">{requests ? requests.length : '…'}</span>
            </button>
            <button type="button" className="reqRefresh" onClick={() => { setRequests(null); loadRequests(); }}>Refresh</button>
          </div>
          {requestsOpen && (
            <>
              <p className="sub">Students with orientation answers (public form or this page) and no report uploaded yet. Newest first.</p>
              {requestsError && <p className="status">{requestsError}</p>}
              {!requestsError && !requests && <p className="status">Loading…</p>}
              {requests?.length === 0 && <p className="status">No pending request.</p>}
              {requests?.length > 0 && (
                <ul className="reqList">
                  {requests.map((q) => {
                    const tone = q.pct >= 80 ? 'ok' : q.pct >= 50 ? 'warn' : 'bad';
                    return (
                      <li key={q.id} className={q.id === data.prospectRecordId ? 'on' : ''}>
                        <div className="ri">
                          <span className="rn">{q.fullName || 'No name'}</span>
                          <span className="rc">{q.contact}</span>
                          <span className="rd">
                            {q.receivedAt && new Date(q.receivedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                            {q.promptDate && <span className="bdg y">Prompt {q.promptDate}</span>}
                          </span>
                        </div>
                        <div className={`rp ${tone}`} title={q.missing.length ? `Missing: ${q.missing.join(', ')}` : 'Complete'}>
                          <div className="rbar"><i style={{ width: `${q.pct}%` }} /></div>
                          <b>{q.pct}%</b>
                        </div>
                        <div className="ra">
                          <button type="button" className="rOpen" disabled={loading} onClick={() => handleSelect(q)}>Open file</button>
                          <Link className="rProp" to={`/operations/proposal-italy?prospect=${q.id}`}>Load into Proposal</Link>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
        </section>

        <section className="card" aria-labelledby="oiFormH" ref={formRef}>
          <h2 id="oiFormH">Student file</h2>
          <div className="prog"><div className="pbar"><i style={{ width: `${pct}%` }} /></div><span>{pct}% complete</span></div>

          <form autoComplete="off" onSubmit={(e) => { e.preventDefault(); showPrompt(); }}>
            <div className="atbox">
              <div className="athead">
                <b>From Airtable</b>
                <span className="sample" style={{ margin: 0 }}>{data.prospectRecordId ? 'Linked to a prospect' : 'New student'}</span>
                <button className="btn" type="button" onClick={() => setSearchOpen(true)} disabled={loading}>
                  {loading ? 'Loading…' : 'Search a prospect'}
                </button>
              </div>
              {loaded && (
                <div className="atsel">
                  <b>{loaded}</b> · Prospect loaded from Airtable. Edit the file, then <b>Save to Airtable</b>.
                </div>
              )}
            </div>

            <div className="step"><span className="sn">1</span><div><b>Check and complete</b></div></div>

            <fieldset><legend>Identity</legend><div className="row">
              <label className={fc('name', 'full')}>Full name<input type="text" data-write="" value={data.studentName} onChange={(e) => setTop({ studentName: e.target.value })} /></label>
              <label className="f">Email<input type="email" data-write="" value={data.email} onChange={(e) => setTop({ email: e.target.value })} /></label>
              <label className="f">Phone<input type="tel" data-write="" value={data.phone} onChange={(e) => setTop({ phone: e.target.value })} /></label>
              <label className="f">Birthday<input type="date" data-write="" value={o.birthday} onChange={(e) => setO({ birthday: e.target.value })} /></label>
              <label className={fc('age')}>Age<span className="h">if no birthday</span>
                <input type="number" data-write="" min={14} max={70} disabled={Boolean(computedAge)} value={computedAge || o.declaredAge} onChange={(e) => setO({ declaredAge: e.target.value })} />
              </label>
              <label className={fc('nat')}>Nationality<input type="text" data-write="" value={data.nationality} onChange={(e) => setTop({ nationality: e.target.value })} /></label>
              <label className="f">Country of residence
                {countryOptions ? (
                  <select data-write="" value={o.countryOfResidence} onChange={(e) => setO({ countryOfResidence: e.target.value })}>
                    <option value="">— Select —</option>
                    {countryOptions.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                ) : (
                  <input type="text" data-write="" value={o.countryOfResidence} onChange={(e) => setO({ countryOfResidence: e.target.value })} />
                )}
              </label>
            </div></fieldset>

            <fieldset><legend>Current status</legend><div className="row">
              <label className={fc('status')}>What the student does now
                <select data-write="" value={sp.currentStatus} onChange={(e) => setSp({ currentStatus: e.target.value })}>
                  <option value="">— Select —</option>
                  {STATUS_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </label>
              <label className={fc('acLevel')}>Academic Level
                <select data-write="" value={sp.academicLevel} onChange={(e) => setSp({ academicLevel: e.target.value })}>
                  <option value="">— Select level —</option>
                  {ACADEMIC_LEVEL_OPTIONS.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
                </select>
              </label>
              <label className="f">Field of previous studies<input type="text" data-write="" value={sp.fieldOfPreviousStudies} onChange={(e) => setSp({ fieldOfPreviousStudies: e.target.value })} /></label>
              <label className="f">Year of graduation<input type="number" data-write="" min={1900} max={2100} value={sp.yearOfGraduation} onChange={(e) => setSp({ yearOfGraduation: e.target.value })} /></label>
              {sp.currentStatus === 'Employed' && (
                <label className="f full">Current occupation<input type="text" data-write="" value={sp.currentOccupation} onChange={(e) => setSp({ currentOccupation: e.target.value })} /></label>
              )}
            </div></fieldset>

            <fieldset><legend>Obtained Diplomas</legend>
              <div className="dchips" role="group" aria-label="Obtained Diplomas">
                {DIP_TYPES.map((t) => (
                  <button key={t} type="button" data-write="" aria-pressed={o.diplomas.some((x) => x.diploma === t)} onClick={() => toggleDip(t)}>{DIP_LABEL[t] || t}</button>
                ))}
              </div>
              {o.diplomas.length === 0 ? (
                <p className="emptyN">Select the diplomas the student has obtained or is preparing: a block to fill appears for each one.</p>
              ) : o.diplomas.map((x, i) => (
                <div className="dcard" key={`${x.diploma}-${i}`}>
                  <div className="dh">{DIP_LABEL[x.diploma] || x.diploma}
                    <button className="x" type="button" data-write="" aria-label={`Remove ${x.diploma}`} onClick={() => toggleDip(x.diploma)}>×</button>
                  </div>
                  <div className="dgrid">
                    <label className="w2">Name of the diploma<input type="text" data-write="" value={x.name} placeholder={x.diploma === 'Bac' ? 'e.g. Sciences Mathématiques' : 'e.g. Computer Science'} onChange={(e) => setDip(i, 'name', e.target.value)} /></label>
                    <label className="w2">Institute<input type="text" data-write="" value={x.institute} placeholder="School or university" onChange={(e) => setDip(i, 'institute', e.target.value)} /></label>
                    <label>Start<input type="number" data-write="" value={x.start} placeholder={x.diploma === 'Bac' ? '—' : 'Year'} onChange={(e) => setDip(i, 'start', e.target.value)} /></label>
                    <label>Graduation
                      <select data-write="" value={x.graduation || ''} onChange={(e) => setDip(i, 'graduation', e.target.value)}>
                        <option value="">Year</option>
                        <option value="ongoing">Ongoing</option>
                        {YEARS.map((y) => <option key={y} value={y}>{y}</option>)}
                      </select>
                    </label>
                    <label>Average<input type="number" data-write="" step="0.01" value={x.score} placeholder="Score" onChange={(e) => setDip(i, 'score', e.target.value)} /></label>
                    <label>Out of
                      <select data-write="" value={x.maxScore || '20'} onChange={(e) => setDip(i, 'maxScore', e.target.value)}>
                        {SCALE_OPTIONS.map((s) => <option key={s} value={s}>/ {s}</option>)}
                      </select>
                    </label>
                    <label className="w4">Transcript notes <textarea data-write="" value={x.desc} placeholder="Main subjects and marks (optional)" onChange={(e) => setDip(i, 'desc', e.target.value)} /></label>
                  </div>
                </div>
              ))}
              {o.diplomas.length > 0 && <p className="descPrev">{academicLines(o.diplomas)}</p>}
            </fieldset>

            <fieldset><legend>Professional experience</legend>
              {o.experiences.map((x, i) => (
                <div className="item" key={i}>
                  <div className="hd">Experience {i + 1}
                    <button className="x" type="button" data-write="" aria-label={`Remove experience ${i + 1}`} onClick={() => setO({ experiences: o.experiences.filter((_, j) => j !== i) })}>×</button>
                  </div>
                  <div className="row">
                    <label className="f">Role<input type="text" data-write="" value={x.role} onChange={(e) => setExp(i, 'role', e.target.value)} /></label>
                    <label className="f">Organisation<input type="text" data-write="" value={x.org} onChange={(e) => setExp(i, 'org', e.target.value)} /></label>
                    <label className="f">From (year)<input type="number" data-write="" value={x.from} onChange={(e) => setExp(i, 'from', e.target.value)} /></label>
                    <label className="f">To (year) <span className="h">empty if ongoing</span><input type="number" data-write="" value={x.to} onChange={(e) => setExp(i, 'to', e.target.value)} /></label>
                    <label className="f full">What they did<textarea data-write="" value={x.desc} onChange={(e) => setExp(i, 'desc', e.target.value)} /></label>
                  </div>
                </div>
              ))}
              <button className="add" type="button" data-write="" onClick={() => setO({ experiences: [...o.experiences, { role: '', org: '', from: '', to: '', desc: '' }] })}>+ Add an experience</button>
            </fieldset>

            <fieldset><legend>Target</legend><div className="row">
              <label className={fc('level')}>Target program degree level
                <select data-write="" value={pr.targetDegreeLevel} onChange={(e) => setPr({ targetDegreeLevel: e.target.value })}>
                  <option value="">— Select degree —</option>
                  {Object.entries(LEVEL_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </label>
              <label className="f">Target intake
                <select data-write="" value={pr.intendedIntake} onChange={(e) => setPr({ intendedIntake: e.target.value })}>
                  <option value="">— Select —</option>
                  {INTAKES.map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
              </label>
              <label className={fc('primField')}>Primary field<span className="h">Pick a general field or type your own</span>
                <input type="text" data-write="" list="oiFieldOpts" placeholder="e.g. Engineering, Economics, Medicine" value={pr.fieldOfStudyPrimary} onChange={(e) => setPr({ fieldOfStudyPrimary: e.target.value })} />
              </label>
              <label className="f">Alternative field <span className="h">(optional)</span>
                <input type="text" data-write="" list="oiFieldOpts" placeholder="e.g. Data Science, International Relations" value={pr.alternativeField} onChange={(e) => setPr({ alternativeField: e.target.value })} />
              </label>
              <label className="f full">What the student wants to study<span className="h">Subjects they like, the job they aim for, why: it helps the AI suggest the right fields</span>
                <textarea data-write="" rows={3} placeholder="e.g. Likes maths and coding, wants to work in software or data, open to management roles later" value={o.studyGoal} onChange={(e) => setO({ studyGoal: e.target.value })} />
              </label>
              <div className="f full"><span style={{ fontSize: 13, fontWeight: 500 }}>Open to a career change</span>
                <div className="chs" role="group" aria-label="Open to a career change">
                  {['Yes', 'Maybe', 'No'].map((v) => (
                    <button key={v} type="button" data-write="" aria-pressed={o.openToCareerChange === v} onClick={() => setO({ openToCareerChange: o.openToCareerChange === v ? '' : v })}>{v}</button>
                  ))}
                </div>
              </div>
              <label className="f full">Other interests<input type="text" data-write="" value={o.otherInterests} onChange={(e) => setO({ otherInterests: e.target.value })} /></label>
              <label className="f">Preferred city type
                <select data-write="" value={pr.cityPreferenceType} onChange={(e) => setPr({ cityPreferenceType: e.target.value })}>
                  <option value="">— Select —</option>
                  {CITY_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </label>
              <label className="f">Preferred city / university<input type="text" data-write="" value={pr.preferredCityUniversity} onChange={(e) => setPr({ preferredCityUniversity: e.target.value })} /></label>
              <datalist id="oiFieldOpts">{FIELD_OPTIONS.map((x) => <option key={x} value={x} />)}</datalist>
            </div></fieldset>

            <fieldset><legend>Languages</legend><div className="row">
              <label className="f">Teaching language wanted
                <select data-write="" value={tlangOf(pr.programLanguages)} onChange={(e) => setPr({ programLanguages: TLANG_TO_PROGRAM[e.target.value] })}>
                  <option value="">— Select —</option>
                  <option value="en">English</option>
                  <option value="it">Italian</option>
                  <option value="any">Either</option>
                </select>
              </label>
              <div className={`full langBox ${need('langs') ? 'need' : ''}`}>
                <span className="lpT">Language Profile</span>
                <div className="chs" role="group" aria-label="Languages">
                  {LP_LANGS.map((l) => (
                    <button key={l} type="button" data-write="" aria-pressed={(sp.languages || []).includes(l)} onClick={() => toggleLang(l)}>{l}</button>
                  ))}
                </div>
                {(sp.languageRecords || []).map((x, i) => (
                  <div className="lrow" key={x.language}>
                    <label>Language<span className="ln">{x.language}</span></label>
                    <label>Level
                      <select data-write="" value={x.level || ''} onChange={(e) => setLang(i, 'level', e.target.value)}>
                        <option value="">Select level</option>
                        {LP_LEVELS.map((v) => <option key={v}>{v}</option>)}
                      </select>
                    </label>
                    <label>Certificate
                      <select data-write="" value={x.certificate || ''} onChange={(e) => setLang(i, 'certificate', e.target.value)}>
                        <option value="">Select certificate</option>
                        {[...new Set([...LP_CERTS, x.certificate].filter(Boolean))].map((v) => <option key={v}>{v}</option>)}
                      </select>
                    </label>
                  </div>
                ))}
              </div>
            </div></fieldset>

            <fieldset><legend>Phone call notes</legend>
              <label className="f">Note<textarea data-write="" rows={2} placeholder="Anything the student said during the call" value={sp.note} onChange={(e) => setSp({ note: e.target.value })} /></label>
            </fieldset>

            <div className="step" id="oiAnalyse"><span className="sn">2</span><div><b>Analyse and report</b><br /><small>Copy the prompt into Claude: it returns the PDF report</small></div></div>
            <fieldset><div className="row">
              <label className="f">Report language
                <select data-write="" value={o.reportLanguage} onChange={(e) => setO({ reportLanguage: e.target.value })}>
                  <option value="English">English</option>
                  <option value="French">Français</option>
                </select>
              </label>
            </div></fieldset>
            {missing.length > 0 && showNeeds && (
              <div className="emptyN">Fill these before showing the prompt:<ul>{missing.map((m) => <li key={m}>{m}</li>)}</ul></div>
            )}
            <div className="goRow">
              <button className="btn" type="submit" disabled={missing.length > 0 && showNeeds}>Show the prompt</button>
              <button className="btn ghost2" type="button" data-write="" onClick={handleSave} disabled={saving}>{saving ? 'Saving…' : 'Save to Airtable'}</button>
            </div>
            <p className="status">The score updates as you type. The AI analysis in Claude adds the written profile and the fields of study.</p>
          </form>
        </section>

        <section className="res" aria-label="Assessment" ref={resRef}>
          <div className="card hero">
            <div className="who">
              <h2>{d.name || 'Student'}</h2>
              <div className="chips">{chips.map((c) => <span className="chip" key={c}>{c}</span>)}</div>
              <p className="summary">Rule-based assessment from the form. Copy the prompt into Claude for the written profile and the fields of study.</p>
            </div>
            <div className="gauge">
              <svg viewBox="0 0 220 128" aria-hidden="true">
                <path d="M20 112 A90 90 0 0 1 200 112" fill="none" stroke="var(--line)" strokeWidth="16" strokeLinecap="round" />
                <path d="M20 112 A90 90 0 0 1 200 112" fill="none" stroke={arcColor} strokeWidth="16" strokeLinecap="round" pathLength="100" strokeDasharray={`${r.total} 100`} style={{ transition: 'stroke-dasharray .6s' }} />
              </svg>
              <div className="num">{r.total}</div>
              <div className="band">{r.band} · /100</div>
            </div>
          </div>

          <div className="two">
            <div className="card"><h2>Timeline since the baccalaureate</h2><p className="sub">Studies, work and gap years, year by year.</p>
              <ul className="tl">
                {tl.bacY || d.status ? (
                  <>
                    {tl.items.map((x, i) => (
                      <li className={x.kind} key={i}>
                        <span className="yr">{spanLabel(x)}</span><span className="dot" />
                        <span className="tx">
                          <b>{x.kind === 'gap' ? 'Gap: no activity recorded' : x.t}</b>
                          {(x.kind === 'gap' ? 'Must be justified' : x.s) && <small>{x.kind === 'gap' ? 'Must be justified' : x.s}</small>}
                        </span>
                      </li>
                    ))}
                    {d.status && (
                      <li className="now"><span className="yr">Now</span><span className="dot" /><span className="tx"><b>{STATUS_LABELS[d.status]}</b>{d.acLevel && <small>{d.acLevel}</small>}</span></li>
                    )}
                    <li className="study"><span className="yr">{d.intake}</span><span className="dot" style={{ background: 'var(--card)' }} /><span className="tx"><b>Target: start in Italy</b><small>{LEVEL_LABELS[d.level]}</small></span></li>
                  </>
                ) : (
                  <li className="empty" style={{ display: 'block' }}>Add the baccalaureate year and the current status to build the timeline.</li>
                )}
              </ul>
            </div>
            <div className="card"><h2>Studies by diploma</h2><p className="sub">Grades and what was studied, from the transcripts.</p>
              <div className="dips">
                {dipsByYear.length ? dipsByYear.map((x, i) => (
                  <div className="dip" key={i}>
                    <b>{x.title || 'Diploma'}</b>
                    <div className="meta">{[x.inst, x.ongoing ? `${x.start ? x.start + '–' : ''}ongoing` : x.start && x.end ? `${x.start}–${x.end}` : x.end, x.gpa !== '' && x.gpa != null ? `GPA ${x.gpa} / ${x.scale || 20}` : ''].filter(Boolean).join(' · ')}</div>
                    <p className="study-d">{x.desc || 'No description yet: add the main subjects and marks.'}</p>
                  </div>
                )) : <p className="empty">No diploma entered yet.</p>}
              </div>
            </div>
          </div>

          {exps.length > 0 && (
            <div className="card"><h2>Professional experience</h2><p className="sub">What the student has worked on.</p>
              <table className="stack">
                <thead><tr><th>Period</th><th>Role</th><th>Organisation</th><th>What they did</th></tr></thead>
                <tbody>{exps.map((x, i) => (
                  <tr key={i}>
                    <td data-l="Period">{x.from}{x.to === '' || x.to == null ? '–' : x.to !== x.from ? `–${x.to}` : ''}</td>
                    <td data-l="Role"><b>{x.role}</b></td><td data-l="Organisation">{x.org}</td><td data-l="What they did">{x.desc}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}

          <div className="two">
            <div className="card"><h2>Score by criterion</h2><p className="sub">Weighted on the checks Italian universities apply for admission.</p>
              <div className="crit">{r.criteria.map((c) => (
                <div className="cr" key={c.k}>
                  <span>{c.k}</span><div className="bar"><i style={{ width: `${(c.p / c.m) * 100}%` }} /></div><span className="p">{c.p} / {c.m}</span><small>{c.n}</small>
                </div>
              ))}</div>
            </div>
            <div className="card"><h2>Alerts</h2><p className="sub">Points to fix or justify before applying.</p>
              <ul className="alerts">{r.alerts.length ? r.alerts.map((a, i) => (
                <li className={`al ${a.level}`} key={i}><span className="tag">{ALERT_TAG[a.level]}</span><b>{a.title}</b><p>{a.detail}</p></li>
              )) : <li className="empty">No alerts.</li>}</ul>
            </div>
          </div>

          <div className="card"><h2>Recommended fields of study</h2><p className="sub">Italian degree classes and why each one matches this student.</p>
            <p className="empty">Click <b>Show the prompt</b> and paste it into Claude: the PDF report lists the fields matched to the student&apos;s diplomas, experience and interests.</p>
          </div>

          <div className="card"><h2>Rules used</h2><ul className="refs">
            <li>Gap years are counted per academic year since the baccalaureate with no study, job, internship or freelance activity.</li>
            <li>Non-EU applicants living abroad pre-enrol on Universitaly; many universities close pre-assessment months earlier, often in spring.</li>
            <li>This score is a preview before AI: field coherence counts 10/20 until Claude rates it.</li>
          </ul></div>

          <div className="card">
            <h2>Orientation report</h2><p className="sub">Upload the PDF Claude returned to keep it on the prospect.</p>
            {data.orientationReports?.length > 0 ? (
              <ul className="reports">{data.orientationReports.map((x) => (
                <li key={x.id || x.url}><a href={x.url} target="_blank" rel="noreferrer">{x.filename || 'Report'} ↗</a></li>
              ))}</ul>
            ) : <p className="sample">No report uploaded yet.</p>}
            <div className="pdfbar">
              <button className="btn" type="button" onClick={showPrompt}>Show the prompt</button>
              <button className="btn ghost2" type="button" data-write="" disabled={uploading || !data.prospectRecordId} onClick={() => fileRef.current?.click()}>
                {uploading ? 'Uploading…' : 'Upload the PDF report'}
              </button>
              {!data.prospectRecordId && <span className="status" style={{ margin: 0 }}>Save the prospect to Airtable first.</span>}
              <input ref={fileRef} type="file" accept="application/pdf,.pdf" hidden onChange={handleFile} />
            </div>
          </div>
        </section>
      </main>

      <div className="mbar">
        <div><span className="s">{r.total}</span> <span>/ 100</span><small>{r.band}</small></div>
        <button type="button" onClick={() => (resVisible ? formRef : resRef).current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
          {resVisible ? 'Edit file' : 'See results'}
        </button>
      </div>

      {promptOpen && (
        <div className="cfWrap" onClick={(e) => e.target === e.currentTarget && setPromptOpen(false)}>
          <div className="cf" role="dialog" aria-modal="true" aria-labelledby="oiPTitle">
            <div className="cfHead">
              <h2 id="oiPTitle">Analysis prompt</h2>
              <span className="sample" style={{ margin: 0 }}>Built from the current file</span>
              <button className="x" type="button" aria-label="Close" onClick={() => setPromptOpen(false)}>×</button>
            </div>
            <div className="cfBody">
              <p className="sub" style={{ marginTop: 12 }}>Paste it into Claude with the jeexpert-orientation-assessment skill and web search on. Claude returns the PDF.</p>
              <textarea ref={promptRef} className="pText" readOnly rows={18} value={prompt} />
            </div>
            <div className="cfFoot">
              <span className="status" style={{ margin: 0 }}>{promptStatus}</span><span className="sp" />
              <button className="btn" type="button" onClick={handleCopy}>Copy the prompt</button>
            </div>
          </div>
        </div>
      )}

      {searchOpen && <ProspectSearchModal onSelect={handleSelect} onClose={() => setSearchOpen(false)} />}
    </div>
  );
}
