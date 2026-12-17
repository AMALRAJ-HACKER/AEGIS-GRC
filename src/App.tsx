import { useEffect } from 'react';
import { Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { LazyMotion, MotionConfig, domMax } from 'motion/react';
import { AegisMark } from '@/components/brand/AegisMark';
import { useAuth } from '@/hooks/useAuth';
import { useCurrentOrg } from '@/hooks/useOrg';
import { supabase } from '@/lib/supabase';
import { AppShell } from '@/components/layout/AppShell';
import { Spinner } from '@/components/ui/States';
import { LoginPage } from '@/pages/auth/LoginPage';
import { SignupPage } from '@/pages/auth/SignupPage';
import { ResetPasswordPage } from '@/pages/auth/ResetPasswordPage';
import { VerifyPage } from '@/pages/auth/VerifyPage';
import { OnboardingPage } from '@/pages/OnboardingPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { FrameworksPage } from '@/pages/frameworks/FrameworksPage';
import { AddFrameworkPage } from '@/pages/frameworks/AddFrameworkPage';
import { ControlsPage } from '@/pages/frameworks/ControlsPage';
import { ControlDetailPage } from '@/pages/frameworks/ControlDetailPage';
import { RisksPage } from '@/pages/risks/RisksPage';
import { RiskFormPage } from '@/pages/risks/RiskFormPage';
import { RiskDetailPage } from '@/pages/risks/RiskDetailPage';
import { TasksPage } from '@/pages/tasks/TasksPage';
import { TaskFormPage } from '@/pages/tasks/TaskFormPage';
import { TaskDetailPage } from '@/pages/tasks/TaskDetailPage';
import { EvidencePage } from '@/pages/evidence/EvidencePage';
import { EvidenceUploadPage } from '@/pages/evidence/EvidenceUploadPage';
import { EvidenceDetailPage } from '@/pages/evidence/EvidenceDetailPage';
import { AssetsPage } from '@/pages/assets/AssetsPage';
import { VendorsPage } from '@/pages/vendors/VendorsPage';
import { AIAssistantPage } from '@/pages/AIAssistantPage';
import { AgentsPage } from '@/pages/agents/AgentsPage';
import { PentestPage } from '@/pages/pentest/PentestPage';
import { AutomatedChecksPage } from '@/pages/monitoring/AutomatedChecksPage';
import { PentestNewPage } from '@/pages/pentest/PentestNewPage';
import { PentestDetailPage } from '@/pages/pentest/PentestDetailPage';
import { PentestImportPage } from '@/pages/pentest/PentestImportPage';
import { SimulatorPage } from '@/pages/SimulatorPage';
import { ReportsPage } from '@/pages/ReportsPage';
import { AuditLogPage } from '@/pages/AuditLogPage';
import { NotificationsPage } from '@/pages/NotificationsPage';
import { ProfilePage } from '@/pages/ProfilePage';
import { SettingsPage } from '@/pages/SettingsPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { IncidentsPage } from '@/pages/incidents/IncidentsPage';
import { MyWorkPage } from '@/pages/MyWorkPage';
import { PoliciesPage } from '@/pages/policies/PoliciesPage';
import { PolicyDetailPage } from '@/pages/policies/PolicyDetailPage';
import { IncidentDetailPage } from '@/pages/incidents/IncidentDetailPage';
import { PrivacyRequestsPage } from '@/pages/privacy/PrivacyRequestsPage';
import { PrivacyRequestDetailPage } from '@/pages/privacy/PrivacyRequestDetailPage';
import HomePage from '@/pages/HomePage';

function Splash() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-canvas text-navy">
      <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-card border border-line bg-surface text-navy shadow-card">
        <AegisMark size={32} />
      </div>
      <h1 className="font-display text-2xl font-medium tracking-tight">AEGIS GRC</h1>
      <p className="mt-1 text-sm text-ink-muted">Governance, Risk & Compliance</p>
      <div className="mt-8 h-5 w-5 animate-spin rounded-full border-2 border-navy/25 border-t-navy" />
    </div>
  );
}

