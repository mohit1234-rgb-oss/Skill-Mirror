import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  Compass,
  GitCompare,
  Layers,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import heroImage from '../../assets/images/hero_engineering_studio_1797437406991.jpg';
import workspaceImage from '../../assets/images/study_workspace_desk_1797437405519.jpg';
import { PublicShell } from '../../components/PublicShell.tsx';
import { useApp } from '../../context/AppContext.tsx';
import { SEED_CAREERS, SEED_RESOURCES, SEED_SKILLS } from '../../shared/seedData.ts';

export function LandingPage() {
  const { user, publicCatalog } = useApp();
  const [heroLoaded, setHeroLoaded] = useState(true);
  const [deskLoaded, setDeskLoaded] = useState(true);

  const primaryCta = user ? (user.role === 'admin' ? '/admin' : '/app/dashboard') : '/register';
  const primaryLabel = user ? 'Open Your Workspace' : 'Create Student Account';

  const workflowSteps = [
    { step: '01', title: 'Student Profile', desc: 'Capture your college, branch, coursework, projects, and weekly study hours.' },
    { step: '02', title: 'Skill Inventory', desc: 'Rate skills on a 1–5 proficiency rubric while keeping unassessed skills separate.' },
    { step: '03', title: 'Career Exploration', desc: 'Browse 18 structured engineering careers across four technical domains.' },
    { step: '04', title: 'Weighted Matching', desc: 'Inspect deterministic alignment scores with full weight breakdowns.' },
    { step: '05', title: 'Skill-Gap Analysis', desc: 'See current vs required proficiency ordered by gap, importance, and prerequisites.' },
    { step: '06', title: 'Verified Resources', desc: 'Study directly from curated official documentation, MOOCs, and coding labs.' },
    { step: '07', title: 'Study Planner', desc: 'Generate a realistic weekly schedule capped to your available study hours.' },
    { step: '08', title: 'Track & Reassess', desc: 'Log real task completions, update skill proficiencies, and measure growth.' },
  ];

  const featuredCareers = publicCatalog.careers.slice(0, 6);

  return (
    <PublicShell>
      {/* Hero Section */}
      <section className="bg-[#0f1b33] text-white border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-6">
            <p className="text-xs font-semibold uppercase tracking-widest text-teal-300">
              Built initially for MITAOE engineering students · Open across universities
            </p>
            <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight leading-[1.1] text-white">
              Connect the skills you have to the engineering career you want.
            </h1>
            <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-xl">
              SkillMirror maps your current programming languages, coursework, and projects against structured engineering roles—delivering transparent skill-gap diagnostics, verified learning resources, and weekly study plans without false guarantees.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                to={primaryCta}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <span>{primaryLabel}</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/careers"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-white/10 hover:bg-white/15 border border-white/20 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <Compass className="w-4 h-4 text-teal-300" />
                <span>Explore {publicCatalog.careers.length || SEED_CAREERS.length} Careers</span>
              </Link>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Independent student-oriented platform (not officially affiliated with MIT Academy of Engineering). Alignment scores estimate technical readiness and never guarantee internships or placements.
            </p>
          </div>

          <div className="lg:col-span-6">
            <div className="rounded-xl overflow-hidden border border-slate-700/80 bg-[#172747] shadow-xl">
              {heroLoaded ? (
                <img
                  src={heroImage}
                  alt="Engineering career planning and skill-gap diagnostics studio interface"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroLoaded(false)}
                  className="w-full aspect-video object-cover"
                />
              ) : (
                <div className="w-full aspect-video bg-gradient-to-br from-[#172747] via-[#0f1b33] to-indigo-950 p-8 flex flex-col justify-between">
                  <span className="text-xs font-mono uppercase tracking-wider text-teal-300">
                    SkillMirror Workspace
                  </span>
                  <div className="space-y-2">
                    <p className="font-display text-2xl font-bold text-white">
                      Deterministic Alignment & Roadmap Engine
                    </p>
                    <p className="text-sm text-slate-300">
                      70% Required Skills · 15% Preferred Skills · 10% Interests · 5% Academic Projects
                    </p>
                  </div>
                </div>
              )}
              <div className="px-5 py-3.5 bg-[#0b1324] border-t border-slate-800 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-300 font-mono tabular-nums">
                <span>{publicCatalog.careers.length || SEED_CAREERS.length} Engineering Roles</span>
                <span className="text-slate-600">·</span>
                <span>{publicCatalog.skills.length || SEED_SKILLS.length} Tracked Skills</span>
                <span className="text-slate-600">·</span>
                <span>{publicCatalog.resources.length || SEED_RESOURCES.length} Verified Resources</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Problem & Solution */}
      <section className="py-16 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-5">
            <p className="text-xs font-semibold uppercase tracking-widest text-indigo-700">
              Why SkillMirror Exists
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              Replace guesswork and scattered tutorials with structured preparation.
            </h2>
            <p className="text-slate-600 leading-relaxed">
              Engineering students frequently know fundamentals like C++, Python, or DBMS from college coursework, yet struggle to translate those foundations into specific roles like Backend Developer, Data Engineer, or Cloud Engineer.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 space-y-1.5">
                <p className="text-sm font-semibold text-slate-900">Unassessed ≠ Beginner</p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Unknown skills stay explicitly marked Unassessed so your baseline is never distorted.
                </p>
              </div>
              <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 space-y-1.5">
                <p className="text-sm font-semibold text-slate-900">Prerequisite-First Order</p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Missing SQL before REST APIs? SkillMirror sequences foundational skills before advanced stacks.
                </p>
              </div>
              <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 space-y-1.5">
                <p className="text-sm font-semibold text-slate-900">Deterministic Transparency</p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Every match percentage shows exact weights, matched skills, and assessed coverage ratio.
                </p>
              </div>
              <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 space-y-1.5">
                <p className="text-sm font-semibold text-slate-900">Grounded Gemini Coaching</p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  AI explanations read directly from your verified profile and real gap data—never hallucinated numbers.
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-100 shadow-sm">
              {deskLoaded ? (
                <img
                  src={workspaceImage}
                  alt="Focused engineering student study workspace with organized notes and study schedule"
                  referrerPolicy="no-referrer"
                  onError={() => setDeskLoaded(false)}
                  className="w-full aspect-[4/3] object-cover"
                />
              ) : (
                <div className="w-full aspect-[4/3] bg-slate-900 text-white p-8 flex items-end">
                  <p className="font-display text-xl font-bold">
                    Weekly Capacity-Aware Study Planning
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Core Modules */}
      <section className="py-16 bg-slate-50 border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-semibold uppercase tracking-widest text-teal-700">
              Platform Capabilities
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              Eight integrated modules in one student workspace
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[
              {
                icon: Layers,
                title: '5-Level Proficiency System',
                text: 'Evaluate technical skills from Beginner (1) to Proficient (5) alongside a dedicated Unassessed state.',
              },
              {
                icon: GitCompare,
                title: 'Deterministic Career Matching',
                text: 'Compare yourself across 18 engineering roles with transparent 70/15/10/5 weighted scoring and historical snapshots.',
              },
              {
                icon: SlidersHorizontal,
                title: 'Prerequisite-Aware Skill Gaps',
                text: 'Identify exact proficiency deficits, priority tiers, and ordered next steps before investing time in advanced tools.',
              },
              {
                icon: BookOpen,
                title: 'Verified Resource Library',
                text: 'Filter curated official documentation, structured courses, and coding labs by skill, career, and access type.',
              },
              {
                icon: CalendarCheck,
                title: 'Capacity-Capped Study Planner',
                text: 'Auto-generate weekly task schedules tailored to your daily hours and study days, with full task editing.',
              },
              {
                icon: Sparkles,
                title: 'Grounded AI Career Assistant',
                text: 'Ask for career match explanations, project ideas, or concept breakdowns anchored to your real SkillMirror records.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="bg-white border border-slate-200 rounded-xl p-6 space-y-3"
                >
                  <div className="w-10 h-10 rounded-lg bg-[#0f1b33] text-teal-300 flex items-center justify-center">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="font-display text-lg font-bold text-slate-900">{item.title}</h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{item.text}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 8-Step Student Journey */}
      <section className="py-16 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-widest text-indigo-700">
                End-to-End Student Journey
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
                From current coursework to measurable weekly progress
              </h2>
            </div>
            <Link
              to="/how-it-works"
              className="text-sm font-semibold text-indigo-700 hover:text-indigo-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <span>Read scoring methodology</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {workflowSteps.map((ws) => (
              <div
                key={ws.step}
                className="p-5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2"
              >
                <span className="font-mono text-xs font-semibold text-teal-700 tabular-nums">
                  STEP {ws.step}
                </span>
                <h3 className="font-display text-base font-bold text-slate-900">{ws.title}</h3>
                <p className="text-xs text-slate-600 leading-relaxed">{ws.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Sample Career Catalogue */}
      <section className="py-16 bg-slate-50 border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-widest text-teal-700">
                Structured Career Catalogue
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
                Explore roles across Software, Data & AI, Cloud, and Systems
              </h2>
            </div>
            <Link
              to="/careers"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-sm font-semibold text-slate-800 whitespace-nowrap shrink-0"
            >
              <span>Browse all {publicCatalog.careers.length || SEED_CAREERS.length} careers</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {featuredCareers.map((career) => (
              <Link
                key={career.id}
                to={`/careers/${career.slug}`}
                className="group bg-white border border-slate-200 hover:border-indigo-400 rounded-xl p-5 flex flex-col justify-between gap-4 transition-colors"
              >
                <div className="space-y-2">
                  <p className="text-xs font-medium text-indigo-700">{career.category}</p>
                  <h3 className="font-display text-lg font-bold text-slate-900 group-hover:text-indigo-700 transition-colors">
                    {career.title}
                  </h3>
                  <p className="text-sm text-slate-600 line-clamp-2 leading-relaxed">
                    {career.description}
                  </p>
                </div>
                <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500 font-mono tabular-nums">
                  <span>{career.requiredSkills.length} required skills</span>
                  <span className="text-indigo-700 font-sans font-semibold inline-flex items-center gap-1">
                    Inspect role <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="py-14 bg-[#0f1b33] text-white">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-8">
          <div className="space-y-2.5 max-w-2xl">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-teal-300">
              <ShieldCheck className="w-4 h-4" />
              <span>Private Firebase workspace · Persistent progress</span>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Ready to map your engineering skill gaps?
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              Sign in with Google or email to save your skills, compare careers, and build a realistic study roadmap.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Link
              to={primaryCta}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{primaryLabel}</span>
            </Link>
          </div>
        </div>
      </section>
    </PublicShell>
  );
}
