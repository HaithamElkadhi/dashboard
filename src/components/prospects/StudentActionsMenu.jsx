import { useAuth } from '../../contexts/AuthContext.jsx';
import {
  EyeIcon, FileCheckIcon, FileTextIcon, FolderIcon, HistoryIcon, ListChecksIcon, PencilIcon,
  PhoneIcon, StarIcon, TeamIcon, TrashIcon, UserIcon, WalletIcon, WhatsAppIcon,
} from '../icons.jsx';
import ActionsMenu from '../ActionsMenu.jsx';
import { formatContactDate } from './ContactLogModal.jsx';

// Every student gets the same actions, whatever their status or the open tab.
// `key` is the handler name in the `actions` prop. `optional`: shown only where the page handles it.
// `write`: hidden from a View account.
const GROUPS = [
  [
    { key: 'onAssign', label: 'Assigner un conseiller', icon: TeamIcon, tone: 'text-indigo-700', optional: true, write: true },
    { key: 'onHistory', label: 'Historique des échanges', icon: HistoryIcon, tone: 'text-teal-700', optional: true,
      hint: (p) => p.lastContact ? `Dernier contact : ${formatContactDate(p.lastContact)}` : 'Aucun contact' },
    { key: 'onFiche', label: 'Fiche client', icon: UserIcon, tone: 'text-navy' },
    { key: 'onEdit', label: 'Modifier', icon: PencilIcon, tone: 'text-sky-700', readOnly: { label: 'Détails', icon: EyeIcon } },
    { key: 'onContact', label: 'Ajouter un contact', icon: PhoneIcon, tone: 'text-teal-700', optional: true },
    { key: 'onWhatsApp', label: 'WhatsApp', icon: WhatsAppIcon, tone: 'text-green-700' },
  ],
  [
    { key: 'onProposal', label: 'Proposal', icon: FileTextIcon, tone: 'text-indigo-700' },
    { key: 'onFavorites', label: 'Formations favorites', icon: StarIcon, tone: 'text-amber-600' },
    { key: 'onCandidature', label: 'Candidature', icon: FileCheckIcon, tone: 'text-violet-700' },
    { key: 'onPreparation', label: 'Préparation', icon: ListChecksIcon, tone: 'text-sky-700' },
    { key: 'onDossier', label: 'Dossier', icon: FolderIcon, tone: 'text-amber-700' },
    { key: 'onBourse', label: 'Bourse', icon: WalletIcon, tone: 'text-emerald-700' },
  ],
  [{ key: 'onDelete', label: 'Supprimer', icon: TrashIcon, tone: 'text-red-700', danger: true, optional: true }],
];

export default function StudentActionsMenu({ prospect, actions }) {
  const { readOnly } = useAuth();
  const groups = GROUPS.map((group) => group.filter((item) => (!item.optional || actions[item.key]) && !(item.write && readOnly)).map((item) => ({
    ...item,
    ...(readOnly && item.readOnly),
    hint: item.hint?.(prospect),
    onSelect: () => actions[item.key]?.(prospect),
  })));
  return <ActionsMenu label={`Actions pour ${prospect.fullName || 'cet étudiant'}`} groups={groups} />;
}
