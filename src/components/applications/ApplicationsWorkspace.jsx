import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpenIcon, CheckIcon, ExternalLinkIcon, PencilIcon, SearchIcon, StarIcon } from '../icons.jsx';
import ApplicationTimeline from './ApplicationTimeline.jsx';
import { ErrorMessage, buttonClass, inputClass, primaryClass } from '../prospection/controls.jsx';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { DEGREE_SHORT, LANGUAGE_LABELS, STATUS_LABELS, applicationErrorText, applicationFromCourse, applicationsApi, candidateChoices, filterCourses, newApplication, sameApplication, sameCourse, universityInitials } from '../../lib/applications.js';
import { courseLabel, readCourse } from '../../lib/courses.js';
import { todayKey } from '../../lib/universities.js';

const PAGE = 24;
const STATUS_COLORS = { Proposal: 'bg-sky-100 text-navy', Submitted: 'bg-amber-100 text-amber-900', Admitted: 'bg-emerald-100 text-emerald-900', Rejected: 'bg-red-100 text-red-800' };
const STATUS_EDGE = { Proposal: 'border-l-sky-400', Submitted: 'border-l-amber-400', Admitted: 'border-l-emerald-500', Rejected: 'border-l-red-400' };
const TILE_COLORS = ['#173B65', '#2C8FC0', '#217A50', '#8A5A00', '#6D3FA0', '#A63D40'];
const DEGREES = ['Triennale', 'Magistrale', 'Ciclo unico'], LANGUAGES = ['IT', 'EN'];
const rank = order => (a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99);
const NO_FILTERS = { degree: '', language: '', university: '', city: '' };
const focus = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand';
const dateText = value => /^\d{4}-\d{2}-\d{2}/.test(value || '') ? value.slice(0, 10).split('-').reverse().join('/') : '';
const portalLink = value => /^https?:\/\//i.test(value || '') ? value : '';
const facts = (...values) => values.filter(Boolean).join(' · ');
const plural = (count, word) => `${count.toLocaleString('fr-FR')} ${word}${count > 1 ? 's' : ''}`;

