// Single source of truth for the sidebar's nav items and the header's page
// titles, so both stay in sync as pages are added.
import {
  BookOpenIcon,
  CalendarIcon,
  ChartBarIcon,
  FolderIcon,
  GraduationCapIcon,
  HomeIcon,
  InfoIcon,

  KeyIcon,
  ListChecksIcon,
  PhoneIcon,
  TrendingUpIcon,
  UsersIcon,
  WalletIcon,
  WrenchIcon,
} from '../components/icons.jsx';

// Items without a `section` render in the main list as before. Items sharing
// a `section` value are grouped under an uppercase divider with that label —
// used to keep internal tooling (Operations) visually separate from the
// client-pipeline pages above it.
export const NAV_ITEMS = [
  { path: '/human-resources', label: 'Human ressources', icon: UsersIcon, matchPrefix: true, adminOnly: true },
  { path: '/', label: 'Overview', icon: HomeIcon },
  { path: '/todo', label: 'To do', icon: ListChecksIcon },

  { path: '/ticketing', label: 'Ticketing', icon: FolderIcon },
  { path: '/notes', label: 'Notes', icon: ListChecksIcon },
  { path: '/information', label: 'Information', icon: InfoIcon },
  { path: '/education', label: 'Education', icon: UsersIcon, adminOnly: true },
  { path: '/operations/crm', label: 'CRM', icon: PhoneIcon },
  { path: '/prospects', label: 'Students', icon: UsersIcon },
  { path: '/universities', label: 'Universities', icon: GraduationCapIcon },
  { path: '/courses', label: 'Courses', icon: BookOpenIcon },
  { path: '/bookings', label: 'Bookings', icon: CalendarIcon },
  { path: '/accounts', label: 'Client Accounts', icon: KeyIcon },
  { path: '/jeexpert-access', label: 'JEEXPERT Access', icon: KeyIcon, section: 'Operations' },
  { path: '/finance', label: 'Payments', icon: WalletIcon },
  { path: '/expenses', label: 'Expenses', icon: ChartBarIcon },
  { path: '/performance', label: 'Performance', icon: TrendingUpIcon },
  { path: '/visa', label: 'Visa', icon: FolderIcon, matchPrefix: true },
  {
    path: '/operations',
    label: 'Operations',
    icon: WrenchIcon,
    matchPrefix: true,
    section: 'Operations',
  },
];

export const PAGE_TITLES = {
  '/human-resources': 'Human ressources',
  '/human-resources/recruitment': 'Candidatures',
  '/human-resources/shifts': 'Shift',
  '/education': 'Education',
  '/ticketing': 'Ticketing',
  '/notes': 'Notes',
  '/information': 'Information',
  '/admin/users': 'Users',
  '/': 'Overview',
  '/todo': 'To do',
  '/prospects': 'Students',
  '/universities': 'Universities',
  '/courses': 'Courses',
  '/bookings': 'Bookings',
  '/accounts': 'Client Accounts',
  '/jeexpert-access': 'JEEXPERT Access',
  '/finance': 'Payments',
  '/expenses': 'Expenses',
  '/performance': 'Performance',
  '/visa': 'Visa',
  '/visa/classement': 'Visa',
  '/visa/modeles': 'Visa',
  '/operations': 'Operations',
  '/operations/crm': 'CRM',
  '/operations/visa-checker': 'Visa Checker',
  '/operations/preparation': 'Préparation',
  '/operations/mailing': 'Mailing',
  '/operations/documents': 'Documents',
  '/operations/prospection': 'Prospection',
  '/operations/application': 'Application',
  '/operations/admission-documents': 'Admission documents',
  '/operations/integration': 'Integration',
  '/operations/proposal-italy': 'Proposal — Italy',
  '/operations/orientation-italy': 'Orientation — Italy',
};
