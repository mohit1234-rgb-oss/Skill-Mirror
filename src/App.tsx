import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { ProtectedRoute } from './components/ProtectedRoute.tsx';
import { AppProvider } from './context/AppContext.tsx';
import { AdminDashboardPage } from './pages/admin/AdminDashboardPage.tsx';
import { AssessmentsPage } from './pages/app/AssessmentsPage.tsx';
import { AssistantPage } from './pages/app/AssistantPage.tsx';
import { CareerPrepPage } from './pages/app/CareerPrepPage.tsx';
import { DashboardPage } from './pages/app/DashboardPage.tsx';
import { IndustryRadarPage } from './pages/app/IndustryRadarPage.tsx';
import { JobsPage } from './pages/app/JobsPage.tsx';
import { MatchingPage } from './pages/app/MatchingPage.tsx';
import { OnboardingPage } from './pages/app/OnboardingPage.tsx';
import { PortfolioPage } from './pages/app/PortfolioPage.tsx';
import { ProfileSkillsPage } from './pages/app/ProfileSkillsPage.tsx';
import { ProgressPage } from './pages/app/ProgressPage.tsx';
import { ResourcesPage } from './pages/app/ResourcesPage.tsx';
import { SkillGapPage } from './pages/app/SkillGapPage.tsx';
import { StudyPlannerPage } from './pages/app/StudyPlannerPage.tsx';
import { AdminLoginPage, LoginPage, RegisterPage } from './pages/public/AuthPages.tsx';
import {
  AboutPage,
  FeaturesPage,
  HowItWorksPage,
  PrivacyPage,
  TermsPage,
} from './pages/public/InfoPages.tsx';
import { LandingPage } from './pages/public/LandingPage.tsx';
import { CareersPage } from './pages/shared/CareersPage.tsx';

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <BrowserRouter>
          <Routes>
            {/* Public Marketing & Legal Routes */}
            <Route path="/" element={<LandingPage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/features" element={<FeaturesPage />} />
            <Route path="/how-it-works" element={<HowItWorksPage />} />
            <Route path="/careers" element={<CareersPage />} />
            <Route path="/careers/:slug" element={<CareersPage />} />
            <Route path="/privacy" element={<PrivacyPage />} />
            <Route path="/terms" element={<TermsPage />} />

            {/* Authentication Routes */}
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/admin/login" element={<AdminLoginPage />} />

            {/* Protected Student Workspace Routes */}
            <Route
              path="/app/onboarding"
              element={
                <ProtectedRoute>
                  <OnboardingPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/dashboard"
              element={
                <ProtectedRoute>
                  <DashboardPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/profile"
              element={
                <ProtectedRoute>
                  <ProfileSkillsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/assessments"
              element={
                <ProtectedRoute>
                  <AssessmentsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/careers"
              element={
                <ProtectedRoute>
                  <CareersPage inWorkspace />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/careers/:slug"
              element={
                <ProtectedRoute>
                  <CareersPage inWorkspace />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/matching"
              element={
                <ProtectedRoute>
                  <MatchingPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/skill-gap"
              element={
                <ProtectedRoute>
                  <SkillGapPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/resources"
              element={
                <ProtectedRoute>
                  <ResourcesPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/study-planner"
              element={
                <ProtectedRoute>
                  <StudyPlannerPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/progress"
              element={
                <ProtectedRoute>
                  <ProgressPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/industry-radar"
              element={
                <ProtectedRoute>
                  <IndustryRadarPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/portfolio"
              element={
                <ProtectedRoute>
                  <PortfolioPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/jobs"
              element={
                <ProtectedRoute>
                  <JobsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/career-prep"
              element={
                <ProtectedRoute>
                  <CareerPrepPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/app/assistant"
              element={
                <ProtectedRoute>
                  <AssistantPage />
                </ProtectedRoute>
              }
            />

            {/* Role-Gated Administrator Route */}
            <Route
              path="/admin"
              element={
                <ProtectedRoute requireAdmin>
                  <AdminDashboardPage />
                </ProtectedRoute>
              }
            />

            {/* Fallback */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AppProvider>
    </ErrorBoundary>
  );
}
