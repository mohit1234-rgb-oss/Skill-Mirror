import React from 'react';
import { Link } from 'react-router-dom';
import { AppShell } from '../../components/AppShell.tsx';
import {
  ProficiencyDistributionChart,
  WeeklyActivityChart,
} from '../../components/Charts.tsx';
import { useApp } from '../../context/AppContext.tsx';

export function ProgressPage() {
  const { workspace } = useApp();
  const analytics = workspace?.progressAnalytics;
  const events = workspace?.progressEvents ?? [];
  const plans = workspace?.studyPlans ?? [];

  return (
    <AppShell
      title="Progress Tracking & Learning Analytics"
      breadcrumb="SkillMirror / Progress Tracking"
      actions={
        <div className="flex items-center gap-2">
          <Link
            to="/app/assessments?tab=overview"
            className="inline-flex items-center px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold whitespace-nowrap shrink-0"
          >
            Assessment Overview
          </Link>
          <Link
            to="/app/skill-gap"
            className="inline-flex items-center px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
          >
            Reassess Skills
          </Link>
        </div>
      }
    >
      <div className="space-y-6">
        {/* Real KPI Strip */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
            <p className="text-xs font-semibold text-slate-500">Task Completion</p>
            <p className="font-display text-2xl font-bold text-teal-700 font-mono tabular-nums">
              {analytics?.completionPercentage ?? 0}%
            </p>
            <p className="text-xs text-slate-500 font-mono tabular-nums">
              {analytics?.completedTasks ?? 0} done · {analytics?.pendingTasks ?? 0} pending
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
            <p className="text-xs font-semibold text-slate-500">Study Hours Completed</p>
            <p className="font-display text-2xl font-bold text-slate-900 font-mono tabular-nums">
              {analytics?.totalCompletedHours ?? 0}h
            </p>
            <p className="text-xs text-slate-500 font-mono tabular-nums">
              of {analytics?.totalPlannedHours ?? 0}h scheduled
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
            <p className="text-xs font-semibold text-slate-500">Assessed Skills</p>
            <p className="font-display text-2xl font-bold text-slate-900 font-mono tabular-nums">
              {analytics?.assessedSkillsCount ?? 0}
            </p>
            <p className="text-xs text-slate-500 font-mono tabular-nums">
              Avg rating {analytics?.averageAssessedProficiency ?? 0}/5
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
            <p className="text-xs font-semibold text-slate-500">Resources Completed</p>
            <p className="font-display text-2xl font-bold text-indigo-700 font-mono tabular-nums">
              {analytics?.completedResourcesCount ?? 0}
            </p>
            <p className="text-xs text-slate-500">Verified catalog items</p>
          </div>
        </section>

        {/* Charts */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                Weekly Completed Study Hours
              </h2>
              <p className="text-xs text-slate-500">
                Computed exclusively from your completed study tasks and finished learning resources.
              </p>
            </div>
            <WeeklyActivityChart data={analytics?.weeklyActivity ?? []} />
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                Skill Proficiency Distribution
              </h2>
              <p className="text-xs text-slate-500">
                Unassessed skills are displayed distinctly from Beginner (1) through Proficient (5).
              </p>
            </div>
            <ProficiencyDistributionChart skills={workspace?.skills ?? []} />
          </section>
        </div>

        {/* Study Plan Summaries & Real Timeline */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900">Study Plan Breakdown</h2>
            {plans.length === 0 ? (
              <p className="text-xs text-slate-500">No study plans created yet.</p>
            ) : (
              <div className="space-y-3">
                {plans.map((p) => {
                  const done = p.tasks.filter((t) => t.completed).length;
                  const total = p.tasks.length;
                  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
                  return (
                    <div key={p.id} className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-900">{p.title}</span>
                        <span className="font-mono text-teal-700 font-bold tabular-nums">{pct}%</span>
                      </div>
                      <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                        <div className="h-full bg-teal-600" style={{ width: `${pct}%` }} />
                      </div>
                      <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                        {done}/{total} tasks · Status: {p.status}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900">
              Chronological Progress Log
            </h2>
            {events.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center border border-dashed border-slate-200 rounded-lg">
                No logged events yet. Update skills, complete tasks, or finish resources to record real progress.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 max-h-[380px] overflow-y-auto pr-1">
                {events.map((ev) => (
                  <div key={ev.id} className="py-3 flex items-start justify-between gap-4 text-xs">
                    <div className="space-y-0.5">
                      <p className="font-semibold text-slate-800">{ev.title}</p>
                      <p className="text-slate-500">
                        {ev.eventType.replace('_', ' ')}
                        {ev.hoursLogged > 0 ? ` · +${ev.hoursLogged}h logged` : ''}
                        {ev.proficiencyAfter !== null ? ` · Level ${ev.proficiencyAfter}` : ''}
                      </p>
                    </div>
                    <span className="font-mono text-slate-400 shrink-0 tabular-nums">
                      {ev.createdAt.slice(0, 10)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </AppShell>
  );
}
