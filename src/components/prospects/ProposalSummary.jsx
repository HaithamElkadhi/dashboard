import { proposalSections } from '../../lib/proposalItaly/sections.js';
import { BookOpenIcon, GraduationCapIcon, UserIcon } from '../icons.jsx';

const STYLE = {
  'Student information': [UserIcon, 'bg-indigo-50 text-indigo-600'],
  'Current status': [UserIcon, 'bg-sky-50 text-sky-600'],
  Diplomas: [GraduationCapIcon, 'bg-violet-50 text-violet-600'],
};

// Read-only view of the student file (same content as the PDF), shown first in
// the Students → Proposal popup.
export default function ProposalSummary({ data }) {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      {proposalSections(data).map(({ title, rows }) => {
        const [Icon, tone] = STYLE[title] || [BookOpenIcon, 'bg-emerald-50 text-emerald-600'];
        return (
          <section key={title} className="rounded-2xl border border-border bg-surface">
            <header className="flex items-center gap-2.5 border-b border-border px-4 py-3">
              <span className={`flex h-7 w-7 items-center justify-center rounded-lg ${tone}`}>
                <Icon size={14} />
              </span>
              <h3 className="text-sm font-semibold text-text-strong">{title}</h3>
            </header>
            <dl className="grid gap-x-6 gap-y-3 p-4 sm:grid-cols-2">
              {rows.map(([label, value], index) => (
                <div key={`${label}-${index}`} className={value.length > 60 ? 'sm:col-span-2' : ''}>
                  <dt className="text-[11px] font-medium uppercase tracking-wide text-text-muted">{label}</dt>
                  <dd className={`mt-0.5 whitespace-pre-line break-words text-sm ${value ? 'text-text-strong' : 'text-text-muted'}`}>
                    {value || '—'}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        );
      })}
    </div>
  );
}
