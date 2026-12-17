import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle2, History, Send, Sparkles } from 'lucide-react';
import { AppShell } from '../../components/AppShell.tsx';
import {
  type AssistantGuidanceMode,
  type AssistantResponsePayload,
  useApp,
} from '../../context/AppContext.tsx';
import { authFetch } from '../../lib/firebase.ts';
import type { UnifiedAiProposedAction } from '../../shared/types.ts';

type AssistantMode = AssistantGuidanceMode;

interface AiHistoryRow {
  id: number;
  assistantMode: string;
  careerId: string;
  prompt: string;
  responseMode: string;
  modelUsed: string;
  summary: string;
  createdAt: string;
}

const MODES: Array<{ id: AssistantMode; label: string; samplePrompt: string }> = [
  {
    id: 'career-explain',
    label: 'Explain Career Match',
    samplePrompt: 'Why does this career match my current skills, and what unassessed gaps matter most?',
  },
  {
    id: 'gap-roadmap',
    label: 'Roadmap Priorities',
    samplePrompt: 'Walk me through the best prerequisite order to close my top skill gaps.',
  },
  {
    id: 'project-ideas',
    label: 'Project Ideas',
    samplePrompt: 'Suggest 2 realistic engineering projects I can build to practice my missing skills.',
  },
  {
    id: 'concept-tutor',
    label: 'Concept Tutor',
    samplePrompt: 'How should I study database indexing and REST API pagination from fundamentals?',
  },
  {
    id: 'plan-review',
    label: 'Study Plan Review',
    samplePrompt: 'Review my active study plan workload against my available study hours.',
  },
];

