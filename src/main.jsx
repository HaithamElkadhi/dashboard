import RecruitmentPage from './pages/RecruitmentPage.jsx';
import HumanResourcesPage from './pages/HumanResourcesPage.jsx';
import ShiftsPage from './pages/ShiftsPage.jsx';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { AuthProvider } from './contexts/AuthContext.jsx';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import './index.css';
import AppShell from './components/layout/AppShell.jsx';
import ComingSoonPage from './components/layout/ComingSoonPage.jsx';
import HomePage from './pages/HomePage.jsx';
import ProspectsPage from './pages/ProspectsPage.jsx';
import TicketingPage from './pages/TicketingPage.jsx';
import StudentDocumentsPage from './pages/StudentDocumentsPage.jsx';
import TodoPage from './pages/TodoPage.jsx';
import FinancePage from './pages/FinancePage.jsx';
import FinanceDocumentPage from './pages/FinanceDocumentPage.jsx';
import AccountsPage from './pages/AccountsPage.jsx';
import JeexpertAccessPage from './pages/JeexpertAccessPage.jsx';
import ExpensesPage from './pages/ExpensesPage.jsx';
import PerformancePage from './pages/PerformancePage.jsx';
import BookingsPage from './pages/BookingsPage.jsx';
import VisaGuidePage from './pages/visa/VisaGuidePage.jsx';
import VisaClassementPage from './pages/visa/VisaClassementPage.jsx';
import VisaModelesPage from './pages/visa/VisaModelesPage.jsx';
import DocumentsPage from './pages/operations/DocumentsPage.jsx';
import OperationsPage from './pages/OperationsPage.jsx';
import VisaCheckerPage from './pages/operations/VisaCheckerPage.jsx';
import PreparationPage from './pages/operations/PreparationPage.jsx';
import MailingPage from './pages/operations/MailingPage.jsx';
import FacebookAdsPage from './pages/operations/FacebookAdsPage.jsx';
import ProposalItalyPage from './pages/operations/ProposalItalyPage.jsx';
import OrientationItalyPage from './pages/operations/OrientationItalyPage.jsx';
import ApplicationPage from './pages/operations/ApplicationPage.jsx';
import AdmissionDocumentsPage from './pages/operations/AdmissionDocumentsPage.jsx';
import IntegrationPage from './pages/operations/IntegrationPage.jsx';
import NotesPage from './pages/NotesPage.jsx';
import InformationPage from './pages/InformationPage.jsx';
import AdminUsersPage from './pages/AdminUsersPage.jsx';
import EducationPage from './pages/EducationPage.jsx';
import UniversitiesPage from './pages/UniversitiesPage.jsx';
import CoursesPage from './pages/CoursesPage.jsx';
import AdmissionPage from './pages/AdmissionPage.jsx';

// Production only: keep the worker away from Vite's development server.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' })
      .catch((error) => console.warn('PWA registration failed:', error));
  });
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider><Routes>
        <Route element={<AppShell />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/human-resources" element={<HumanResourcesPage />} />
          <Route path="/human-resources/recruitment" element={<RecruitmentPage />} />
          <Route path="/human-resources/shifts" element={<ShiftsPage />} />
          <Route path="/prospects" element={<ProspectsPage />} />
          <Route path="/students/:studentId/documents" element={<StudentDocumentsPage />} />
          <Route path="/bookings" element={<BookingsPage />} />
          <Route path="/ticketing" element={<TicketingPage />} />
          <Route path="/todo" element={<TodoPage />} />
          <Route path="/tasks" element={<Navigate to="/todo" replace />} />
          <Route path="/finance" element={<FinancePage />} />
          <Route path="/finance/paiements/:paiementId/document" element={<FinanceDocumentPage />} />
          <Route path="/accounts" element={<AccountsPage />} />
          <Route path="/jeexpert-access" element={<JeexpertAccessPage />} />
          <Route path="/admin/users" element={<AdminUsersPage />} />
          <Route path="/education" element={<EducationPage />} />
          <Route path="/universities" element={<UniversitiesPage />} />
          <Route path="/courses" element={<CoursesPage />} />
          <Route path="/admission" element={<AdmissionPage />} />
          <Route path="/expenses" element={<ExpensesPage />} />
          <Route path="/performance" element={<PerformancePage />} />
          <Route path="/visa" element={<VisaGuidePage />} />
          <Route path="/visa/classement" element={<VisaClassementPage />} />
          <Route path="/visa/modeles" element={<VisaModelesPage />} />
          <Route path="/operations/documents" element={<DocumentsPage />} />
          <Route path="/operations" element={<OperationsPage />} />
          <Route path="/operations/visa-checker" element={<VisaCheckerPage />} />
          <Route path="/operations/preparation" element={<PreparationPage />} />
          <Route path="/operations/mailing" element={<MailingPage />} />
          <Route path="/operations/prospection" element={<Navigate to="/operations/crm?source=LOST2026" replace />} />
          <Route path="/operations/crm" element={<FacebookAdsPage />} />
          {/* Old address, kept so saved links still work. */}
          <Route path="/operations/facebook-ads" element={<Navigate to="/operations/crm" replace />} />
          <Route path="/operations/application" element={<ApplicationPage />} />
          <Route path="/operations/admission-documents" element={<AdmissionDocumentsPage />} />
          <Route path="/operations/integration" element={<IntegrationPage />} />
          <Route path="/information" element={<InformationPage />} />
          <Route path="/notes" element={<NotesPage />} />
          <Route path="/operations/proposal-italy" element={<ProposalItalyPage />} />
          <Route path="/operations/orientation-italy" element={<OrientationItalyPage />} />
          <Route path="*" element={<ComingSoonPage title="Page introuvable" />} />
        </Route>
      </Routes></AuthProvider>
    </BrowserRouter>
  </React.StrictMode>
);
