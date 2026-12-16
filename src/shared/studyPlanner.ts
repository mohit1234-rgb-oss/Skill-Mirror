import type {
  ProgressAnalytics,
  ProgressEvent,
  SkillGapReport,
  StudentProfile,
  StudentSkill,
  StudyPlan,
  StudyTask,
  WeeklyActivityPoint,
} from './types.ts';

export interface GeneratedStudyPlanDraft {
  title: string;
  careerId: string;
  careerTitle: string;
  weeklyHoursCapacity: number;
  totalWeeks: number;
  startDate: string;
  targetCompletionDate: string;
  tasks: Omit<StudyTask, 'id' | 'planId'>[];
}

function addDaysIso(startDateIso: string, daysToAdd: number): string {
  const safeBase = /^\d{4}-\d{2}-\d{2}$/.test(startDateIso)
    ? startDateIso
    : new Date().toISOString().slice(0, 10);
  const d = new Date(`${safeBase}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) {
    const fallback = new Date();
    fallback.setUTCDate(fallback.getUTCDate() + daysToAdd);
    return fallback.toISOString().slice(0, 10);
  }
  d.setUTCDate(d.getUTCDate() + daysToAdd);
  return d.toISOString().slice(0, 10);
}

export function buildPersonalizedStudyPlan(
  gapReport: SkillGapReport,
  profile: StudentProfile | null,
  options?: {
    startDate?: string;
    dailyStudyHours?: number;
    availableDays?: string[];
    preferredDurationWeeks?: number;
    maxWeeks?: number;
  },
): GeneratedStudyPlanDraft {
  const rawDaily = Number(options?.dailyStudyHours ?? profile?.dailyStudyHours ?? 2);
  const dailyHours = Number.isFinite(rawDaily) ? Math.max(0.5, Math.min(8, rawDaily)) : 2;
  const availableDays =
    options?.availableDays && options.availableDays.length > 0
      ? options.availableDays
      : profile?.availableDays && profile?.availableDays.length > 0
        ? profile.availableDays
        : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  const weeklyHoursCapacity = Number((dailyHours * availableDays.length).toFixed(1));
  const rawWeeks = Number(options?.preferredDurationWeeks ?? profile?.preferredDurationWeeks ?? 6);
  const maxDurationWeeks = Number.isFinite(rawWeeks)
    ? Math.max(2, Math.min(16, Math.round(rawWeeks)))
    : 6;
  const startDate =
    options?.startDate && /^\d{4}-\d{2}-\d{2}$/.test(options.startDate)
      ? options.startDate
      : new Date().toISOString().slice(0, 10);

  const gaps = gapReport.recommendedSequence;
  const tasks: Omit<StudyTask, 'id' | 'planId'>[] = [];

  if (gaps.length === 0) {
    tasks.push({
      title: `Build capstone portfolio project for ${gapReport.careerTitle}`,
      skillId: gapReport.items[0]?.skillId ?? 'git',
      skillName: gapReport.items[0]?.skillName ?? 'System Design',
      weekNumber: 1,
      dayLabel: availableDays[0],
      estimatedHours: Math.max(0.5, Math.min(3, dailyHours, weeklyHoursCapacity)),
      priority: 'Medium',
      resourceId: null,
      resourceTitle: null,
      resourceUrl: null,
      targetDate: addDaysIso(startDate, 6),
      completed: false,
      completedAt: null,
      sortOrder: 1,
    });

    return {
      title: `${gapReport.careerTitle} Consolidation Plan`,
      careerId: gapReport.careerId,
      careerTitle: gapReport.careerTitle,
      weeklyHoursCapacity,
      totalWeeks: 1,
      startDate,
      targetCompletionDate: addDaysIso(startDate, 7),
      tasks,
    };
  }

  let currentWeek = 1;
  let dayIndex = 0;
  let currentWeekHours = 0;
  let sortOrder = 1;

  for (const gapItem of gaps) {
    if (currentWeek > maxDurationWeeks) break;

    const totalHoursNeeded = Math.max(2, gapItem.gap * 3);
    const sessionCount = Math.max(1, Math.min(3, Math.ceil(totalHoursNeeded / Math.max(1.5, dailyHours))));
    const maxSessionCap = Math.max(0.5, Math.min(12, weeklyHoursCapacity, dailyHours * 1.25));
    const hoursPerSession = Number(
      Math.max(0.5, Math.min(maxSessionCap, Math.max(0.5, totalHoursNeeded / sessionCount))).toFixed(1),
    );

    const priority: StudyTask['priority'] =
      gapItem.priorityTier === 'Critical' || gapItem.priorityTier === 'High'
        ? 'High'
        : gapItem.priorityTier === 'Moderate'
          ? 'Medium'
          : 'Low';

    for (let s = 0; s < sessionCount; s += 1) {
      if (currentWeekHours + hoursPerSession > weeklyHoursCapacity + 0.001 && currentWeekHours > 0) {
        currentWeek += 1;
        currentWeekHours = 0;
        dayIndex = 0;
      }
      if (currentWeek > maxDurationWeeks) break;

      const resource = gapItem.resources[s % Math.max(1, gapItem.resources.length)] ?? null;
      const dayLabel = availableDays[dayIndex % availableDays.length];
      const targetDate = addDaysIso(startDate, (currentWeek - 1) * 7 + (dayIndex % 7));

      const phaseLabel =
        !gapItem.assessed && s === 0
          ? `Baseline assessment & foundations: ${gapItem.skillName}`
          : s === 0
            ? `Core concepts & guided practice: ${gapItem.skillName}`
            : s === sessionCount - 1
              ? `Applied mini-exercise: ${gapItem.skillName}`
              : `Deepening proficiency (${gapItem.skillName})`;

      tasks.push({
        title: phaseLabel,
        skillId: gapItem.skillId,
        skillName: gapItem.skillName,
        weekNumber: currentWeek,
        dayLabel,
        estimatedHours: hoursPerSession,
        priority,
        resourceId: resource?.id ?? null,
        resourceTitle: resource?.title ?? null,
        resourceUrl: resource?.url ?? null,
        targetDate,
        completed: false,
        completedAt: null,
        sortOrder,
      });

      sortOrder += 1;
      dayIndex += 1;
      currentWeekHours += hoursPerSession;
    }
  }

  const totalWeeks = Math.max(
    1,
    tasks.reduce((maxW, t) => Math.max(maxW, t.weekNumber), 1),
  );

  return {
    title: `${gapReport.careerTitle} Study Roadmap`,
    careerId: gapReport.careerId,
    careerTitle: gapReport.careerTitle,
    weeklyHoursCapacity,
    totalWeeks,
    startDate,
    targetCompletionDate: profile?.targetCompletionDate || addDaysIso(startDate, totalWeeks * 7),
    tasks,
  };
}

export function computeProgressAnalytics(
  plans: StudyPlan[],
  events: ProgressEvent[],
  studentSkills: StudentSkill[],
  completedResourceIds: string[],
): ProgressAnalytics {
  const allTasks = plans.flatMap((p) => p.tasks);
  const totalTasks = allTasks.length;
  const completedTasksList = allTasks.filter((t) => t.completed);
  const completedTasks = completedTasksList.length;
  const pendingTasks = totalTasks - completedTasks;
  const completionPercentage =
    totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  const totalCompletedHours = Number(
    completedTasksList.reduce((sum, t) => sum + t.estimatedHours, 0).toFixed(1),
  );
  const totalPlannedHours = Number(
    allTasks.reduce((sum, t) => sum + t.estimatedHours, 0).toFixed(1),
  );

  const assessedSkills = studentSkills.filter((s) => s.assessed && s.proficiency > 0);
  const assessedSkillsCount = assessedSkills.length;
  const averageAssessedProficiency =
    assessedSkillsCount > 0
      ? Number(
          (
            assessedSkills.reduce((sum, s) => sum + s.proficiency, 0) /
            assessedSkillsCount
          ).toFixed(2),
        )
      : 0;

  // Build weekly activity solely from real task_completed / resource_completed events or completed tasks
  const weekBuckets = new Map<string, { hoursCompleted: number; tasksCompleted: number }>();

  for (const ev of events) {
    if (ev.eventType === 'task_completed' || ev.eventType === 'resource_completed') {
      const date = new Date(ev.createdAt);
      if (Number.isNaN(date.getTime())) continue;
      // Group by ISO week start (Monday)
      const day = date.getUTCDay();
      const diff = (day === 0 ? -6 : 1) - day;
      const monday = new Date(date);
      monday.setUTCDate(date.getUTCDate() + diff);
      const label = monday.toISOString().slice(5, 10);
      const existing = weekBuckets.get(label) ?? { hoursCompleted: 0, tasksCompleted: 0 };
      existing.hoursCompleted = Number((existing.hoursCompleted + ev.hoursLogged).toFixed(1));
      if (ev.eventType === 'task_completed') {
        existing.tasksCompleted += 1;
      }
      weekBuckets.set(label, existing);
    }
  }

  const weeklyActivity: WeeklyActivityPoint[] = Array.from(weekBuckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-6)
    .map(([weekLabel, stats]) => ({
      weekLabel: `Wk ${weekLabel}`,
      hoursCompleted: stats.hoursCompleted,
      tasksCompleted: stats.tasksCompleted,
    }));

  return {
    totalTasks,
    completedTasks,
    pendingTasks,
    completionPercentage,
    totalCompletedHours,
    totalPlannedHours,
    assessedSkillsCount,
    averageAssessedProficiency,
    completedResourcesCount: completedResourceIds.length,
    weeklyActivity,
  };
}
