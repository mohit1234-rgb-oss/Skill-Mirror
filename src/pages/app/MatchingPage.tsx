import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bookmark, BookmarkCheck, Camera, CheckCircle2, History, Info, Radar, SlidersHorizontal } from 'lucide-react';
import { AppShell } from '../../components/AppShell.tsx';
import { useApp } from '../../context/AppContext.tsx';
import { ALIGNMENT_DISCLAIMER } from '../../shared/matching.ts';
import { PROFICIENCY_LABELS } from '../../shared/types.ts';

export function MatchingPage() {
  const {
    workspace,
    saveMatchSnapshot,
    toggleSavedCareer,
    confirmTargetCareer,
    toggleShortlistCareer,
  } = useApp();
  const [savingSnap, setSavingSnap] = useState(false);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [snapFeedback, setSnapFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState('All');

  const matches = (workspace?.matches ?? []).filter(
    (m) => selectedCategory === 'All' || m.category === selectedCategory,
  );
  const history = workspace?.recommendationsHistory ?? [];
  const confirmedCareer = workspace?.confirmedCareer ?? null;
  const shortlistedIds = workspace?.careerPreferences?.shortlistedCareerIds ?? [];
  const shortlistedMatches = (workspace?.matches ?? []).filter((m) =>
    shortlistedIds.includes(m.careerId),
  );

  async function handleSaveSnapshot() {
    setSavingSnap(true);
    setSnapFeedback(null);
    setErrorMsg(null);
    try {
      await saveMatchSnapshot();
      setSnapFeedback('Saved current recommendation snapshot to Firestore and Cloud SQL.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save recommendation snapshot.');
    } finally {
      setSavingSnap(false);
    }
  }

  async function handleToggleSave(careerId: string) {
    setErrorMsg(null);
    try {
      await toggleSavedCareer(careerId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update saved career.');
    }
  }

  async function handleConfirmCareer(careerId: string, title: string) {
    setErrorMsg(null);
    setSnapFeedback(null);
    setConfirmingId(careerId);
    try {
      await confirmTargetCareer(careerId);
      setSnapFeedback(`Confirmed Target Career: ${title}. You can switch anytime.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to confirm target career.');
    } finally {
      setConfirmingId(null);
    }
  }

  async function handleShortlistToggle(careerId: string) {
    setErrorMsg(null);
    try {
      await toggleShortlistCareer(careerId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update shortlisted careers.');
    }
  }

  return (
    <AppShell
      title="Career Matching Engine"
      breadcrumb="SkillMirror / Career Matching"
      actions={
        <button
          type="button"
          onClick={handleSaveSnapshot}
          disabled={savingSnap || matches.length === 0}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold whitespace-nowrap shrink-0 disabled:opacity-50"
        >
          <Camera className="w-3.5 h-3.5" />
          <span>{savingSnap ? 'Saving...' : 'Save Recommendation Snapshot'}</span>
        </button>
      }
    >
      <div className="space-y-6">
        {/* Formula & Disclaimer Banner */}
        <div className="bg-[#0f1b33] text-white rounded-xl p-5 space-y-2">
          <div className="flex items-start gap-2.5 text-xs text-teal-300 font-semibold">
            <Info className="w-4 h-4 shrink-0 mt-0.5" />
            <span>Transparent Deterministic Formula & Scope</span>
          </div>
          <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
            {ALIGNMENT_DISCLAIMER}
          </p>
          <p className="font-mono text-xs text-slate-400">
            Formula: 70% Required Skills + 15% Preferred Skills + 10% Technical Interests & Domains + 5% Academic Subjects & Projects. Unassessed skills receive 0 credit and are counted separately from Beginner (1).
          </p>
        </div>

        {snapFeedback && (
          <div className="p-3.5 rounded-lg bg-teal-50 border border-teal-200 text-teal-900 text-xs">
            {snapFeedback}
          </div>
        )}
        {errorMsg && (
          <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-900 text-xs">
            {errorMsg}
          </div>
        )}

        {/* Confirmed Target Career Status */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs sm:text-sm text-slate-700">
            {confirmedCareer ? (
              <span>
                Confirmed Target Career:{' '}
                <strong className="text-slate-900">{confirmedCareer.title}</strong>
                <span className="text-slate-500"> · Switch anytime from the cards below.</span>
              </span>
            ) : (
              <span>
                Target Career not confirmed yet. Compare options below and click{' '}
                <strong className="text-slate-900">Confirm Target Career</strong> on your chosen path.
              </span>
            )}
          </div>
          {confirmedCareer && (
            <div className="flex items-center gap-3 text-xs font-semibold shrink-0">
              <Link to={`/app/industry-radar?career=${confirmedCareer.id}`} className="text-indigo-700 hover:underline">
                Industry Radar
              </Link>
              <Link to={`/app/study-planner?career=${confirmedCareer.id}`} className="text-teal-700 hover:underline">
                7-Phase Roadmap
              </Link>
            </div>
          )}
        </div>

        {/* Shortlisted Side-by-Side Comparison */}
        {shortlistedMatches.length >= 2 && (
          <section className="bg-white border border-indigo-200 rounded-xl p-5 space-y-3">
            <h2 className="font-display text-base font-bold text-slate-900">
              Shortlisted Career Comparison ({shortlistedMatches.length})
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-4 font-semibold">Career Track</th>
                    <th className="py-2 px-3 font-semibold">Alignment</th>
                    <th className="py-2 px-3 font-semibold">Assessed Req.</th>
                    <th className="py-2 px-3 font-semibold">Missing / Unassessed</th>
                    <th className="py-2 pl-3 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {shortlistedMatches.map((sm) => (
                    <tr key={sm.careerId}>
                      <td className="py-2.5 pr-4 font-semibold text-slate-900">{sm.careerTitle}</td>
                      <td className="py-2.5 px-3 font-mono font-bold text-teal-700 tabular-nums">{sm.matchScore}%</td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600">
                        {sm.assessedRequiredCount}/{sm.totalRequiredCount}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">
                        {sm.missingOrUnassessedSkills.slice(0, 3).map((s) => s.skillName).join(', ') || 'None'}
                      </td>
                      <td className="py-2.5 pl-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleConfirmCareer(sm.careerId, sm.careerTitle)}
                          disabled={confirmedCareer?.id === sm.careerId || confirmingId === sm.careerId}
                          className="font-semibold text-indigo-700 hover:underline disabled:text-teal-700"
                        >
                          {confirmedCareer?.id === sm.careerId ? 'Confirmed' : 'Confirm'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Domain Filter */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {[
              'All',
              'Software Engineering',
              'Data and Artificial Intelligence',
              'Cloud and Security',
              'Advanced Technical Careers',
            ].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 ${
                  selectedCategory === cat
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
          <span className="font-mono text-xs text-slate-500 tabular-nums">
            {matches.length} careers ranked
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Ranked Careers List */}
          <div className="lg:col-span-8 space-y-4">
            {matches.map((m, idx) => {
              const saved = Boolean(workspace?.savedCareerIds.includes(m.careerId));
              const isConfirmed = confirmedCareer?.id === m.careerId;
              const isShortlisted = shortlistedIds.includes(m.careerId);
              return (
                <article
                  key={m.careerId}
                  className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-indigo-700">
                        Rank #{idx + 1} · {m.category}
                      </p>
                      <h2 className="font-display text-xl font-bold text-slate-900">
                        <Link to={`/app/careers/${m.slug}`} className="hover:text-indigo-700">
                          {m.careerTitle}
                        </Link>
                      </h2>
                      <p className="text-xs text-slate-600 leading-relaxed">{m.explanation}</p>
                    </div>

                    <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                      <div className="text-right">
                        <p className="font-display text-2xl font-bold text-teal-700 font-mono tabular-nums">
                          {m.matchScore}%
                        </p>
                        <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                          {m.assessedRequiredCount}/{m.totalRequiredCount} req. assessed ({m.assessedRatio}%)
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleConfirmCareer(m.careerId, m.careerTitle)}
                          disabled={isConfirmed || confirmingId === m.careerId}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 ${
                            isConfirmed
                              ? 'bg-teal-600 text-white'
                              : 'bg-[#0f1b33] hover:bg-[#172747] text-white'
                          }`}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>
                            {isConfirmed
                              ? 'Confirmed Target'
                              : confirmingId === m.careerId
                                ? 'Confirming...'
                                : 'Confirm Target'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleShortlistToggle(m.careerId)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 ${
                            isShortlisted
                              ? 'bg-indigo-50 border-indigo-300 text-indigo-800'
                              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span>{isShortlisted ? 'Shortlisted' : 'Shortlist'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleSave(m.careerId)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold ${
                            saved
                              ? 'bg-teal-50 border-teal-300 text-teal-800'
                              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {saved ? <BookmarkCheck className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
                          <span>{saved ? 'Saved' : 'Save'}</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Weight Breakdown */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-100 text-xs">
                    <div className="p-2.5 rounded-lg bg-slate-50">
                      <p className="text-slate-500">Required (70%)</p>
                      <p className="font-mono font-bold text-slate-900 tabular-nums">
                        {m.scoreBreakdown.requiredSkillsScore}%
                      </p>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-50">
                      <p className="text-slate-500">Preferred (15%)</p>
                      <p className="font-mono font-bold text-slate-900 tabular-nums">
                        {m.scoreBreakdown.preferredSkillsScore}%
                      </p>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-50">
                      <p className="text-slate-500">Interests (10%)</p>
                      <p className="font-mono font-bold text-slate-900 tabular-nums">
                        {m.scoreBreakdown.interestAlignmentScore}%
                      </p>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-50">
                      <p className="text-slate-500">Academic/Proj (5%)</p>
                      <p className="font-mono font-bold text-slate-900 tabular-nums">
                        {m.scoreBreakdown.academicProjectScore}%
                      </p>
                    </div>
                  </div>

                  {/* Skill Buckets */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs pt-1">
                    <div className="space-y-1">
                      <p className="font-semibold text-teal-800">
                        Matching ({m.matchingSkills.length})
                      </p>
                      <p className="text-slate-600 leading-relaxed">
                        {m.matchingSkills.length > 0
                          ? m.matchingSkills.map((s) => s.skillName).join(' · ')
                          : 'None meeting target yet'}
                      </p>
                    </div>
                    <div className="space-y-1">
                      <p className="font-semibold text-indigo-800">
                        Needs Improvement ({m.skillsNeedingImprovement.length})
                      </p>
                      <p className="text-slate-600 leading-relaxed">
                        {m.skillsNeedingImprovement.length > 0
                          ? m.skillsNeedingImprovement
                              .map((s) => `${s.skillName} (${PROFICIENCY_LABELS[s.currentLevel]}→L${s.requiredLevel})`)
                              .join(' · ')
                          : 'None'}
                      </p>
                    </div>
                    <div className="space-y-1">
                      <p className="font-semibold text-amber-800">
                        Unassessed / Missing ({m.missingOrUnassessedSkills.length})
                      </p>
                      <p className="text-slate-600 leading-relaxed">
                        {m.missingOrUnassessedSkills.length > 0
                          ? m.missingOrUnassessedSkills.map((s) => s.skillName).join(' · ')
                          : 'All required skills assessed'}
                      </p>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-4 text-xs font-semibold">
                    <Link
                      to={`/app/industry-radar?career=${m.careerId}`}
                      className="inline-flex items-center gap-1.5 text-teal-700 hover:underline"
                    >
                      <Radar className="w-3.5 h-3.5" />
                      <span>Industry Skill Radar</span>
                    </Link>
                    <Link
                      to={`/app/skill-gap?career=${m.careerId}`}
                      className="inline-flex items-center gap-1.5 text-indigo-700 hover:underline"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      <span>Run Skill-Gap Roadmap</span>
                    </Link>
                    <Link to={`/app/careers/${m.slug}`} className="text-slate-600 hover:text-slate-900">
                      Inspect Full Career Profile
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Saved Snapshots History */}
          <aside className="lg:col-span-4 space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 sticky top-20">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-indigo-700" />
                <h2 className="font-display text-base font-bold text-slate-900">
                  Saved Match Snapshots
                </h2>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Save snapshots over time to compare how reassessing skills changes your estimated career alignment.
              </p>

              {history.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 border border-dashed border-slate-200 rounded-lg text-center">
                  No snapshots saved yet. Click “Save Recommendation Snapshot” above.
                </p>
              ) : (
                <div className="space-y-3">
                  {history.map((snap) => (
                    <div
                      key={snap.id}
                      className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between font-mono text-slate-500 tabular-nums">
                        <span>{snap.createdAt.slice(0, 10)}</span>
                        <span className="font-bold text-teal-700">Top {snap.topScore}%</span>
                      </div>
                      <ul className="space-y-1">
                        {snap.items.slice(0, 3).map((item) => (
                          <li key={item.careerId} className="flex items-center justify-between">
                            <span className="text-slate-800 truncate">{item.careerTitle}</span>
                            <span className="font-mono text-slate-600 tabular-nums">
                              {item.matchScore}%
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </aside>
        </div>
      </div>
    </AppShell>
  );
}
