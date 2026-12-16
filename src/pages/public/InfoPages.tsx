import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  CalendarCheck,
  Compass,
  GitCompare,
  Layers,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { PublicShell } from '../../components/PublicShell.tsx';

export function AboutPage() {
  return (
    <PublicShell>
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-10">
        <header className="space-y-3 border-b border-slate-200 pb-8">
          <p className="text-xs font-semibold uppercase tracking-widest text-indigo-700">
            About SkillMirror
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-900 tracking-tight">
            Clarity for engineering students navigating technical careers.
          </h1>
          <p className="text-base text-slate-600 leading-relaxed">
            SkillMirror is an AI-assisted career exploration, skill-gap diagnostic, and personalized study planning platform initially designed around the academic context of engineering students at MIT Academy of Engineering (MITAOE), Maharashtra, India—and built to serve students across universities and engineering branches.
          </p>
        </header>

        <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <h2 className="font-display text-lg font-bold text-slate-900">
              Independent Student-Oriented Initiative
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              SkillMirror is an independent student-oriented software platform. It is not officially affiliated with, endorsed by, or operated by MIT Academy of Engineering (MITAOE). Academic examples reflect typical engineering curricula so students can connect coursework to technical roles.
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <h2 className="font-display text-lg font-bold text-slate-900">
              Honest Guidance Over Hype
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              We never fabricate salary charts, placement probabilities, or employment guarantees. Alignment percentages measure how closely your assessed technical skills, coursework, and study interests match a role’s documented skill rubric.
            </p>
          </div>
        </section>

        <section className="bg-[#0f1b33] text-white rounded-xl p-8 space-y-4">
          <h2 className="font-display text-xl font-bold">Core Questions SkillMirror Answers</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm text-slate-200">
            <p>1. What skills do I currently possess?</p>
            <p>2. Which careers align with my interests and abilities?</p>
            <p>3. Which skills am I missing or have not assessed yet?</p>
            <p>4. What prerequisites should I learn first?</p>
            <p>5. Which verified learning resources fit my level?</p>
            <p>6. How should I schedule study hours each week?</p>
            <p>7. How much verified progress have I completed?</p>
            <p>8. What concrete action should I take next?</p>
          </div>
          <div className="pt-2">
            <Link
              to="/register"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-sm font-semibold transition-colors"
            >
              <span>Start Building Your Profile</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </section>
      </div>
    </PublicShell>
  );
}

