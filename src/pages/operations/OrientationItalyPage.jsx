import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import './orientationItaly.css';
import ReportStep from '../../components/operations/orientationItaly/ReportStep.jsx';
import RequestsModal from '../../components/operations/orientationItaly/RequestsModal.jsx';
import SendFormModal from '../../components/operations/orientationItaly/SendFormModal.jsx';
import ScoreDetail from '../../components/operations/orientationItaly/ScoreDetail.jsx';
import StudentFileFields from '../../components/operations/orientationItaly/StudentFileFields.jsx';
import StudentPicker from '../../components/operations/orientationItaly/StudentPicker.jsx';
import Modal from '../../components/Modal.jsx';
import { emptyProposalData } from '../../lib/proposalItaly/initialData.js';
import { emptyOrientationData, orientationCompletion, toOrientationProfile } from '../../lib/orientationItaly/orientationMapping.js';
import { keptIds, loadCourseCounts, recommend, reportCode, reportStale, scoreWith } from '../../lib/orientationItaly/recommend.js';
import { NEED_LABELS, NEED_SCORE, REPORT_STEP, STEPS, firstOpenStep, missingBySteps } from '../../lib/orientationItaly/orientationSteps.js';
import {
  fetchOrientationFromProspect,
  fetchOrientationRequests,
  findProspectIdByEmail,
  saveOrientationToAirtable,
} from '../../lib/airtable.js';

const newFile = (studentName = '') => ({ ...emptyProposalData(), studentName, orientation: emptyOrientationData(), orientationReports: [] });
const AUTOSAVE_MS = 1500;
const Icon = ({ d }) => <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
const clock = () => new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

