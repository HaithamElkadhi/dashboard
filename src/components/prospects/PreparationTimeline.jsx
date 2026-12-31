import PreparationDeposit from './PreparationDeposit.jsx';
import PreparationDv from './PreparationDv.jsx';
import PreparationTest from './PreparationTest.jsx';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { useEffect, useState } from 'react';
import PreparationIdentity from './PreparationIdentity.jsx';
import PreparationTranslation from './PreparationTranslation.jsx';

const steps = [
  { title: 'Identifiants', description: 'Vérifier les comptes et les accès créés pour le candidat.' },
  { title: 'Mousad9a', description: 'Vérifier quels diplômes et relevés doivent être authentifiés.' },
  { title: 'Traduction', description: 'Confirmer les pièces à traduire et la langue attendue avant de contacter un traducteur assermenté.' },
  { title: 'IELTS, CISIA ou équivalent', description: 'Vérifier le justificatif de langue ou le test d’admission exigé par la formation.' },
  { title: 'Déclaration de valeur ou CIMEA', description: 'Confirmer auprès de l’établissement le justificatif de diplôme accepté.' },
  { title: 'Dépôt du dossier', description: 'Déposer les fichiers dans le portail étudiant ou prendre rendez-vous pour apporter le dossier au bureau.' },
];

export default function PreparationTimeline({ prospect, onUpdated }) {
  const { canWrite } = useAuth();
  const [mousad9a, setMousad9a] = useState(null);
  const [mousad9aError, setMousad9aError] = useState('');
  const [savingMousad9a, setSavingMousad9a] = useState(false);
  const [mousad9aRevision, setMousad9aRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setMousad9a(null);
    setMousad9aError('');
    fetch('/api/admission-documents?' + new URLSearchParams({ studentId: prospect.id, preparation: '1' }), { signal: controller.signal, cache: 'no-store' })
      .then(async response => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Vérification indisponible.');
        if (!controller.signal.aborted) {
          setMousad9a({ id: prospect.id, done: result.mousad9aDone === true });
        }
      })
      .catch(error => { if (!controller.signal.aborted) setMousad9aError(error.message) });
    return () => controller.abort();
  }, [prospect.id, mousad9aRevision]);

  async function toggleMousad9a() {
    if (!canWrite || savingMousad9a || mousad9a?.id !== prospect.id) return;
    setSavingMousad9a(true);
    setMousad9aError('');
    try {
      const response = await fetch('/api/admission-documents', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'save-mousad9a', studentId: prospect.id, done: !mousad9a.done, expected: mousad9a.done }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Enregistrement non confirmé.');
      setMousad9a({ id: prospect.id, done: result.mousad9aDone === true });
      onUpdated?.();
    } catch (error) { setMousad9aError(error.message); }
    finally { setSavingMousad9a(false); }
  }
  const mousad9aDone = mousad9a?.id === prospect.id && mousad9a.done;
  return (
      <ol className="space-y-3">
        {steps.map(({ title, description }, index) => index === 0 ? (
          <li key={title}><PreparationIdentity number={index + 1} key={prospect.id} studentId={prospect.id} onUpdated={onUpdated} /></li>
        ) : index === 2 ? (
          <li key={title}><PreparationTranslation number={index + 1} key={prospect.id} studentId={prospect.id} onUpdated={onUpdated} /></li>
        ) : index === 3 ? (
          <li key={title}><PreparationTest number={index + 1} key={prospect.id} studentId={prospect.id} onUpdated={onUpdated} /></li>
        ) : index === 4 ? (
          <li key={title}><PreparationDv number={index + 1} key={prospect.id} studentId={prospect.id} onUpdated={onUpdated} /></li>
        ) : index === 5 ? (
          <li key={title}><PreparationDeposit number={index + 1} key={prospect.id} studentId={prospect.id} onUpdated={onUpdated} /></li>
        ) : (
          <li
            key={title}
            className="relative flex items-start gap-3 before:absolute before:bottom-[-12px] before:left-[15px] before:top-4 before:w-0.5 before:bg-[#80C4EA] last:before:hidden"
          >
            <span aria-hidden="true" className={`relative flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${mousad9aDone ? "bg-emerald-600 text-white" : "bg-[#E8F4FB] text-sm text-[#173B65]"}`}>
              {index + 1}
            </span>
            <div className="min-w-0 flex-1 rounded-xl border border-border p-3">
              <h3 className="text-sm font-semibold text-text-strong">{title}</h3>
              <p className="mt-1 text-sm text-text-muted">{description}</p>
              {index === 1 && (
                <div className="mt-2">
                  <p className={mousad9aDone ? 'text-sm font-medium text-emerald-800' : 'text-sm text-text-muted'}>
                    {mousad9a?.id === prospect.id ? mousad9aDone ? 'Fait' : 'Non fait' : 'Vérification du statut…'}
                  </p>
                  {canWrite && <button type="button" disabled={savingMousad9a || mousad9a?.id !== prospect.id} onClick={toggleMousad9a}
                    className="mt-2 min-h-11 rounded-lg border border-border px-4 text-sm font-medium text-navy hover:bg-canvas disabled:opacity-50">
                    {savingMousad9a ? 'Enregistrement…' : mousad9aDone ? 'Marquer non fait' : 'Marquer fait'}
                  </button>}
                  {mousad9aError && <div className="mt-2 text-sm text-red-700"><p role="alert">{mousad9aError}</p><button type="button" disabled={savingMousad9a} className="min-h-11 rounded underline" onClick={() => setMousad9aRevision(value => value + 1)}>Actualiser le statut</button></div>}
                </div>
              )}
            </div>
          </li>
        ))}
      </ol>
  );
}
