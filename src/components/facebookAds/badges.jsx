import { ThumbsUpIcon, HelpCircleIcon, XCircleIcon, CheckIcon, XIcon, ArchiveIcon } from '../icons.jsx';
import { qualification } from '../../lib/facebookAds.js';

export const STATUS_STYLES = {
  'Intéressé': { icon: ThumbsUpIcon, className: 'border-emerald-200 bg-emerald-50 text-emerald-800' },
  'Hésite': { icon: HelpCircleIcon, className: 'border-amber-200 bg-amber-50 text-amber-800' },
  'Non intéressé': { icon: XCircleIcon, className: 'border-red-200 bg-red-50 text-red-700' },
  'Perdu': { icon: ArchiveIcon, className: 'border-slate-300 bg-slate-100 text-slate-700' },
};

const STATUS_FILL = {
  'Intéressé': 'bg-[#CBEBDA] text-[#17603D]',
  'Hésite': 'bg-[#FFE1A0] text-[#6B4300]',
  'Non intéressé': 'bg-[#F7D3D6] text-[#8F1F2B]',
  'Facturé': 'bg-[#CFE6F8] text-[#0B4A78]',
  'Payé': 'bg-[#217A50] text-white',
  'Perdu': 'bg-[#DDE2E8] text-[#3B4754]',
};

export function StatusBadge({ status }) {
  if (!STATUS_FILL[status]) return <span className="whitespace-nowrap text-text-muted">Pas encore défini</span>;
  return <span className={`inline-flex whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-semibold ${STATUS_FILL[status]}`}>{status}</span>;
}

const round = 'grid h-5 w-5 shrink-0 place-items-center rounded-full';
const QUALIFICATION = {
  qualified: { label: 'Qualifié', text: 'text-text-strong', icon: <span className={`${round} bg-[#217A50] text-white`}><CheckIcon size={12} /></span>, title: 'Moins de 35 ans et au moins le Bac' },
  unqualified: { label: 'Non qualifié', text: 'text-text-strong', icon: <span className={`${round} bg-[#B83232] text-white`}><XIcon size={12} /></span>, title: '35 ans ou plus, ou pas de Bac' },
  incomplete: { label: 'À qualifier', text: 'text-text-muted', icon: <span className={`${round} border-2 border-dashed border-text-muted`} />, title: 'Âge manquant' },
};

export function QualificationBadge({ lead }) {
  const { label, text, icon, title } = QUALIFICATION[qualification(lead)];
  return <span className={`inline-flex items-center gap-2.5 whitespace-nowrap ${text}`} title={lead.forcedQualification ? 'Choisi par l’équipe' : title}>{icon}
    <span className="text-left">{label}{lead.forcedQualification && <span className="block text-xs text-text-muted">Forcé</span>}</span></span>;
}