export function FeaturesPage() {
  const modules = [
    {
      icon: Layers,
      title: 'Multi-Step Student Profile & 5-Level Skill Rubric',
      desc: 'Track academic branch, semester, coursework, projects, certifications, and technical skills across Beginner (1) to Proficient (5)—with an explicit Unassessed state kept separate from Beginner.',
    },
    {
      icon: Compass,
      title: '18-Role Searchable Engineering Career Catalogue',
      desc: 'Inspect detailed profiles across Software Engineering, Data & AI, Cloud & Security, and Advanced Technical Careers, including side-by-side career comparison.',
    },
    {
      icon: GitCompare,
      title: 'Deterministic Weighted Career Matching',
      desc: 'Transparent scoring formula combining Required Skills (70%), Preferred Skills (15%), Technical Interests (10%), and Academic/Project context (5%), with saved historical snapshots.',
    },
    {
      icon: SlidersHorizontal,
      title: 'Prerequisite-Aware Skill-Gap Diagnostics',
      desc: 'Visualize current vs required levels, identify unmet prerequisite skills, and follow a prioritized learning sequence rather than guessing what to learn next.',
    },
    {
      icon: BookOpen,
      title: 'Verified Learning Resource Library',
      desc: 'Filter documentation, MOOCs, books, and coding practice platforms by skill, career, difficulty, and access model, with bookmarking and completion tracking.',
    },
    {
      icon: CalendarCheck,
      title: 'Personalized Weekly Study Planner',
      desc: 'Auto-schedule skill-gap tasks within your weekly hours budget, edit or reorder tasks, track completion dates, and pause or regenerate roadmaps anytime.',
    },
    {
      icon: ShieldCheck,
      title: 'Real Progress Analytics & Reassessment',
      desc: 'All charts and progress feeds derive strictly from your completed tasks, completed resources, and skill updates—never synthetic or inflated metrics.',
    },
    {
      icon: Sparkles,
      title: 'Context-Grounded Gemini AI Assistant',
      desc: 'Receive structured, schema-validated career explanations, project scopes, and study reviews grounded in your deterministic scores and verified catalog resources.',
    },
  ];

  return (
    <PublicShell>
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-10">
        <header className="max-w-3xl space-y-3">
          <p className="text-xs font-semibold uppercase tracking-widest text-indigo-700">
            Platform Features
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-900 tracking-tight">
            Every tool required to move from assessment to execution.
          </h1>
          <p className="text-base text-slate-600 leading-relaxed">
            Built with Firebase authentication, Cloud Firestore real-time persistence, deterministic analytical engines, and server-side Gemini coaching.
          </p>
        </header>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {modules.map((mod) => {
            const Icon = mod.icon;
            return (
              <div key={mod.title} className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
                <div className="w-10 h-10 rounded-lg bg-[#0f1b33] text-teal-300 flex items-center justify-center">
                  <Icon className="w-5 h-5" />
                </div>
                <h2 className="font-display text-lg font-bold text-slate-900">{mod.title}</h2>
                <p className="text-sm text-slate-600 leading-relaxed">{mod.desc}</p>
              </div>
            );
          })}
        </div>
      </div>
    </PublicShell>
  );
}

export function HowItWorksPage() {
  return (
    <PublicShell>
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-10">
        <header className="space-y-3 border-b border-slate-200 pb-8">
          <p className="text-xs font-semibold uppercase tracking-widest text-teal-700">
            Methodology & Architecture
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-900 tracking-tight">
            How SkillMirror calculates matches, gaps, and study plans
          </h1>
          <p className="text-base text-slate-600 leading-relaxed">
            No black-box scores or random numbers. Every match percentage and roadmap order comes from documented deterministic formulas.
          </p>
        </header>

        <section className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-4">
          <h2 className="font-display text-xl font-bold text-slate-900">
            1. Career Alignment Scoring Formula
          </h2>
          <div className="p-4 rounded-lg bg-slate-900 text-slate-100 font-mono text-xs sm:text-sm overflow-x-auto">
            Match Score = (0.70 × Required Skills) + (0.15 × Preferred Skills) + (0.10 × Interests & Domains) + (0.05 × Academic & Projects)
          </div>
          <ul className="space-y-2 text-sm text-slate-600 list-disc pl-5">
            <li>
              Each required or preferred skill carries a documented target proficiency (1–5) and weight (1–3).
            </li>
            <li>
              Skills marked <strong>Unassessed</strong> receive zero credit and are tracked separately from confirmed <strong>Beginner (1)</strong> skills, alongside your assessed coverage ratio (e.g., 3/6 required skills evaluated).
            </li>
            <li>
              Outputs are labeled strictly as <strong>estimated profile-to-career alignment</strong>—never a scientific career guarantee.
            </li>
          </ul>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-4">
          <h2 className="font-display text-xl font-bold text-slate-900">
            2. Skill-Gap Prioritization & Prerequisites
          </h2>
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 font-mono text-xs sm:text-sm text-slate-800">
            Priority Score = 40% Gap Size + 30% Importance Weight + 15% Requirement Type + 10% Prerequisite Readiness + 5% Goal Overlap
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            When a higher-level skill depends on an unmet foundational skill (for example, REST API Design or Data Warehousing depending on SQL), SkillMirror surfaces the prerequisite first so you build durable engineering competence in the right order.
          </p>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-4">
          <h2 className="font-display text-xl font-bold text-slate-900">
            3. Capacity-Respecting Weekly Study Planner
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Using your daily study hours and available days per week, SkillMirror allocates tasks across Weeks 1..N without overloading any week beyond your capacity, linking each task directly to verified catalog resources.
          </p>
          <div className="pt-2 flex flex-wrap gap-3">
            <Link
              to="/careers"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold"
            >
              <span>Inspect Career Requirements</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/register"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold"
            >
              <span>Create Student Account</span>
            </Link>
          </div>
        </section>
      </div>
    </PublicShell>
  );
}

