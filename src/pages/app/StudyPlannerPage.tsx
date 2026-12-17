import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  CalendarCheck,
  CheckCircle2,
  CheckSquare,
  ExternalLink,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import { AppShell } from '../../components/AppShell.tsx';
import { useApp } from '../../context/AppContext.tsx';
import { ROADMAP_PHASES, type CoachRevisionSuggestion, type RoadmapPhase, type StudyTask } from '../../shared/types.ts';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function StudyPlannerPage() {
  const {
    workspace,
    publicCatalog,
    generateStudyPlan,
    updateStudyPlanStatus,
    deleteStudyPlan,
    addStudyTask,
    updateStudyTask,
    deleteStudyTask,
    requestCoachAnalysis,
    applyCoachRevision,
  } = useApp();
  const [searchParams] = useSearchParams();
  const paramCareer = searchParams.get('career');

  const plans = workspace?.studyPlans ?? [];
  const careers = workspace?.catalog.careers ?? publicCatalog.careers;
  const catalogSkills = workspace?.catalog.skills ?? publicCatalog.skills;

  const [selectedPlanId, setSelectedPlanId] = useState<string>('');
  const activePlan =
    plans.find((p) => p.id === selectedPlanId) ??
    plans.find((p) => p.status === 'active') ??
    plans[0] ??
    null;

  // Generator controls
  const userToggledGenRef = useRef(false);
  const syncedDefaultsRef = useRef(false);
  const [showGenerator, setShowGenerator] = useState(plans.length === 0);
  const [genCareerId, setGenCareerId] = useState(
    paramCareer ?? workspace?.confirmedCareer?.id ?? workspace?.matches[0]?.careerId ?? careers[0]?.id ?? 'backend-developer',
  );
  const [genDailyHours, setGenDailyHours] = useState(workspace?.profile?.dailyStudyHours ?? 2);
  const [genDays, setGenDays] = useState<string[]>(
    workspace?.profile?.availableDays ?? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
  );
  const [genWeeks, setGenWeeks] = useState(workspace?.profile?.preferredDurationWeeks ?? 6);
  const [generating, setGenerating] = useState(false);
  const [movingTask, setMovingTask] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selectedPhaseFilter, setSelectedPhaseFilter] = useState<'ALL' | RoadmapPhase>('ALL');

  // Personal Learning Coach state
  const [coachSuggestion, setCoachSuggestion] = useState<CoachRevisionSuggestion | null>(null);
  const [analyzingCoach, setAnalyzingCoach] = useState(false);
  const [applyingCoach, setApplyingCoach] = useState(false);

  // Add Task Form
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskSkillId, setNewTaskSkillId] = useState(catalogSkills[0]?.id ?? '');
  const [newTaskPhase, setNewTaskPhase] = useState<RoadmapPhase>('Core Technical Skills');
  const [newTaskWeek, setNewTaskWeek] = useState(1);
  const [newTaskHours, setNewTaskHours] = useState(2);
  const [newTaskPriority, setNewTaskPriority] = useState<StudyTask['priority']>('Medium');
  const [newTaskDate, setNewTaskDate] = useState(new Date().toISOString().slice(0, 10));

  useEffect(() => {
    if (!newTaskSkillId && catalogSkills.length > 0) {
      setNewTaskSkillId(catalogSkills[0].id);
    }
  }, [catalogSkills, newTaskSkillId]);

  useEffect(() => {
    if (paramCareer && careers.some((c) => c.id === paramCareer || c.slug === paramCareer)) {
      const matched = careers.find((c) => c.id === paramCareer || c.slug === paramCareer);
      if (matched) setGenCareerId(matched.id);
      return;
    }
    if ((!genCareerId || !careers.some((c) => c.id === genCareerId)) && careers.length > 0) {
      setGenCareerId(workspace?.confirmedCareer?.id ?? workspace?.matches[0]?.careerId ?? careers[0].id);
    }
  }, [careers, genCareerId, paramCareer, workspace?.confirmedCareer?.id, workspace?.matches]);

  useEffect(() => {
    if (!workspace) return;
    if (!userToggledGenRef.current) {
      setShowGenerator(workspace.studyPlans.length === 0);
    }
    if (!syncedDefaultsRef.current && workspace.profile) {
      syncedDefaultsRef.current = true;
      setGenDailyHours(workspace.profile.dailyStudyHours);
      setGenDays(
        workspace.profile.availableDays.length > 0
          ? workspace.profile.availableDays
          : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
      );
      setGenWeeks(workspace.profile.preferredDurationWeeks);
    }
  }, [workspace]);

  // Edit Task Modal
  const [editingTask, setEditingTask] = useState<StudyTask | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editPriority, setEditPriority] = useState<StudyTask['priority']>('Medium');
  const [editPhase, setEditPhase] = useState<RoadmapPhase>('Core Technical Skills');
  const [editWeek, setEditWeek] = useState(1);
  const [editHours, setEditHours] = useState(1);
  const [editDate, setEditDate] = useState('');

  const phaseCounts = useMemo(() => {
    const counts = new Map<RoadmapPhase, { total: number; done: number }>();
    for (const ph of ROADMAP_PHASES) counts.set(ph, { total: 0, done: 0 });
    if (!activePlan) return counts;
    for (const t of activePlan.tasks) {
      const ph: RoadmapPhase = t.phase && ROADMAP_PHASES.includes(t.phase) ? t.phase : 'Core Technical Skills';
      const entry = counts.get(ph) ?? { total: 0, done: 0 };
      entry.total += 1;
      if (t.completed) entry.done += 1;
      counts.set(ph, entry);
    }
    return counts;
  }, [activePlan]);

  const tasksByWeek = useMemo(() => {
    if (!activePlan) return [];
    const map = new Map<number, StudyTask[]>();
    for (const task of activePlan.tasks) {
      const resolvedPhase: RoadmapPhase =
        task.phase && ROADMAP_PHASES.includes(task.phase) ? task.phase : 'Core Technical Skills';
      if (selectedPhaseFilter !== 'ALL' && resolvedPhase !== selectedPhaseFilter) continue;
      const list = map.get(task.weekNumber) ?? [];
      list.push(task);
      map.set(task.weekNumber, list);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a - b);
  }, [activePlan, selectedPhaseFilter]);

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    setGenerating(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const id = await generateStudyPlan({
        careerId: genCareerId,
        dailyStudyHours: Number.isFinite(genDailyHours) ? Math.max(0.5, Math.min(12, genDailyHours)) : 2,
        availableDays: genDays.length ? genDays : ['Mon'],
        preferredDurationWeeks: Number.isFinite(genWeeks) ? Math.max(1, Math.min(52, Math.round(genWeeks))) : 6,
      });
      setSelectedPlanId(id);
      setShowGenerator(false);
      setNotice('Personalized study roadmap created.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to generate study plan.');
    } finally {
      setGenerating(false);
    }
  }

  async function handleAddTask(e: React.FormEvent) {
    e.preventDefault();
    if (!activePlan) return;
    if (newTaskTitle.trim().length < 2) {
      setErrorMsg('Task title must be at least 2 characters.');
      return;
    }
    setErrorMsg(null);
    setNotice(null);
    const skillObj = catalogSkills.find((s) => s.id === newTaskSkillId);
    try {
      await addStudyTask(activePlan.id, {
        title: newTaskTitle.trim(),
        skillId: skillObj?.id ?? 'general',
        skillName: skillObj?.name ?? 'General Study',
        phase: newTaskPhase,
        weekNumber: Number.isFinite(newTaskWeek) ? Math.max(1, Math.min(52, Math.round(newTaskWeek))) : 1,
        dayLabel: genDays[0] ?? 'Mon',
        estimatedHours: Number.isFinite(newTaskHours) ? Math.max(0.5, Math.min(12, newTaskHours)) : 1,
        priority: newTaskPriority,
        targetDate: newTaskDate,
        resourceId: null,
      });
      setNewTaskTitle('');
      setNotice('Custom study task added.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to add study task.');
    }
  }

  function startEditTask(task: StudyTask) {
    setEditingTask(task);
    setEditTitle(task.title);
    setEditPriority(task.priority);
    setEditPhase(task.phase && ROADMAP_PHASES.includes(task.phase) ? task.phase : 'Core Technical Skills');
    setEditWeek(task.weekNumber);
    setEditHours(task.estimatedHours);
    setEditDate(task.targetDate);
  }

  async function handleSaveEditTask(e: React.FormEvent) {
    e.preventDefault();
    if (!editingTask) return;
    if (editTitle.trim().length < 2) {
      setErrorMsg('Task title must be at least 2 characters.');
      return;
    }
    setErrorMsg(null);
    try {
      await updateStudyTask(editingTask, {
        title: editTitle.trim(),
        priority: editPriority,
        phase: editPhase,
        weekNumber: Number.isFinite(editWeek) ? Math.max(1, Math.min(52, Math.round(editWeek))) : 1,
        estimatedHours: Number.isFinite(editHours) ? Math.max(0.5, Math.min(12, editHours)) : 1,
        targetDate: editDate,
      });
      setEditingTask(null);
      setNotice('Study task updated.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save study task.');
    }
  }

  async function handleAnalyzeCoach() {
    if (!activePlan) return;
    setAnalyzingCoach(true);
    setErrorMsg(null);
    try {
      const suggestion = await requestCoachAnalysis(activePlan.id);
      setCoachSuggestion(suggestion);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to run Personal Learning Coach.');
    } finally {
      setAnalyzingCoach(false);
    }
  }

  async function handleApproveCoach() {
    if (!activePlan || !coachSuggestion) return;
    setApplyingCoach(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      await applyCoachRevision(activePlan.id, coachSuggestion);
      setCoachSuggestion(null);
      setNotice('Personal Learning Coach revision approved and applied to your roadmap.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to apply coach revision.');
    } finally {
      setApplyingCoach(false);
    }
  }

  async function handleToggleTask(task: StudyTask) {
    setErrorMsg(null);
    try {
      await updateStudyTask(task, { completed: !task.completed });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update task completion.');
    }
  }

  async function handleDeleteTask(taskId: string) {
    setErrorMsg(null);
    try {
      await deleteStudyTask(taskId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete task.');
    }
  }

  async function handlePlanStatus(planId: string, status: 'active' | 'paused' | 'completed') {
    setErrorMsg(null);
    try {
      await updateStudyPlanStatus(planId, status);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update study plan status.');
    }
  }

  async function handleDeletePlan(planId: string) {
    setErrorMsg(null);
    try {
      await deleteStudyPlan(planId);
      setNotice('Study plan deleted.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete study plan.');
    }
  }

  async function handleMoveTask(weekTasks: StudyTask[], idx: number, direction: -1 | 1) {
    if (movingTask) return;
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= weekTasks.length) return;
    const current = weekTasks[idx];
    const swapWith = weekTasks[targetIdx];
    const currentOrder = current.sortOrder;
    const targetOrder = swapWith.sortOrder === currentOrder ? currentOrder + direction : swapWith.sortOrder;
    setMovingTask(true);
    setErrorMsg(null);
    try {
      await updateStudyTask(current, { sortOrder: Math.max(1, Math.min(1000, targetOrder)) });
      await updateStudyTask(swapWith, { sortOrder: Math.max(1, Math.min(1000, currentOrder)) });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reorder study tasks.');
    } finally {
      setMovingTask(false);
    }
  }

  const isCompletedPlan = activePlan?.status === 'completed';

  return (
    <AppShell
      title="Personalized Study Planner"
      breadcrumb="SkillMirror / Study Planner"
      actions={
        <button
          type="button"
          onClick={() => {
            userToggledGenRef.current = true;
            setShowGenerator((prev) => !prev);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>{showGenerator ? 'Hide Plan Generator' : 'New / Regenerate Plan'}</span>
        </button>
      }
    >
      <div className="space-y-6">
        {notice && (
          <div className="p-3.5 rounded-lg bg-teal-50 border border-teal-200 text-teal-900 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0" />
            <span>{notice}</span>
          </div>
        )}
        {errorMsg && (
          <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-900 text-xs">
            {errorMsg}
          </div>
        )}

        {/* Study Plan Generator Panel */}
        {showGenerator && (
          <form
            onSubmit={handleGenerate}
            className="bg-white border border-indigo-200 rounded-xl p-6 space-y-5 shadow-sm"
          >
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                Generate Capacity-Aware Weekly Study Roadmap
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                Tasks are sequenced from your prerequisite-ordered skill gaps and capped to your weekly hour budget.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">Target Career</label>
                <select
                  value={genCareerId}
                  onChange={(e) => setGenCareerId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  {careers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Daily Study Hours ({genDailyHours}h)
                </label>
                <input
                  type="number"
                  min={0.5}
                  max={8}
                  step={0.5}
                  value={genDailyHours}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setGenDailyHours(Number.isFinite(v) ? Math.max(0.5, Math.min(8, v)) : 0.5);
                  }}
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Duration Horizon (Weeks)
                </label>
                <input
                  type="number"
                  min={1}
                  max={52}
                  value={genWeeks}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setGenWeeks(Number.isFinite(v) ? Math.max(1, Math.min(52, Math.round(v))) : 1);
                  }}
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-700">Available Study Days</p>
              <div className="flex flex-wrap gap-2">
                {WEEKDAYS.map((day) => {
                  const active = genDays.includes(day);
                  return (
                    <button
                      key={day}
                      type="button"
                      onClick={() =>
                        setGenDays((prev) =>
                          prev.includes(day)
                            ? prev.length > 1
                              ? prev.filter((d) => d !== day)
                              : prev
                            : [...prev, day],
                        )
                      }
                      className={`px-3 py-1.5 rounded-lg border text-xs font-semibold ${
                        active
                          ? 'bg-teal-600 text-white border-teal-600'
                          : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      {day}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
              <span className="text-xs font-mono text-slate-600 tabular-nums">
                Weekly Capacity: {(genDailyHours * genDays.length).toFixed(1)} hrs/week
              </span>
              <button
                type="submit"
                disabled={generating}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold"
              >
                <CalendarCheck className="w-4 h-4" />
                <span>{generating ? 'Generating Plan...' : 'Build Study Plan'}</span>
              </button>
            </div>
          </form>
        )}

        {/* Empty State when no plans exist and generator is collapsed */}
        {plans.length === 0 && !showGenerator && (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900">
              No Study Plans Created Yet
            </h2>
            <p className="text-sm text-slate-600 max-w-lg mx-auto">
              Generate a capacity-aware weekly roadmap based on your target career skill gaps and study schedule.
            </p>
            <button
              type="button"
              onClick={() => {
                userToggledGenRef.current = true;
                setShowGenerator(true);
              }}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold"
            >
              <CalendarCheck className="w-4 h-4" />
              <span>Build Your Study Plan</span>
            </button>
          </div>
        )}

        {/* Saved Plans Selector */}
        {plans.length > 0 && activePlan && (
          <>
            <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Select study plan"
                    value={activePlan.id}
                    onChange={(e) => setSelectedPlanId(e.target.value)}
                    className="px-3 py-2 rounded-lg border border-slate-300 text-sm font-semibold bg-white"
                  >
                    {plans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title} ({p.status})
                      </option>
                    ))}
                  </select>
                  <span className="text-xs font-mono text-slate-500 tabular-nums">
                    {activePlan.weeklyHoursCapacity}h/wk · {activePlan.totalWeeks} weeks · Target{' '}
                    {activePlan.targetCompletionDate}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {!isCompletedPlan && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        handlePlanStatus(
                          activePlan.id,
                          activePlan.status === 'active' ? 'paused' : 'active',
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      {activePlan.status === 'active' ? (
                        <>
                          <Pause className="w-3.5 h-3.5" />
                          <span>Pause Plan</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5" />
                          <span>Resume Plan</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => handlePlanStatus(activePlan.id, 'completed')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-teal-300 bg-teal-50 text-xs font-semibold text-teal-800 hover:bg-teal-100"
                    >
                      <span>Mark Plan Completed</span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => handleDeletePlan(activePlan.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Plan</span>
                </button>
              </div>
            </div>

            {isCompletedPlan && (
              <div className="p-3.5 rounded-lg bg-teal-50 border border-teal-200 text-teal-900 text-xs">
                This study plan is marked Completed and locked as a historical record. Generate a new plan to continue studying next goals.
              </div>
            )}

            {/* 7-Phase Roadmap Filter & Personal Learning Coach */}
            <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    7-Phase Career Roadmap &amp; Personal Learning Coach
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Filter tasks across all seven readiness stages or run an adaptive review. Proposed plan revisions strictly require your confirmation before modifying tasks.
                  </p>
                </div>
                {!isCompletedPlan && (
                  <button
                    type="button"
                    disabled={analyzingCoach}
                    onClick={handleAnalyzeCoach}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{analyzingCoach ? 'Analyzing Pace...' : 'Analyze with Learning Coach'}</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedPhaseFilter('ALL')}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap ${
                    selectedPhaseFilter === 'ALL'
                      ? 'bg-[#0f1b33] text-white border-[#0f1b33]'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  All Phases ({activePlan.tasks.length})
                </button>
                {ROADMAP_PHASES.map((phase) => {
                  const stats = phaseCounts.get(phase) ?? { total: 0, done: 0 };
                  const active = selectedPhaseFilter === phase;
                  return (
                    <button
                      key={phase}
                      type="button"
                      onClick={() => setSelectedPhaseFilter(phase)}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap tabular-nums ${
                        active
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {phase} ({stats.done}/{stats.total})
                    </button>
                  );
                })}
              </div>

              {coachSuggestion && (
                <div className="p-4 rounded-xl bg-indigo-50 border border-indigo-200 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wider text-indigo-900">
                        Coach Analysis · Pacing: {coachSuggestion.pacingStatus.replace('_', ' ')}
                      </p>
                      <p className="text-sm font-medium text-slate-900 mt-0.5">
                        {coachSuggestion.analysisSummary}
                      </p>
                    </div>
                    <div className="text-xs font-mono text-indigo-900 tabular-nums shrink-0">
                      Adherence {coachSuggestion.adherenceScore}% · Overdue {coachSuggestion.overdueCount}
                    </div>
                  </div>

                  {coachSuggestion.recommendations.length > 0 && (
                    <ul className="text-xs text-slate-700 list-disc pl-4 space-y-1">
                      {coachSuggestion.recommendations.map((rec) => (
                        <li key={rec}>{rec}</li>
                      ))}
                    </ul>
                  )}

                  {coachSuggestion.proposedChanges.length > 0 && (
                    <div className="bg-white border border-indigo-100 rounded-lg p-3 space-y-2">
                      <p className="text-xs font-bold text-slate-900">
                        Proposed Roadmap Adjustments ({coachSuggestion.proposedChanges.length})
                      </p>
                      <div className="divide-y divide-slate-100">
                        {coachSuggestion.proposedChanges.map((ch, idx) => (
                          <div key={`${ch.title}-${idx}`} className="py-2 text-xs">
                            <p className="font-semibold text-slate-900">
                              [{ch.action.toUpperCase()}] {ch.title} · Week {ch.weekNumber} · {ch.priority}
                            </p>
                            <p className="text-slate-600">{ch.reason}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setCoachSuggestion(null)}
                      className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700"
                    >
                      Dismiss Proposal
                    </button>
                    {coachSuggestion.proposedChanges.length > 0 && (
                      <button
                        type="button"
                        disabled={applyingCoach}
                        onClick={handleApproveCoach}
                        className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-semibold"
                      >
                        {applyingCoach ? 'Applying...' : 'Approve & Apply Revision'}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </section>

            {/* Add Custom Task */}
            {!isCompletedPlan && (
              <form
                onSubmit={handleAddTask}
                className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
              >
                <div className="md:col-span-3 space-y-1">
                  <label className="block text-xs font-semibold text-slate-700">Add Custom Task</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={newTaskTitle}
                    onChange={(e) => setNewTaskTitle(e.target.value)}
                    placeholder="e.g. Build SQL indexing mini-lab"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div className="md:col-span-2 space-y-1">
                  <label className="block text-xs font-semibold text-slate-700">Skill</label>
                  <select
                    value={newTaskSkillId}
                    onChange={(e) => setNewTaskSkillId(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                  >
                    {catalogSkills.map((sk) => (
                      <option key={sk.id} value={sk.id}>
                        {sk.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-2 space-y-1">
                  <label className="block text-xs font-semibold text-slate-700">Phase</label>
                  <select
                    value={newTaskPhase}
                    onChange={(e) => setNewTaskPhase(e.target.value as RoadmapPhase)}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                  >
                    {ROADMAP_PHASES.map((ph) => (
                      <option key={ph} value={ph}>
                        {ph}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-1 space-y-1">
                  <label className="block text-xs font-semibold text-slate-700">Week</label>
                  <input
                    type="number"
                    min={1}
                    max={52}
                    value={newTaskWeek}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setNewTaskWeek(Number.isFinite(v) ? Math.max(1, Math.min(52, Math.round(v))) : 1);
                    }}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-mono"
                  />
                </div>
                <div className="md:col-span-1 space-y-1">
                  <label className="block text-xs font-semibold text-slate-700">Hours</label>
                  <input
                    type="number"
                    min={0.5}
                    max={12}
                    step={0.5}
                    value={newTaskHours}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setNewTaskHours(Number.isFinite(v) ? Math.max(0.5, Math.min(12, v)) : 0.5);
                    }}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-mono"
                  />
                </div>
                <div className="md:col-span-2 space-y-1">
                  <label className="block text-xs font-semibold text-slate-700">Target Date</label>
                  <input
                    type="date"
                    value={newTaskDate}
                    onChange={(e) => setNewTaskDate(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
                <div className="md:col-span-1">
                  <button
                    type="submit"
                    className="w-full inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg bg-[#0f1b33] hover:bg-[#172747] text-white text-xs font-semibold"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add</span>
                  </button>
                </div>
              </form>
            )}

            {/* Week-by-Week Task Schedule */}
            <div className="space-y-4">
              {tasksByWeek.map(([weekNum, weekTasks]) => {
                const weekHours = weekTasks.reduce((s, t) => s + t.estimatedHours, 0);
                const weekDone = weekTasks.filter((t) => t.completed).length;

                return (
                  <section
                    key={weekNum}
                    className="bg-white border border-slate-200 rounded-xl overflow-hidden"
                  >
                    <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                      <h3 className="font-display text-sm font-bold text-slate-900">
                        Week {weekNum}
                      </h3>
                      <span className="font-mono text-xs text-slate-600 tabular-nums">
                        {weekDone}/{weekTasks.length} completed · {weekHours.toFixed(1)}h scheduled
                      </span>
                    </div>

                    <div className="divide-y divide-slate-100">
                      {weekTasks.map((task, idx) => (
                        <div
                          key={task.id}
                          className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <button
                              type="button"
                              disabled={isCompletedPlan}
                              onClick={() => handleToggleTask(task)}
                              aria-label={task.completed ? `Mark ${task.title} incomplete` : `Complete ${task.title}`}
                              className="mt-0.5 text-teal-600 disabled:opacity-50 shrink-0"
                            >
                              {task.completed ? (
                                <CheckSquare className="w-5 h-5" />
                              ) : (
                                <Square className="w-5 h-5 text-slate-400" />
                              )}
                            </button>

                            <div className="space-y-1 min-w-0">
                              <p
                                className={`text-sm font-semibold ${
                                  task.completed ? 'line-through text-slate-400' : 'text-slate-900'
                                }`}
                              >
                                {task.title}
                              </p>
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                                <span>{task.skillName}</span>
                                <span>·</span>
                                <span>{task.phase ?? 'Core Technical Skills'}</span>
                                <span>·</span>
                                <span>{task.dayLabel}</span>
                                <span>·</span>
                                <span className="font-mono tabular-nums">{task.estimatedHours}h</span>
                                <span>·</span>
                                <span>Priority: {task.priority}</span>
                                {task.targetDate && (
                                  <>
                                    <span>·</span>
                                    <span className="font-mono tabular-nums">{task.targetDate}</span>
                                  </>
                                )}
                              </div>
                              {task.resourceUrl && task.resourceTitle && (
                                <a
                                  href={task.resourceUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:underline"
                                >
                                  <span>{task.resourceTitle}</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                            </div>
                          </div>

                          {!isCompletedPlan && (
                            <div className="flex items-center gap-1 shrink-0 self-end sm:self-center">
                              <button
                                type="button"
                                disabled={idx === 0 || movingTask}
                                onClick={() => handleMoveTask(weekTasks, idx, -1)}
                                aria-label="Move task earlier"
                                className="p-1.5 rounded text-slate-400 hover:text-slate-800 disabled:opacity-30"
                              >
                                <ArrowUp className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === weekTasks.length - 1 || movingTask}
                                onClick={() => handleMoveTask(weekTasks, idx, 1)}
                                aria-label="Move task later"
                                className="p-1.5 rounded text-slate-400 hover:text-slate-800 disabled:opacity-30"
                              >
                                <ArrowDown className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => startEditTask(task)}
                                aria-label={`Edit ${task.title}`}
                                className="p-1.5 rounded text-slate-500 hover:text-indigo-700"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteTask(task.id)}
                                aria-label={`Delete ${task.title}`}
                                className="p-1.5 rounded text-slate-400 hover:text-rose-600"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          </>
        )}

        {/* Edit Task Modal */}
        {editingTask && (
          <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
            <form
              onSubmit={handleSaveEditTask}
              className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-md w-full p-6 space-y-4"
            >
              <h3 className="font-display text-lg font-bold text-slate-900">Edit Study Task</h3>
              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700">Task Title</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-700">Week</label>
                    <input
                      type="number"
                      min={1}
                      max={52}
                      value={editWeek}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setEditWeek(Number.isFinite(v) ? Math.max(1, Math.min(52, Math.round(v))) : 1);
                      }}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-700">Hours</label>
                    <input
                      type="number"
                      min={0.5}
                      max={12}
                      step={0.5}
                      value={editHours}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setEditHours(Number.isFinite(v) ? Math.max(0.5, Math.min(12, v)) : 0.5);
                      }}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-700">Priority</label>
                    <select
                      value={editPriority}
                      onChange={(e) => setEditPriority(e.target.value as StudyTask['priority'])}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                    >
                      <option value="High">High</option>
                      <option value="Medium">Medium</option>
                      <option value="Low">Low</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-700">Target Date</label>
                    <input
                      type="date"
                      value={editDate}
                      onChange={(e) => setEditDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700">Roadmap Phase</label>
                  <select
                    value={editPhase}
                    onChange={(e) => setEditPhase(e.target.value as RoadmapPhase)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    {ROADMAP_PHASES.map((ph) => (
                      <option key={ph} value={ph}>
                        {ph}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingTask(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
                >
                  Save Task
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </AppShell>
  );
}