async function getJson(url, signal) {
  const response = await fetch(url, { signal });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

/** The three ways to add an application. */
function Sources({ value, onChange, candidateCount, catalogCount }) {
  const items = [
    ['candidate', StarIcon, 'Choix du candidat', candidateCount === null ? 'Chargement…' : candidateCount ? plural(candidateCount, 'formation') : 'Aucun choix'],
    ['catalog', BookOpenIcon, 'Catalogue', catalogCount === null ? 'Toutes les formations' : plural(catalogCount, 'formation')],
    ['manual', PencilIcon, 'À la main', 'Hors catalogue'],
  ];
  return <div role="group" aria-label="D’où vient la formation ?" className="grid grid-cols-3 gap-2">{items.map(([key, Icon, label, detail]) => <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)}
    className={`flex flex-col items-start gap-2 rounded-xl border-2 p-2.5 text-left lg:flex-row lg:items-center transition ${focus} ${value === key ? 'border-navy bg-[#E4F4FC]' : 'border-border bg-surface hover:border-border-strong hover:bg-canvas'}`}>
    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${value === key ? 'bg-navy text-white' : 'bg-canvas text-navy'}`}><Icon size={18} /></span>
    <span><span className="block text-sm font-semibold text-text-strong">{label}</span><span className="block text-xs text-text-muted">{detail}</span></span>
  </button>)}</div>;
}

function CourseTile({ course, added, onChoose }) {
  const color = TILE_COLORS[[...(course.university || '')].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % TILE_COLORS.length];
  const closed = !!dateText(course.deadline) && course.deadline < todayKey(); // free text dates are shown as they are
  return <li className={`flex min-w-0 flex-col rounded-xl border border-border bg-surface transition focus-within:border-navy hover:border-navy hover:shadow-md ${added ? 'opacity-70' : ''}`}>
    <button type="button" onClick={() => onChoose(course)} className={`flex flex-1 gap-3 rounded-xl p-3 text-left ${focus}`}>
      <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-sm font-bold text-white" style={{ backgroundColor: color }}>{universityInitials(course.university)}</span>
      <span className="min-w-0 flex-1 space-y-1.5"><span className="line-clamp-2 break-words text-sm font-semibold text-text-strong" title={course.title}>{course.title}</span>
        <span className="line-clamp-2 break-words text-xs text-text-muted">{facts(course.university, course.campus)}</span>
        <span className="flex flex-wrap gap-1">{[course.degree && courseLabel(course.degree), course.language && courseLabel(course.language)].filter(Boolean).map(text => <span key={text} className="rounded-full bg-canvas px-2 py-0.5 text-xs font-medium text-text-strong">{text}</span>)}
          {course.origin && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">{course.origin}</span>}
          {added && <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-900"><CheckIcon size={12} />Déjà ajoutée</span>}</span>
        {course.deadline && <span className={`block truncate text-xs font-medium ${closed ? 'text-red-700' : 'text-amber-900'}`} title={String(course.deadline)}>{closed ? 'Date limite passée' : 'Date limite'} : {dateText(course.deadline) || course.deadline}</span>}</span>
    </button>
    {course.url && <a href={course.url} target="_blank" rel="noopener noreferrer" aria-label={`Page officielle de ${course.title}`} className={`mx-3 mb-1 inline-flex min-h-9 items-center gap-1 self-start rounded text-xs font-medium text-brand hover:underline ${focus}`}>Page officielle<ExternalLinkIcon size={12} /></a>}
  </li>;
}

function Chips({ label, options, value, onChange }) {
  return <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">{options.map(([key, text]) => <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(value === key ? '' : key)}
    className={`min-h-9 rounded-full border px-3 text-xs font-medium transition ${focus} ${value === key ? 'border-navy bg-navy text-white' : 'border-border text-text-strong hover:bg-canvas'}`}>{text}</button>)}</div>;
}

/** Courses to choose from, with a search and filters. */
function CourseBrowser({ courses, isAdded, onChoose }) {
  const [query, setQuery] = useState(''), [filters, setFilters] = useState(NO_FILTERS), [limit, setLimit] = useState(PAGE);
  const search = useDeferredValue(query);
  const filter = (key, value) => { setFilters(old => ({ ...old, [key]: value })); setLimit(PAGE); };
  const values = key => [...new Set(courses.map(course => course[key]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'it', { sensitivity: 'base' }));
  const options = useMemo(() => ({ degree: values('degree').sort(rank(DEGREES)), language: values('language').sort(rank(LANGUAGES)), university: values('university'), campus: values('campus') }), [courses]);
  const results = useMemo(() => filterCourses(courses, { query: search, ...filters }), [courses, search, filters]);
  const filtered = !!query.trim() || Object.values(filters).some(Boolean);
  const chips = [...options.degree, ...options.language].length > 1;
  const select = (key, list, all) => list.length > 1 && <select aria-label={all} value={filters[key]} onChange={event => filter(key, event.target.value)} className={`${inputClass} min-h-11 min-w-0 flex-1 basis-40`}><option value="">{all}</option>{list.map(value => <option key={value} value={value}>{value}</option>)}</select>;
  return <div className="space-y-3">
    <label className="relative block"><SearchIcon size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
      <input type="search" aria-label="Rechercher une formation" placeholder="Formation ou université…" className={`${inputClass} min-h-12 !pl-10`} value={query} onChange={event => { setQuery(event.target.value); setLimit(PAGE); }} /></label>
    {chips && <div className="flex flex-wrap gap-x-5 gap-y-2">
      <Chips label="Niveau" options={options.degree.map(key => [key, courseLabel(key)])} value={filters.degree} onChange={value => filter('degree', value)} />
      <Chips label="Langue" options={options.language.map(key => [key, courseLabel(key)])} value={filters.language} onChange={value => filter('language', value)} /></div>}
    {(options.university.length > 1 || options.campus.length > 1) && <div className="flex flex-wrap gap-2">{select('university', options.university, 'Toutes les universités')}{select('city', options.campus, 'Toutes les villes')}</div>}
    <div className="flex min-h-6 items-center justify-between gap-3 text-xs text-text-muted"><span role="status">{plural(results.length, 'formation')}</span>
      {filtered && <button type="button" onClick={() => { setQuery(''); setFilters(NO_FILTERS); setLimit(PAGE); }} className={`rounded font-medium text-brand hover:underline ${focus}`}>Effacer les filtres</button>}</div>
    {results.length ? <ul className="grid gap-2 lg:grid-cols-2">{results.slice(0, limit).map(course => <CourseTile key={course.id} course={course} added={isAdded(course)} onChoose={onChoose} />)}</ul>
    : <p className="rounded-xl bg-canvas p-6 text-center text-sm text-text-muted">Aucune formation ne correspond.</p>}
    {results.length > limit && <button type="button" className={`${buttonClass} w-full`} onClick={() => setLimit(limit + PAGE)}>Afficher plus de formations</button>}
  </div>;
}

function ApplicationCard({ application, active, disabled, onEdit }) {
  const portal = portalLink(application.portalUrl);
  return <li className={`rounded-xl border border-l-4 p-3 ${STATUS_EDGE[application.status] || 'border-l-border'} ${active ? 'bg-[#E4F4FC]' : 'bg-surface'}`}>
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0"><p className="break-words font-semibold text-text-strong">{application.course || 'Formation non renseignée'}</p>
        <p className="break-words text-sm text-text-muted">{facts(application.university, application.city)}</p></div>
      <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${STATUS_COLORS[application.status] || 'bg-canvas text-text-muted'}`}>{STATUS_LABELS[application.status] || application.status || 'Sans statut'}</span>
    </div>
    <p className="mt-2 text-xs text-text-muted">{facts(DEGREE_SHORT[application.degree] || application.degree, LANGUAGE_LABELS[application.language] || application.language, dateText(application.candidacyDate) && `Candidature du ${dateText(application.candidacyDate)}`, dateText(application.answerDate) && `Réponse le ${dateText(application.answerDate)}`)}</p>
    {application.comment && <p className="mt-2 whitespace-pre-wrap break-words text-sm text-text-strong">{application.comment}</p>}
    {(application.passwordHint || application.submittedBy) && <p className="mt-2 break-words text-xs text-text-muted">{facts(application.passwordHint && `Indice du mot de passe : ${application.passwordHint}`, application.submittedBy && `Ajoutée par ${application.submittedBy}`)}</p>}
    {(portal || onEdit) && <div className="mt-2 flex flex-wrap gap-x-5">
      {onEdit && <button type="button" data-write="" disabled={disabled} onClick={onEdit} aria-label={`Modifier ${application.course || 'la candidature'}`} className={`inline-flex min-h-11 items-center gap-1.5 rounded text-sm font-medium text-brand hover:underline disabled:opacity-50 ${focus}`}><PencilIcon size={14} />Modifier</button>}
      {portal && <a href={portal} target="_blank" rel="noopener noreferrer" className={`inline-flex min-h-11 items-center rounded text-sm font-medium text-brand hover:underline ${focus}`}>Portail de l’université</a>}
    </div>}
  </li>;
}