export function PrivacyPage() {
  return (
    <PublicShell>
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-6">
        <header className="border-b border-slate-200 pb-6 space-y-2">
          <p className="text-xs font-semibold uppercase tracking-widest text-indigo-700">Legal</p>
          <h1 className="font-display text-3xl font-bold text-slate-900">Privacy Policy</h1>
          <p className="text-xs text-slate-500">Effective Date: 2026</p>
        </header>

        <div className="space-y-5 text-sm text-slate-700 leading-relaxed">
          <section className="space-y-2">
            <h2 className="font-display text-base font-bold text-slate-900">1. Information You Provide</h2>
            <p>
              SkillMirror collects only academic, technical, and study-planning details needed to compute career alignment and study schedules: your name, email address, college, engineering department, academic year/semester, coursework, projects, certifications, skill ratings, interests, and weekly study availability. We do not ask for unnecessary sensitive personal documents.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="font-display text-base font-bold text-slate-900">2. Authentication & Data Isolation</h2>
            <p>
              Accounts are authenticated through Firebase Authentication. Passwords are never stored in plaintext. Your student workspace records in Cloud Firestore are protected by user-scoped Security Rules so other students cannot read or modify your private profile, skill assessments, or study plans.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="font-display text-base font-bold text-slate-900">3. AI Assistant Processing</h2>
            <p>
              When you ask a question in the AI Career Assistant, your question and relevant academic skill context are sent via authenticated server endpoints to generate structured study guidance, and query logs are stored securely for your own history review.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="font-display text-base font-bold text-slate-900">4. Control & Updates</h2>
            <p>
              You may edit or delete your skills, projects, certifications, and study plans directly from your SkillMirror workspace at any time.
            </p>
          </section>
        </div>
      </div>
    </PublicShell>
  );
}

export function TermsPage() {
  return (
    <PublicShell>
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-6">
        <header className="border-b border-slate-200 pb-6 space-y-2">
          <p className="text-xs font-semibold uppercase tracking-widest text-indigo-700">Legal</p>
          <h1 className="font-display text-3xl font-bold text-slate-900">Terms & Conditions</h1>
          <p className="text-xs text-slate-500">Effective Date: 2026</p>
        </header>

        <div className="space-y-5 text-sm text-slate-700 leading-relaxed">
          <section className="space-y-2">
            <h2 className="font-display text-base font-bold text-slate-900">1. Educational & Planning Purpose</h2>
            <p>
              SkillMirror is an academic career-exploration and study-planning tool. Career alignment percentages are deterministic estimates based on user-supplied proficiency levels and catalog requirements, not scientifically validated career predictions.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="font-display text-base font-bold text-slate-900">2. No Employment or Placement Guarantees</h2>
            <p>
              SkillMirror does not promise internships, jobs, campus placements, interviews, or compensation outcomes. External learning resources belong to their respective publishers and are linked for educational reference.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="font-display text-base font-bold text-slate-900">3. Institutional Independence</h2>
            <p>
              While initially designed with engineering students at MIT Academy of Engineering (MITAOE) in mind, SkillMirror is an independent platform and is not officially affiliated with MITAOE.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="font-display text-base font-bold text-slate-900">4. Acceptable Use & Role Access</h2>
            <p>
              Students may maintain personal profiles and study workspaces. Administrator access is restricted strictly to authorized platform maintainers; attempts to bypass authorization or scrape catalog endpoints are prohibited.
            </p>
          </section>
        </div>
      </div>
    </PublicShell>
  );
}
