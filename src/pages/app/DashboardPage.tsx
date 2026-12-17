import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BriefcaseBusiness,
  CalendarCheck,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  FileCheck2,
  FolderKanban,
  GitCompare,
  MessageSquareText,
  Radar,
  SlidersHorizontal,
  UserCircle,
} from 'lucide-react';
import { AppShell } from '../../components/AppShell.tsx';
import { useApp } from '../../context/AppContext.tsx';

export function DashboardPage() {
  const { user, workspace, loadingWorkspace } = useApp();

  if (loadingWorkspace && !workspace) {
    return (
      <AppShell title="Student Dashboard" breadcrumb="SkillMirror / Dashboard">
        <div className="py-16 text-center text-sm text-slate-500">Loading workspace metrics...</div>
      </AppShell>
    );
  }

  const profile = workspace?.profile;
  const completion = workspace?.profileCompletion;
  const analytics = workspace?.progressAnalytics;
  const confirmedCareer = workspace?.confirmedCareer ?? null;
  const topMatches = workspace?.matches.slice(0, 3) ?? [];
  const activePlan =
    workspace?.studyPlans.find((p) => p.status === 'active') ?? workspace?.studyPlans[0] ?? null;
  const upcomingTasks = activePlan ? activePlan.tasks.filter((t) => !t.completed).slice(0, 4) : [];
  const assessedCount = workspace?.skills.filter((s) => s.assessed && s.proficiency > 0).length ?? 0;
  const blueprintsCount = workspace?.projectBlueprints.length ?? 0;
  const projectsCount = workspace?.projects.length ?? 0;
  const trackedJobsCount = workspace?.jobApplications.length ?? 0;
  const activeAppsCount =
    workspace?.jobApplications.filter((j) => ['Applied', 'Assessment', 'Interview', 'Offer'].includes(j.status))
      .length ?? 0;
  const completedInterviewsCount =
    workspace?.mockInterviews.filter((m) => m.status === 'completed').length ?? 0;

  return (
    <AppShell
      title={`Welcome back, ${profile?.fullName || user?.fullName || 'Student'}`}
      breadcrumb="SkillMirror / Student Dashboard"
      actions={
        <Link
          to="/app/matching"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
        >
          <GitCompare className="w-3.5 h-3.5" />
          <span>View Career Matches</span>
        </Link>
      }
    >
      <div className="space-y-6">
        {/* KPI Summary Strip */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
            <p className="text-xs font-semibold text-slate-500">Core Setup Progress</p>
            <p className="font-display text-2xl font-bold text-slate-900 font-mono tabular-nums">
              {completion?.percentage ?? 0}%
            </p>
            <Link to="/app/profile?tab=profile" className="text-xs font-semibold text-indigo-700 hover:underline inline-block">
              {completion && completion.percentage < 100 ? 'Review core setup (optional extras available)' : 'Manage profile & optional sections'}
            </Link>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
            <p className="text-xs font-semibold text-slate-500">Assessed & Rated Skills</p>
            <p className="font-display text-2xl font-bold text-slate-900 font-mono tabular-nums">
              {assessedCount}
            </p>
            <Link to="/app/assessments" className="text-xs font-semibold text-indigo-700 hover:underline inline-block">
              {assessedCount === 0
                ? 'Take timed skill assessment'
                : `${workspace?.assessmentReports.filter((r) => r.mode === 'skill').length ?? 0} reports · Avg ${analytics?.averageAssessedProficiency ?? 0}/5`}
            </Link>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
            <p className="text-xs font-semibold text-slate-500">Top Estimated Alignment</p>
            <p className="font-display text-2xl font-bold text-teal-700 font-mono tabular-nums">
              {topMatches[0] ? `${topMatches[0].matchScore}%` : '—'}
            </p>
            <p className="text-xs text-slate-600 truncate">
              {topMatches[0]?.careerTitle ?? 'Add skills to compute alignment'}
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
            <p className="text-xs font-semibold text-slate-500">Logged Study Hours</p>
            <p className="font-display text-2xl font-bold text-slate-900 font-mono tabular-nums">
              {analytics?.totalCompletedHours ?? 0}h
            </p>
            <p className="text-xs text-slate-500 font-mono tabular-nums">
              {analytics?.completedTasks ?? 0}/{analytics?.totalTasks ?? 0} study tasks completed
            </p>
          </div>
        </section>

        {/* Confirmed Target Career & Workspace Modules Hub */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-indigo-700">
                Confirmed Target Career
              </p>
              <h2 className="font-display text-lg font-bold text-slate-900 mt-0.5">
                {confirmedCareer ? confirmedCareer.title : 'No Target Career Confirmed Yet'}
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                {confirmedCareer
                  ? `${confirmedCareer.category} · Used to tailor Industry Radar, 7-Phase Roadmap, Project Builder, ATS Resume, and Mock Interviews.`
                  : 'Compare shortlisted roles in Career Matching or browse Career Catalogue to confirm your primary direction.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Link
                to={confirmedCareer ? `/app/industry-radar?career=${encodeURIComponent(confirmedCareer.id)}` : '/app/industry-radar'}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0f1b33] hover:bg-[#172747] text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Radar className="w-3.5 h-3.5" />
                <span>Open Industry Radar</span>
              </Link>
              <Link
                to="/app/matching"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <span>{confirmedCareer ? 'Compare / Switch Career' : 'Confirm Target Career'}</span>
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
            <Link
              to="/app/study-planner"
              className="p-3.5 rounded-lg border border-slate-200 hover:border-indigo-300 bg-slate-50/70 space-y-1"
            >
              <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                <span>7-Phase Roadmap</span>
                <CalendarCheck className="w-4 h-4 text-indigo-600" />
              </div>
              <p className="font-mono text-lg font-bold text-slate-900 tabular-nums">
                {analytics?.completionPercentage ?? 0}%
              </p>
              <p className="text-[11px] text-slate-500">Review phases &amp; Learning Coach</p>
            </Link>

            <Link
              to="/app/portfolio"
              className="p-3.5 rounded-lg border border-slate-200 hover:border-indigo-300 bg-slate-50/70 space-y-1"
            >
              <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                <span>Projects &amp; Portfolio</span>
                <FolderKanban className="w-4 h-4 text-teal-600" />
              </div>
              <p className="font-mono text-lg font-bold text-slate-900 tabular-nums">
                {projectsCount + blueprintsCount}
              </p>
              <p className="text-[11px] text-slate-500">
                {projectsCount} verified · {blueprintsCount} blueprints
              </p>
            </Link>

            <Link
              to="/app/jobs"
              className="p-3.5 rounded-lg border border-slate-200 hover:border-indigo-300 bg-slate-50/70 space-y-1"
            >
              <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                <span>Tracked Jobs</span>
                <BriefcaseBusiness className="w-4 h-4 text-indigo-600" />
              </div>
              <p className="font-mono text-lg font-bold text-slate-900 tabular-nums">
                {trackedJobsCount}
              </p>
              <p className="text-[11px] text-slate-500">
                {activeAppsCount} active applications
              </p>
            </Link>

            <Link
              to="/app/career-prep"
              className="p-3.5 rounded-lg border border-slate-200 hover:border-indigo-300 bg-slate-50/70 space-y-1"
            >
              <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                <span>Mock Interviews</span>
                <FileCheck2 className="w-4 h-4 text-teal-600" />
              </div>
              <p className="font-mono text-lg font-bold text-slate-900 tabular-nums">
                {completedInterviewsCount}
              </p>
              <p className="text-[11px] text-slate-500">
                ATS Resume &amp; Interview Prep
              </p>
            </Link>
          </div>
        </section>

        {/* Main 2-Column Workspace Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left 7 cols: Top Career Matches & Recommended Actions */}
          <div className="lg:col-span-7 space-y-6">
            <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    Top Estimated Career Matches
                  </h2>
                  <p className="text-xs text-slate-500">
                    Deterministic alignment (70% Required · 15% Preferred · 10% Interests · 5% Projects)
                  </p>
                </div>
                <Link
                  to="/app/matching"
                  className="text-xs font-semibold text-indigo-700 hover:underline whitespace-nowrap shrink-0"
                >
                  All 18 Roles
                </Link>
              </div>

              {assessedCount === 0 ? (
                <div className="p-5 rounded-lg border border-dashed border-slate-300 bg-slate-50 space-y-3">
                  <p className="text-sm font-semibold text-slate-800">
                    Assess your current technical skills to activate personalized matching
                  </p>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    SkillMirror separates unassessed skills from confirmed beginner skills so your career recommendations stay accurate.
                  </p>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <Link
                      to="/app/assessments"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
                    >
                      <span>Take Skill Assessment</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                    <Link
                      to="/app/assessments?mode=fresher"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-teal-300 bg-teal-50 text-teal-900 text-xs font-semibold hover:bg-teal-100"
                    >
                      <span>Fresher Discovery</span>
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {topMatches.map((m) => (
                    <div
                      key={m.careerId}
                      className="p-4 rounded-lg border border-slate-200 bg-slate-50/70 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <p className="text-xs font-medium text-indigo-700">{m.category}</p>
                          <h3 className="font-display text-base font-bold text-slate-900">
                            {m.careerTitle}
                          </h3>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="font-mono text-lg font-bold text-teal-700 tabular-nums">
                            {m.matchScore}%
                          </span>
                          <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                            {m.assessedRequiredCount}/{m.totalRequiredCount} req. assessed
                          </p>
                        </div>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">{m.explanation}</p>
                      <div className="pt-1 flex items-center gap-4 text-xs font-semibold">
                        <Link
                          to={`/app/skill-gap?career=${m.careerId}`}
                          className="text-indigo-700 hover:underline"
                        >
                          Inspect Skill Gaps
                        </Link>
                        <Link
                          to={`/app/careers/${m.slug}`}
                          className="text-slate-600 hover:text-slate-900"
                        >
                          Career Details
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Quick Navigation Cards */}
            <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Link
                to="/app/assessments"
                className="bg-white border border-slate-200 hover:border-indigo-400 rounded-xl p-5 flex items-start gap-3 transition-colors"
              >
                <div className="w-9 h-9 rounded-lg bg-[#0f1b33] text-teal-300 flex items-center justify-center shrink-0">
                  <ClipboardCheck className="w-4 h-4" />
                </div>
                <div>
                  <p className="font-display text-sm font-bold text-slate-900">Timed Skill Assessments</p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Verify skills with timed checks, review reports, or try Fresher Discovery.
                  </p>
                </div>
              </Link>

              <Link
                to="/app/skill-gap"
                className="bg-white border border-slate-200 hover:border-indigo-400 rounded-xl p-5 flex items-start gap-3 transition-colors"
              >
                <div className="w-9 h-9 rounded-lg bg-[#0f1b33] text-teal-300 flex items-center justify-center shrink-0">
                  <SlidersHorizontal className="w-4 h-4" />
                </div>
                <div>
                  <p className="font-display text-sm font-bold text-slate-900">Skill-Gap Analysis</p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Compare proficiency levels and see prerequisite-ordered next steps.
                  </p>
                </div>
              </Link>

              <Link
                to="/app/assistant"
                className="sm:col-span-2 bg-white border border-slate-200 hover:border-indigo-400 rounded-xl p-5 flex items-start gap-3 transition-colors"
              >
                <div className="w-9 h-9 rounded-lg bg-[#0f1b33] text-teal-300 flex items-center justify-center shrink-0">
                  <MessageSquareText className="w-4 h-4" />
                </div>
                <div>
                  <p className="font-display text-sm font-bold text-slate-900">AI Career Assistant</p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Get grounded project scopes, concept tutoring, and roadmap explanations.
                  </p>
                </div>
              </Link>
            </section>
          </div>

          {/* Right 5 cols: Active Study Plan & Activity Feed */}
          <div className="lg:col-span-5 space-y-6">
            <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between gap-4">
                <h2 className="font-display text-lg font-bold text-slate-900">Active Study Plan</h2>
                <Link
                  to="/app/study-planner"
                  className="text-xs font-semibold text-indigo-700 hover:underline"
                >
                  Open Planner
                </Link>
              </div>

              {!activePlan ? (
                <div className="p-5 rounded-lg border border-dashed border-slate-300 bg-slate-50 space-y-3">
                  <p className="text-sm font-semibold text-slate-800">No study plan created yet</p>
                  <p className="text-xs text-slate-600">
                    Pick a target career in Skill-Gap Analysis or Study Planner to generate a weekly schedule matched to your {profile?.dailyStudyHours ?? 2} hrs/day availability.
                  </p>
                  <Link
                    to="/app/study-planner"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold"
                  >
                    <CalendarCheck className="w-3.5 h-3.5" />
                    <span>Generate Study Plan</span>
                  </Link>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-indigo-700 uppercase">{activePlan.status}</span>
                      <span className="font-mono text-slate-500 tabular-nums">
                        {activePlan.weeklyHoursCapacity}h/week
                      </span>
                    </div>
                    <p className="font-semibold text-sm text-slate-900">{activePlan.title}</p>
                  </div>

                  {upcomingTasks.length === 0 ? (
                    <p className="text-xs text-teal-700 font-semibold flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>All scheduled tasks in this plan are complete!</span>
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-100">
                      {upcomingTasks.map((task) => (
                        <li key={task.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                          <div>
                            <p className="font-semibold text-slate-800">{task.title}</p>
                            <p className="text-slate-500">
                              Week {task.weekNumber} · {task.dayLabel} · {task.skillName}
                            </p>
                          </div>
                          <span className="font-mono text-slate-600 tabular-nums shrink-0">
                            {task.estimatedHours}h
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </section>

            <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-slate-900">Recent Activity</h2>
                <Link to="/app/progress" className="text-xs font-semibold text-indigo-700 hover:underline">
                  Full History
                </Link>
              </div>
              {(workspace?.progressEvents ?? []).length === 0 ? (
                <p className="text-xs text-slate-500 py-3">
                  Updates to your skills, completed study tasks, and finished resources appear here automatically.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 text-xs">
                  {workspace!.progressEvents.slice(0, 5).map((ev) => (
                    <li key={ev.id} className="py-2.5 flex items-center justify-between gap-3">
                      <span className="text-slate-700 truncate">{ev.title}</span>
                      <span className="font-mono text-slate-400 shrink-0 tabular-nums">
                        {ev.createdAt.slice(0, 10)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {completion && completion.missingSections.length > 0 && (
              <section className="bg-slate-900 text-white rounded-xl p-5 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-teal-300">
                  <UserCircle className="w-4 h-4" />
                  <span>Optional Next Profile Step</span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Suggested core areas to add when ready: {completion.missingSections.join(' · ')}
                </p>
                <div className="flex items-center gap-3 pt-1">
                  <Link
                    to="/app/profile"
                    className="text-xs font-semibold text-white underline underline-offset-2"
                  >
                    Update Profile
                  </Link>
                  <Link
                    to="/app/careers"
                    className="text-xs font-semibold text-teal-300 inline-flex items-center gap-1"
                  >
                    <Compass className="w-3.5 h-3.5" />
                    <span>Explore Careers</span>
                  </Link>
                </div>
              </section>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
