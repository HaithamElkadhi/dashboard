import { Link } from 'react-router-dom';
import { GraduationCapIcon, ListChecksIcon } from '../components/icons.jsx';
import { useAuth } from '../contexts/AuthContext.jsx';
import { COMMERCIAL_TOOLS } from '../lib/commercialAccess.js';

const TOOLS = [
  { to: '/operations/visa-checker', icon: ListChecksIcon, title: 'Visa Checker', desc: 'Vérifier les statuts Universitaly de plusieurs étudiants.' },
  { to: '/operations/preparation', icon: GraduationCapIcon, title: 'Préparation', desc: 'Sélectionner un étudiant et consulter sa timeline de préparation du dossier.' },
  { to: '/operations/mailing', icon: GraduationCapIcon, title: 'Mailing', desc: 'Modèles personnalisables, pièces jointes, expéditeurs JEEXPERT, CC et historique des envois.' },
  { to: '/operations/documents', icon: GraduationCapIcon, title: 'Documents', desc: 'Visa, Scholarship et Admission : fichiers, ZIP, commentaires et envoi par email.' },
  {
    to: '/operations/integration',
    icon: GraduationCapIcon,
    title: 'Integration',
    desc: 'Follow arrival and settlement steps for students in Italy.',
  },
  {
    to: '/operations/application',
    icon: GraduationCapIcon,
    title: 'Application',
    desc: 'Select a prospect, record a university application and review existing candidatures.',
  },
  {
    to: '/operations/proposal-italy',
    icon: GraduationCapIcon,
    title: 'Proposal — Italy',
    desc: 'Open a student file, create the orientation report and send the proposal.',
  },
  {
    to: '/operations/orientation-italy',
    icon: GraduationCapIcon,
    title: 'Orientation — Italy',
    desc: 'Fill the student file, save it to Airtable and create the orientation report.',
  },
];

export default function OperationsPage() {
  const { user } = useAuth();
  const tools = user.isCommercial ? TOOLS.filter(tool => COMMERCIAL_TOOLS.includes(tool.to)) : TOOLS;
  return (
    <div className="mx-auto max-w-5xl px-4 py-5 sm:px-6 sm:py-6">
      <p className="mb-1 text-sm text-text-muted">Internal tools used day to day, gathered in one place.</p>
      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {tools.map((tool) => (
          <Link
            key={tool.title}
            to={tool.to || '#'}
            aria-disabled={tool.comingSoon || undefined}
            onClick={event => { if (tool.comingSoon) event.preventDefault(); }}
            className="group flex flex-col gap-3 rounded-2xl border border-border bg-surface p-5 shadow-sm transition hover:border-border-strong hover:shadow-md"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand/10 text-brand">
              <tool.icon size={18} />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-text-strong">{tool.title}</h2>
              <p className="mt-1 text-xs text-text-muted">{tool.desc}</p>
              {tool.comingSoon && <span className="mt-3 inline-block rounded-full bg-canvas px-3 py-1 text-xs text-text-muted">Coming soon</span>}
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