export function AssistantPage() {
  const [searchParams] = useSearchParams();
  const { workspace, publicCatalog, askAiAssistant, applyAssistantProposedAction } = useApp();

  const careers = workspace?.catalog.careers ?? publicCatalog.careers;
  const paramCareer = searchParams.get('career');
  const defaultCareerId =
    paramCareer ||
    workspace?.confirmedCareer?.id ||
    workspace?.matches[0]?.careerId ||
    careers[0]?.id ||
    '';

  const [mode, setMode] = useState<AssistantMode>('career-explain');
  const [careerId, setCareerId] = useState(defaultCareerId);
  const [prompt, setPrompt] = useState(MODES[0].samplePrompt);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [response, setResponse] = useState<AssistantResponsePayload | null>(null);
  const [applyingAction, setApplyingAction] = useState(false);
  const [actionResult, setActionResult] = useState<string | null>(null);
  const [dismissedActionId, setDismissedActionId] = useState<string | null>(null);
  const [history, setHistory] = useState<AiHistoryRow[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);

  useEffect(() => {
    if (paramCareer) {
      const matched = careers.find((c) => c.id === paramCareer || c.slug === paramCareer);
      if (matched && matched.id !== careerId) {
        setCareerId(matched.id);
        return;
      }
    }
    if ((!careerId || !careers.some((c) => c.id === careerId)) && defaultCareerId) {
      setCareerId(defaultCareerId);
    }
  }, [careerId, careers, defaultCareerId, paramCareer]);

  useEffect(() => {
    let active = true;
    setLoadingHistory(true);
    setHistoryError(null);
    authFetch('/api/ai/history')
      .then(async (res) => {
        if (!res.ok) {
          throw new Error('Unable to load guidance history right now.');
        }
        return res.json() as Promise<{ history?: AiHistoryRow[] }>;
      })
      .then((data) => {
        if (active && Array.isArray(data.history)) {
          setHistory(data.history);
        }
      })
      .catch((err) => {
        if (active) {
          setHistoryError(err instanceof Error ? err.message : 'Unable to load guidance history right now.');
        }
      })
      .finally(() => {
        if (active) setLoadingHistory(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (prompt.trim().length < 3) {
      setError('Please enter at least 3 characters for your question.');
      return;
    }
    setLoading(true);
    setError(null);
    setActionResult(null);
    setDismissedActionId(null);

    try {
      const payload = await askAiAssistant({
        prompt: prompt.trim(),
        assistantMode: mode,
        careerId,
      });
      setResponse(payload);

      // Refresh Cloud SQL history
      authFetch('/api/ai/history')
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { history?: AiHistoryRow[] } | null) => {
          if (d?.history) setHistory(d.history);
        })
        .catch(() => {});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach AI Career Assistant.');
    } finally {
      setLoading(false);
    }
  }

  async function handleApproveAction(action: UnifiedAiProposedAction) {
    setApplyingAction(true);
    setError(null);
    try {
      const message = await applyAssistantProposedAction(action);
      setActionResult(message);
      setDismissedActionId(action.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to apply proposed action.');
    } finally {
      setApplyingAction(false);
    }
  }

  return (
    <AppShell
      title="AI Career & Study Assistant"
      breadcrumb="SkillMirror / AI Career Assistant"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 space-y-6">
          {/* Prompt Form */}
          <form
            onSubmit={handleSubmit}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-[#0f1b33] text-teal-300 flex items-center justify-center shrink-0">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Context-Grounded Academic & Career Guidance
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Reads directly from your confirmed target career, SkillMirror assessment reports, study plans, project blueprints, tracked applications, and mock interviews. Never applies profile/plan changes without your approval.
                </p>
              </div>
            </div>

            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 flex flex-wrap gap-x-3 gap-y-1 font-mono tabular-nums">
              <span>Target: {workspace?.confirmedCareer?.title ?? 'Unconfirmed'}</span>
              <span>·</span>
              <span>Assessed Skills: {workspace?.consolidatedOverview.assessedCount ?? 0}</span>
              <span>·</span>
              <span>Study Plans: {workspace?.studyPlans.length ?? 0}</span>
              <span>·</span>
              <span>Tracked Jobs: {workspace?.jobApplications.length ?? 0}</span>
              <span>·</span>
              <span>Mock Interviews: {workspace?.mockInterviews.length ?? 0}</span>
            </div>

            <div className="flex flex-wrap gap-2">
              {MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setMode(m.id);
                    setPrompt(m.samplePrompt);
                  }}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                    mode === m.id
                      ? 'bg-[#0f1b33] text-white border-[#0f1b33]'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="ai-focus-career" className="block text-xs font-semibold text-slate-700">
                  Focus Career
                </label>
                <select
                  id="ai-focus-career"
                  value={careerId}
                  onChange={(e) => setCareerId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  {careers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="ai-prompt" className="block text-xs font-semibold text-slate-700">
                Your Question
              </label>
              <textarea
                id="ai-prompt"
                rows={3}
                required
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Ask about your career match, prerequisite order, technical concepts, or study schedule..."
                className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>

            {error && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-900 text-xs">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold disabled:opacity-60"
            >
              <Send className="w-4 h-4" />
              <span>{loading ? 'Analyzing Your Profile...' : 'Get Grounded Guidance'}</span>
            </button>
          </form>

          {/* Structured AI Output */}
          {response && (
            <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <h3 className="font-display text-lg font-bold text-slate-900">
                  Guidance Summary
                </h3>
                <span className="font-mono text-xs text-slate-500">
                  Engine: {response.mode === 'gemini' ? `Gemini (${response.modelUsed})` : 'Deterministic Advisory Engine'}
                </span>
              </div>

              <p className="text-sm text-slate-800 leading-relaxed">{response.summary}</p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-700">
                    Key Profile Insights
                  </h4>
                  <ul className="space-y-1.5 text-xs text-slate-700 list-disc pl-4">
                    {response.keyInsights.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>

                <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-teal-700">
                    Prioritized Next Steps
                  </h4>
                  <ul className="space-y-1.5 text-xs text-slate-700 list-disc pl-4">
                    {response.nextSteps.map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ul>
                </div>
              </div>

              {response.projectIdeas.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Suggested Engineering Projects
                  </h4>
                  <ul className="space-y-1.5 text-xs text-slate-700 list-disc pl-5">
                    {response.projectIdeas.map((idea) => (
                      <li key={idea}>{idea}</li>
                    ))}
                  </ul>
                </div>
              )}

              {response.conceptBreakdown && (
                <div className="p-4 rounded-lg bg-[#0f1b33] text-slate-100 space-y-1.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-teal-300">
                    Study Strategy & Concept Breakdown
                  </h4>
                  <p className="text-xs text-slate-200 leading-relaxed">{response.conceptBreakdown}</p>
                </div>
              )}

              {actionResult && (
                <div className="p-3.5 rounded-lg bg-teal-50 border border-teal-200 text-teal-900 text-xs flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0" />
                  <span>{actionResult}</span>
                </div>
              )}

              {response.proposedAction && response.proposedAction.id !== dismissedActionId && (
                <div className="p-4 rounded-xl bg-indigo-50 border border-indigo-200 space-y-3">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-indigo-900">
                      Proposed Workspace Action (Requires Your Confirmation)
                    </p>
                    <p className="text-sm font-bold text-slate-900 mt-1">
                      {response.proposedAction.title}
                    </p>
                    <p className="text-xs text-slate-700 mt-0.5">
                      {response.proposedAction.summary}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setDismissedActionId(response.proposedAction!.id)}
                      className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700"
                    >
                      Dismiss
                    </button>
                    <button
                      type="button"
                      disabled={applyingAction}
                      onClick={() => handleApproveAction(response.proposedAction!)}
                      className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-semibold"
                    >
                      {applyingAction ? 'Applying...' : 'Approve & Apply'}
                    </button>
                  </div>
                </div>
              )}

              <p className="text-[11px] text-slate-500 pt-2 border-t border-slate-100">
                {response.disclaimer}
              </p>
            </section>
          )}
        </div>

        {/* Cloud SQL Guidance History */}
        <aside className="lg:col-span-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 sticky top-20">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-indigo-700" />
              <h2 className="font-display text-base font-bold text-slate-900">
                Recent Guidance History
              </h2>
            </div>

            {loadingHistory ? (
              <p className="text-xs text-slate-500 py-4 border border-dashed border-slate-200 rounded-lg text-center">
                Loading recent guidance history...
              </p>
            ) : historyError ? (
              <p className="text-xs text-rose-700 py-3 px-3 bg-rose-50 border border-rose-200 rounded-lg text-center">
                {historyError}
              </p>
            ) : history.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 border border-dashed border-slate-200 rounded-lg text-center">
                Your saved AI guidance queries will appear here.
              </p>
            ) : (
              <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
                {history.map((row) => (
                  <div
                    key={row.id}
                    className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5 text-xs"
                  >
                    <div className="flex items-center justify-between font-mono text-[11px] text-slate-500">
                      <span>{row.assistantMode}</span>
                      <span>{String(row.createdAt).slice(0, 10)}</span>
                    </div>
                    <p className="font-semibold text-slate-800 line-clamp-2">{row.prompt}</p>
                    <p className="text-slate-600 line-clamp-2">{row.summary}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>
    </AppShell>
  );
}
