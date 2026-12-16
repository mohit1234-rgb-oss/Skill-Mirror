import React from 'react';
import type { SkillGapItem, StudentSkill, WeeklyActivityPoint } from '../shared/types.ts';
import { PROFICIENCY_LABELS } from '../shared/types.ts';

export function SkillGapChart({ items }: { items: SkillGapItem[] }) {
  const displayItems = items.slice(0, 10);
  if (displayItems.length === 0) {
    return (
      <p className="text-sm text-slate-500 py-6 text-center">
        No skill requirements found for this career yet.
      </p>
    );
  }

  return (
    <div className="space-y-4" role="region" aria-label="Skill proficiency versus target chart">
      <div className="flex flex-wrap items-center gap-6 text-xs text-slate-600">
        <span className="inline-flex items-center gap-2">
          <span className="w-3 h-3 rounded-sm bg-teal-600 inline-block" aria-hidden="true" />
          Current Assessed Level
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="w-3 h-3 rounded-sm bg-indigo-200 border border-indigo-400 inline-block" aria-hidden="true" />
          Required Target Level
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="w-3 h-3 rounded-sm bg-amber-100 border border-amber-400 inline-block" aria-hidden="true" />
          Unassessed (Not Evaluated)
        </span>
      </div>

      <div className="space-y-3">
        {displayItems.map((item) => {
          const targetPct = (item.requiredLevel / 5) * 100;
          const currentPct = item.assessed ? (item.currentLevel / 5) * 100 : 0;

          return (
            <div key={item.skillId} className="space-y-1">
              <div className="flex items-center justify-between gap-4 text-sm">
                <span className="font-medium text-slate-800 truncate">{item.skillName}</span>
                <span className="font-mono text-xs tabular-nums text-slate-600 shrink-0">
                  {item.assessed
                    ? `${item.currentLevel}/5 (${PROFICIENCY_LABELS[item.currentLevel]}) -> ${item.requiredLevel}/5`
                    : `Unassessed -> ${item.requiredLevel}/5`}
                </span>
              </div>
              <div className="relative h-4 w-full bg-slate-100 rounded border border-slate-200 overflow-hidden">
                {/* Target level band */}
                <div
                  className="absolute inset-y-0 left-0 bg-indigo-100 border-r-2 border-indigo-500"
                  style={{ width: `${targetPct}%` }}
                />
                {/* Current assessed bar */}
                {item.assessed ? (
                  <div
                    className="relative h-full bg-teal-600 transition-all"
                    style={{ width: `${currentPct}%` }}
                  />
                ) : (
                  <div
                    className="relative h-full bg-amber-200/70 border-r border-amber-500"
                    style={{ width: '12%' }}
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function WeeklyActivityChart({ data }: { data: WeeklyActivityPoint[] }) {
  if (data.length === 0) {
    return (
      <div className="py-10 text-center space-y-2 border border-dashed border-slate-200 rounded-lg bg-slate-50">
        <p className="text-sm font-medium text-slate-700">No logged learning activity yet</p>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          Complete study tasks or mark learning resources complete to populate your real weekly activity chart.
        </p>
      </div>
    );
  }

  const maxHours = Math.max(4, ...data.map((d) => d.hoursCompleted));
  const chartHeight = 140;

  return (
    <div className="space-y-3" role="region" aria-label="Weekly completed study hours chart">
      <div className="grid grid-cols-6 gap-3 items-end pt-4" style={{ minHeight: `${chartHeight + 40}px` }}>
        {data.map((point) => {
          const barHeight = Math.max(8, Math.round((point.hoursCompleted / maxHours) * chartHeight));
          return (
            <div key={point.weekLabel} className="flex flex-col items-center gap-1.5">
              <span className="font-mono text-xs tabular-nums font-medium text-slate-700">
                {point.hoursCompleted}h
              </span>
              <div
                className="w-full max-w-[44px] bg-teal-600 rounded-t transition-all"
                style={{ height: `${barHeight}px` }}
                title={`${point.weekLabel}: ${point.hoursCompleted} hrs, ${point.tasksCompleted} tasks`}
              />
              <span className="text-xs text-slate-500 whitespace-nowrap">{point.weekLabel}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function ProficiencyDistributionChart({ skills }: { skills: StudentSkill[] }) {
  const counts = [0, 1, 2, 3, 4, 5].map((lvl) => ({
    level: lvl as 0 | 1 | 2 | 3 | 4 | 5,
    label: PROFICIENCY_LABELS[lvl as 0 | 1 | 2 | 3 | 4 | 5],
    count: skills.filter((s) => (s.assessed ? s.proficiency === lvl : lvl === 0)).length,
  }));

  const maxCount = Math.max(1, ...counts.map((c) => c.count));

  if (skills.length === 0) {
    return (
      <p className="text-sm text-slate-500 py-6 text-center">
        Add skills to your profile to see your proficiency distribution.
      </p>
    );
  }

  return (
    <div className="space-y-3" role="region" aria-label="Student skill proficiency distribution">
      {counts.map((row) => {
        const widthPct = Math.round((row.count / maxCount) * 100);
        return (
          <div key={row.level} className="grid grid-cols-[120px_1fr_36px] items-center gap-3 text-xs">
            <span className="text-slate-700 font-medium truncate">
              {row.level === 0 ? 'Unassessed' : `${row.level}. ${row.label}`}
            </span>
            <div className="h-3 bg-slate-100 rounded overflow-hidden border border-slate-200">
              <div
                className={`h-full ${row.level === 0 ? 'bg-amber-400' : 'bg-[#0f1b33]'}`}
                style={{ width: `${row.count > 0 ? Math.max(8, widthPct) : 0}%` }}
              />
            </div>
            <span className="font-mono tabular-nums text-right text-slate-700 font-semibold">
              {row.count}
            </span>
          </div>
        );
      })}
    </div>
  );
}
