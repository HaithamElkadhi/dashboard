import { useEffect, useMemo, useState } from 'react';
import { fetchProspectsForSearch } from '../../../lib/airtable.js';

const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const LIMIT = 6;

/** Search an existing student, or start a new file from a name. */
export default function StudentPicker({ onOpen, onCreate }) {
  const [students, setStudents] = useState(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState('');

  useEffect(() => {
    let alive = true;
    fetchProspectsForSearch().then((r) => alive && setStudents(r)).catch((err) => alive && setError(err.message || 'Impossible de charger les étudiants.'));
    return () => { alive = false; };
  }, []);

  const found = useMemo(() => (students || []).filter((s) => norm([s.fullName, s.email, s.phone].join(' ')).includes(norm(query.trim()))), [students, query]);

  const create = (e) => {
    e.preventDefault();
    if (name.trim()) onCreate(name.trim());
    else setNameError('Saisis le nom de l’étudiant.');
  };

  return (
    <div className="two">
      <section className="card">
        <h2>Chercher un étudiant</h2>
        <input className="search" type="search" placeholder="Nom, e-mail ou téléphone" aria-label="Chercher un étudiant" value={query} onChange={(e) => setQuery(e.target.value)} />
        {error && <p className="err" role="alert">{error}</p>}
        {!error && !students && <p className="muted gap">Chargement…</p>}
        {students && (
          <ul className="list">
            {found.slice(0, LIMIT).map((s) => (
              <li key={s.id}>
                <span className="n"><b>{s.fullName}</b><span className="small muted">{[s.email, s.phone].filter(Boolean).join(' · ')}</span></span>
                <button type="button" className="btn" aria-label={`Ouvrir ${s.fullName}`} onClick={() => onOpen(s.id)}>Ouvrir</button>
              </li>
            ))}
            {found.length === 0 && <li className="muted">Aucun étudiant trouvé.</li>}
            {found.length > LIMIT && <li className="small muted">{found.length - LIMIT} autres : précise ta recherche.</li>}
          </ul>
        )}
      </section>
      {/* data-write on the button only: the search stays open to read-only users */}
      <section className="card">
        <h2>Nouvel étudiant</h2>
        <form onSubmit={create}>
          <label className="lab gap" htmlFor="oiNewName">Nom complet</label>
          <input id="oiNewName" className="search flat" autoComplete="off" data-write="" value={name} onChange={(e) => { setName(e.target.value); setNameError(''); }} aria-describedby="oiNewErr" />
          <p className="err" id="oiNewErr" role="alert">{nameError}</p>
          <button className="btn p gap" type="submit" data-write="">Créer le dossier</button>
        </form>
      </section>
    </div>
  );
}
