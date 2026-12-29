import { useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import AppSidebar from './AppSidebar.jsx';
import AppHeader from './AppHeader.jsx';
import { PAGE_TITLES } from '../../lib/navigation.js';
import { commercialPath } from '../../lib/commercialAccess.js';
import { TasksWorkspaceProvider, useTasksWorkspace } from '../../contexts/TasksWorkspaceContext.jsx';
import { PageRefreshProvider } from '../../contexts/PageRefreshContext.jsx';
import Toast from '../Toast.jsx';
import ReadOnlyAccess from '../ReadOnlyAccess.jsx';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { BookingNotificationsProvider } from '../../contexts/BookingNotificationsContext.jsx';

const COLLAPSE_KEY = 'jeexpert:sidebar:collapsed';

function WorkspaceToast() {
  const { toast, hideToast } = useTasksWorkspace();
  return <Toast message={toast} onClose={hideToast} />;
}

// Team-wide lists (tickets, booking alerts) are not loaded for a Commercial, who has no page showing them.
function TeamWorkspace({ children }) {
  return <TasksWorkspaceProvider><BookingNotificationsProvider>{children}<WorkspaceToast /></BookingNotificationsProvider></TasksWorkspaceProvider>;
}
const CrmWorkspace = ({ children }) => children;

export default function AppShell() {
  const location = useLocation();
  const { user } = useAuth();
  const [collapsed, setCollapsed] = useState(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem(COLLAPSE_KEY) === '1';
  });
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    localStorage.setItem(COLLAPSE_KEY, collapsed ? '1' : '0');
  }, [collapsed]);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const title = location.pathname.startsWith('/students/') && location.pathname.endsWith('/documents') ? 'Student documents' : PAGE_TITLES[location.pathname] || 'JEExpert';

  if (user.isCommercial && !commercialPath(location.pathname)) return <Navigate to="/operations/crm" replace />;
  const Workspace = user.isCommercial ? CrmWorkspace : TeamWorkspace;
  return (
    <PageRefreshProvider>
      <Workspace>
        <div className="flex h-screen overflow-hidden bg-canvas">
          <AppSidebar
            collapsed={collapsed}
            onToggleCollapse={() => setCollapsed((v) => !v)}
            mobileOpen={mobileOpen}
            onCloseMobile={() => setMobileOpen(false)}
          />
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <AppHeader title={title} onOpenMobileSidebar={() => setMobileOpen(true)} />
            <ReadOnlyAccess />
            <main className="min-h-0 min-w-0 flex-1 overflow-y-auto pb-24">
              <Outlet />
            </main>
          </div>
        </div>
      </Workspace>
    </PageRefreshProvider>
  );
}
