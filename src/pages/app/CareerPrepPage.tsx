import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  FileCheck2,
  Lock,
  MessageSquareText,
  Printer,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { AppShell } from '../../components/AppShell.tsx';
import { useApp } from '../../context/AppContext.tsx';
import {
  analyzeResumeAgainstJd,
  buildGroundedResumeDraft,
  generateGroundedCoverLetter,
} from '../../shared/resumeBuilder.ts';
import type {
  AtsResumeAudit,
  MockInterviewSession,
  StudentResume,
} from '../../shared/types.ts';

export function CareerPrepPage() {
  const {
    user,
    workspace,
    publicCatalog,
    saveResume,
    startMockInterview,
    submitMockInterviewEvaluation,
    removeMockInterview,
  } = useApp();

  const careers = workspace?.catalog.careers ?? publicCatalog.careers;
  const skillsCatalog = workspace?.catalog.skills ?? publicCatalog.skills;
  const projects = workspace?.projects ?? [];
  const certifications = workspace?.certifications ?? [];
  const visibleOptionalSections = useMemo(
    () => (workspace?.optionalSections ?? []).filter((s) => s.visibility === 'visible'),
    [workspace?.optionalSections],
  );
  const privateSectionsCount = useMemo(
    () => (workspace?.optionalSections ?? []).filter((s) => s.visibility === 'private').length,
    [workspace?.optionalSections],
  );

  const [activeTab, setActiveTab] = useState<'resume' | 'interviews'>('resume');
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // ---------------- Resume & Cover Letter State ----------------
  const [targetCareerId, setTargetCareerId] = useState<string>(
    workspace?.confirmedCareer?.id ?? workspace?.matches[0]?.careerId ?? careers[0]?.id ?? 'backend-developer',
  );
  const targetCareer = useMemo(
    () => careers.find((c) => c.id === targetCareerId) ?? workspace?.confirmedCareer ?? careers[0] ?? null,
    [careers, targetCareerId, workspace?.confirmedCareer],
  );

  const [draft, setDraft] = useState<StudentResume>(() => {
    const saved = workspace?.resumes?.[0];
    if (saved) return saved;
    return buildGroundedResumeDraft({
      resumeId: `resume-${Date.now()}`,
      userId: user?.id ?? '',
      profile: workspace?.profile ?? null,
      career: targetCareer,
      skills: workspace?.skills ?? [],
      projects,
      certifications,
      optionalSections: workspace?.optionalSections ?? [],
    });
  });
  const [savingResume, setSavingResume] = useState(false);
  const [audit, setAudit] = useState<AtsResumeAudit | null>(null);
  const [coverEmployer, setCoverEmployer] = useState('');
  const [coverRole, setCoverRole] = useState('');

  useEffect(() => {
    if (workspace?.resumes?.[0] && !draft.createdAt) {
      setDraft(workspace.resumes[0]);
    }
  }, [draft.createdAt, workspace?.resumes]);

  function handleRebuildGroundedDraft() {
    setDraft(
      buildGroundedResumeDraft({
        resumeId: draft.id || `resume-${Date.now()}`,
        userId: user?.id ?? '',
        profile: workspace?.profile ?? null,
        career: targetCareer,
        skills: workspace?.skills ?? [],
        projects,
        certifications,
        optionalSections: workspace?.optionalSections ?? [],
      }),
    );
    setNotice('Rebuilt grounded resume draft from your verified profile, assessments, projects, and visible sections.');
  }

  function handleRunAtsAudit() {
    const selectedProjects = projects.filter((p) => draft.projectIds.includes(p.id));
    const selectedCerts = certifications.filter((c) => draft.certIds.includes(c.id));
    const res = analyzeResumeAgainstJd(
      draft,
      draft.lastTargetJd,
      skillsCatalog,
      selectedProjects,
      selectedCerts,
    );
    setAudit(res);
  }

  function handleGenerateCoverLetter() {
    const text = generateGroundedCoverLetter({
      resume: draft,
      profile: workspace?.profile ?? null,
      career: targetCareer,
      projects,
      employerName: coverEmployer,
      roleTitle: coverRole || targetCareer?.title,
    });
    setDraft((prev) => ({ ...prev, coverLetterDraft: text }));
    setNotice('Generated grounded cover letter draft using your real skills and project evidence.');
  }

  async function handleSaveResume(e: React.FormEvent) {
    e.preventDefault();
    setSavingResume(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const id = await saveResume({
        id: draft.id || `resume-${Date.now()}`,
        title: draft.title.trim() || 'Student ATS Resume',
        targetCareerId: targetCareer?.id ?? draft.targetCareerId,
        headline: draft.headline.trim(),
        summary: draft.summary.trim(),
        skillsList: draft.skillsList,
        projectIds: draft.projectIds,
        certIds: draft.certIds,
        includedOptionalSectionIds: draft.includedOptionalSectionIds,
        experienceEntries: draft.experienceEntries,
        educationSummary: draft.educationSummary.trim(),
        customNotes: draft.customNotes.trim(),
        coverLetterDraft: draft.coverLetterDraft,
        lastTargetJd: draft.lastTargetJd,
      });
      setDraft((prev) => ({ ...prev, id }));
      setNotice('ATS resume and cover letter draft saved to your SkillMirror account.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save resume.');
    } finally {
      setSavingResume(false);
    }
  }

  // ---------------- Mock Interview State ----------------
  const interviews = workspace?.mockInterviews ?? [];
  const [interviewCareerId, setInterviewCareerId] = useState<string>(
    workspace?.confirmedCareer?.id ?? workspace?.matches[0]?.careerId ?? careers[0]?.id ?? 'backend-developer',
  );
  const [interviewJdExcerpt, setInterviewJdExcerpt] = useState('');
  const [startingInterview, setStartingInterview] = useState(false);
  const [activeSession, setActiveSession] = useState<MockInterviewSession | null>(
    () => interviews.find((m) => m.status === 'in_progress') ?? null,
  );
  const [answersMap, setAnswersMap] = useState<Record<string, string>>({});
  const [evaluating, setEvaluating] = useState(false);
  const [latestCompleted, setLatestCompleted] = useState<MockInterviewSession | null>(null);

  async function handleStartMockInterview(e: React.FormEvent) {
    e.preventDefault();
    setStartingInterview(true);
    setErrorMsg(null);
    setNotice(null);
    setLatestCompleted(null);
    try {
      const session = await startMockInterview({
        careerId: interviewCareerId,
        targetJdExcerpt: interviewJdExcerpt.trim(),
      });
      setActiveSession(session);
      setAnswersMap({});
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to start adaptive mock interview.');
    } finally {
      setStartingInterview(false);
    }
  }

  async function handleEvaluateInterview(e: React.FormEvent) {
    e.preventDefault();
    if (!activeSession) return;
    setEvaluating(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const responses = activeSession.questions.map((q) => ({
        questionId: q.id,
        answer: (answersMap[q.id] ?? '').trim(),
      }));
      const completed = await submitMockInterviewEvaluation(activeSession, responses);
      setActiveSession(null);
      setLatestCompleted(completed);
      setNotice(`Mock interview evaluated (${completed.overallScore ?? 0}% overall readiness).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to evaluate mock interview.');
    } finally {
      setEvaluating(false);
    }
  }

  return (
    <AppShell
      title="ATS Resume Builder & Adaptive Mock Interviews"
      breadcrumb="SkillMirror / Career Prep"
      actions={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print</span>
          </button>
        </div>
      }
    >
      <div className="space-y-6">
        {/* Top Module Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
          <button
            type="button"
            onClick={() => setActiveTab('resume')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold ${
              activeTab === 'resume'
                ? 'bg-[#0f1b33] text-white'
                : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <FileCheck2 className="w-4 h-4" />
            <span>ATS Resume &amp; Cover Letter</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('interviews')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold ${
              activeTab === 'interviews'
                ? 'bg-[#0f1b33] text-white'
                : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <MessageSquareText className="w-4 h-4" />
            <span>Adaptive Mock Interviews ({interviews.length})</span>
          </button>
        </div>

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

        {/* TAB 1: ATS RESUME & COVER LETTER */}
        {activeTab === 'resume' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form onSubmit={handleSaveResume} className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    Grounded ATS Resume Editor
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Populated strictly from your SkillMirror profile, verified skills, projects, and visible optional sections.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleRebuildGroundedDraft}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-800 text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Rebuild from Verified Profile</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700">Target Role</label>
                  <select
                    value={targetCareerId}
                    onChange={(e) => setTargetCareerId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    {careers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700">Resume Version Title</label>
                  <input
                    type="text"
                    required
                    value={draft.title}
                    onChange={(e) => setDraft((prev) => ({ ...prev, title: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">Headline</label>
                <input
                  type="text"
                  value={draft.headline}
                  onChange={(e) => setDraft((prev) => ({ ...prev, headline: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">Professional Summary</label>
                <textarea
                  rows={3}
                  value={draft.summary}
                  onChange={(e) => setDraft((prev) => ({ ...prev, summary: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">Education Line</label>
                <input
                  type="text"
                  value={draft.educationSummary}
                  onChange={(e) => setDraft((prev) => ({ ...prev, educationSummary: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-700">
                  Included Skills ({draft.skillsList.length})
                </p>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
                  {draft.skillsList.length > 0
                    ? draft.skillsList.join(' · ')
                    : 'No skills listed yet. Add or assess skills in Profile & Assessments.'}
                </div>
              </div>

              {projects.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-slate-700">Select Projects to Include</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {projects.map((p) => {
                      const checked = draft.projectIds.includes(p.id);
                      return (
                        <label
                          key={p.id}
                          className="flex items-start gap-2 p-2.5 rounded-lg border border-slate-200 text-xs cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setDraft((prev) => ({
                                ...prev,
                                projectIds: checked
                                  ? prev.projectIds.filter((id) => id !== p.id)
                                  : [...prev.projectIds, p.id],
                              }))
                            }
                            className="mt-0.5 rounded border-slate-300 text-indigo-600"
                          />
                          <span className="font-semibold text-slate-800">{p.title}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs flex items-center justify-between gap-2">
                <span className="text-slate-700">
                  Visible optional sections included: <strong>{visibleOptionalSections.length}</strong>
                </span>
                <span className="inline-flex items-center gap-1 text-slate-500">
                  <Lock className="w-3.5 h-3.5" />
                  <span>{privateSectionsCount} private excluded</span>
                </span>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">Additional Notes / Achievements</label>
                <textarea
                  rows={2}
                  value={draft.customNotes}
                  onChange={(e) => setDraft((prev) => ({ ...prev, customNotes: e.target.value }))}
                  placeholder="Optional coursework highlights or open-source notes..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingResume}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-semibold"
                >
                  <Save className="w-4 h-4" />
                  <span>{savingResume ? 'Saving Resume...' : 'Save ATS Resume'}</span>
                </button>
              </div>
            </form>

            {/* Right Column: ATS Keyword Audit & Cover Letter */}
            <div className="lg:col-span-5 space-y-6">
              <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900">
                    ATS Keyword Gap Audit
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Paste a target job description to check verified keyword overlap without inventing skills you have not practiced.
                  </p>
                </div>

                <textarea
                  rows={4}
                  value={draft.lastTargetJd}
                  onChange={(e) => setDraft((prev) => ({ ...prev, lastTargetJd: e.target.value }))}
                  placeholder="Paste target job description here..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />

                <button
                  type="button"
                  onClick={handleRunAtsAudit}
                  className="w-full px-4 py-2 rounded-lg bg-[#0f1b33] hover:bg-[#172747] text-white text-xs font-semibold"
                >
                  Run ATS Keyword Audit
                </button>

                {audit && (
                  <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900">Keyword Coverage</span>
                      <span className="font-mono text-lg font-bold text-indigo-700 tabular-nums">
                        {audit.keywordMatchScore}%
                      </span>
                    </div>
                    {audit.matchedKeywords.length > 0 && (
                      <p className="text-teal-800">
                        <strong>Matched:</strong> {audit.matchedKeywords.join(', ')}
                      </p>
                    )}
                    {audit.missingKeywords.length > 0 && (
                      <p className="text-amber-800">
                        <strong>Missing from Resume:</strong> {audit.missingKeywords.join(', ')}
                      </p>
                    )}
                    <ul className="list-disc pl-4 space-y-1 text-slate-700">
                      {audit.suggestions.map((s) => (
                        <li key={s}>{s}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>

              <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <h3 className="font-display text-base font-bold text-slate-900">
                  Grounded Cover Letter Draft
                </h3>
                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={coverEmployer}
                    onChange={(e) => setCoverEmployer(e.target.value)}
                    placeholder="Employer name"
                    className="px-3 py-2 rounded-lg border border-slate-300 text-xs"
                  />
                  <input
                    type="text"
                    value={coverRole}
                    onChange={(e) => setCoverRole(e.target.value)}
                    placeholder="Target role title"
                    className="px-3 py-2 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleGenerateCoverLetter}
                  className="w-full px-4 py-2 rounded-lg border border-indigo-300 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-xs font-semibold"
                >
                  Generate Grounded Cover Letter
                </button>
                <textarea
                  rows={7}
                  value={draft.coverLetterDraft}
                  onChange={(e) => setDraft((prev) => ({ ...prev, coverLetterDraft: e.target.value }))}
                  placeholder="Your tailored cover letter draft will appear here..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
              </section>
            </div>
          </div>
        )}

        {/* TAB 2: ADAPTIVE MOCK INTERVIEWS */}
        {activeTab === 'interviews' && (
          <div className="space-y-6">
            <form
              onSubmit={handleStartMockInterview}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
            >
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Start Adaptive Mock Interview
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Generates role-specific technical, scenario, architecture, and behavioral questions tailored to your confirmed career, skill gaps, projects, and optional JD excerpt.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                <div className="md:col-span-4 space-y-1">
                  <label className="block text-xs font-semibold text-slate-700">Target Role</label>
                  <select
                    value={interviewCareerId}
                    onChange={(e) => setInterviewCareerId(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    {careers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-5 space-y-1">
                  <label className="block text-xs font-semibold text-slate-700">
                    Optional Target JD Context
                  </label>
                  <input
                    type="text"
                    value={interviewJdExcerpt}
                    onChange={(e) => setInterviewJdExcerpt(e.target.value)}
                    placeholder="e.g. Distributed REST APIs, PostgreSQL, incident debugging"
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm"
                  />
                </div>

                <div className="md:col-span-3">
                  <button
                    type="submit"
                    disabled={startingInterview}
                    className="w-full px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-semibold whitespace-nowrap shrink-0"
                  >
                    {startingInterview ? 'Preparing Questions...' : 'Start Mock Interview'}
                  </button>
                </div>
              </div>
            </form>

            {/* Active In-Progress Interview */}
            {activeSession && (
              <form
                onSubmit={handleEvaluateInterview}
                className="bg-white border border-indigo-200 rounded-xl p-6 space-y-5"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="font-display text-base font-bold text-slate-900">
                      Active Session: {activeSession.careerTitle}
                    </h3>
                    <p className="text-xs text-slate-500">
                      Focus skills: {activeSession.focusSkills.join(' · ')}
                    </p>
                  </div>
                  <span className="font-mono text-xs text-indigo-700">
                    {activeSession.questions.length} tailored questions
                  </span>
                </div>

                <div className="space-y-5">
                  {activeSession.questions.map((q, idx) => (
                    <div key={q.id} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                        <span className="font-bold text-slate-900">
                          Question {idx + 1} · {q.topic}
                        </span>
                        <span className="font-mono">
                          {q.type} · {q.difficulty}
                        </span>
                      </div>
                      <p className="text-sm font-medium text-slate-900">{q.prompt}</p>
                      <p className="text-xs text-slate-500">
                        Rubric signals: {q.rubricCriteria.join(' · ')}
                      </p>
                      <textarea
                        rows={4}
                        required
                        value={answersMap[q.id] ?? ''}
                        onChange={(e) =>
                          setAnswersMap((prev) => ({ ...prev, [q.id]: e.target.value }))
                        }
                        placeholder="Write a structured response covering architecture, trade-offs, edge cases, and concrete examples..."
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                      />
                    </div>
                  ))}
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveSession(null)}
                    className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
                  >
                    Pause &amp; Close
                  </button>
                  <button
                    type="submit"
                    disabled={evaluating}
                    className="px-5 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-sm font-semibold"
                  >
                    {evaluating ? 'Evaluating Responses...' : 'Submit & Evaluate Interview'}
                  </button>
                </div>
              </form>
            )}

            {/* Latest Completed Evaluation */}
            {latestCompleted && (
              <section className="bg-white border border-teal-200 rounded-xl p-6 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-base font-bold text-slate-900">
                      Interview Evaluation — {latestCompleted.careerTitle}
                    </h3>
                    <p className="text-xs text-slate-500">
                      Rubric breakdown across your submitted technical and behavioral responses.
                    </p>
                  </div>
                  <span className="font-mono text-2xl font-bold text-teal-700 tabular-nums">
                    {latestCompleted.overallScore ?? 0}%
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
                    <p className="font-bold text-teal-800">Observed Strengths</p>
                    <ul className="list-disc pl-4 space-y-1 text-slate-700">
                      {latestCompleted.strengths.map((s) => (
                        <li key={s}>{s}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
                    <p className="font-bold text-amber-800">Targeted Drill Plan</p>
                    <ul className="list-disc pl-4 space-y-1 text-slate-700">
                      {latestCompleted.drillPlan.map((d) => (
                        <li key={d}>{d}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </section>
            )}

            {/* Saved Interview History */}
            <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <h3 className="font-display text-base font-bold text-slate-900">
                Mock Interview History ({interviews.length})
              </h3>
              {interviews.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No mock interviews recorded yet. Start your first session above to practice and receive rubric-based feedback.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                  {interviews.map((session) => (
                    <div key={session.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-1">
                        <p className="text-sm font-bold text-slate-900">
                          {session.careerTitle}
                        </p>
                        <p className="text-xs text-slate-500 font-mono tabular-nums">
                          Status: {session.status} · Score:{' '}
                          {session.overallScore !== null ? `${session.overallScore}%` : 'Pending'} ·{' '}
                          {session.createdAt.slice(0, 10)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {session.status === 'in_progress' && (
                          <button
                            type="button"
                            onClick={() => setActiveSession(session)}
                            className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold"
                          >
                            Resume
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => removeMockInterview(session.id)}
                          aria-label={`Delete interview for ${session.careerTitle}`}
                          className="p-1.5 rounded border border-slate-200 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </AppShell>
  );
}
