import type {
  CoachProposedTaskChange,
  CoachRevisionSuggestion,
  IndividualAssessmentReport,
  ProgressAnalytics,
  ProgressEvent,
  RoadmapPhase,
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
  const defaultSkillId = gapReport.items[0]?.skillId ?? 'git';
  const defaultSkillName = gapReport.items[0]?.skillName ?? 'Engineering Fundamentals';

  if (gaps.length === 0) {
    const consolidationPhases: Array<{ title: string; phase: RoadmapPhase; priority: StudyTask['priority'] }> = [
      {
        title: `Build portfolio capstone project for ${gapReport.careerTitle}`,
        phase: 'Practical Projects',
        priority: 'High',
      },
      {
        title: `Publish verified case study & GitHub links in Portfolio`,
        phase: 'Portfolio',
        priority: 'Medium',
      },
      {
        title: `Tailor ATS Resume & run JD keyword gap audit for ${gapReport.careerTitle}`,
        phase: 'ATS Resume',
        priority: 'Medium',
      },
      {
        title: `Complete adaptive mock interview & review rubric feedback`,
        phase: 'Mock Interviews',
        priority: 'High',
      },
      {
        title: `Shortlist and track verified ${gapReport.careerTitle} job/internship applications`,
        phase: 'Job Preparation',
        priority: 'Medium',
      },
    ];

    const perTaskHours = Math.max(0.5, Math.min(2, dailyHours, weeklyHoursCapacity));
    const maxTasksInWeek = Math.max(1, Math.floor((weeklyHoursCapacity + 0.001) / perTaskHours));
    consolidationPhases.slice(0, maxTasksInWeek).forEach((item, idx) => {
      tasks.push({
        title: item.title,
        skillId: defaultSkillId,
        skillName: defaultSkillName,
        phase: item.phase,
        weekNumber: 1,
        dayLabel: availableDays[idx % availableDays.length],
        estimatedHours: perTaskHours,
        priority: item.priority,
        resourceId: null,
        resourceTitle: null,
        resourceUrl: null,
        targetDate: addDaysIso(startDate, idx),
        completed: false,
        completedAt: null,
        sortOrder: idx + 1,
      });
    });

    return {
      title: `${gapReport.careerTitle} Career Roadmap`,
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
  const skillPhaseWeekCap = maxDurationWeeks >= 3 ? maxDurationWeeks - 1 : maxDurationWeeks;

  for (const gapItem of gaps) {
    if (currentWeek > skillPhaseWeekCap) break;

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
      if (currentWeek > skillPhaseWeekCap) break;

      const resource = gapItem.resources[s % Math.max(1, gapItem.resources.length)] ?? null;
      const dayLabel = availableDays[dayIndex % availableDays.length];
      const targetDate = addDaysIso(startDate, (currentWeek - 1) * 7 + (dayIndex % 7));

      const phase: RoadmapPhase =
        !gapItem.assessed && s === 0
          ? 'Foundations'
          : s === sessionCount - 1 && gapItem.importance === 'Core'
            ? 'Practical Projects'
            : 'Core Technical Skills';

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
        phase,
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

  // Append late-stage career readiness phases within remaining capacity
  const capstonePhases: Array<{ title: string; phase: RoadmapPhase; priority: StudyTask['priority'] }> = [
    {
      title: `Build career-aligned ${gapReport.careerTitle} project blueprint`,
      phase: 'Practical Projects',
      priority: 'High',
    },
    {
      title: `Publish verified projects & links to Portfolio Showcase`,
      phase: 'Portfolio',
      priority: 'Medium',
    },
    {
      title: `Generate ATS Resume & run target JD keyword check`,
      phase: 'ATS Resume',
      priority: 'Medium',
    },
    {
      title: `Complete adaptive ${gapReport.careerTitle} mock interview`,
      phase: 'Mock Interviews',
      priority: 'High',
    },
    {
      title: `Explore live ${gapReport.careerTitle} roles & track applications`,
      phase: 'Job Preparation',
      priority: 'Medium',
    },
  ];

  const milestoneHours = Number(Math.max(0.5, Math.min(1.5, dailyHours, weeklyHoursCapacity)).toFixed(1));
  for (const cp of capstonePhases) {
    if (currentWeekHours + milestoneHours > weeklyHoursCapacity + 0.001 && currentWeekHours > 0) {
      currentWeek += 1;
      currentWeekHours = 0;
      dayIndex = 0;
    }
    if (currentWeek > maxDurationWeeks) break;
    const dayLabel = availableDays[dayIndex % availableDays.length];
    const targetDate = addDaysIso(startDate, (currentWeek - 1) * 7 + (dayIndex % 7));
    tasks.push({
      title: cp.title,
      skillId: defaultSkillId,
      skillName: defaultSkillName,
      phase: cp.phase,
      weekNumber: currentWeek,
      dayLabel,
      estimatedHours: milestoneHours,
      priority: cp.priority,
      resourceId: null,
      resourceTitle: null,
      resourceUrl: null,
      targetDate,
      completed: false,
      completedAt: null,
      sortOrder,
    });
    sortOrder += 1;
    dayIndex += 1;
    currentWeekHours += milestoneHours;
  }

  const totalWeeks = Math.max(
    1,
    tasks.reduce((maxW, t) => Math.max(maxW, t.weekNumber), 1),
  );

  return {
    title: `${gapReport.careerTitle} 7-Phase Roadmap`,
    careerId: gapReport.careerId,
    careerTitle: gapReport.careerTitle,
    weeklyHoursCapacity,
    totalWeeks,
    startDate,
    targetCompletionDate: profile?.targetCompletionDate || addDaysIso(startDate, totalWeeks * 7),
    tasks,
  };
}

export function analyzeStudyPlanProgressForCoach(params: {
  plan: StudyPlan | null;
  reports: IndividualAssessmentReport[];
  profile: StudentProfile | null;
  todayIso?: string;
}): CoachRevisionSuggestion {
  const { plan, reports, profile } = params;
  const todayIso = params.todayIso ?? new Date().toISOString().slice(0, 10);

  if (!plan || plan.tasks.length === 0) {
    return {
      analysisSummary:
        'No active study plan found yet. Generate a 7-phase roadmap from your confirmed target career so your Learning Coach can monitor pacing and propose tailored adjustments.',
      pacingStatus: 'no_plan',
      adherenceScore: 0,
      overdueCount: 0,
      weakSkillFocus: [],
      recommendations: [
        'Confirm a target career in Career Discovery and generate your personalized 7-phase roadmap.',
      ],
      proposedChanges: [],
    };
  }

  const totalTasks = plan.tasks.length;
  const completedTasks = plan.tasks.filter((t) => t.completed);
  const incompleteTasks = plan.tasks.filter((t) => !t.completed);
  const overdueTasks = incompleteTasks.filter((t) => t.targetDate && t.targetDate < todayIso);

  const dueOrPastCount = completedTasks.length + overdueTasks.length;
  const adherenceScore =
    dueOrPastCount > 0
      ? Math.round((completedTasks.length / dueOrPastCount) * 100)
      : Math.round((completedTasks.length / Math.max(1, totalTasks)) * 100);

  let pacingStatus: CoachRevisionSuggestion['pacingStatus'] = 'on_track';
  if (overdueTasks.length >= 2 || adherenceScore < 60) {
    pacingStatus = 'behind';
  } else if (completedTasks.length > totalTasks * 0.6 && overdueTasks.length === 0) {
    pacingStatus = 'ahead';
  }

  // Inspect recent assessment weak skills (< 65%)
  const recentLowReports = reports
    .filter((r) => r.mode === 'skill' && r.percentage < 65)
    .sort((a, b) => b.completedAt.localeCompare(a.completedAt))
    .slice(0, 3);
  const weakSkillFocus = Array.from(new Set(recentLowReports.map((r) => r.skillName)));

  const proposedChanges: CoachProposedTaskChange[] = [];
  const availableDays =
    profile?.availableDays && profile.availableDays.length > 0
      ? profile.availableDays
      : ['Mon', 'Wed', 'Fri'];
  const maxWeek = plan.tasks.reduce((m, t) => Math.max(m, t.weekNumber), 1);

  // 1. Propose rescheduling up to 3 overdue tasks smoothly forward without deleting student history
  overdueTasks.slice(0, 3).forEach((task, idx) => {
    const newWeek = Math.min(plan.totalWeeks, task.weekNumber + 1);
    proposedChanges.push({
      action: 'reschedule',
      taskId: task.id,
      title: task.title,
      skillId: task.skillId,
      skillName: task.skillName,
      phase: task.phase ?? 'Core Technical Skills',
      weekNumber: newWeek,
      dayLabel: availableDays[idx % availableDays.length],
      estimatedHours: task.estimatedHours,
      priority: 'High',
      reason: `Overdue from ${task.targetDate} — shift forward cleanly to avoid backlog overload.`,
    });
  });

  // 2. Propose targeted reinforcement task for lowest recent assessment if not already scheduled
  for (const lowRep of recentLowReports.slice(0, 2)) {
    const weakTopic =
      lowRep.topicBreakdown.find((tb) => tb.status !== 'Strong')?.topic ?? lowRep.skillName;
    const alreadyHasDrill = incompleteTasks.some(
      (t) => t.skillId === lowRep.skillId && t.title.toLowerCase().includes('reinforcement'),
    );
    if (!alreadyHasDrill) {
      proposedChanges.push({
        action: 'add',
        title: `Coach reinforcement drill: ${lowRep.skillName} (${weakTopic})`,
        skillId: lowRep.skillId,
        skillName: lowRep.skillName,
        phase: 'Core Technical Skills',
        weekNumber: Math.min(Math.max(1, maxWeek), 12),
        dayLabel: availableDays[0],
        estimatedHours: 1.5,
        priority: 'High',
        reason: `Recent assessment scored ${lowRep.percentage}% with a gap in ${weakTopic}.`,
      });
    }
  }

  const recommendations: string[] = [];
  if (overdueTasks.length > 0) {
    recommendations.push(
      `${overdueTasks.length} task${overdueTasks.length === 1 ? ' is' : 's are'} past target date. Approve the proposed reschedule to rebalance weekly workload.`,
    );
  } else {
    recommendations.push('No overdue tasks detected — your current cadence matches your study availability.');
  }
  if (weakSkillFocus.length > 0) {
    recommendations.push(
      `Recent assessments flagged lower scores in ${weakSkillFocus.join(', ')}. Targeted practice drills are ready for your approval.`,
    );
  }
  if (pacingStatus === 'ahead') {
    recommendations.push('You are ahead of schedule — consider generating a Portfolio-Grade project blueprint or running a Mock Interview.');
  }

  const analysisSummary =
    `Analyzed ${totalTasks} roadmap tasks (${completedTasks.length} completed, ${overdueTasks.length} overdue, adherence ${adherenceScore}%).` +
    (weakSkillFocus.length > 0
      ? ` Assessment history suggests extra reinforcement in ${weakSkillFocus.join(', ')}.`
      : '');

  return {
    analysisSummary,
    pacingStatus,
    adherenceScore,
    overdueCount: overdueTasks.length,
    weakSkillFocus,
    recommendations,
    proposedChanges,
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

  const weekBuckets = new Map<string, { hoursCompleted: number; tasksCompleted: number }>();

  for (const ev of events) {
    if (ev.eventType === 'task_completed' || ev.eventType === 'resource_completed') {
      const date = new Date(ev.createdAt);
      if (Number.isNaN(date.getTime())) continue;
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

