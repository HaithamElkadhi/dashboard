import { CheckIcon, FileTextIcon } from '../icons.jsx';

export function Step({ number, title, children, sectionRef }) {
  return <section ref={sectionRef} className="scroll-mt-4 rounded-2xl border border-border bg-surface p-5 shadow-sm sm:p-6">
    <h2 className="mb-4 flex items-center gap-3 text-lg font-semibold text-text-strong"><span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand text-sm text-white">{number}</span>{title}</h2>
    {children}
  </section>;
}

export function ChoiceCard({ icon: Icon, title, text, badge, selected, disabled, onClick }) {
  return <button type="button" aria-pressed={selected} disabled={disabled} onClick={onClick} className={`relative flex min-h-[76px] w-full items-start gap-3 rounded-2xl border-2 p-4 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${selected ? 'border-brand bg-sky-50' : 'border-border bg-surface hover:border-accent hover:bg-canvas'}`}>
    <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${selected ? 'bg-brand text-white' : 'bg-sky-100 text-brand'}`}><Icon size={20} /></span>
    <span className="min-w-0 flex-1 pr-5"><strong className="block break-words text-sm font-semibold text-text-strong">{title}</strong><span className="mt-0.5 block break-words text-xs text-text-muted">{text}</span>{badge && <span className="mt-2 inline-block rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-medium text-brand">{badge}</span>}</span>
    {selected && <span className="absolute right-3 top-3 text-brand"><CheckIcon size={18} /></span>}
  </button>;
}

export const fileCount = count => (count ? `${count} fichier${count > 1 ? 's' : ''} joint${count > 1 ? 's' : ''}` : 'Texte seul');

/** The email as the person receives it: plain text, or the designed page of the welcome email. */
export function MailPreview({ from, to, cc, subject, text, html, files }) {
  return <div className="overflow-hidden rounded-2xl border border-border bg-surface">
    <div className="space-y-1 border-b border-border bg-canvas px-4 py-3 text-xs text-text-muted">
      <p className="break-words"><span className="font-medium">De :</span> {from || '…'}</p>
      <p className="break-words"><span className="font-medium">À :</span> {to || '…'}</p>
      {cc && <p className="break-words"><span className="font-medium">CC :</span> {cc}</p>}
    </div>
    <div className="p-4">
      <p className={`break-words text-base font-semibold ${subject ? 'text-text-strong' : 'text-text-muted'}`}>{subject || 'Votre objet'}</p>
      {html ? <iframe title="Aperçu du mail de bienvenue JEEXPERT" sandbox="" referrerPolicy="no-referrer" srcDoc={html} className="mt-3 h-[520px] w-full rounded-lg border border-border bg-white" />
        : <p tabIndex={0} aria-label="Aperçu du message" className={`mt-3 max-h-[520px] overflow-auto whitespace-pre-wrap break-words text-sm leading-relaxed ${text ? 'text-text-strong' : 'text-text-muted'}`}>{text || 'Votre message apparaît ici pendant que vous écrivez.'}</p>}
      {!!files.length && <ul aria-label="Fichiers joints" className="mt-4 flex flex-wrap gap-2 border-t border-border pt-3">{files.map((file, index) => <li key={`${index}-${file.filename}`} className="flex max-w-full items-center gap-1.5 rounded-lg bg-canvas px-2.5 py-1.5 text-xs text-text-strong"><FileTextIcon size={14} className="shrink-0" /><span className="break-all">{file.filename}</span></li>)}</ul>}
    </div>
  </div>;
}