/**
 * A student's applications: see, add and edit them. The one interface for it,
 * in a window from Admission and in the page of Operations.
 */
export default function ApplicationsWorkspace({ studentId, version = 0, onDirty, onCount, onLoaded }) {
  const { canWrite } = useAuth();
  const [data, setData] = useState(null), [error, setError] = useState('');
  const [favorites, setFavorites] = useState(null), [planned, setPlanned] = useState(null), [partial, setPartial] = useState(false);
  const [courses, setCourses] = useState(null), [catalogFailed, setCatalogFailed] = useState(false);
  const [picked, setPicked] = useState(''); // the source the user clicked
  const [form, setForm] = useState(null), [selected, setSelected] = useState(null); // form: null while no course is chosen
  const [courseOpen, setCourseOpen] = useState(false), [separate, setSeparate] = useState(false);
  const [busy, setBusy] = useState(false), [saveError, setSaveError] = useState(''), [notice, setNotice] = useState('');
  const baseline = useRef(''), generation = useRef(0), panel = useRef(null), loaded = useRef(onLoaded);
  loaded.current = onLoaded;

  const load = useCallback(async () => {
    const current = ++generation.current;
    setError('');
    try { const result = await applicationsApi(studentId); if (generation.current === current) { setData(result); loaded.current?.(result.student); } }
    catch (err) { if (generation.current === current) { setData(null); setError(applicationErrorText(err)); } }
  }, [studentId]);
  useEffect(() => { load(); return () => { generation.current += 1; }; }, [load, version]);
  useEffect(() => {
    if (!canWrite) return;
    const controller = new AbortController(), { signal } = controller;
    const student = new URLSearchParams({ studentId });
    const missing = set => () => { if (!signal.aborted) { set([]); setPartial(true); } };
    getJson(`/api/courses?${new URLSearchParams({ favoritesFor: studentId })}`, signal).then(result => setFavorites(result.favorites)).catch(missing(setFavorites));
    getJson(`/api/pre-candidatures?${student}`, signal).then(result => setPlanned(result.rows)).catch(missing(setPlanned));
    getJson('/api/courses', signal).then(result => setCourses(result.courses.map(readCourse))).catch(() => { if (!signal.aborted) setCatalogFailed(true); });
    return () => controller.abort();
  }, [studentId, canWrite]);
  const proposed = useMemo(() => favorites && planned && candidateChoices(favorites, planned), [favorites, planned]);
  // Opens on the candidate's choices, or on the catalogue when there are none.
  const source = picked || (proposed && !proposed.length ? 'catalog' : 'candidate');

  const dirty = !!form && JSON.stringify(form) !== baseline.current;
  useEffect(() => { onDirty?.(dirty || busy); }, [dirty, busy]);
  useEffect(() => {
    if (!dirty) return;
    const warn = event => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const reset = () => { setForm(null); setSelected(null); setSaveError(''); setSeparate(false); if (source === 'manual') setPicked(''); };
  const leave = action => { if (!busy && (!dirty || window.confirm('Abandonner cette saisie ?'))) action(); };
  const change = values => { setForm(old => ({ ...old, ...values })); setSeparate(false); setSaveError(''); };
  const open = (values, application, showCourse) => {
    setForm(values); setSelected(application); setCourseOpen(showCourse); setSeparate(false); setSaveError(''); setNotice('');
    baseline.current = JSON.stringify(values);
    panel.current?.scrollIntoView({ block: 'nearest' });
  };
  const choose = course => { const values = { ...newApplication(), ...applicationFromCourse(course, data.choices) }; open(values, null, !values.university || !values.language || !values.degree); };
  const edit = application => leave(() => {
    const values = Object.fromEntries(Object.keys(newApplication()).map(key => [key, application[key] || '']));
    open(values, application, !['university', 'course', 'language', 'degree'].every(key => values[key]));
  });
  const chooseSource = key => leave(() => { reset(); setPicked(key); setNotice(''); if (key === 'manual') open(newApplication(), null, true); });

  const duplicate = !!form && !!data?.applications.some(item => item.id !== selected?.id && sameApplication(item, form));
  const submit = async event => {
    event.preventDefault();
    if (busy || !data || (duplicate && !separate)) return;
    setBusy(true); setSaveError('');
    const current = generation.current;
    try {
      const { application } = await applicationsApi(studentId, form, separate, selected);
      if (generation.current !== current) return;
      const applications = selected ? data.applications.map(item => item.id === application.id ? application : item) : [application, ...data.applications];
      setData({ ...data, applications });
      if (!selected) onCount?.(applications.length);
      reset(); setNotice(selected ? 'Modifications enregistrées.' : `Candidature ajoutée : ${application.course}.`);
    } catch (err) { if (generation.current === current) setSaveError(applicationErrorText(err.status ? err : {}, true)); }
    finally { setBusy(false); }
  };

  if (error) return <div className="space-y-3"><ErrorMessage>{error}</ErrorMessage><button type="button" className={buttonClass} onClick={load}>Réessayer</button></div>;
  if (!data) return <p role="status" className="p-8 text-center text-sm text-text-muted">Chargement des candidatures…</p>;
  const isAdded = course => data.applications.some(item => sameCourse(item, course));
  return <div className={canWrite ? 'grid grid-cols-1 items-start gap-5 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]' : ''}>
    {canWrite && <section ref={panel} aria-label="Ajouter une candidature" className="min-w-0 scroll-mt-4 space-y-4">
      {notice && <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-800">{notice}</p>}
      {!selected && <Sources value={source} onChange={chooseSource} candidateCount={proposed ? proposed.length : null} catalogCount={courses ? courses.length : null} />}
      {form && <form onSubmit={submit} className="space-y-5"><h3 className="font-semibold text-text-strong">{selected ? 'Modifier la candidature' : 'Nouvelle candidature'}</h3><fieldset disabled={busy} className="space-y-5">
            <ApplicationTimeline form={form} choices={data.choices} onChange={change} courseOpen={courseOpen} onOpenCourse={() => setCourseOpen(true)} onChangeCourse={selected || source === 'manual' ? undefined : () => leave(reset)}>
              {duplicate && <div className="space-y-2 rounded-xl bg-amber-50 p-4 text-sm text-amber-900"><p>Cette candidature existe déjà pour cet étudiant.</p><label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="h-5 w-5" checked={separate} onChange={event => setSeparate(event.target.checked)} />{selected ? 'Enregistrer quand même' : 'L’ajouter quand même'}</label></div>}
            </ApplicationTimeline>
            {saveError && <div className="space-y-2"><ErrorMessage>{saveError}</ErrorMessage><button type="button" className={buttonClass} onClick={() => { if (selected) reset(); else setSaveError(''); load(); }}>Actualiser la liste</button></div>}
            {!selected && <p className="text-xs text-text-muted">La candidature est enregistrée dans JEEXPERT. Rien n’est envoyé à l’université.</p>}
            <div className="sticky -bottom-5 -mx-1 flex flex-wrap justify-end gap-2 bg-surface px-1 pb-5 pt-3"><button type="button" className={buttonClass} onClick={() => leave(reset)}>Annuler</button>
              <button type="submit" data-write="" className={primaryClass} disabled={duplicate && !separate}>{busy ? 'Enregistrement…' : selected ? 'Enregistrer' : 'Enregistrer la candidature'}</button></div>
      </fieldset></form>}
      {/* Hidden rather than removed while a form is open: the search and filters are still there for the next one. */}
      <div className={form ? 'hidden' : 'space-y-4'}>{source === 'manual' ? null : source === 'candidate' ? <>
        {partial && <ErrorMessage>Une partie des choix du candidat n’a pas pu être chargée.</ErrorMessage>}
        {!proposed ? <p role="status" className="p-6 text-center text-sm text-text-muted">Chargement des choix du candidat…</p>
        : proposed.length ? <CourseBrowser key="candidate" courses={proposed} isAdded={isAdded} onChoose={choose} />
        : <div className="space-y-3 rounded-xl bg-canvas p-6 text-center text-sm text-text-muted"><p>Ce candidat n’a pas encore de favori ni de pré-candidature.</p><button type="button" className={buttonClass} onClick={() => chooseSource('catalog')}>Ouvrir le catalogue</button></div>}</>
      : catalogFailed ? <ErrorMessage>Le catalogue est indisponible. Vous pouvez ajouter la formation à la main.</ErrorMessage>
      : !courses ? <p role="status" className="p-6 text-center text-sm text-text-muted">Chargement du catalogue…</p>
      : <CourseBrowser key="catalog" courses={courses} isAdded={isAdded} onChoose={choose} />}</div>
    </section>}
    <section aria-label="Candidatures de l’étudiant" className="min-w-0 space-y-3 rounded-2xl bg-canvas p-3 md:sticky md:top-0">
      <h3 className="font-semibold text-text-strong">Ses candidatures ({data.applications.length})</h3>
      {data.applications.length ? <ul className="space-y-2">{data.applications.map(application => <ApplicationCard key={application.id} application={application} active={selected?.id === application.id} disabled={busy} onEdit={canWrite ? () => edit(application) : undefined} />)}</ul>
      : <p className="rounded-xl border border-dashed border-border-strong p-6 text-center text-sm text-text-muted">{canWrite ? 'Aucune pour le moment. Choisissez une formation pour commencer.' : 'Aucune candidature pour cet étudiant.'}</p>}
    </section>
  </div>;
}
