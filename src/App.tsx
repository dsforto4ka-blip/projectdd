import { useEffect } from 'react';
import {
  BrowserRouter,
  HashRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router-dom';
import { AnimatePresence, MotionConfig } from 'motion/react';
import { AuthProvider } from './hooks/useAuth';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Layout } from './components/Layout';
import { PageTransition, ScrollToTop } from './components/MotionPrimitives';
import { ProtectedRoute } from './components/ProtectedRoute';
import { LandingPage } from './pages/LandingPage';
import { AuthPage } from './pages/AuthPage';
import { OnboardingPage } from './pages/OnboardingPage';
import { ParentConsentPage } from './pages/ParentConsentPage';
import { JobBoardPage } from './pages/JobBoardPage';
import { PostJobPage } from './pages/PostJobPage';
import { JobDetailPage } from './pages/JobDetailPage';
import { ContractsPage } from './pages/ContractsPage';
import { ContractDetailPage } from './pages/ContractDetailPage';
import { MessagesPage } from './pages/MessagesPage';
import { ProfilePage } from './pages/ProfilePage';
import { AdminPage } from './pages/AdminPage';

const useHashRouting =
  import.meta.env.PROD ||
  (typeof window !== 'undefined' && window.location.hostname.endsWith('.github.io'));

function EmailLinkHandler() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const searchParams =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const finishEmailSignIn =
    params.get('finishEmailSignIn') || searchParams?.get('finishEmailSignIn');

  useEffect(() => {
    if (finishEmailSignIn === '1') {
      navigate('/auth', { replace: true });
    }
  }, [finishEmailSignIn, navigate]);

  return null;
}

function AnimatedRoutes() {
  const location = useLocation();

  return (
    <AnimatePresence mode="wait" initial={false}>
      <Routes location={location} key={location.pathname}>
        <Route
          path="/"
          element={
            <PageTransition>
              <LandingPage />
            </PageTransition>
          }
        />
        <Route
          path="/auth"
          element={
            <PageTransition>
              <AuthPage />
            </PageTransition>
          }
        />
        <Route
          path="/parent-consent"
          element={
            <PageTransition>
              <ParentConsentPage />
            </PageTransition>
          }
        />
        <Route
          path="/jobs"
          element={
            <PageTransition>
              <JobBoardPage />
            </PageTransition>
          }
        />
        <Route
          path="/jobs/:id"
          element={
            <PageTransition>
              <JobDetailPage />
            </PageTransition>
          }
        />
        <Route
          path="/profile/:uid"
          element={
            <PageTransition>
              <ProfilePage />
            </PageTransition>
          }
        />

        <Route
          path="/onboarding"
          element={
            <PageTransition>
              <ProtectedRoute>
                <OnboardingPage />
              </ProtectedRoute>
            </PageTransition>
          }
        />
        <Route
          path="/jobs/new"
          element={
            <PageTransition>
              <ProtectedRoute requireActive>
                <PostJobPage />
              </ProtectedRoute>
            </PageTransition>
          }
        />
        <Route
          path="/contracts"
          element={
            <PageTransition>
              <ProtectedRoute requireActive>
                <ContractsPage />
              </ProtectedRoute>
            </PageTransition>
          }
        />
        <Route
          path="/contracts/:id"
          element={
            <PageTransition>
              <ProtectedRoute requireActive>
                <ContractDetailPage />
              </ProtectedRoute>
            </PageTransition>
          }
        />
        <Route
          path="/messages"
          element={
            <PageTransition>
              <ProtectedRoute requireActive>
                <MessagesPage />
              </ProtectedRoute>
            </PageTransition>
          }
        />
        <Route
          path="/profile"
          element={
            <PageTransition>
              <ProtectedRoute>
                <ProfilePage />
              </ProtectedRoute>
            </PageTransition>
          }
        />
        <Route
          path="/admin"
          element={
            <PageTransition>
              <ProtectedRoute requireAdmin>
                <AdminPage />
              </ProtectedRoute>
            </PageTransition>
          }
        />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AnimatePresence>
  );
}

export default function App() {
  const Router = useHashRouting ? HashRouter : BrowserRouter;

  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <AuthProvider>
          <Router>
            <ScrollToTop />
            <EmailLinkHandler />
            <Layout>
              <AnimatedRoutes />
            </Layout>
          </Router>
        </AuthProvider>
      </MotionConfig>
    </ErrorBoundary>
  );
}
