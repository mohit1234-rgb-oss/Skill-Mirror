import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Award,
  BarChart3,
  BookOpen,
  CalendarCheck,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  ExternalLink,
  FileText,
  GitCompare,
  Layers,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { AppShell } from '../../components/AppShell.tsx';
import { useApp, type StartableAssessmentAttempt } from '../../context/AppContext.tsx';
import {
  inferSkillCategory,
  levelToSelfDeclaredTag,
  matchCatalogSkillExactOrAlias,
  normalizeSkillSlug,
} from '../../shared/skillHelpers.ts';
import {
  ALL_SKILL_CATEGORIES,
  PROFICIENCY_LABELS,
  type AssessmentDraftAnswer,
  type IndividualAssessmentReport,
  type ProficiencyLevel,
  type RecommendedSkillSuggestion,
  type SkillAssessmentAttempt,
  type SkillCategory,
} from '../../shared/types.ts';

type AssessmentsTab = 'take' | 'overview' | 'reports' | 'fresher';

function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function AssessmentsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    workspace,
    publicCatalog,
    upsertSkill,
    startTimedAssessment,
    saveAssessmentDraft,
    submitTimedAssessment,
    discardAssessmentAttempt,
    adoptFresherSkills,
  } = useApp();

  const paramTab = searchParams.get('tab') as AssessmentsTab | null;
  const paramMode = searchParams.get('mode');
  const paramSkill = searchParams.get('skill');
  const paramReport = searchParams.get('report');

  const initialTab: AssessmentsTab =
    paramTab && ['take', 'overview', 'reports', 'fresher'].includes(paramTab)
      ? paramTab
      : paramMode === 'fresher'
        ? 'fresher'
        : paramReport
          ? 'reports'
          : 'take';

  const [activeTab, setActiveTab] = useState<AssessmentsTab>(initialTab);

  // Sync URL params if user navigates via links
  useEffect(() => {
    if (paramTab && ['take', 'overview', 'reports', 'fresher'].includes(paramTab)) {
      setActiveTab(paramTab);
    } else if (paramMode === 'fresher') {
      setActiveTab('fresher');
    } else if (paramReport) {
      setActiveTab('reports');
    }
  }, [paramMode, paramReport, paramTab]);

  function selectTab(tab: AssessmentsTab) {
    setActiveTab(tab);
    setSearchParams({ tab });
  }

  // Skill selection / custom target state (Tab 1)
  const catalogSkills = workspace?.catalog.skills ?? publicCatalog.skills;
  const studentSkills = workspace?.skills ?? [];

  const [selectedExistingSkillId, setSelectedExistingSkillId] = useState<string>('');
  const [targetName, setTargetName] = useState<string>('');
  const [targetCategory, setTargetCategory] = useState<SkillCategory>('Programming Languages');
  const [targetSelfLevel, setTargetSelfLevel] = useState<ProficiencyLevel>(0);

  // Pre-fill target skill from ?skill=<skillId>
  useEffect(() => {
    if (!paramSkill) return;
    const existing = studentSkills.find((s) => s.skillId === paramSkill || s.id === paramSkill);
    if (existing) {
      setSelectedExistingSkillId(existing.id);
      setTargetName(existing.skillName);
      setTargetCategory(existing.category);
      setTargetSelfLevel(
        existing.selfDeclaredLevel ?? (existing.assessed ? existing.proficiency : 0),
      );
      return;
    }
    const cat = catalogSkills.find((c) => c.id === paramSkill);
    if (cat) {
      setSelectedExistingSkillId('');
      setTargetName(cat.name);
      setTargetCategory(cat.category);
      setTargetSelfLevel(0);
    }
  }, [catalogSkills, paramSkill, studentSkills]);

  // Active timed runner state
  const [activeAttempt, setActiveAttempt] = useState<StartableAssessmentAttempt | null>(null);
  const [currentQuestionIdx, setCurrentQuestionIdx] = useState(0);
  const [answersMap, setAnswersMap] = useState<Record<string, AssessmentDraftAnswer>>({});
  const [remainingSeconds, setRemainingSeconds] = useState<number>(0);
  const [draftStatus, setDraftStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [submitting, setSubmitting] = useState(false);
  const [starting, setStarting] = useState(false);
  const [runnerError, setRunnerError] = useState<string | null>(null);
  const [pageFeedback, setPageFeedback] = useState<string | null>(null);

  const autoSubmitFiredRef = useRef(false);
  const draftTimerRef = useRef<number | null>(null);
  const answersMapRef = useRef<Record<string, AssessmentDraftAnswer>>({});
  useEffect(() => {
    answersMapRef.current = answersMap;
  }, [answersMap]);

  // Reports selection
  const skillReports = useMemo(
    () => (workspace?.assessmentReports ?? []).filter((r) => r.mode === 'skill'),
    [workspace?.assessmentReports],
  );
  const [selectedReportId, setSelectedReportId] = useState<string>(paramReport ?? '');
  useEffect(() => {
    if (paramReport) {
      setSelectedReportId(paramReport);
    } else if (!selectedReportId && skillReports.length > 0) {
      setSelectedReportId(skillReports[0].id);
    }
  }, [paramReport, selectedReportId, skillReports]);

  const activeReport: IndividualAssessmentReport | null = useMemo(() => {
    if (skillReports.length === 0) return null;
    return skillReports.find((r) => r.id === selectedReportId) ?? skillReports[0];
  }, [selectedReportId, skillReports]);

  // Resumable in-progress & expired-pending attempts from Firestore
  const { resumableAttempts, expiredPendingAttempts } = useMemo(() => {
    const now = Date.now();
    const inProg = (workspace?.assessmentAttempts ?? []).filter((a) => a.status === 'in_progress');
    return {
      resumableAttempts: inProg.filter((a) => Date.parse(a.expiresAt) > now),
      expiredPendingAttempts: inProg.filter((a) => Date.parse(a.expiresAt) <= now),
    };
  }, [workspace?.assessmentAttempts]);

  // Fresher discovery latest report & interactive adoption workbench
  const fresherReports = workspace?.fresherAssessments ?? [];
  const latestFresherReport = fresherReports[0] ?? null;
  const [fresherSelections, setFresherSelections] = useState<
    Array<RecommendedSkillSuggestion & { decision: 'accept' | 'reject' }>
  >([]);
  const [newStarterName, setNewStarterName] = useState('');
  const [newStarterCategory, setNewStarterCategory] = useState<SkillCategory>('Programming Languages');
  const [newStarterLevel, setNewStarterLevel] = useState<ProficiencyLevel>(1);
  const [savingFresherAdoption, setSavingFresherAdoption] = useState(false);

  useEffect(() => {
    if (!latestFresherReport) {
      setFresherSelections([]);
      return;
    }
    const rejectedSet = new Set(latestFresherReport.rejectedSkillIds ?? []);
    setFresherSelections(
      latestFresherReport.recommendedSkills.map((sk) => ({
        ...sk,
        decision: rejectedSet.has(sk.skillId) ? 'reject' : 'accept',
      })),
    );
  }, [latestFresherReport]);

  function buildAnswersArray(map: Record<string, AssessmentDraftAnswer>): AssessmentDraftAnswer[] {
    return Object.values(map);
  }

  function hydrateRunner(attempt: StartableAssessmentAttempt) {
    const initialMap: Record<string, AssessmentDraftAnswer> = {};
    for (const q of attempt.questions) {
      const existing = attempt.answers.find((a) => a.questionId === q.id);
      initialMap[q.id] = existing ?? {
        questionId: q.id,
        selectedIndex: null,
        writtenResponse: '',
      };
    }
    autoSubmitFiredRef.current = false;
    setAnswersMap(initialMap);
    setCurrentQuestionIdx(0);
    setDraftStatus('idle');
    setRunnerError(null);
    const secsLeft = Math.max(0, Math.floor((Date.parse(attempt.expiresAt) - Date.now()) / 1000));
    setRemainingSeconds(secsLeft);
    setActiveAttempt(attempt);
  }

  // Countdown tick + auto-submit on expiry (never reset interval on keystrokes)
  useEffect(() => {
    if (!activeAttempt) return;
    const interval = window.setInterval(() => {
      const left = Math.max(0, Math.floor((Date.parse(activeAttempt.expiresAt) - Date.now()) / 1000));
      setRemainingSeconds(left);
      if (left <= 0 && !autoSubmitFiredRef.current && !submitting) {
        autoSubmitFiredRef.current = true;
        void executeSubmit(activeAttempt, answersMapRef.current);
      }
    }, 1000);
    return () => window.clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeAttempt, submitting]);

  // Debounced auto-save to Firestore whenever answers change
  useEffect(() => {
    if (!activeAttempt || submitting) return;
    if (draftTimerRef.current) {
      window.clearTimeout(draftTimerRef.current);
    }
    setDraftStatus('saving');
    draftTimerRef.current = window.setTimeout(async () => {
      try {
        await saveAssessmentDraft(activeAttempt.id, buildAnswersArray(answersMap));
        setDraftStatus('saved');
      } catch {
        setDraftStatus('error');
      }
    }, 1100);
    return () => {
      if (draftTimerRef.current) window.clearTimeout(draftTimerRef.current);
    };
  }, [activeAttempt, answersMap, saveAssessmentDraft, submitting]);

  async function executeSubmit(
    attempt: SkillAssessmentAttempt,
    currentAnswers: Record<string, AssessmentDraftAnswer>,
  ) {
    if (submitting) return;
    setSubmitting(true);
    setRunnerError(null);
    try {
      const res = await submitTimedAssessment({
        attempt,
        answers: buildAnswersArray(currentAnswers),
      });
      setActiveAttempt(null);
      if (attempt.mode === 'fresher') {
        setActiveTab('fresher');
        setSearchParams({ tab: 'fresher' });
        setPageFeedback(
          'Fresher Discovery Assessment submitted! Review your recommended starter skills below and choose which ones to add.',
        );
      } else {
        setSelectedReportId(res.individualReport.id);
        setActiveTab('reports');
        setSearchParams({ tab: 'reports', report: res.individualReport.id });
        setPageFeedback(
          `Assessment submitted for ${res.individualReport.skillName} (${res.individualReport.percentage}% · Assessed Level ${res.individualReport.assessedLevel}/5).`,
        );
      }
    } catch (err) {
      autoSubmitFiredRef.current = false;
      setRunnerError(err instanceof Error ? err.message : 'Unable to submit assessment.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStartSkillAssessment(options?: {
    skillDocId?: string | null;
    skillId: string;
    skillName: string;
    category: SkillCategory;
    selfDeclaredLevel?: ProficiencyLevel;
    evidenceLevel?: ProficiencyLevel | null;
    mappedCatalogSkillId?: string | null;
  }) {
    setRunnerError(null);
    setPageFeedback(null);
    const nameToUse = (options?.skillName ?? targetName).trim();
    if (nameToUse.length < 2) {
      setRunnerError('Select an existing skill or enter a skill name (at least 2 characters).');
      return;
    }

    const existing =
      options?.skillDocId
        ? studentSkills.find((s) => s.id === options.skillDocId) ?? null
        : studentSkills.find(
            (s) =>
              s.id === selectedExistingSkillId ||
              s.skillName.toLowerCase() === nameToUse.toLowerCase(),
          ) ?? null;

    const matchedCat = matchCatalogSkillExactOrAlias(nameToUse, catalogSkills);
    const resolvedSkillId = existing?.skillId ?? options?.skillId ?? matchedCat?.id ?? normalizeSkillSlug(nameToUse);
    const resolvedCategory = options?.category ?? existing?.category ?? matchedCat?.category ?? targetCategory;

    setStarting(true);
    try {
      const attempt = await startTimedAssessment({
        mode: 'skill',
        skillDocId: existing?.id ?? null,
        skillId: resolvedSkillId,
        skillName: existing?.skillName ?? nameToUse,
        category: resolvedCategory,
        selfDeclaredLevel:
          options?.selfDeclaredLevel ??
          existing?.selfDeclaredLevel ??
          targetSelfLevel,
        evidenceLevel: options?.evidenceLevel ?? existing?.evidenceLevel ?? null,
        mappedCatalogSkillId: existing?.mappedCatalogSkillId ?? matchedCat?.id ?? null,
      });
      hydrateRunner(attempt);
    } catch (err) {
      setRunnerError(err instanceof Error ? err.message : 'Unable to start timed assessment.');
    } finally {
      setStarting(false);
    }
  }

  async function handleSaveAsNotAssessed() {
    setRunnerError(null);
    setPageFeedback(null);
    const cleanName = targetName.trim();
    if (cleanName.length < 2) {
      setRunnerError('Enter a skill name (at least 2 characters) first.');
      return;
    }
    const matchedCat = matchCatalogSkillExactOrAlias(cleanName, catalogSkills);
    const slug = matchedCat?.id ?? normalizeSkillSlug(cleanName);
    const existing = studentSkills.find(
      (s) => s.id === selectedExistingSkillId || s.skillId === slug,
    );
    try {
      await upsertSkill({
        skillDocId: existing?.id,
        skillId: existing?.skillId ?? slug,
        skillName: existing?.skillName ?? cleanName,
        category: existing?.category ?? targetCategory,
        proficiency: 0,
        assessed: false,
        notes: existing?.notes ?? 'Saved as Not Assessed for future evaluation',
        selfDeclaredLevel: 0,
        selfDeclaredTag: 'Not Sure',
        isCustom: existing?.isCustom ?? !matchedCat,
        mappedCatalogSkillId: existing?.mappedCatalogSkillId ?? matchedCat?.id ?? null,
      });
      setPageFeedback(`Saved "${cleanName}" in your Skills Inventory as Not Assessed.`);
    } catch (err) {
      setRunnerError(err instanceof Error ? err.message : 'Unable to save skill.');
    }
  }

  async function handleStartFresherDiscovery() {
    setRunnerError(null);
    setPageFeedback(null);
    setStarting(true);
    try {
      const attempt = await startTimedAssessment({
        mode: 'fresher',
        skillDocId: null,
        skillId: 'fresher-discovery',
        skillName: 'Fresher Foundation Discovery',
        category: 'Research & Analytical',
      });
      hydrateRunner(attempt);
    } catch (err) {
      setRunnerError(
        err instanceof Error ? err.message : 'Unable to start Fresher Discovery Assessment.',
      );
    } finally {
      setStarting(false);
    }
  }

  async function handleSaveFresherAdoption() {
    if (!latestFresherReport) return;
    const accepted = fresherSelections.filter((s) => s.decision === 'accept');
    const rejected = fresherSelections.filter((s) => s.decision === 'reject').map((s) => s.skillId);
    setSavingFresherAdoption(true);
    setRunnerError(null);
    setPageFeedback(null);
    try {
      await adoptFresherSkills({
        reportId: latestFresherReport.id,
        acceptedSkills: accepted.map(({ decision: _d, ...rest }) => rest),
        rejectedSkillIds: rejected,
      });
      setPageFeedback(
        `Saved ${accepted.length} starter skill${accepted.length === 1 ? '' : 's'} to your Skills Inventory.`,
      );
    } catch (err) {
      setRunnerError(err instanceof Error ? err.message : 'Unable to adopt starter skills.');
    } finally {
      setSavingFresherAdoption(false);
    }
  }

  function handleAddCustomStarterSkill() {
    const clean = newStarterName.trim();
    if (clean.length < 2) {
      setRunnerError('Enter a starter skill name (at least 2 characters).');
      return;
    }
    const matched = matchCatalogSkillExactOrAlias(clean, catalogSkills);
    const id = matched?.id ?? normalizeSkillSlug(clean);
    if (fresherSelections.some((s) => s.skillId === id)) {
      setRunnerError(`"${clean}" is already in the starter skill list.`);
      return;
    }
    setRunnerError(null);
    setFresherSelections((prev) => [
      ...prev,
      {
        skillId: id,
        skillName: matched?.name ?? clean,
        category: newStarterCategory,
        isCustom: !matched,
        mappedCatalogSkillId: matched?.id ?? null,
        suggestedLevel: newStarterLevel,
        reason: 'Custom starter skill added by you.',
        priority: 'Interest Aligned',
        decision: 'accept',
      },
    ]);
    setNewStarterName('');
  }

  const overview = workspace?.consolidatedOverview;

  // ===========================================================================
  // ACTIVE TIMED ASSESSMENT RUNNER VIEW
  // ===========================================================================
  if (activeAttempt) {
    const questions = activeAttempt.questions;
    const currentQ = questions[currentQuestionIdx] ?? questions[0];
    const currentAns = answersMap[currentQ.id] ?? {
      questionId: currentQ.id,
      selectedIndex: null,
      writtenResponse: '',
    };
    const answeredCount = questions.filter((q) => {
      const a = answersMap[q.id];
      if (!a) return false;
      if (q.type === 'written_rubric') {
        return (a.writtenResponse ?? '').trim().length >= 5;
      }
      return a.selectedIndex !== null && a.selectedIndex !== undefined;
    }).length;

    const timerUrgencyClass =
      remainingSeconds <= 20
        ? 'bg-rose-100 border-rose-300 text-rose-900'
        : remainingSeconds <= 60
          ? 'bg-amber-100 border-amber-300 text-amber-950'
          : 'bg-slate-900 border-slate-800 text-white';

    return (
      <AppShell
        title={
          activeAttempt.mode === 'fresher'
            ? 'Fresher Discovery Assessment (Timed)'
            : `Timed Assessment: ${activeAttempt.skillName}`
        }
        breadcrumb={`SkillMirror / Skill Assessments / Attempt #${activeAttempt.attemptNumber}`}
        actions={
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-mono font-bold tabular-nums ${timerUrgencyClass}`}
              aria-live="polite"
            >
              <Clock className="w-3.5 h-3.5" />
              <span>{formatCountdown(remainingSeconds)}</span>
            </span>
            <button
              type="button"
              onClick={() => void executeSubmit(activeAttempt, answersMap)}
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{submitting ? 'Scoring & Saving...' : 'Submit Assessment'}</span>
            </button>
          </div>
        }
      >
        <div className="max-w-4xl mx-auto space-y-5">
          {runnerError && (
            <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-900 text-xs">
              {runnerError}
            </div>
          )}

          {activeAttempt.adaptiveContext && (
            <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-4 text-xs text-indigo-950 space-y-1">
              <p className="font-semibold">Personalized Assessment Calibration</p>
              <p className="leading-relaxed">{activeAttempt.adaptiveContext.adaptiveSummary}</p>
            </div>
          )}

          {/* Progress & Auto-Save Strip */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-3">
                <span className="font-semibold text-slate-800">
                  Question {currentQuestionIdx + 1} of {questions.length}
                </span>
                <span className="text-slate-500 font-mono tabular-nums">
                  {answeredCount}/{questions.length} answered
                </span>
              </div>
              <span className="text-slate-500">
                {draftStatus === 'saving'
                  ? 'Auto-saving draft...'
                  : draftStatus === 'saved'
                    ? 'Draft auto-saved to cloud'
                    : draftStatus === 'error'
                      ? 'Draft auto-save paused (retrying on next edit)'
                      : 'Auto-save active · Auto-submits at 00:00'}
              </span>
            </div>

            <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-indigo-600 transition-all"
                style={{ width: `${Math.round((answeredCount / questions.length) * 100)}%` }}
              />
            </div>

            {/* Question Navigator */}
            <div className="flex flex-wrap gap-1.5 pt-1">
              {questions.map((q, idx) => {
                const a = answersMap[q.id];
                const isDone =
                  q.type === 'written_rubric'
                    ? Boolean((a?.writtenResponse ?? '').trim().length >= 5)
                    : a?.selectedIndex !== null && a?.selectedIndex !== undefined;
                const isCurr = idx === currentQuestionIdx;
                return (
                  <button
                    key={q.id}
                    type="button"
                    disabled={submitting}
                    onClick={() => setCurrentQuestionIdx(idx)}
                    className={`w-9 h-9 rounded-lg border text-xs font-mono font-bold transition-colors ${
                      isCurr
                        ? 'bg-[#0f1b33] text-white border-[#0f1b33]'
                        : isDone
                          ? 'bg-teal-50 text-teal-900 border-teal-300'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Current Question Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-1 rounded-md bg-indigo-50 border border-indigo-200 font-semibold text-indigo-800">
                  {currentQ.topic}
                </span>
                <span className="px-2.5 py-1 rounded-md bg-slate-100 border border-slate-200 font-medium text-slate-700">
                  {currentQ.difficulty} · {currentQ.type.replace('_', ' ')}
                </span>
              </div>
              <span className="font-mono font-semibold text-slate-600 tabular-nums">
                {currentQ.maxPoints} pts
              </span>
            </div>

            <h2 className="font-display text-lg font-bold text-slate-900 leading-snug">
              {currentQ.prompt}
            </h2>

            {currentQ.codeSnippet && (
              <pre className="p-4 rounded-lg bg-[#0f1b33] text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed">
                <code>{currentQ.codeSnippet}</code>
              </pre>
            )}

            {currentQ.type === 'written_rubric' ? (
              <div className="space-y-3">
                {currentQ.rubricCriteria && currentQ.rubricCriteria.length > 0 && (
                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1">
                    <p className="font-semibold text-slate-800">Evaluation Rubric Criteria:</p>
                    <ul className="list-disc pl-5 text-slate-600 space-y-0.5">
                      {currentQ.rubricCriteria.map((crit) => (
                        <li key={crit}>{crit}</li>
                      ))}
                    </ul>
                  </div>
                )}
                <textarea
                  rows={6}
                  disabled={submitting}
                  value={currentAns.writtenResponse ?? ''}
                  onChange={(e) =>
                    setAnswersMap((prev) => ({
                      ...prev,
                      [currentQ.id]: {
                        questionId: currentQ.id,
                        writtenResponse: e.target.value,
                      },
                    }))
                  }
                  placeholder="Write a concise, practical engineering answer covering the mechanisms and verification steps..."
                  className="w-full px-3.5 py-3 rounded-lg border border-slate-300 text-sm focus:border-indigo-600 focus:outline-none disabled:bg-slate-50"
                />
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>
                    Target length: at least {currentQ.minChars ?? 30} characters
                  </span>
                  <span className="font-mono tabular-nums">
                    {(currentAns.writtenResponse ?? '').trim().length} chars
                  </span>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {(currentQ.options ?? []).map((opt, idx) => {
                  const selected = currentAns.selectedIndex === idx;
                  return (
                    <button
                      key={`${currentQ.id}-opt-${idx}`}
                      type="button"
                      disabled={submitting}
                      onClick={() =>
                        setAnswersMap((prev) => ({
                          ...prev,
                          [currentQ.id]: {
                            questionId: currentQ.id,
                            selectedIndex: idx,
                          },
                        }))
                      }
                      className={`w-full text-left p-4 rounded-xl border text-sm transition-colors flex items-start gap-3 ${
                        selected
                          ? 'bg-indigo-50 border-indigo-500 text-indigo-950 font-semibold'
                          : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className={`w-6 h-6 rounded-md border flex items-center justify-center text-xs font-mono font-bold shrink-0 ${
                          selected
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-slate-50 text-slate-600 border-slate-300'
                        }`}
                      >
                        {String.fromCharCode(65 + idx)}
                      </span>
                      <span className="leading-relaxed">{opt}</span>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="pt-4 border-t border-slate-200 flex items-center justify-between gap-3">
              <button
                type="button"
                disabled={currentQuestionIdx === 0 || submitting}
                onClick={() => setCurrentQuestionIdx((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Previous</span>
              </button>

              {currentQuestionIdx < questions.length - 1 ? (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setCurrentQuestionIdx((i) => Math.min(questions.length - 1, i + 1))}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0f1b33] hover:bg-slate-800 text-white text-xs font-semibold"
                >
                  <span>Next Question</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void executeSubmit(activeAttempt, answersMap)}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-semibold"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{submitting ? 'Finalizing Report...' : 'Submit & View Report'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </AppShell>
    );
  }

  // ===========================================================================
  // STANDARD 4-TAB ASSESSMENTS HUB
  // ===========================================================================
  return (
    <AppShell
      title="Skill Assessments & Reports"
      breadcrumb="SkillMirror / Skill Assessments"
      actions={
        <Link
          to="/app/profile"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0"
        >
          <Layers className="w-3.5 h-3.5" />
          <span>Skills Inventory</span>
        </Link>
      }
    >
      <div className="space-y-6">
        {/* Top Tab Navigation */}
        <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
          {[
            { id: 'take' as const, label: 'Take Skill Assessment', icon: Play },
            { id: 'overview' as const, label: 'Consolidated Overview', icon: BarChart3 },
            {
              id: 'reports' as const,
              label: `Reports & History (${skillReports.length})`,
              icon: FileText,
            },
            { id: 'fresher' as const, label: 'Fresher Discovery', icon: Sparkles },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => selectTab(tab.id)}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#0f1b33] text-white border-[#0f1b33]'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {pageFeedback && (
          <div className="p-3.5 rounded-lg bg-teal-50 border border-teal-200 text-teal-900 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0" />
            <span>{pageFeedback}</span>
          </div>
        )}

        {runnerError && (
          <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
            <span>{runnerError}</span>
          </div>
        )}

        {/* TAB 1: TAKE SKILL ASSESSMENT */}
        {activeTab === 'take' && (
          <div className="space-y-6">
            {resumableAttempts.length > 0 && (
              <section className="bg-amber-50 border border-amber-300 rounded-xl p-5 space-y-3">
                <div className="flex items-center gap-2 text-sm font-bold text-amber-950">
                  <Clock className="w-4 h-4 text-amber-700" />
                  <span>Active Timed Attempt Ready to Resume</span>
                </div>
                <div className="space-y-2">
                  {resumableAttempts.map((att) => {
                    const left = Math.max(
                      0,
                      Math.floor((Date.parse(att.expiresAt) - Date.now()) / 1000),
                    );
                    return (
                      <div
                        key={att.id}
                        className="p-3.5 rounded-lg bg-white border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="text-xs space-y-0.5">
                          <p className="font-semibold text-slate-900">
                            {att.mode === 'fresher'
                              ? 'Fresher Foundation Discovery'
                              : `${att.skillName} (Attempt #${att.attemptNumber})`}
                          </p>
                          <p className="text-slate-600 font-mono tabular-nums">
                            Time remaining: {formatCountdown(left)} · {att.answers.length} saved responses
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => hydrateRunner(att)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-900 hover:bg-amber-800 text-white text-xs font-semibold whitespace-nowrap"
                          >
                            <Play className="w-3.5 h-3.5" />
                            <span>Resume Timed Attempt</span>
                          </button>
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => void discardAssessmentAttempt(att.id)}
                            className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-amber-300 bg-white hover:bg-amber-100 text-amber-900 text-xs font-semibold whitespace-nowrap"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Discard</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {expiredPendingAttempts.length > 0 && (
              <section className="bg-slate-50 border border-slate-300 rounded-xl p-5 space-y-3">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <AlertTriangle className="w-4 h-4 text-amber-700" />
                  <span>Timed-Out Attempts Pending Finalization</span>
                </div>
                <p className="text-xs text-slate-600">
                  These assessment timers expired while offline. Finalize to score your saved responses or discard stale attempts.
                </p>
                <div className="space-y-2">
                  {expiredPendingAttempts.map((att) => (
                    <div
                      key={att.id}
                      className="p-3.5 rounded-lg bg-white border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="text-xs space-y-0.5">
                        <p className="font-semibold text-slate-900">
                          {att.mode === 'fresher'
                            ? 'Fresher Foundation Discovery'
                            : `${att.skillName} (Attempt #${att.attemptNumber})`}
                        </p>
                        <p className="text-slate-600 font-mono tabular-nums">
                          Timer expired · {att.answers.length} saved responses
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => {
                            const draftMap: Record<string, AssessmentDraftAnswer> = {};
                            for (const a of att.answers) {
                              draftMap[a.questionId] = a;
                            }
                            void executeSubmit(att, draftMap);
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0f1b33] hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Finalize &amp; Score Saved Answers</span>
                        </button>
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => void discardAssessmentAttempt(att.id)}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold whitespace-nowrap"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Discard Attempt</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Selector & Briefing */}
              <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    Choose a Skill to Assess
                  </h2>
                  <p className="text-xs text-slate-600 mt-1">
                    Select any skill from your inventory or type any custom skill. Timed assessments compute an Assessed Proficiency track separately from your Self-Declared rating.
                  </p>
                </div>

                {studentSkills.length > 0 && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="existing-skill-pick"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Quick-Pick from Your Skills Inventory
                    </label>
                    <select
                      id="existing-skill-pick"
                      value={selectedExistingSkillId}
                      onChange={(e) => {
                        const docId = e.target.value;
                        setSelectedExistingSkillId(docId);
                        const found = studentSkills.find((s) => s.id === docId);
                        if (found) {
                          setTargetName(found.skillName);
                          setTargetCategory(found.category);
                          setTargetSelfLevel(
                            found.selfDeclaredLevel ??
                              (found.assessed ? found.proficiency : 0),
                          );
                        }
                      }}
                      className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm bg-white"
                    >
                      <option value="">-- Select a saved skill or enter custom below --</option>
                      {studentSkills.map((sk) => (
                        <option key={sk.id} value={sk.id}>
                          {sk.skillName} ({sk.category}) —{' '}
                          {sk.assessedLevel
                            ? `Assessed L${sk.assessedLevel}/5`
                            : sk.selfDeclaredLevel
                              ? `Self L${sk.selfDeclaredLevel}/5`
                              : 'Not Sure'}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5 sm:col-span-2">
                    <label
                      htmlFor="assess-skill-name"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Skill Name (Catalog or Any Custom Skill)
                    </label>
                    <input
                      id="assess-skill-name"
                      list="assess-catalog-datalist"
                      type="text"
                      value={targetName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSelectedExistingSkillId('');
                        setTargetName(val);
                        setTargetCategory(inferSkillCategory(val, catalogSkills));
                      }}
                      placeholder="e.g. Python, SQL, Communication, Figma, Financial Modeling..."
                      className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm"
                    />
                    <datalist id="assess-catalog-datalist">
                      {catalogSkills.map((c) => (
                        <option key={c.id} value={c.name} />
                      ))}
                    </datalist>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="assess-skill-category"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Skill Category
                    </label>
                    <select
                      id="assess-skill-category"
                      value={targetCategory}
                      onChange={(e) => setTargetCategory(e.target.value as SkillCategory)}
                      className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm bg-white"
                    >
                      {ALL_SKILL_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="assess-self-level"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Optional Self-Declared Baseline
                    </label>
                    <select
                      id="assess-self-level"
                      value={targetSelfLevel}
                      onChange={(e) => setTargetSelfLevel(Number(e.target.value) as ProficiencyLevel)}
                      className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm bg-white"
                    >
                      <option value={0}>0 — Not Sure / Unassessed</option>
                      <option value={1}>1 — Beginner</option>
                      <option value={2}>2 — Basic</option>
                      <option value={3}>3 — Intermediate</option>
                      <option value={4}>4 — Advanced</option>
                      <option value={5}>5 — Proficient</option>
                    </select>
                  </div>
                </div>

                {/* Pre-Start Format Briefing */}
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs text-slate-700">
                  <p className="font-bold text-slate-900">Timed Assessment Format</p>
                  <ul className="space-y-1 list-disc pl-4">
                    <li>Duration: <strong>7 minutes (420 seconds)</strong> with server-signed deadline and automatic submission at expiry.</li>
                    <li>Questions mix conceptual MCQs, realistic scenarios, read-only code analysis (when technical), and 1 applied rubric response.</li>
                    <li>Auto-saves drafts continuously to Firestore; once submitted, answers lock for an auditable historical report.</li>
                    <li>Provides an educational estimate—never replaces proctored exams or industry credentials.</li>
                  </ul>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    disabled={starting}
                    onClick={() => void handleStartSkillAssessment()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-semibold"
                  >
                    <Play className="w-4 h-4" />
                    <span>{starting ? 'Preparing Questions...' : 'Start Timed Assessment'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={starting}
                    onClick={() => void handleSaveAsNotAssessed()}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
                  >
                    <span>Save as Not Assessed</span>
                  </button>
                </div>
              </section>

              {/* Right Column: Fresher CTA & Popular Skills */}
              <aside className="lg:col-span-5 space-y-6">
                <section className="bg-[#0f1b33] text-white rounded-xl p-6 space-y-3">
                  <div className="flex items-center gap-2 text-teal-300 text-xs font-semibold">
                    <Sparkles className="w-4 h-4" />
                    <span>Starting From Scratch?</span>
                  </div>
                  <h3 className="font-display text-lg font-bold">
                    Fresher Discovery Assessment
                  </h3>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Unsure which skills to add yet? Take a supportive 6-minute foundational check covering logical reasoning, digital habits, and basic problem-solving to receive tailored beginner skill suggestions you can accept or edit.
                  </p>
                  <button
                    type="button"
                    onClick={() => selectTab('fresher')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold"
                  >
                    <span>Open Fresher Discovery</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </section>

                <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    Your Skills Queued for Verification
                  </h3>
                  {studentSkills.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      No skills saved yet. Enter any skill on the left or try Fresher Discovery.
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-100 max-h-64 overflow-y-auto pr-1">
                      {studentSkills.map((sk) => (
                        <li
                          key={sk.id}
                          className="py-2.5 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-800 truncate">{sk.skillName}</p>
                            <p className="text-slate-500 truncate">
                              {sk.assessedLevel
                                ? `Assessed L${sk.assessedLevel}/5`
                                : sk.selfDeclaredLevel
                                  ? `Self L${sk.selfDeclaredLevel}/5 (Unverified)`
                                  : 'Not Assessed'}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={starting}
                            onClick={() =>
                              void handleStartSkillAssessment({
                                skillDocId: sk.id,
                                skillId: sk.skillId,
                                skillName: sk.skillName,
                                category: sk.category,
                                selfDeclaredLevel: sk.selfDeclaredLevel,
                                evidenceLevel: sk.evidenceLevel,
                                mappedCatalogSkillId: sk.mappedCatalogSkillId,
                              })
                            }
                            className="px-3 py-1.5 rounded-md border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 font-semibold whitespace-nowrap shrink-0"
                          >
                            {sk.assessedLevel ? 'Retake' : 'Assess'}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </aside>
            </div>
          </div>
        )}

        {/* TAB 2: CONSOLIDATED SKILL OVERVIEW */}
        {activeTab === 'overview' && overview && (
          <div className="space-y-6">
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
                <p className="text-xs font-semibold text-slate-500">Total Tracked Skills</p>
                <p className="font-display text-2xl font-bold text-slate-900 font-mono tabular-nums">
                  {overview.totalSkills}
                </p>
                <p className="text-xs text-slate-500 font-mono tabular-nums">
                  {overview.customSkillsCount} custom · {overview.unassessedCount} unassessed
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
                <p className="text-xs font-semibold text-slate-500">Timed Assessed Skills</p>
                <p className="font-display text-2xl font-bold text-teal-700 font-mono tabular-nums">
                  {overview.assessedCount}
                </p>
                <p className="text-xs text-slate-500 font-mono tabular-nums">
                  Avg assessed {overview.avgAssessed}/5
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
                <p className="text-xs font-semibold text-slate-500">Self-Declared Avg</p>
                <p className="font-display text-2xl font-bold text-indigo-700 font-mono tabular-nums">
                  {overview.avgSelfDeclared}/5
                </p>
                <p className="text-xs text-slate-500 font-mono tabular-nums">
                  {overview.selfDeclaredOnlyCount} awaiting verification
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
                <p className="text-xs font-semibold text-slate-500">Project Evidence Avg</p>
                <p className="font-display text-2xl font-bold text-slate-900 font-mono tabular-nums">
                  {overview.avgEvidence}/5
                </p>
                <p className="text-xs text-slate-500">Derived from Projects & Certs</p>
              </div>
            </section>

            <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <h2 className="font-display text-base font-bold text-slate-900">
                  Top Verified & Effective Strengths
                </h2>
                {overview.topStrengths.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Complete timed assessments or rate skills at Level 3+ to surface top strengths.
                  </p>
                ) : (
                  <ul className="space-y-1.5 text-xs text-slate-700">
                    {overview.topStrengths.map((s) => (
                      <li key={s} className="flex items-center gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                        <span>{s}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <h2 className="font-display text-base font-bold text-slate-900">
                  Recommended Priority Actions
                </h2>
                {overview.priorityActions.length === 0 ? (
                  <p className="text-xs text-teal-700 font-medium">
                    Your tracked skills have active assessments and evidence. Keep progressing with your study plan!
                  </p>
                ) : (
                  <ul className="space-y-1.5 text-xs text-slate-700 list-disc pl-4">
                    {overview.priorityActions.map((act) => (
                      <li key={act}>{act}</li>
                    ))}
                  </ul>
                )}
              </div>
            </section>

            {/* Three-Track Comparison Table */}
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    Three-Track Skill Comparison
                  </h2>
                  <p className="text-xs text-slate-500">
                    Compares your Self-Declared, Timed Assessed, and Project/Certification Evidence tracks side-by-side without overwriting one another.
                  </p>
                </div>
              </div>

              {overview.comparisons.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  No skills in inventory yet. Add skills in Profile & Skills or take the Fresher Discovery Assessment.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 uppercase text-slate-500">
                      <tr>
                        <th className="py-3 px-4 font-semibold">Skill & Category</th>
                        <th className="py-3 px-4 font-semibold">Self-Declared</th>
                        <th className="py-3 px-4 font-semibold">Assessed</th>
                        <th className="py-3 px-4 font-semibold">Evidence</th>
                        <th className="py-3 px-4 font-semibold">Effective</th>
                        <th className="py-3 px-4 font-semibold">Latest Score</th>
                        <th className="py-3 px-4 font-semibold text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {overview.comparisons.map((row) => (
                        <tr key={row.skillDocId} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-slate-900">{row.skillName}</span>
                              {row.isCustom && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-medium text-slate-600">
                                  Custom
                                </span>
                              )}
                            </div>
                            <p className="text-slate-500">{row.category}</p>
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums">
                            {row.selfDeclaredLevel > 0
                              ? `L${row.selfDeclaredLevel}/5`
                              : 'Not Sure'}
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums">
                            {row.assessedLevel ? (
                              <span className="text-teal-700 font-bold">L{row.assessedLevel}/5</span>
                            ) : (
                              <span className="text-slate-400">Pending</span>
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums">
                            {row.evidenceLevel ? `L${row.evidenceLevel}/5` : '—'}
                          </td>
                          <td className="py-3 px-4 font-mono font-bold text-indigo-700 tabular-nums">
                            {row.effectiveLevel > 0
                              ? `L${row.effectiveLevel} (${PROFICIENCY_LABELS[row.effectiveLevel]})`
                              : 'Unassessed'}
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums">
                            {row.latestPercentage !== null
                              ? `${row.latestPercentage}% (${row.attemptsCount}x)`
                              : '—'}
                          </td>
                          <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                            {row.latestReportId && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedReportId(row.latestReportId!);
                                  setActiveTab('reports');
                                  setSearchParams({ tab: 'reports', report: row.latestReportId! });
                                }}
                                className="px-2.5 py-1.5 rounded border border-slate-200 hover:bg-slate-100 font-semibold text-slate-700"
                              >
                                Report
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={starting}
                              onClick={() => {
                                const matchingSkill = studentSkills.find(
                                  (s) => s.id === row.skillDocId,
                                );
                                void handleStartSkillAssessment({
                                  skillDocId: row.skillDocId,
                                  skillId: row.skillId,
                                  skillName: row.skillName,
                                  category: row.category,
                                  selfDeclaredLevel: row.selfDeclaredLevel,
                                  evidenceLevel: row.evidenceLevel,
                                  mappedCatalogSkillId:
                                    matchingSkill?.mappedCatalogSkillId ?? null,
                                });
                              }}
                              className="px-2.5 py-1.5 rounded bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
                            >
                              {row.assessedLevel ? 'Retake' : 'Assess'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Cross-Module Integration Strip */}
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <Link
                to="/app/skill-gap"
                className="p-4 rounded-xl bg-white border border-slate-200 hover:border-indigo-400 flex items-center gap-3 text-xs font-semibold text-slate-800"
              >
                <SlidersHorizontal className="w-4 h-4 text-indigo-600 shrink-0" />
                <span>Inspect Skill-Gap Analysis</span>
              </Link>
              <Link
                to="/app/matching"
                className="p-4 rounded-xl bg-white border border-slate-200 hover:border-indigo-400 flex items-center gap-3 text-xs font-semibold text-slate-800"
              >
                <GitCompare className="w-4 h-4 text-indigo-600 shrink-0" />
                <span>View Career Matching</span>
              </Link>
              <Link
                to="/app/resources"
                className="p-4 rounded-xl bg-white border border-slate-200 hover:border-indigo-400 flex items-center gap-3 text-xs font-semibold text-slate-800"
              >
                <BookOpen className="w-4 h-4 text-teal-600 shrink-0" />
                <span>Verified Resources</span>
              </Link>
              <Link
                to="/app/study-planner"
                className="p-4 rounded-xl bg-white border border-slate-200 hover:border-indigo-400 flex items-center gap-3 text-xs font-semibold text-slate-800"
              >
                <CalendarCheck className="w-4 h-4 text-teal-600 shrink-0" />
                <span>Plan Study Schedule</span>
              </Link>
            </section>

            <p className="text-[11px] text-slate-500">{overview.disclaimer}</p>
          </div>
        )}

        {/* TAB 3: INDIVIDUAL ASSESSMENT REPORTS & ATTEMPT HISTORY */}
        {activeTab === 'reports' && (
          <div className="space-y-6">
            {skillReports.length === 0 ? (
              <div className="bg-white border border-dashed border-slate-300 rounded-xl p-10 text-center space-y-3">
                <p className="font-display text-base font-bold text-slate-800">
                  No Individual Skill Assessment Reports Yet
                </p>
                <p className="text-xs text-slate-600 max-w-md mx-auto">
                  Complete any timed skill assessment to generate a permanent report with topic breakdowns, weaknesses, exercises, and resource recommendations.
                </p>
                <button
                  type="button"
                  onClick={() => selectTab('take')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Start First Assessment</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* History Sidebar */}
                <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-4 space-y-3 h-fit">
                  <h2 className="font-display text-sm font-bold text-slate-900">
                    Attempt History ({skillReports.length})
                  </h2>
                  <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
                    {skillReports.map((rep) => {
                      const active = activeReport?.id === rep.id;
                      return (
                        <button
                          key={rep.id}
                          type="button"
                          onClick={() => {
                            setSelectedReportId(rep.id);
                            setSearchParams({ tab: 'reports', report: rep.id });
                          }}
                          className={`w-full text-left p-3 rounded-lg border text-xs transition-colors space-y-1 ${
                            active
                              ? 'bg-[#0f1b33] text-white border-[#0f1b33]'
                              : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold truncate">{rep.skillName}</span>
                            <span className="font-mono font-bold tabular-nums shrink-0">
                              {rep.percentage}%
                            </span>
                          </div>
                          <div
                            className={`flex items-center justify-between text-[11px] ${
                              active ? 'text-slate-300' : 'text-slate-500'
                            }`}
                          >
                            <span>
                              Attempt #{rep.attemptNumber} · L{rep.assessedLevel}/5
                            </span>
                            <span className="font-mono">{rep.completedAt.slice(0, 10)}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </aside>

                {/* Detailed Report Body */}
                {activeReport && (
                  <section className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-slate-200">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-indigo-700">
                            {activeReport.category}
                          </span>
                          <span className="text-xs text-slate-400">·</span>
                          <span className="text-xs font-mono text-slate-500">
                            Attempt #{activeReport.attemptNumber}
                          </span>
                          {activeReport.expiredAutoSubmitted && (
                            <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-[11px] font-semibold">
                              Auto-Submitted on Timer Expiry
                            </span>
                          )}
                        </div>
                        <h2 className="font-display text-xl font-bold text-slate-900">
                          {activeReport.skillName} — Assessment Report
                        </h2>
                        <p className="text-xs text-slate-500 font-mono tabular-nums">
                          Completed {activeReport.completedAt.slice(0, 10)} · Duration{' '}
                          {formatCountdown(activeReport.durationTakenSeconds)}
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={starting}
                        onClick={() =>
                          void handleStartSkillAssessment({
                            skillDocId: activeReport.skillDocId,
                            skillId: activeReport.skillId,
                            skillName: activeReport.skillName,
                            category: activeReport.category as SkillCategory,
                            selfDeclaredLevel: activeReport.selfDeclaredLevel,
                            evidenceLevel: activeReport.evidenceLevel,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Retake Assessment</span>
                      </button>
                    </div>

                    {/* Score & 3-Track Summary */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                        <p className="text-slate-500">Score</p>
                        <p className="font-mono text-lg font-bold text-slate-900 tabular-nums">
                          {activeReport.percentage}% ({activeReport.rawScore}/{activeReport.maxScore})
                        </p>
                      </div>
                      <div className="p-3.5 rounded-lg bg-teal-50 border border-teal-200">
                        <p className="text-teal-800">Assessed Track</p>
                        <p className="font-mono text-lg font-bold text-teal-900 tabular-nums">
                          L{activeReport.assessedLevel}/5
                        </p>
                      </div>
                      <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                        <p className="text-slate-500">Self-Declared</p>
                        <p className="font-mono text-lg font-bold text-slate-800 tabular-nums">
                          {activeReport.selfDeclaredLevel > 0
                            ? `L${activeReport.selfDeclaredLevel}/5`
                            : 'Not Sure'}
                        </p>
                      </div>
                      <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                        <p className="text-slate-500">Evidence Track</p>
                        <p className="font-mono text-lg font-bold text-slate-800 tabular-nums">
                          {activeReport.evidenceLevel ? `L${activeReport.evidenceLevel}/5` : 'None'}
                        </p>
                      </div>
                    </div>

                    {/* Topic Breakdown */}
                    <div className="space-y-3">
                      <h3 className="font-display text-sm font-bold text-slate-900">
                        Topic Breakdown
                      </h3>
                      <div className="space-y-2.5">
                        {activeReport.topicBreakdown.map((t) => (
                          <div key={t.topic} className="space-y-1 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-slate-800">{t.topic}</span>
                              <span className="font-mono text-slate-600 tabular-nums">
                                {t.earnedPoints}/{t.maxPoints} pts ({t.percentage}%) · {t.status}
                              </span>
                            </div>
                            <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className={`h-full ${
                                  t.status === 'Strong'
                                    ? 'bg-teal-600'
                                    : t.status === 'Developing'
                                      ? 'bg-indigo-500'
                                      : 'bg-amber-500'
                                }`}
                                style={{ width: `${t.percentage}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Strengths / Weaknesses / Gaps / Improvement */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                      <div className="p-4 rounded-xl bg-teal-50/70 border border-teal-200 space-y-2">
                        <p className="font-bold text-teal-950">Strengths Demonstrated</p>
                        <ul className="list-disc pl-4 space-y-1 text-teal-900">
                          {activeReport.strengths.map((s) => (
                            <li key={s}>{s}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2">
                        <p className="font-bold text-amber-950">Weaknesses & Review Focus</p>
                        {activeReport.weaknesses.length === 0 ? (
                          <p className="text-amber-900">No major topic weaknesses detected.</p>
                        ) : (
                          <ul className="list-disc pl-4 space-y-1 text-amber-900">
                            {activeReport.weaknesses.map((w) => (
                              <li key={w}>{w}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>

                    {activeReport.knowledgeGaps.length > 0 && (
                      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                        <p className="font-bold text-slate-900">Identified Knowledge Gaps</p>
                        <ul className="list-disc pl-4 space-y-1 text-slate-700">
                          {activeReport.knowledgeGaps.map((g) => (
                            <li key={g}>{g}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                        <p className="font-bold text-slate-900">Areas for Improvement</p>
                        <ul className="list-disc pl-4 space-y-1 text-slate-700">
                          {activeReport.areasForImprovement.map((a) => (
                            <li key={a}>{a}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                        <p className="font-bold text-slate-900">Suggested Practice Exercises</p>
                        <ul className="list-disc pl-4 space-y-1 text-slate-700">
                          {activeReport.suggestedExercises.map((ex) => (
                            <li key={ex}>{ex}</li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    {activeReport.recommendedResources.length > 0 && (
                      <div className="space-y-2 text-xs">
                        <p className="font-bold text-slate-900">Verified Learning Resources</p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {activeReport.recommendedResources.map((res) => (
                            <a
                              key={res.id}
                              href={res.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-3 rounded-lg border border-slate-200 hover:border-indigo-400 flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <p className="font-semibold text-indigo-700 truncate">{res.title}</p>
                                <p className="text-slate-500">
                                  {res.provider} · {res.difficulty}
                                </p>
                              </div>
                              <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            </a>
                          ))}
                        </div>
                      </div>
                    )}

                    {activeReport.aiExplanation && (
                      <div className="p-4 rounded-xl bg-indigo-50 border border-indigo-200 space-y-1.5 text-xs">
                        <p className="font-bold text-indigo-950 flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                          <span>Personalized Study Explanation</span>
                        </p>
                        <p className="text-indigo-950 leading-relaxed whitespace-pre-line">
                          {activeReport.aiExplanation}
                        </p>
                      </div>
                    )}

                    <div className="p-3.5 rounded-lg bg-slate-100 text-[11px] text-slate-600">
                      {activeReport.disclaimer}
                    </div>
                  </section>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 4: FRESHER DISCOVERY ASSESSMENT */}
        {activeTab === 'fresher' && (
          <div className="space-y-6">
            <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="space-y-2 max-w-2xl">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700">
                  <Award className="w-4 h-4" />
                  <span>For Beginners & Freshers Exploring Skills</span>
                </div>
                <h2 className="font-display text-xl font-bold text-slate-900">
                  Fresher Discovery Assessment
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Tailored to your academic context ({workspace?.profile?.degree || 'Degree'} ·{' '}
                  {workspace?.profile?.department || 'Engineering'} ·{' '}
                  {workspace?.profile?.academicYear || 'Student'}). Takes 6 minutes to discover your analytical strengths and propose beginner starter skills—which you control via Accept, Edit, Reject, or Add Custom.
                </p>
              </div>
              <button
                type="button"
                disabled={starting}
                onClick={() => void handleStartFresherDiscovery()}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Play className="w-4 h-4" />
                <span>
                  {starting
                    ? 'Preparing...'
                    : latestFresherReport
                      ? 'Retake Fresher Discovery'
                      : 'Begin Fresher Discovery (6 min)'}
                </span>
              </button>
            </section>

            {latestFresherReport && (
              <div className="space-y-6">
                {/* Summary Report */}
                <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
                    <div>
                      <h3 className="font-display text-lg font-bold text-slate-900">
                        Your Fresher Discovery Summary
                      </h3>
                      <p className="text-xs text-slate-500 font-mono tabular-nums">
                        Completed {latestFresherReport.completedAt.slice(0, 10)} · Score{' '}
                        {latestFresherReport.percentage}% ({latestFresherReport.rawScore}/
                        {latestFresherReport.maxScore})
                      </p>
                    </div>
                    {latestFresherReport.expiredAutoSubmitted && (
                      <span className="px-2.5 py-1 rounded bg-amber-100 text-amber-900 text-xs font-semibold">
                        Auto-Submitted on Expiry
                      </span>
                    )}
                  </div>

                  <p className="text-sm text-slate-700 leading-relaxed">
                    {latestFresherReport.knowledgeSummary}
                  </p>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                    <div className="p-4 rounded-xl bg-teal-50/70 border border-teal-200 space-y-2">
                      <p className="font-bold text-teal-950">Foundational Strengths</p>
                      <ul className="list-disc pl-4 space-y-1 text-teal-900">
                        {latestFresherReport.strengths.map((s) => (
                          <li key={s}>{s}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                      <p className="font-bold text-slate-900">Suggested Learning Sequence</p>
                      <ul className="list-disc pl-4 space-y-1 text-slate-700">
                        {latestFresherReport.learningSequence.map((step) => (
                          <li key={step}>{step}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {latestFresherReport.suitableCareers.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-xs font-bold text-slate-900">
                        Starter Engineering Career Directions to Explore
                      </p>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                        {latestFresherReport.suitableCareers.map((c) => (
                          <div
                            key={c.careerId}
                            className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2"
                          >
                            <p className="font-bold text-slate-900">{c.careerTitle}</p>
                            <p className="text-slate-600 leading-relaxed">{c.reason}</p>
                            <Link
                              to={`/app/skill-gap?career=${c.careerId}`}
                              className="inline-flex items-center gap-1 font-semibold text-indigo-700 hover:underline"
                            >
                              <Compass className="w-3.5 h-3.5" />
                              <span>Inspect Career Roadmap</span>
                            </Link>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {latestFresherReport.aiExplanation && (
                    <div className="p-4 rounded-xl bg-indigo-50 border border-indigo-200 space-y-1.5 text-xs">
                      <p className="font-bold text-indigo-950 flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                        <span>Encouraging Guidance Note</span>
                      </p>
                      <p className="text-indigo-950 leading-relaxed whitespace-pre-line">
                        {latestFresherReport.aiExplanation}
                      </p>
                    </div>
                  )}
                </section>

                {/* Interactive Starter Skill Adoption Builder */}
                <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h3 className="font-display text-lg font-bold text-slate-900">
                        Accept, Edit, or Reject Starter Skills
                      </h3>
                      <p className="text-xs text-slate-600">
                        You remain in full control. Customize names, categories, or starting proficiency levels before saving to your Skills Inventory.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={savingFresherAdoption}
                      onClick={() => void handleSaveFresherAdoption()}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>
                        {savingFresherAdoption
                          ? 'Saving Selected...'
                          : `Save Selected (${fresherSelections.filter((s) => s.decision === 'accept').length}) to Inventory`}
                      </span>
                    </button>
                  </div>

                  <div className="space-y-3">
                    {fresherSelections.map((item, idx) => {
                      const accepted = item.decision === 'accept';
                      return (
                        <div
                          key={`${item.skillId}-${idx}`}
                          className={`p-4 rounded-xl border transition-colors space-y-3 ${
                            accepted
                              ? 'bg-teal-50/40 border-teal-300'
                              : 'bg-slate-50 border-slate-200 opacity-75'
                          }`}
                        >
                          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                            <div className="md:col-span-4 space-y-1">
                              <label className="block text-[11px] font-semibold text-slate-600">
                                Starter Skill Name
                              </label>
                              <input
                                type="text"
                                value={item.skillName}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setFresherSelections((prev) =>
                                    prev.map((row, rIdx) =>
                                      rIdx === idx ? { ...row, skillName: val } : row,
                                    ),
                                  );
                                }}
                                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white font-semibold"
                              />
                            </div>

                            <div className="md:col-span-3 space-y-1">
                              <label className="block text-[11px] font-semibold text-slate-600">
                                Category
                              </label>
                              <select
                                value={item.category}
                                onChange={(e) => {
                                  const cat = e.target.value as SkillCategory;
                                  setFresherSelections((prev) =>
                                    prev.map((row, rIdx) =>
                                      rIdx === idx ? { ...row, category: cat } : row,
                                    ),
                                  );
                                }}
                                className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                              >
                                {ALL_SKILL_CATEGORIES.map((c) => (
                                  <option key={c} value={c}>
                                    {c}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div className="md:col-span-3 space-y-1">
                              <label className="block text-[11px] font-semibold text-slate-600">
                                Starting Level
                              </label>
                              <select
                                value={item.suggestedLevel}
                                onChange={(e) => {
                                  const lvl = Number(e.target.value) as ProficiencyLevel;
                                  setFresherSelections((prev) =>
                                    prev.map((row, rIdx) =>
                                      rIdx === idx ? { ...row, suggestedLevel: lvl } : row,
                                    ),
                                  );
                                }}
                                className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                              >
                                <option value={0}>0 — Not Sure (Exploratory)</option>
                                <option value={1}>1 — Beginner</option>
                                <option value={2}>2 — Basic</option>
                                <option value={3}>3 — Intermediate</option>
                              </select>
                            </div>

                            <div className="md:col-span-2 flex items-end justify-end gap-1.5 pt-4 md:pt-5">
                              <button
                                type="button"
                                onClick={() =>
                                  setFresherSelections((prev) =>
                                    prev.map((row, rIdx) =>
                                      rIdx === idx ? { ...row, decision: 'accept' } : row,
                                    ),
                                  )
                                }
                                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold border ${
                                  accepted
                                    ? 'bg-teal-600 text-white border-teal-600'
                                    : 'bg-white text-slate-700 border-slate-300'
                                }`}
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Accept</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setFresherSelections((prev) =>
                                    prev.map((row, rIdx) =>
                                      rIdx === idx ? { ...row, decision: 'reject' } : row,
                                    ),
                                  )
                                }
                                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold border ${
                                  !accepted
                                    ? 'bg-slate-800 text-white border-slate-800'
                                    : 'bg-white text-slate-600 border-slate-300'
                                }`}
                              >
                                <X className="w-3.5 h-3.5" />
                                <span>Reject</span>
                              </button>
                            </div>
                          </div>
                          <p className="text-xs text-slate-600">
                            <span className="font-semibold text-indigo-700">{item.priority}:</span>{' '}
                            {item.reason}
                          </p>
                        </div>
                      );
                    })}
                  </div>

                  {/* Add Custom Starter Skill Row */}
                  <div className="p-4 rounded-xl bg-slate-50 border border-dashed border-slate-300 space-y-3">
                    <p className="text-xs font-bold text-slate-900">
                      + Add Another Custom Starter Skill
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                      <input
                        type="text"
                        value={newStarterName}
                        onChange={(e) => {
                          setNewStarterName(e.target.value);
                          setNewStarterCategory(inferSkillCategory(e.target.value, catalogSkills));
                        }}
                        placeholder="e.g. Public Speaking, Canva, Excel..."
                        className="px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                      />
                      <select
                        value={newStarterCategory}
                        onChange={(e) => setNewStarterCategory(e.target.value as SkillCategory)}
                        className="px-2.5 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                      >
                        {ALL_SKILL_CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                      <select
                        value={newStarterLevel}
                        onChange={(e) => setNewStarterLevel(Number(e.target.value) as ProficiencyLevel)}
                        className="px-2.5 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                      >
                        <option value={0}>0 — Not Sure</option>
                        <option value={1}>1 — Beginner</option>
                        <option value={2}>2 — Basic</option>
                      </select>
                      <button
                        type="button"
                        onClick={handleAddCustomStarterSkill}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Starter Skill</span>
                      </button>
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-500">{latestFresherReport.disclaimer}</p>
                </section>
              </div>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}
