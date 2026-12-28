import { buttonClass } from '../prospection/controls.jsx';
import { campaignSources } from '../../lib/smartProspection.js';

const frDate = value => new Date(`${value}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
const period = ({ start, end }) => [start && `Du ${frDate(start)}`, end && `${start ? 'au' : 'Jusqu’au'} ${frDate(end)}`].filter(Boolean).join(' ');
const plural = (count, word) => `${count} ${word}${count > 1 ? 's' : ''}`;

/** Goals of one agent in a task: called, interested, booked (value / target). */
export function Objectives({ progress, targets, className = '' }) {
  return <span className={`grid gap-3 ${className}`}>
    {[['called', 'Appelés'], ['interested', 'Intéressés'], ['booked', 'Bookings']].map(([key, label]) => {
      const value = progress[key], goal = targets[key], ok = goal > 0 && value >= goal;
      return <span key={key} className="block min-w-0">
        <span className="flex justify-between gap-2 text-sm"><span className="text-text-muted">{label}</span>
          <span className={`font-semibold ${ok ? 'text-[#17603D]' : 'text-[#06284A]'}`}>{value} / {goal || '—'}{ok ? ' ✓' : ''}</span></span>
        <span className="mt-1.5 block h-2 rounded-full bg-[#DCE5ED]"><span className={`block h-2 rounded-full ${ok ? 'bg-[#217A50]' : 'bg-[#66C6EE]'}`} style={{ width: `${goal ? Math.min(100, (value / goal) * 100) : 0}%` }} /></span>
      </span>;
    })}
  </span>;
}

const SourceTags = ({ campaign }) => campaignSources(campaign).map(source => <span key={source} className="rounded-md bg-[#DDEFF9] px-2 py-0.5 text-xs font-semibold text-[#06284A]">{source}</span>);

/** One card per task of the signed-in agent. */
export default function MyTasks({ tasks, onOpen }) {
  return <section aria-label="Mes tasks" className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
    {tasks.map(task => <button key={task.campaign.id} type="button" onClick={() => onOpen(task.campaign.id)}
      className="flex flex-col gap-4 rounded-xl border border-border bg-surface p-5 text-left transition hover:border-[#66C6EE] hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand">
      <span className="flex w-full items-start justify-between gap-3">
        <span className="min-w-0"><span className="block break-words text-lg font-semibold text-[#06284A]">{task.campaign.name}</span>
          <span className="text-sm text-text-muted">{period(task.campaign)}</span></span>
        <span className="flex flex-wrap justify-end gap-1"><SourceTags campaign={task.campaign} /></span>
      </span>
      <span className="flex items-baseline gap-2 text-sm text-text-muted"><b className="text-3xl font-semibold leading-none text-[#06284A]">{task.due.length}</b>à appeler sur {plural(task.leads.length, 'étudiant')}</span>
      <Objectives progress={task.progress} targets={task.targets} className="w-full" />
      <span className="mt-auto flex w-full items-center justify-between text-sm font-semibold">
        <span className={task.reached ? 'text-[#17603D]' : 'text-text-muted'}>{task.reached ? 'Objectifs atteints' : task.leads.length ? 'En cours' : 'Aucun étudiant'}</span>
        <span className="text-brand">Ouvrir →</span>
      </span>
    </button>)}
  </section>;
}

/** Top of an open task: its goals. The CRM table follows. */
export function TaskHeader({ task, onBack }) {
  const { campaign, due, progress, targets } = task;
  return <section aria-label={`Task ${campaign.name}`} className="space-y-4 rounded-xl border border-border bg-surface p-4 sm:p-5">
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
      <button type="button" className={buttonClass} onClick={onBack}>← Mes tasks</button>
      <div className="min-w-0 flex-1"><h1 className="flex flex-wrap items-center gap-2 text-xl font-semibold text-[#06284A]">{campaign.name}<SourceTags campaign={campaign} /></h1>
        <p className="text-sm text-text-muted">{period(campaign)}</p></div>
      <p className="text-sm text-text-muted"><b className="text-lg font-semibold text-[#06284A]">{due.length}</b> à appeler sur {plural(task.leads.length, 'étudiant')}</p>
    </div>
    <Objectives progress={progress} targets={targets} className="sm:grid-cols-3 sm:gap-8" />
  </section>;
}
