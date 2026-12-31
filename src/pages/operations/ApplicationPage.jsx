import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import ApplicationsWorkspace from '../../components/applications/ApplicationsWorkspace.jsx';
import StudentPicker from '../../components/documents/StudentPicker.jsx';
import { ErrorMessage, buttonClass } from '../../components/prospection/controls.jsx';
import { usePageRefreshRegistration } from '../../contexts/PageRefreshContext.jsx';
import { fetchProspectsForSearch } from '../../lib/airtable.js';

/** Operations > Application: choose a student, then the same interface as the Admission window. */
export default function ApplicationPage() {
  const [params, setParams] = useSearchParams();
  const studentId = params.get('student') || '';
  const [students, setStudents] = useState([]), [searchError, setSearchError] = useState('');
  const [version, setVersion] = useState(0), [lastUpdated, setLastUpdated] = useState(null);
  const dirty = useRef(false);
  const loadStudents = useCallback(async () => { try { setSearchError(''); setStudents(await fetchProspectsForSearch()); } catch { setSearchError('Impossible de charger les étudiants.'); } }, []);
  useEffect(() => { loadStudents(); }, [loadStudents]);
  const refresh = useCallback(() => setVersion(value => value + 1), []);
  usePageRefreshRegistration({ lastUpdated, refresh, loading: false });
  const mayLeave = () => !dirty.current || window.confirm('Abandonner cette saisie ?');
  const choose = id => { if (id !== studentId && mayLeave()) { dirty.current = false; setParams({ student: id }); } };
  return <div className="mx-auto max-w-7xl space-y-4 px-4 py-6 sm:px-8">
    <Link to="/operations" onClick={event => { if (!mayLeave()) event.preventDefault(); }} className="text-sm text-brand hover:underline">← Operations</Link>
    <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
      <StudentPicker students={students} value={studentId} onChange={choose} />
      {searchError && <div className="mt-3 space-y-2"><ErrorMessage>{searchError}</ErrorMessage><button type="button" className={buttonClass} onClick={loadStudents}>Réessayer</button></div>}
    </section>
    {studentId ? <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
      <ApplicationsWorkspace key={studentId} studentId={studentId} version={version} onDirty={value => { dirty.current = value; }} onLoaded={() => setLastUpdated(new Date())} />
    </section> : <p className="rounded-xl border border-dashed border-border p-8 text-center text-text-muted">Choisissez un étudiant pour voir ses candidatures.</p>}
  </div>;
}
