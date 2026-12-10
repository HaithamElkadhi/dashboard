import { ThumbsUpIcon, HelpCircleIcon, XCircleIcon } from '../icons.jsx';
import { qualification } from '../../lib/facebookAds.js';

const pill = 'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-semibold';

export const STATUS_STYLES = {
  'Intéressé': { icon: ThumbsUpIcon, className: 'border-emerald-200 bg-emerald-50 text-emerald-800' },
  'Hésite': { icon: HelpCircleIcon, className: 'border-amber-200 bg-amber-50 text-amber-800' },
  'Non intéressé': { icon: XCircleIcon, className: 'border-red-200 bg-red-50 text-red-700' },
};

export function StatusBadge({ status }) {
  const style = STATUS_STYLES[status];
  if (!style) return <span className="text-text-muted">—</span>;
  return <span className={`${pill} ${style.className}`}><style.icon size={14} />{status}</span>;
}

const QUALIFICATION = {
  qualified: { label: 'Qualifié', className: 'border-emerald-200 bg-emerald-50 text-emerald-800', title: 'Moins de 35 ans et au moins le Bac' },
  unqualified: { label: 'Non qualifié', className: 'border-red-200 bg-red-50 text-red-700', title: '35 ans ou plus, ou pas de Bac' },
  incomplete: { label: 'À compléter', className: 'border-border bg-canvas text-text-muted', title: 'Âge manquant' },
};

export function QualificationBadge({ lead }) {
  const style = QUALIFICATION[qualification(lead)];
  return <span className={`${pill} ${style.className}`} title={style.title}>{style.label}</span>;
}
