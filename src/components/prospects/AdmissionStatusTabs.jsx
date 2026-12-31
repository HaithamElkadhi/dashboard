import { NO_ADMISSION } from '../../lib/candidateStatuses.js';

// Same look as the status buttons of the CRM.
const TABS = [
  ['all', 'Tous', 'bg-[#06284A]', 'bg-[#E4F4FC] text-[#06284A] shadow-[inset_0_-4px_0_#06284A]'],
  ['Ready', 'Ready', 'bg-[#2C7FB8]', 'bg-[#E3F0FA] text-[#0B4A78] shadow-[inset_0_-4px_0_#2C7FB8]'],
  ['Applied', 'Applied', 'bg-[#EDB02B]', 'bg-[#FFF4DB] text-[#6B4300] shadow-[inset_0_-4px_0_#EDB02B]'],
  ['Admitted', 'Admitted', 'bg-[#217A50]', 'bg-[#E1F3E8] text-[#17603D] shadow-[inset_0_-4px_0_#217A50]'],
  [NO_ADMISSION, 'Sans statut', 'bg-[#AAB7CC]', 'bg-[#EDF1F6] text-[#23384C] shadow-[inset_0_-4px_0_#8397A9]'],
];

export default function AdmissionStatusTabs({ counts, value, onChange, loading }) {
  return <div role="group" aria-label="Filtrer par statut d’admission" className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-5">
    {TABS.map(([id, label, dot, open]) => <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}
      className={`px-3.5 py-3 text-left transition first:col-span-2 focus-visible:relative focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand sm:first:col-span-1 ${value === id ? open : 'bg-surface text-text-strong hover:bg-canvas'}`}>
      <span className={`flex items-center gap-2 text-sm ${value === id ? 'font-semibold' : 'font-medium'}`}><span className={`h-2.5 w-2.5 rounded-[3px] ${dot}`} aria-hidden="true" />{label}</span>
      <span className="mt-1 flex items-baseline gap-2"><b className="text-2xl font-semibold leading-tight text-[#06284A]">{loading ? '—' : counts[id]}</b>
        {id !== 'all' && !loading && <span className="text-xs text-text-muted">{counts.all ? Math.round((counts[id] / counts.all) * 100) : 0} %</span>}</span>
    </button>)}
  </div>;
}
