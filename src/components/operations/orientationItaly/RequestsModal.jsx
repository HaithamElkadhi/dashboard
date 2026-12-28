import Modal from '../../Modal.jsx';

/** Orientation answers received without a report yet, newest first. */
export default function RequestsModal({ requests, error, onOpen, onRefresh, onClose }) {
  return (
    <Modal title="Demandes" subtitle="Réponses reçues qui n’ont pas encore de rapport." onClose={onClose} size="lg">
      <div className="oi">
        {error && <p className="err">{error} <button type="button" className="link" onClick={onRefresh}>Réessayer</button></p>}
        {!error && !requests && <p className="muted">Chargement…</p>}
        {!error && requests?.length === 0 && <p>Toutes les demandes ont leur rapport.</p>}
        {!error && requests?.length > 0 && (
          <ul className="list">{requests.map((q) => (
            <li key={q.id}>
              <span className="n">
                <b>{q.fullName || 'Sans nom'}</b>
                <span className="small muted">{[q.receivedAt && `Reçue le ${new Date(q.receivedAt).toLocaleDateString('fr-FR')}`, q.contact, q.promptDate && `prompt du ${q.promptDate.split('-').reverse().join('/')}`].filter(Boolean).join(' · ')}</span>
              </span>
              <span className={`badge ${q.pct === 100 ? 'ok' : ''}`}>Dossier {q.pct} %</span>
              <button type="button" className="btn" aria-label={`Ouvrir ${q.fullName}`} onClick={() => onOpen(q.id)}>Ouvrir</button>
            </li>
          ))}</ul>
        )}
      </div>
    </Modal>
  );
}
