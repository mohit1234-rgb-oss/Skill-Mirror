import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';

export function PublicShell({ children }: { children: React.ReactNode }) {
  const { user } = useApp();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navLinks = [
    { to: '/about', label: 'About' },
    { to: '/features', label: 'Features' },
    { to: '/how-it-works', label: 'How It Works' },
    { to: '/careers', label: 'Careers' },
  ];

  const primaryDestination = user
    ? user.role === 'admin'
      ? '/admin'
      : '/app/dashboard'
    : '/register';

  const primaryLabel = user ? 'Open Workspace' : 'Get Started';

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Clean single-line brand wordmark */}
          <Link
            to="/"
            className="text-xl font-bold tracking-tight text-[#0f1b33] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 rounded"
          >
            SkillMirror
          </Link>

          {/* Zone 2: Concise single-line navigation links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600"
          >
            {navLinks.map((link) => {
              const active = location.pathname === link.to;
              return (
                <Link
                  key={link.to}
                  to={link.to}
                  className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#0f1b33] hover:underline underline-offset-4 ${
                    active ? 'text-[#0f1b33] font-semibold underline' : ''
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
            {!user && (
              <Link
                to="/login"
                className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#0f1b33] hover:underline underline-offset-4 ${
                  location.pathname === '/login' ? 'text-[#0f1b33] font-semibold underline' : ''
                }`}
              >
                Sign In
              </Link>
            )}
          </nav>

          {/* Zone 3: Single primary CTA + Mobile toggle */}
          <div className="flex items-center gap-3 shrink-0">
            <Link
              to={primaryDestination}
              className="hidden sm:inline-flex items-center justify-center px-4 py-2 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
            >
              {primaryLabel}
            </Link>
            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-expanded={mobileOpen}
              aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="md:hidden inline-flex items-center justify-center w-11 h-11 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div className="md:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-2">
            {navLinks.map((link) => (
              <Link
                key={link.to}
                to={link.to}
                onClick={() => setMobileOpen(false)}
                className="block py-2.5 px-3 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100"
              >
                {link.label}
              </Link>
            ))}
            {!user && (
              <Link
                to="/login"
                onClick={() => setMobileOpen(false)}
                className="block py-2.5 px-3 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100"
              >
                Sign In
              </Link>
            )}
            <Link
              to={primaryDestination}
              onClick={() => setMobileOpen(false)}
              className="block w-full text-center py-2.5 px-4 rounded-lg text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700"
            >
              {primaryLabel}
            </Link>
          </div>
        )}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="bg-[#0b1324] text-slate-300 border-t border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-8 pb-8 border-b border-slate-800">
            <div className="md:col-span-2 space-y-3">
              <p className="font-display text-lg font-bold text-white">SkillMirror</p>
              <p className="text-sm text-slate-400 max-w-md leading-relaxed">
                AI-assisted career exploration, transparent skill-gap diagnostics, and personalized study planning designed for engineering students at MIT Academy of Engineering (MITAOE), Maharashtra, and adaptable across engineering institutions.
              </p>
              <p className="text-xs text-slate-500">
                Independent student-oriented platform. Not officially affiliated with MITAOE. Does not guarantee employment, internships, or placements.
              </p>
            </div>
            <div className="space-y-2 text-sm">
              <p className="font-semibold text-white">Platform</p>
              <ul className="space-y-2 text-slate-400">
                <li><Link to="/about" className="hover:text-white transition-colors">About SkillMirror</Link></li>
                <li><Link to="/features" className="hover:text-white transition-colors">Features</Link></li>
                <li><Link to="/how-it-works" className="hover:text-white transition-colors">How It Works</Link></li>
                <li><Link to="/careers" className="hover:text-white transition-colors">Career Catalogue</Link></li>
              </ul>
            </div>
            <div className="space-y-2 text-sm">
              <p className="font-semibold text-white">Access & Legal</p>
              <ul className="space-y-2 text-slate-400">
                <li><Link to="/login" className="hover:text-white transition-colors">Student Sign In</Link></li>
                <li><Link to="/register" className="hover:text-white transition-colors">Student Registration</Link></li>
                <li><Link to="/admin/login" className="hover:text-white transition-colors">Administrator Portal</Link></li>
                <li><Link to="/privacy" className="hover:text-white transition-colors">Privacy Policy</Link></li>
                <li><Link to="/terms" className="hover:text-white transition-colors">Terms & Conditions</Link></li>
              </ul>
            </div>
          </div>
          <div className="pt-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-500">
            <p>© {new Date().getFullYear()} SkillMirror. Academic & Career Planning Software.</p>
            <p>Deterministic matching & verified learning pathways.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
