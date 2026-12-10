import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { usePageRefreshInfo } from '../../contexts/PageRefreshContext.jsx';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { useCurrentUser } from '../../hooks/useCurrentUser.js';
import { relativeTime } from '../../lib/taskDates.js';
import Avatar from '../Avatar.jsx';
import BookingNotificationBell from '../bookings/BookingNotificationBell.jsx';
import AddLeadModal from '../prospects/AddLeadModal.jsx';
import Toast from '../Toast.jsx';
import { MenuIcon, PlusIcon, RefreshIcon } from '../icons.jsx';

export default function AppHeader({ title, onOpenMobileSidebar }) {
  const { lastUpdated, refresh, loading } = usePageRefreshInfo();
  const [currentUser] = useCurrentUser();
  const { canWrite } = useAuth();
  const [addingLead, setAddingLead] = useState(false);
  const [leadSaved, setLeadSaved] = useState(false);
  const navigate = useNavigate();
  const { pathname } = useLocation();

  return (
    <>
    <header className="z-20 shrink-0 border-b border-border bg-surface px-4 py-4 sm:px-8">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileSidebar}
          className="min-h-11 min-w-11 rounded-lg p-2.5 text-text-muted hover:bg-canvas lg:hidden"
          aria-label="Open menu"
        >
          <MenuIcon size={18} />
        </button>

        <h1 className="min-w-0 shrink truncate text-xl font-semibold text-navy sm:text-2xl">
          {title}
        </h1>

        <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
          {refresh && (
            <button
              type="button"
              onClick={() => refresh()}
              disabled={loading}
              title="Actualiser"
              className="hidden items-center gap-1.5 min-h-11 rounded-lg px-3 py-2 text-xs text-text-muted transition hover:bg-canvas disabled:opacity-60 md:inline-flex"
            >
              <RefreshIcon size={12} className={loading ? 'animate-spin' : ''} />
              {lastUpdated ? `Mis à jour ${relativeTime(lastUpdated)}` : 'Actualiser'}
            </button>
          )}

          <BookingNotificationBell />

          <Avatar fullName={currentUser} seed={currentUser} />

          {canWrite && (
            <button data-write=""
              type="button"
              aria-label="Ajouter un lead"
              title="Ajouter un lead"
              onClick={() => { setLeadSaved(false); setAddingLead(true); }}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg bg-brand text-white transition hover:opacity-90"
            >
              <PlusIcon size={20} />
            </button>
          )}

          {pathname === '/ticketing' && (
            <button data-write=""
              type="button"
              aria-label="New ticket"
              onClick={() => navigate('/ticketing?new=1')}
              className="inline-flex items-center min-h-11 min-w-11 justify-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white transition hover:opacity-90"
            >
              <PlusIcon size={18} />
              <span className="hidden sm:inline">New ticket</span>
            </button>
          )}
        </div>
      </div>
    </header>
    {canWrite && addingLead && (
      <AddLeadModal onClose={() => setAddingLead(false)} onSaved={() => {
        setAddingLead(false);
        setLeadSaved(true);
      }} />
    )}
    <Toast message={leadSaved ? 'Lead ajouté dans Prospects.' : ''} onClose={() => setLeadSaved(false)} />
    </>
  );
}
