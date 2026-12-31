import { CheckIcon } from '../icons.jsx';
import { Field, inputClass } from '../prospection/controls.jsx';
import { DEGREE_SHORT, LANGUAGE_LABELS, STATUS_LABELS, withStatus } from '../../lib/applications.js';

const link = 'min-h-11 rounded px-1 text-sm font-medium text-brand hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand';
const facts = (...values) => values.filter(Boolean).join(' · ');

/** One choice among a few, shown as buttons rather than a menu to open. */
function Choices({ label, name, values, labels, value, onChange }) {
  return <fieldset><legend className="mb-1.5 text-sm font-medium text-text-strong">{label}</legend>
    <div className="flex flex-wrap gap-2">{values.map(item => <label key={item} className={`flex min-h-11 cursor-pointer items-center rounded-lg border px-4 text-sm font-medium transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand ${value === item ? 'border-navy bg-navy text-white' : 'border-border text-text-strong hover:bg-canvas'}`}>
      <input type="radio" required className="sr-only" name={name} checked={value === item} onChange={() => onChange(item)} />{labels[item] || item}
    </label>)}</div></fieldset>;
}

/** One stage of the application. The line to the next stage takes the colour of what is done. */
function Step({ number, title, hint, done, waiting, last, children }) {
  return <li className={`relative flex gap-4 ${last ? '' : 'pb-6'}`}>
    {!last && <span aria-hidden="true" className={`absolute bottom-0 left-[17px] top-9 w-0.5 ${done ? 'bg-emerald-500' : 'bg-border'}`} />}
    <span aria-hidden="true" className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 text-sm font-bold ${done ? 'border-emerald-500 bg-emerald-500 text-white' : waiting ? 'border-border bg-surface text-text-muted' : 'border-navy bg-surface text-navy'}`}>{done ? <CheckIcon size={18} /> : number}</span>
    <div className="min-w-0 flex-1 space-y-3 pt-1.5"><div><h4 className="font-semibold text-text-strong">{title}</h4>{hint && <p className="text-xs text-text-muted">{hint}</p>}</div>{children}</div>
  </li>;
}

/** An application as it happens: the course, sending it, the answer of the university, then the details. */
export default function ApplicationTimeline({ form, choices, onChange, courseOpen, onOpenCourse, onChangeCourse, children }) {
  const input = (key, props) => <input maxLength={props?.type === 'date' ? undefined : 1000} className={inputClass} value={form[key]} onChange={event => onChange({ [key]: event.target.value })} {...props} />;
  const setStatus = status => onChange(withStatus(form, status));
  const available = values => values.filter(value => choices.status.includes(value));
  const answered = ['Admitted', 'Rejected'].includes(form.status), sent = answered || form.status === 'Submitted';
  const complete = ['course', 'university', 'language', 'degree'].every(key => form[key].trim());
  return <ol>
    <Step number={1} title="Formation" done={complete}>
      {courseOpen ? <div className="space-y-4">
        <Field label="Formation">{input('course', { required: true })}</Field>
        <div className="grid gap-4 sm:grid-cols-2"><Field label="Université">{input('university', { required: true })}</Field><Field label="Ville (facultatif)">{input('city')}</Field></div>
        <div className="grid gap-4 sm:grid-cols-2"><Choices label="Langue" name="language" values={choices.language} labels={LANGUAGE_LABELS} value={form.language} onChange={language => onChange({ language })} />
          <Choices label="Niveau" name="degree" values={choices.degree} labels={DEGREE_SHORT} value={form.degree} onChange={degree => onChange({ degree })} /></div>
      </div> : <div className="rounded-xl bg-canvas px-4 pb-1 pt-3">
        <p className="break-words font-semibold text-text-strong">{form.course}</p><p className="break-words text-sm text-text-muted">{facts(form.university, form.city)}</p>
        <p className="mt-1 text-xs text-text-muted">{facts(DEGREE_SHORT[form.degree] || form.degree, LANGUAGE_LABELS[form.language] || form.language)}</p>
        <div className="-mx-1 flex flex-wrap gap-x-4">{onChangeCourse && <button type="button" onClick={onChangeCourse} className={link}>Changer</button>}<button type="button" onClick={onOpenCourse} className={link}>Corriger</button></div>
      </div>}
      {children}
    </Step>
    <Step number={2} title="Envoi de la candidature" done={sent && !!form.candidacyDate}>
      <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
        <Choices label="La candidature est" name="sending" values={available(['Proposal', 'Submitted'])} labels={STATUS_LABELS} value={sent ? 'Submitted' : form.status} onChange={value => { if (value === 'Proposal' || !sent) setStatus(value); }} />
        {(sent || form.candidacyDate) && <div className="w-44"><Field label={sent ? 'Envoyée le' : 'Date de candidature'}>{input('candidacyDate', { type: 'date', required: sent })}</Field></div>}
      </div>
    </Step>
    <Step number={3} title="Réponse de l’université" done={answered} waiting={!sent} hint={sent ? undefined : 'Disponible une fois la candidature envoyée.'}>
      {sent && <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
        <Choices label="Résultat" name="answer" values={available(['Submitted', 'Admitted', 'Rejected'])} labels={{ ...STATUS_LABELS, Submitted: 'En attente' }} value={form.status} onChange={setStatus} />
        {(answered || form.answerDate) && <div className="w-44"><Field label="Reçue le (facultatif)">{input('answerDate', { type: 'date', min: form.candidacyDate || undefined })}</Field></div>}
      </div>}
    </Step>
    <Step number={4} title="Détails" hint="Facultatif" done={!!(form.portalUrl || form.passwordHint || form.comment)} last>
      <div className="grid gap-4 sm:grid-cols-2"><Field label="Adresse du portail">{input('portalUrl', { type: 'url', placeholder: 'https://…' })}</Field><Field label="Indice du mot de passe">{input('passwordHint', { autoComplete: 'off' })}</Field></div>
      <Field label="Commentaire"><textarea rows={2} maxLength={10000} className={inputClass} value={form.comment} onChange={event => onChange({ comment: event.target.value })} /></Field>
    </Step>
  </ol>;
}
