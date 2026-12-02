import { getVisaBadge } from '../../lib/visaChecker.js';

export default function VisaStatusBadges({ status, username }) {
  if (!status) return null;

  return (
    <span className="inline-flex flex-wrap gap-1">
      {status.split('\n').filter(Boolean).map((line, index) => {
        const { label, color } = getVisaBadge(line);
        const details = username ? `${username} · ${line}` : line;

        return (
          <span key={index} tabIndex={0} aria-label={`${label} · ${details}`}
            className={`group relative inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${color}`}>
            {label}
            <span aria-hidden="true"
              className="pointer-events-none absolute bottom-full right-0 z-10 mb-1 hidden w-max max-w-56 rounded-md border border-border bg-surface px-2 py-1 text-left font-normal text-text-strong shadow-md group-hover:block group-focus:block">
              {details}
            </span>
          </span>
        );
      })}
    </span>
  );
}
