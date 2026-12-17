import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CalendarCheck, CheckCircle2, ExternalLink, RefreshCw, Save } from 'lucide-react';
import { AppShell } from '../../components/AppShell.tsx';
import { SkillGapChart } from '../../components/Charts.tsx';
import { useApp } from '../../context/AppContext.tsx';
import { levelToSelfDeclaredTag } from '../../shared/skillHelpers.ts';
import {
  PROFICIENCY_LABELS,
  type ProficiencyLevel,
  type SkillGapItem,
} from '../../shared/types.ts';

export function SkillGapPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const {
    workspace,
    publicCatalog,
    getSkillGapReport,
    persistSkillGapAssessment,
    upsertSkill,
    generateStudyPlan,
  } = useApp();

  const careers = workspace?.catalog.careers ?? publicCatalog.careers;
  const paramCareer = searchParams.get('career');
  const defaultCareerId =
    paramCareer ||
    workspace?.matches[0]?.careerId ||
    careers[0]?.id ||
    '';
  const [selectedCareerId, setSelectedCareerId] = useState(defaultCareerId);

  React.useEffect(() => {
    if (paramCareer && careers.some((c) => c.id === paramCareer || c.slug === paramCareer)) {
      const resolved = careers.find((c) => c.id === paramCareer || c.slug === paramCareer);
      if (resolved && resolved.id !== selectedCareerId) {
        setSelectedCareerId(resolved.id);
      }
    }
  }, [careers, paramCareer, selectedCareerId]);
  const [savingReport, setSavingReport] = useState(false);
  const [creatingPlan, setCreatingPlan] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reassessItem, setReassessItem] = useState<SkillGapItem | null>(null);
  const [reassessLevel, setReassessLevel] = useState<ProficiencyLevel>(2);

  const activeCareerId = selectedCareerId || careers[0]?.id || '';
  const report = useMemo(
    () => (activeCareerId ? getSkillGapReport(activeCareerId) : null),
    [activeCareerId, getSkillGapReport],
  );

  function handleSelectCareer(nextId: string) {
    setSelectedCareerId(nextId);
    setSearchParams({ career: nextId });
    setFeedback(null);
    setErrorMsg(null);
  }

  async function handleSaveAssessment() {
    if (!report) return;
    setSavingReport(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      await persistSkillGapAssessment(report);
      setFeedback(`Saved skill-gap snapshot for ${report.careerTitle}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save skill-gap snapshot.');
    } finally {
      setSavingReport(false);
    }
  }

  async function handleGeneratePlan() {
    if (!report) return;
    setCreatingPlan(true);
    setErrorMsg(null);
    try {
      await generateStudyPlan({ careerId: report.careerId });
      navigate('/app/study-planner');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to generate study plan.');
    } finally {
      setCreatingPlan(false);
    }
  }

  async function handleReassessSave(e: React.FormEvent) {
    e.preventDefault();
    if (!reassessItem) return;
    setErrorMsg(null);
    const existing = workspace?.skills.find((s) => s.skillId === reassessItem.skillId);
    try {
      await upsertSkill({
        skillDocId: existing?.id ?? reassessItem.skillId,
        skillId: reassessItem.skillId,
        skillName: reassessItem.skillName,
        category: reassessItem.category,
        proficiency: reassessLevel,
        assessed: reassessLevel > 0,
        notes: existing?.notes || 'Updated via Skill-Gap Reassessment',
        selfDeclaredLevel: reassessLevel,
        selfDeclaredTag: levelToSelfDeclaredTag(reassessLevel),
        isCustom: existing?.isCustom ?? false,
        mappedCatalogSkillId: existing?.mappedCatalogSkillId ?? reassessItem.skillId,
      });
      setFeedback(`Updated ${reassessItem.skillName} self-rating to ${PROFICIENCY_LABELS[reassessLevel]}.`);
      setReassessItem(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update skill assessment.');
    }
  }

  return (
    <AppShell
      title="Skill-Gap Analysis & Learning Sequence"
      breadcrumb="SkillMirror / Skill-Gap Analysis"
      actions={
        report && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSaveAssessment}
              disabled={savingReport}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 whitespace-nowrap shrink-0"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingReport ? 'Saving...' : 'Save Snapshot'}</span>
            </button>
            <button
              type="button"
              onClick={handleGeneratePlan}
              disabled={creatingPlan}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <CalendarCheck className="w-3.5 h-3.5" />
              <span>{creatingPlan ? 'Generating...' : 'Generate Study Plan'}</span>
            </button>
          </div>
        )
      }
    >
      <div className="space-y-6">
        {/* Career Selector & Summary */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          <div className="lg:col-span-5 space-y-1.5">
            <label htmlFor="gap-career-select" className="block text-xs font-semibold text-slate-700">
              Target Engineering Career
            </label>
            <select
              id="gap-career-select"
              value={activeCareerId}
              onChange={(e) => handleSelectCareer(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm bg-white font-medium"
            >
              {careers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title} ({c.category})
                </option>
              ))}
            </select>
          </div>

          {report && (
            <div className="lg:col-span-7 grid grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-slate-500">Est. Alignment</p>
                <p className="font-mono text-lg font-bold text-teal-700 tabular-nums">
                  {report.overallMatchScore}%
                </p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-slate-500">Assessed Required</p>
                <p className="font-mono text-lg font-bold text-slate-900 tabular-nums">
                  {report.assessedRequiredCount}/{report.totalRequiredCount}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-slate-500">Active Gaps</p>
                <p className="font-mono text-lg font-bold text-indigo-700 tabular-nums">
                  {report.recommendedSequence.length}
                </p>
              </div>
            </div>
          )}
        </section>

        {feedback && (
          <div className="p-3.5 rounded-lg bg-teal-50 border border-teal-200 text-teal-900 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0" />
            <span>{feedback}</span>
          </div>
        )}
        {errorMsg && (
          <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-900 text-xs">
            {errorMsg}
          </div>
        )}

        {report && (
          <>
            {/* Visual Comparison Chart */}
            <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    Current vs Required Proficiency ({report.careerTitle})
                  </h2>
                  <p className="text-xs text-slate-600">{report.summary}</p>
                </div>
                <Link
                  to={`/app/assistant?career=${report.careerId}`}
                  className="text-xs font-semibold text-indigo-700 hover:underline whitespace-nowrap shrink-0"
                >
                  Ask AI Assistant about these gaps
                </Link>
              </div>
              <SkillGapChart items={report.items} />
            </section>

            {/* Detailed Prerequisite-Ordered Table */}
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    Prioritized Skill-Gap Breakdown
                  </h2>
                  <p className="text-xs text-slate-500">
                    Ordered by prerequisite readiness, gap size, importance weight, and career relevance.
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-3 px-4 font-semibold">Order</th>
                      <th className="py-3 px-4 font-semibold">Skill & Importance</th>
                      <th className="py-3 px-4 font-semibold">Current</th>
                      <th className="py-3 px-4 font-semibold">Target</th>
                      <th className="py-3 px-4 font-semibold">Gap & Priority</th>
                      <th className="py-3 px-4 font-semibold">Next Step & Resources</th>
                      <th className="py-3 px-4 font-semibold text-right">Reassess</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 align-top">
                    {report.items.map((item) => (
                      <tr key={item.skillId} className="hover:bg-slate-50/70">
                        <td className="py-3.5 px-4 font-mono text-xs font-semibold tabular-nums text-slate-600">
                          {item.recommendedOrder > 0 ? `#${item.recommendedOrder}` : 'Met'}
                        </td>
                        <td className="py-3.5 px-4">
                          <p className="font-semibold text-slate-900">{item.skillName}</p>
                          <p className="text-xs text-slate-500">
                            {item.requirementType} · {item.importance}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 text-xs">
                          <span
                            className={`font-semibold ${
                              item.assessed ? 'text-slate-800' : 'text-amber-800'
                            }`}
                          >
                            {item.assessed
                              ? `${item.currentLevel}/5 (${PROFICIENCY_LABELS[item.currentLevel]})`
                              : 'Unassessed'}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-xs font-mono tabular-nums text-slate-700">
                          {item.requiredLevel}/5 ({PROFICIENCY_LABELS[item.requiredLevel]})
                        </td>
                        <td className="py-3.5 px-4 text-xs space-y-1">
                          <p className="font-mono font-semibold tabular-nums text-slate-800">
                            {item.gap === 0 ? 'Gap 0 (Met)' : `Gap -${item.gap} · ${item.priorityTier}`}
                          </p>
                          {!item.prerequisiteReady && item.unmetPrerequisites.length > 0 && (
                            <p className="text-[11px] text-amber-800 font-medium">
                              Prereq needed: {item.unmetPrerequisites.join(', ')}
                            </p>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-600 max-w-xs space-y-1.5">
                          <p className="leading-relaxed">{item.recommendedNextStep}</p>
                          {item.resources.length > 0 && (
                            <div className="flex flex-wrap gap-2">
                              {item.resources.slice(0, 2).map((res) => (
                                <a
                                  key={res.id}
                                  href={res.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 font-semibold text-indigo-700 hover:underline"
                                >
                                  <span>{res.title}</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right space-x-1.5 whitespace-nowrap">
                          <Link
                            to={`/app/assessments?skill=${item.skillId}`}
                            className="inline-flex items-center px-2.5 py-1.5 rounded-lg bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 text-xs font-semibold text-indigo-800 whitespace-nowrap"
                          >
                            Timed Test
                          </Link>
                          <button
                            type="button"
                            onClick={() => {
                              setReassessItem(item);
                              setReassessLevel(item.assessed ? item.currentLevel : 1);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0"
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span>Update</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}

        {/* Inline Reassessment Modal */}
        {reassessItem && (
          <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
            <form
              onSubmit={handleReassessSave}
              className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-md w-full p-6 space-y-4"
            >
              <h3 className="font-display text-lg font-bold text-slate-900">
                Reassess {reassessItem.skillName}
              </h3>
              <p className="text-xs text-slate-600">
                Target for {report?.careerTitle}: Level {reassessItem.requiredLevel} (
                {PROFICIENCY_LABELS[reassessItem.requiredLevel]}).
              </p>
              <select
                value={reassessLevel}
                onChange={(e) => setReassessLevel(Number(e.target.value) as ProficiencyLevel)}
                className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm bg-white"
              >
                {([0, 1, 2, 3, 4, 5] as ProficiencyLevel[]).map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl === 0 ? '0 — Unassessed' : `${lvl} — ${PROFICIENCY_LABELS[lvl]}`}
                  </option>
                ))}
              </select>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReassessItem(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
                >
                  Save Reassessment
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </AppShell>
  );
}