/** The student file in five steps. `proposal` is the same page opened from a student. */
export default function OrientationItalyPage({ proposal = false }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const fromCrm = searchParams.get('from') === 'crm'; // opened by the CRM in its own tab
  const from = useLocation().state?.from; // 'Students' when opened from there
  const prospectParam = searchParams.get('prospect');

  const [data, setData] = useState(newFile);
  const [open, setOpen] = useState(Boolean(prospectParam)); // false: the search screen
  const [step, setStep] = useState(0);
  const [excluded, setExcluded] = useState(() => new Set()); // degrees left out of the report
  const [made, setMade] = useState(null); // what is known of the newest PDF, see reportStale()
  const [busy, setBusy] = useState(''); // what the report step is doing, see begin()
  const work = useRef(null);
  const [counts, setCounts] = useState(null); // catalogue courses per degree class
  const countsRequest = useRef(null);
  const [toast, setToast] = useState(null); // { message, undo }
  const [loading, setLoading] = useState(Boolean(prospectParam));
  const [saveState, setSaveState] = useState({ busy: false, error: '', at: '' });
  const [rev, setRev] = useState(0); // counts the edits
  const [savedRev, setSavedRev] = useState(0); // the last edit saved in Airtable
  const [changeOpen, setChangeOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false); // sending the student their own form
  const [requestsOpen, setRequestsOpen] = useState(false);
  const [requests, setRequests] = useState(null);
  const [requestsError, setRequestsError] = useState('');

  const dataRef = useRef(data);
  dataRef.current = data;
  const revRef = useRef(0);
  const savedRef = useRef(0);
  const savingRef = useRef(null);
  const lastSaved = useRef(null); // the file as Airtable has it
  const mounted = useRef(true);
  const pageRef = useRef(null);
  const mainRef = useRef(null);

  // A one-line answer is saved once the user leaves it, never half-written.
  const typing = useRef(null); // the input being typed in
  const [left, setLeft] = useState(0); // counts the fields left
  const dirty = rev !== savedRev;
  const isNew = !data.prospectRecordId;
  const completion = useMemo(() => orientationCompletion(data), [data]);
  const lacks = useMemo(() => missingBySteps(completion), [completion]);
  const profile = useMemo(() => toOrientationProfile(data), [data]);
  const rec = useMemo(() => recommend(data), [data]);
  // On screen the score speaks French; the PDF uses the language of the report.
  const r = useMemo(() => scoreWith({ ...profile, form: { ...profile.form, rlang: 'fr' } }, rec, excluded), [profile, rec, excluded]);
  const stale = useMemo(() => reportStale({ latest: data.orientationReports?.at(-1), made, code: reportCode(profile, rec), kept: keptIds(rec, excluded) }), [data.orientationReports, made, profile, rec, excluded]);
  /** One creation, import or deletion at a time for a student. Returns what to call at the end, or null when something runs. */
  const begin = (what) => {
    if (work.current) return null;
    const token = {};
    work.current = token;
    setBusy(what);
    return () => { if (work.current === token) { work.current = null; setBusy(''); } };
  };
  // Asked once per visit, when the report step opens.
  const loadCounts = () => {
    countsRequest.current ??= loadCourseCounts().then((x) => { setCounts(x); return x; });
    return countsRequest.current;
  };

  const edit = (fn) => {
    revRef.current += 1;
    setRev(revRef.current);
    setData(fn);
  };
  const markSaved = (n) => {
    savedRef.current = n;
    setSavedRev(n);
  };

  const notify = (message, undo) => setToast({ message, undo });
  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), toast.undo ? 7000 : 3500);
    return () => clearTimeout(t);
  }, [toast]);

  /** The newest PDF, with the answers shown beside it. */
  const seenWith = (d, list) => (list?.length ? { id: list.at(-1).id, code: reportCode(toOrientationProfile(d), recommend(d)), kept: null } : null);

  /** Shows another file; `saved` when it comes from Airtable. */
  const show = (next, saved) => {
    if (!next.prospectRecordId || next.prospectRecordId !== dataRef.current.prospectRecordId) { work.current = null; setBusy(''); }
    setData(next);
    dataRef.current = next;
    lastSaved.current = saved ? next : null;
    setSaveState({ busy: false, error: '', at: '' });
    setExcluded(new Set());
    setMade(seenWith(next, next.orientationReports));
    setToast(null);
    setOpen(true);
    setStep(saved ? firstOpenStep(orientationCompletion(next)) : 0);
  };

  const loadRequests = () => {
    if (proposal) return;
    setRequestsError('');
    fetchOrientationRequests().then(setRequests).catch((err) => setRequestsError(err.message || 'Impossible de charger les demandes.'));
  };

  const load = async (id) => {
    setLoading(true);
    setOpen(true);
    try {
      const next = await fetchOrientationFromProspect(id);
      show(next, true);
      markSaved(revRef.current);
    } catch (err) {
      window.alert(err.message || 'Impossible de charger cet étudiant.');
      if (!dataRef.current.studentName) setOpen(false);
    } finally {
      setLoading(false);
    }
  };

  // ── saving: one at a time, always with the latest answers ──
  const saveOnce = async () => {
    const n = revRef.current, cur = dataRef.current;
    const fail = (error) => { setSaveState((p) => ({ ...p, busy: false, error })); return false; };
    if (!cur.studentName?.trim()) return fail('Ajoute le nom pour enregistrer.');
    if (!cur.prospectRecordId && !cur.email?.trim()) return fail('Ajoute l’email pour enregistrer.');
    setSaveState((p) => ({ ...p, busy: true, error: '' }));
    try {
      if (!cur.prospectRecordId) {
        // Saving a half-filled new file would empty the one that already has this email.
        const existing = await findProspectIdByEmail(cur.email);
        if (existing) {
          if (window.confirm('Un étudiant a déjà cet email. Ouvrir son dossier ? Ce que tu viens de saisir sera perdu.')) await load(existing);
          else fail('Cet email est déjà utilisé.');
          return false;
        }
      }
      const res = await saveOrientationToAirtable(cur, lastSaved.current);
      setData((p) => ({ ...p, prospectRecordId: res.prospectRecordId }));
      dataRef.current = { ...dataRef.current, prospectRecordId: res.prospectRecordId };
      lastSaved.current = { ...cur, prospectRecordId: res.prospectRecordId };
      markSaved(n);
      setSaveState({ busy: false, error: '', at: clock() });
      if (mounted.current && res.created) loadRequests();
      return true;
    } catch (err) {
      if (!mounted.current) window.alert(`Le dossier de ${cur.studentName} n’a pas été enregistré. ${err.message || ''}`);
      return fail(`Non enregistré : ${err.message || 'erreur Airtable'}`);
    }
  };
  const persist = async () => {
    while (savingRef.current) await savingRef.current;
    if (revRef.current === savedRef.current) return true;
    savingRef.current = saveOnce();
    try {
      return await savingRef.current;
    } finally {
      savingRef.current = null;
    }
  };
  /** Before leaving this student: true when nothing would be lost, or the user accepts it. */
  const settle = async () => {
    if (revRef.current === savedRef.current && !savingRef.current) return true;
    if (dataRef.current.prospectRecordId && await persist()) return true;
    return window.confirm('Les dernières modifications ne sont pas enregistrées. Continuer quand même ?');
  };

  const persistRef = useRef(persist);
  persistRef.current = persist;
  useEffect(() => {
    mounted.current = true;
    const warn = (e) => { if (revRef.current !== savedRef.current) e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => {
      mounted.current = false;
      window.removeEventListener('beforeunload', warn);
      // Left through the menu: an existing student is saved, a new one is never created silently.
      if (dataRef.current.prospectRecordId && revRef.current !== savedRef.current) persistRef.current();
    };
  }, []);

  // The student may answer their form meanwhile: coming back to this page shows the new answers.
  // Never while something typed here is not saved yet.
  useEffect(() => {
    let checking = false;
    const check = async () => {
      const id = dataRef.current.prospectRecordId;
      const busy = () => revRef.current !== savedRef.current || savingRef.current || dataRef.current.prospectRecordId !== id;
      if (!id || checking || busy()) return;
      checking = true;
      const seen = revRef.current;
      try {
        const next = await fetchOrientationFromProspect(id);
        const answers = (d) => JSON.stringify([d.email, toOrientationProfile(d)]);
        if (!mounted.current || busy() || revRef.current !== seen || answers(next) === answers(dataRef.current)) return;
        lastSaved.current = next;
        setData(next);
        notify('Le dossier a reçu de nouvelles réponses.');
      } catch { /* offline: the page keeps what it shows */ } finally { checking = false; }
    };
    window.addEventListener('focus', check);
    return () => window.removeEventListener('focus', check);
  }, []);

  // An existing student saves itself; a new one is created by "Suivant".
  useEffect(() => {
    if (!dirty || isNew) return undefined;
    const t = setTimeout(() => { if (!typing.current || document.activeElement !== typing.current) persistRef.current(); }, AUTOSAVE_MS);
    return () => clearTimeout(t);
  }, [rev, dirty, isNew, left]);

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    loadRequests();
    if (prospectParam) load(prospectParam);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── moves ──
  const go = (i, need) => {
    setStep(i);
    if (dataRef.current.prospectRecordId) persist();
    requestAnimationFrame(() => {
      const field = need && mainRef.current?.querySelector(`[data-need="${need}"]`);
      if (!field) {
        pageRef.current?.scrollIntoView({ block: 'start' });
        mainRef.current?.focus({ preventScroll: true });
        return;
      }
      field.scrollIntoView({ block: 'center' });
      field.querySelector('input,select,textarea,button')?.focus({ preventScroll: true });
      field.classList.add('flash');
      setTimeout(() => field.classList.remove('flash'), 1700);
    });
  };
  // The average has no field yet while there is no diploma: point at the diplomas.
  const goNeed = (m) => go(STEPS.findIndex((s) => s.needs.includes(m)), m === NEED_SCORE && !data.orientation.diplomas.length ? 'At least one diploma' : m);
  const leave = () => {
    // Drop what the user agreed to lose, so leaving does not save it again.
    markSaved(revRef.current);
    if (fromCrm) {
      window.close(); // back to the CRM tab; when the browser refuses, the CRM opens here
      navigate('/operations/crm');
    } else if (from) navigate(-1); else navigate('/operations');
  };
  const back = async () => { if (await settle()) leave(); };
  const next = async () => {
    // A new student is created here, before going further.
    if (isNew && dirty && !(await persist())) return;
    if (step < REPORT_STEP) go(step + 1);
    else if (await persist()) leave();
  };
  const openStudent = async (id) => {
    setChangeOpen(false);
    setRequestsOpen(false);
    if (await settle()) load(id);
  };
  const createStudent = async (name) => {
    setChangeOpen(false);
    if (!(await settle())) return;
    show(newFile(name), false);
    // The name is already an answer to save.
    revRef.current += 1;
    setRev(revRef.current);
    savedRef.current = revRef.current - 1;
    setSavedRev(savedRef.current);
  };

  const title = proposal ? 'Proposal' : 'Orientation Italie';
  const backLabel = fromCrm ? 'Retour au CRM' : `Retour à ${from || 'Operations'}`;
  const backLink = <button type="button" className="back" aria-label={backLabel} title={backLabel} onClick={back}><Icon d="M15 9H3m5-5L3 9l5 5" /></button>;
  const requestsButton = !proposal && (
    <button type="button" className="btn" onClick={() => setRequestsOpen(true)}>Demandes <span className="badge">{requests ? requests.length : requestsError ? '!' : '…'}</span></button>
  );
  const requestsModal = requestsOpen && (
    <RequestsModal requests={requests} error={requestsError} onOpen={openStudent} onRefresh={() => { setRequests(null); loadRequests(); }} onClose={() => setRequestsOpen(false)} />
  );

  if (!open) {
    return (
      <>
        <div className="oi page">
          <header className="head"><div className="who">{backLink}<h1>{title}</h1><span className="push">{requestsButton}</span></div></header>
          <div className="start"><StudentPicker onOpen={openStudent} onCreate={createStudent} /></div>
        </div>
        {requestsModal}
      </>
    );
  }

  const status = saveState.busy ? 'Enregistrement…' : saveState.error || (dirty ? 'Non enregistré' : saveState.at ? `Enregistré à ${saveState.at}` : isNew ? '' : 'Enregistré');
  const todo = lacks.flat();
  const reports = data.orientationReports?.length || 0;
  const scoreColor = r.total >= 55 ? 'success' : r.total >= 40 ? 'warning' : 'danger';
  const scoreReady = Boolean(data.orientation.diplomas.length && data.studentProfile.languages?.length && data.studyPreferences.targetDegreeLevel);

  return (
    <>
      <div className="oi page" ref={pageRef}>
        <header className="head" aria-label={title}>
          <div className="who">
            {backLink}
            <h1>{loading ? 'Chargement…' : data.studentName?.trim() || 'Nouvel étudiant'}</h1>
            <button type="button" className="btn" onClick={() => setChangeOpen(true)}>Changer d’étudiant</button>
            {requestsButton}
            <button type="button" className="btn" disabled={loading || saveState.busy || (isNew && !data.studentName?.trim())} title="L’étudiant remplit lui-même son dossier" onClick={async () => { if (await persist()) setFormOpen(true); }}>Envoyer le formulaire</button>
            <span className={`save ${saveState.error ? 'bad' : ''}`} role="status">{status}{saveState.error && <button type="button" className="link" onClick={persist}>Réessayer</button>}</span>
            <div className="tools">
              <div className="meter"><span>Dossier</span><b>{completion.pct} %</b><i><u style={{ width: `${completion.pct}%` }} /></i></div>
              <button type="button" className="scoreb" title="Voir le détail du score" style={{ '--c': `var(--${scoreReady ? scoreColor : 'muted'})` }} onClick={() => setDetailOpen(true)}>
                <span className="gauge">
                  <svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21" /><circle className="val" cx="24" cy="24" r="21" pathLength="100" strokeDasharray={`${scoreReady ? r.total : 0} 100`} /></svg>
                  <b>{scoreReady ? r.total : '–'}</b>
                </span>
                <span><strong>{scoreReady ? r.band : 'Score'}</strong><span>{scoreReady ? `Score ${r.total} sur 100` : 'À compléter'}</span></span>
              </button>
            </div>
          </div>
          <div className="stepbar"><ol className="steps">{STEPS.map((s, i) => {
            const n = lacks[i].length;
            const done = i === REPORT_STEP ? reports > 0 : n === 0;
            const hint = i < REPORT_STEP ? (n ? `${n} ★ à remplir` : 'Complet') : reports ? 'PDF ajouté' : completion.missing.length ? 'Bloqué' : rec.needs.length ? 'À vérifier' : 'Prêt';
            return (
              <li key={s.label}><button type="button" className={done ? 'done' : ''} aria-current={i === step ? 'step' : undefined} disabled={loading} onClick={() => go(i)}>
                <span className="dot">{done && i !== step ? <Icon d="m4 9.5 3.3 3.3L14 6" /> : i + 1}</span>
                <span className="t"><strong>{s.label}</strong><span>{hint}</span></span>
              </button></li>
            );
          })}</ol></div>
        </header>

        <div className="work">
          <div className="main" ref={mainRef} tabIndex={-1} onInput={(e) => { typing.current = e.target.matches('input:not([type=checkbox])') ? e.target : null; }} onBlur={() => { typing.current = null; setLeft((x) => x + 1); }}>
            {loading ? <section className="card muted">Chargement du dossier…</section> : step === REPORT_STEP ? (
              <ReportStep
                data={data}
                profile={profile}
                rec={rec}
                score={r}
                excluded={excluded}
                onExclude={(id, out) => setExcluded((p) => { const n = new Set(p); if (out) n.add(id); else n.delete(id); return n; })}
                counts={counts}
                loadCounts={loadCounts}
                stale={stale}
                busy={busy}
                begin={begin}
                missing={completion.missing}
                noScore={!completion.hasScore}
                onGo={goNeed}
                onEdit={edit}
                beforeUpload={async () => {
                  // The student shown now, even if another one is opened while saving.
                  const id = dataRef.current.prospectRecordId;
                  return (await persist()) ? id || dataRef.current.prospectRecordId : null;
                }}
                onReports={(id, list, from) => {
                  // `from` = { code, kept } of a PDF made here. False when another student is shown now.
                  const cur = dataRef.current;
                  if (!mounted.current || cur.prospectRecordId !== id) return false;
                  setData((p) => (p.prospectRecordId === id ? { ...p, orientationReports: list } : p));
                  setMade((p) => (from ? { id: list.at(-1)?.id, ...from } : p && p.id === list.at(-1)?.id ? p : seenWith(cur, list)));
                  loadRequests();
                  return true;
                }}
                notify={notify}
              />
            ) : (
              <form autoComplete="off" onSubmit={(e) => e.preventDefault()}>
                <StudentFileFields step={step} data={data} setData={edit} notify={notify} />
              </form>
            )}
          </div>
          {!loading && (
            <aside className="side">
              <h2>{todo.length ? `Il manque ${todo.length} champ${todo.length > 1 ? 's' : ''} ★` : 'Tous les champs ★ sont remplis'}</h2>
              {todo.length
                ? <div className="miss">{todo.map((m) => <button key={m} type="button" onClick={() => goNeed(m)}>{NEED_LABELS[m]}<span>{m === NEED_SCORE ? 'conseillé' : STEPS.find((s) => s.needs.includes(m)).label}</span></button>)}</div>
                : <p className="small muted">{rec.needs.length ? 'Vérifie les domaines dans l’étape Rapport.' : 'Le rapport est prêt à créer dans l’étape Rapport.'}</p>}
            </aside>
          )}
        </div>

        <footer className="foot"><div>
          {step > 0 && <button type="button" className="btn" onClick={() => go(step - 1)}>Précédent</button>}
          {toast && <p className="toast" role="status">{toast.message}{toast.undo && <button type="button" className="link" onClick={() => { toast.undo(); setToast(null); }}>Annuler</button>}</p>}
          <button type="button" className="btn p push" disabled={loading || (isNew && saveState.busy)} onClick={next}>{step === REPORT_STEP ? 'Terminer' : `Suivant : ${STEPS[step + 1].label}`}</button>
        </div></footer>
      </div>

      {changeOpen && <Modal title="Changer d’étudiant" onClose={() => setChangeOpen(false)} size="xl"><div className="oi"><StudentPicker onOpen={openStudent} onCreate={createStudent} /></div></Modal>}
      {formOpen && data.prospectRecordId && <SendFormModal data={data} onClose={() => setFormOpen(false)}
        onSent={(to, warning) => { setFormOpen(false); notify(warning ? `Formulaire envoyé à ${to}, mais absent de l’historique. Ne le renvoie pas.` : `Formulaire envoyé à ${to}.`); }} />}
      {detailOpen && <ScoreDetail r={r} ready={scoreReady} onClose={() => setDetailOpen(false)} />}
      {requestsModal}
    </>
  );
}
