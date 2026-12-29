import { cycleStart, daysBetween, formatDay, STATUSES, statusOf } from '../../lib/universities.js';

const MONTHS = ['sept.', 'oct.', 'nov.', 'déc.', 'janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.'];

/** One dot per call, at its opening date, from September to July. */
export default function CallTimeline({ rows, shownIds, today, onPick }) {
  const start = cycleStart(today), from = `${start}-09-01`, to = `${start + 1}-08-01`;
  const total = daysBetween(from, to), left = date => (daysBetween(from, date) / total) * 100;
  const weeks = new Map();
  const dots = rows.filter(row => row.opening && row.opening >= from && row.opening < to).sort((a, b) => a.opening.localeCompare(b.opening)).map(row => {
    const week = Math.floor(daysBetween(from, row.opening) / 7), level = weeks.get(week) ?? 0;
    weeks.set(week, level + 1);
    return { row, level, x: ((week * 7 + 3.5) / total) * 100 };
  });
  const height = Math.max(3, ...weeks.values()) * 16 + 12;
  const outside = rows.length - dots.length;
  return <div className="space-y-3 border-t border-border p-4">
    <div className="overflow-x-auto scroll-thin"><div className="min-w-[680px] px-2">
      <div className="relative border-b border-border-strong" style={{ height }}>
        {MONTHS.map((month, index) => index > 0 && <span key={month} aria-hidden="true" className="absolute inset-y-0 border-l border-border" style={{ left: `${left(`${start + (index > 3 ? 1 : 0)}-${String(((index + 8) % 12) + 1).padStart(2, '0')}-01`)}%` }} />)}
        {today >= from && today < to && <span className="absolute inset-y-0 z-10 border-l-2 border-[#B83232]" style={{ left: `${left(today)}%` }}><span className="absolute left-1 top-0 whitespace-nowrap bg-surface/90 px-1 text-xs font-semibold text-[#B83232]">Aujourd’hui</span></span>}
        {dots.map(({ row, level, x }) => {
          const label = `${row.name}${row.call ? `, ${row.call}` : ''} · ouverture ${row.estimated ? '≈ ' : ''}${formatDay(row.opening, today)} · ${statusOf(row.status).label}`;
          return <button key={row.id} type="button" title={label} aria-label={label} onClick={() => onPick(row)}
            className="absolute z-20 h-3.5 w-3.5 -translate-x-1/2 rounded-full border-2 border-white transition hover:scale-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-navy"
            style={{ left: `${x}%`, bottom: 2 + level * 16, background: statusOf(row.status).dot, opacity: shownIds.has(row.id) ? 1 : 0.18 }} />;
        })}
      </div>
      <div className="flex text-xs text-text-muted" aria-hidden="true">{MONTHS.map(month => <span key={month} className="flex-1 pt-1.5">{month}</span>)}</div>
    </div></div>
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-muted">
      {STATUSES.filter(status => status.key !== 'unknown').map(status => { const count = rows.filter(row => row.status === status.key).length; return count > 0 && <li key={status.key} className="flex items-center gap-1.5"><span aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ background: status.dot }} />{status.label} ({count})</li>; })}
      {outside > 0 && <li>{outside} sans point : date inconnue ou hors période</li>}
    </ul>
  </div>;
}
