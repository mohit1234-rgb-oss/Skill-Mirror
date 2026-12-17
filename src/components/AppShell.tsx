import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { sendEmailVerification } from 'firebase/auth';
import {
  BarChart3,
  BookOpen,
  BriefcaseBusiness,
  CalendarCheck,
  ClipboardCheck,
  Compass,
  FileCheck2,
  FolderKanban,
  GitCompare,
  LayoutDashboard,
  LogOut,
  MailCheck,
  Menu,
  MessageSquareText,
  Radar,
  ShieldCheck,
  SlidersHorizontal,
  UserCircle,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';

interface AppShellProps {
  title: string;
  breadcrumb: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}

export function AppShell({ title, breadcrumb, actions, children }: AppShellProps) {
  const { user, firebaseUser, workspace, error: workspaceError, clearError, logout, refreshWorkspace } = useApp();
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [verifyNotice, setVerifyNotice] = useState<string | null>(null);
  const [sendingVerify, setSendingVerify] = useState(false);

  const isAdmin = user?.role === 'admin';

  const studentNav = [
    { to: '/app/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/app/profile', label: 'Profile & Skills', icon: UserCircle },
    { to: '/app/assessments', label: 'Skill Assessments', icon: ClipboardCheck },
    { to: '/app/careers', label: 'Career Catalogue', icon: Compass },
    { to: '/app/matching', label: 'Career Matching', icon: GitCompare },
    { to: '/app/industry-radar', label: 'Industry Radar', icon: Radar },
    { to: '/app/skill-gap', label: 'Skill-Gap Analysis', icon: SlidersHorizontal },
    { to: '/app/resources', label: 'Resource Library', icon: BookOpen },
    { to: '/app/study-planner', label: 'Study Planner', icon: CalendarCheck },
    { to: '/app/portfolio', label: 'Portfolio & Projects', icon: FolderKanban },
    { to: '/app/jobs', label: 'Live Jobs Hub', icon: BriefcaseBusiness },
    { to: '/app/career-prep', label: 'Resume & Interviews', icon: FileCheck2 },
    { to: '/app/progress', label: 'Progress Tracking', icon: BarChart3 },
    { to: '/app/assistant', label: 'AI Career Assistant', icon: MessageSquareText },
  ];

  const adminNav = [
    { to: '/admin', label: 'Admin Overview', icon: ShieldCheck },
    ...studentNav,
  ];

  const navItems = isAdmin ? adminNav : studentNav;

  async function handleResendVerification() {
    if (!firebaseUser) return;
    setSendingVerify(true);
    setVerifyNotice(null);
    try {
      await sendEmailVerification(firebaseUser);
      setVerifyNotice('Verification email sent. Check your inbox and click Refresh Status once confirmed.');
    } catch (err) {
      setVerifyNotice(err instanceof Error ? err.message : 'Unable to resend verification email right now.');
    } finally {
      setSendingVerify(false);
    }
  }

  async function handleRefreshVerification() {
    if (!firebaseUser) return;
    setSendingVerify(true);
    setVerifyNotice(null);
    try {
      await firebaseUser.reload();
      await refreshWorkspace();
      if (firebaseUser.emailVerified) {
        setVerifyNotice(null);
      } else {
        setVerifyNotice('Email still shows unverified. Please click the verification link in your inbox.');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('auth/network-request-failed')) {
        setVerifyNotice('Network request to Firebase Auth failed. Check your connection and try again.');
      } else {
        setVerifyNotice('Unable to refresh verification status right now. Please try again shortly.');
      }
    } finally {
      setSendingVerify(false);
    }
  }

  async function handleLogout() {
    await logout();
    navigate('/');
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:sticky lg:top-0 lg:h-screen w-64 shrink-0 bg-[#0f1b33] text-slate-200 border-r border-slate-800">
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800/80">
          <Link
            to="/"
            className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap"
          >
            SkillMirror
          </Link>
        </div>

        <nav aria-label="Workspace navigation" className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active =
              location.pathname === item.to ||
              (item.to !== '/admin' && location.pathname.startsWith(`${item.to}/`));
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {!isAdmin && workspace?.profile && !workspace.profile.onboardingCompleted && (
          <div className="mx-3 mb-3 p-3.5 rounded-lg bg-slate-800/80 border border-slate-700 text-xs space-y-2">
            <p className="font-semibold text-white">Finish Onboarding</p>
            <p className="text-slate-300 leading-relaxed">
              Complete your profile setup ({workspace.profileCompletion.percentage}%) to sharpen career matching.
            </p>
            <Link
              to="/app/onboarding"
              className="inline-block text-teal-300 font-semibold hover:text-teal-200 underline underline-offset-2"
            >
              Resume setup
            </Link>
          </div>
        )}

        <div className="p-4 border-t border-slate-800 space-y-3">
          <div className="flex items-center gap-2.5 text-xs">
            {workspace?.profile?.photoUrl && (
              <img
                src={workspace.profile.photoUrl}
                alt={user?.fullName || 'Student'}
                className="w-8 h-8 rounded-full object-cover border border-slate-700 shrink-0 bg-slate-800"
              />
            )}
            <div className="min-w-0">
              <p className="font-semibold text-white truncate">{user?.fullName}</p>
              <p className="text-slate-400 truncate">{user?.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setSidebarOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] bg-[#0f1b33] text-slate-200 flex flex-col h-full">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800">
              <span className="font-display text-lg font-bold text-white">SkillMirror</span>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                aria-label="Close workspace navigation"
                className="w-10 h-10 flex items-center justify-center rounded-lg text-slate-300 hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = location.pathname === item.to;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => setSidebarOpen(false)}
                    className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium ${
                      active ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-800">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-sm font-medium text-white bg-slate-800 hover:bg-slate-700"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200 h-16 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden inline-flex items-center justify-center w-11 h-11 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <p className="text-xs text-slate-500 truncate">{breadcrumb}</p>
              <h1 className="font-display text-lg font-bold text-slate-900 truncate">{title}</h1>
            </div>
          </div>

          {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
        </header>

        {firebaseUser && !firebaseUser.emailVerified && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 sm:px-6 lg:px-8 py-3">
            <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-950">
              <div className="flex items-start sm:items-center gap-2.5">
                <MailCheck className="w-4 h-4 text-amber-700 shrink-0 mt-0.5 sm:mt-0" />
                <div>
                  <span className="font-semibold">Verify your email address ({firebaseUser.email})</span>
                  <span className="text-amber-800 ml-1.5">
                    to keep account recovery active. {verifyNotice ? verifyNotice : ''}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleResendVerification}
                  disabled={sendingVerify}
                  className="px-3 py-1.5 rounded-md bg-white border border-amber-300 font-semibold text-amber-900 hover:bg-amber-100 transition-colors whitespace-nowrap shrink-0"
                >
                  {sendingVerify ? 'Sending...' : 'Resend Email'}
                </button>
                <button
                  type="button"
                  onClick={handleRefreshVerification}
                  disabled={sendingVerify}
                  className="px-3 py-1.5 rounded-md bg-amber-900 text-white font-semibold hover:bg-amber-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
                >
                  {sendingVerify ? 'Checking...' : 'Refresh Status'}
                </button>
              </div>
            </div>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {workspaceError && (
            <div
              role="alert"
              className="mb-5 p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-center justify-between gap-3"
            >
              <span>{workspaceError}</span>
              <button
                type="button"
                onClick={clearError}
                className="px-2.5 py-1 rounded border border-rose-300 font-semibold hover:bg-rose-100 shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
