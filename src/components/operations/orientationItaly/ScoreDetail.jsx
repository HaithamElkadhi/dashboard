import Modal from '../../Modal.jsx';

/** Criteria and alerts behind the score. `r` comes from computeScore(). */
export default function ScoreDetail({ r, ready, onClose }) {
  if (!ready) {
    return (
      <Modal title="Score" onClose={onClose} size="sm">
        <p className="text-sm text-text-strong">Le score s’affiche dès que tu as un diplôme, une langue et le niveau visé.</p>
      </Modal>
    );
  }
  return (
    <Modal title={`Score ${r.total}/100 · ${r.band}`} onClose={onClose} size="lg">
      <div className="oi stackF">
        {r.criteria.map((c) => (
          <div className="crit" key={c.k}>
            <div className="line"><b>{c.k}</b><span className="push">{c.p} / {c.m}</span></div>
            <i><u style={{ width: `${(c.p / c.m) * 100}%` }} /></i>
            <span className="small muted">{c.n.replace(/ None\b/, ' : niveau à préciser')}</span>
          </div>
        ))}
        {r.alerts.length > 0 && <div><h3>À renforcer</h3><ul className="dots">{r.alerts.map((a) => <li key={a.title} title={a.detail}>{a.title}</li>)}</ul></div>}
        <p className="small muted">Estimation interne de compatibilité, pas une garantie d’admission.</p>
      </div>
    </Modal>
  );
}