/** Route guard: session required; signed-in users without an org go to onboarding. */
function Protected({ children }: { children: React.ReactNode }) {
  const { session, loading } = useAuth();
  const { data: orgCtx, isLoading: orgLoading } = useCurrentOrg();
  const location = useLocation();
  const hash = typeof window !== 'undefined' ? window.location.hash : '';
  const isRecovery = hash.includes('type=recovery');

  if (isRecovery) return <Navigate to={`/reset-password${hash}`} replace />;
  if (loading || (session && orgLoading)) return <Splash />;
  if (!session) return <Navigate to="/login" replace state={{ from: location }} />;
  if (orgCtx && !orgCtx.orgId && location.pathname !== '/onboarding') return <Navigate to="/onboarding" replace />;
  if (orgCtx && orgCtx.orgId && location.pathname === '/onboarding') return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
}

function PublicOnly({ children }: { children: React.ReactNode }) {
  const { session, loading } = useAuth();
  const hash = typeof window !== 'undefined' ? window.location.hash : '';
  const isRecovery = hash.includes('type=recovery');

  if (loading) return <Splash />;
  if (session && !isRecovery) return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
}

export default function App() {
  const navigate = useNavigate();

  useEffect(() => {
    const hash = window.location.hash;
    if (hash.includes('type=recovery') && window.location.pathname !== '/reset-password') {
      navigate(`/reset-password${hash}`, { replace: true });
    }

    const { data: authListener } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        navigate('/reset-password', { replace: true });
      }
    });

    return () => {
      authListener.subscription.unsubscribe();
    };
  }, [navigate]);

  return (
    <LazyMotion features={domMax}>
      <MotionConfig reducedMotion="user">
        <Routes>
          <Route path="/" element={<PublicOnly><HomePage /></PublicOnly>} />
          <Route path="/login" element={<PublicOnly><LoginPage /></PublicOnly>} />
          <Route path="/signup" element={<PublicOnly><SignupPage /></PublicOnly>} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/verify" element={<VerifyPage />} />
          <Route path="/onboarding" element={<Protected><OnboardingPage /></Protected>} />
          <Route element={<Protected><AppShell /></Protected>}>
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/my-work" element={<MyWorkPage />} />
            <Route path="/frameworks" element={<FrameworksPage />} />
            <Route path="/frameworks/add" element={<AddFrameworkPage />} />
            <Route path="/controls" element={<ControlsPage />} />
            <Route path="/frameworks/:frameworkId" element={<ControlsPage />} />
            <Route path="/frameworks/:frameworkId/controls/:controlId" element={<ControlDetailPage />} />
            <Route path="/policies" element={<PoliciesPage />} />
            <Route path="/policies/:templateKey" element={<PolicyDetailPage />} />
            <Route path="/incidents" element={<IncidentsPage />} />
            <Route path="/incidents/:incidentId" element={<IncidentDetailPage />} />
            <Route path="/privacy-requests" element={<PrivacyRequestsPage />} />
            <Route path="/privacy-requests/:requestId" element={<PrivacyRequestDetailPage />} />
            <Route path="/risks" element={<RisksPage />} />
            <Route path="/risks/new" element={<RiskFormPage />} />
            <Route path="/risks/:riskId" element={<RiskDetailPage />} />
            <Route path="/risks/:riskId/edit" element={<RiskFormPage />} />
            <Route path="/tasks" element={<TasksPage />} />
            <Route path="/tasks/new" element={<TaskFormPage />} />
            <Route path="/tasks/:taskId" element={<TaskDetailPage />} />
            <Route path="/evidence" element={<EvidencePage />} />
            <Route path="/evidence/upload" element={<EvidenceUploadPage />} />
            <Route path="/evidence/:evidenceId" element={<EvidenceDetailPage />} />
            <Route path="/assets" element={<AssetsPage />} />
            <Route path="/vendors" element={<VendorsPage />} />
            <Route path="/ai" element={<AIAssistantPage />} />
            <Route path="/agents" element={<AgentsPage />} />
            <Route path="/checks" element={<AutomatedChecksPage />} />
            <Route path="/pentest" element={<PentestPage />} />
            <Route path="/pentest/new" element={<PentestNewPage />} />
            <Route path="/pentest/import" element={<PentestImportPage />} />
            <Route path="/pentest/:engagementId" element={<PentestDetailPage />} />
            <Route path="/simulator" element={<SimulatorPage />} />
            <Route path="/reports" element={<ReportsPage />} />
            <Route path="/audit-log" element={<AuditLogPage />} />
            <Route path="/notifications" element={<NotificationsPage />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Route>
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </MotionConfig>
    </LazyMotion>
  );
}
