import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  FolderGit2,
  Lock,
  Plus,
  Printer,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { AppShell } from '../../components/AppShell.tsx';
import { useApp } from '../../context/AppContext.tsx';
import { buildVerifiedPortfolioSummary } from '../../shared/projectBuilder.ts';
import type { ProjectBlueprint, ProjectDifficulty } from '../../shared/types.ts';

export function PortfolioPage() {
  const {
    workspace,
    publicCatalog,
    createAndSaveBlueprint,
    updateBlueprint,
    removeBlueprint,
    promoteBlueprintToProject,
    updatePortfolioSettings,
  } = useApp();

  const careers = workspace?.catalog.careers ?? publicCatalog.careers;
  const blueprints = workspace?.projectBlueprints ?? [];
  const projects = workspace?.projects ?? [];

  const [selectedCareerId, setSelectedCareerId] = useState<string>(
    workspace?.confirmedCareer?.id ?? workspace?.matches[0]?.careerId ?? careers[0]?.id ?? 'backend-developer',
  );
  const [difficultyOverride, setDifficultyOverride] = useState<'auto' | ProjectDifficulty>('auto');
  const [creatingBlueprint, setCreatingBlueprint] = useState(false);
  const [repoUrls, setRepoUrls] = useState<Record<string, string>>({});

  const [taglineInput, setTaglineInput] = useState(
    workspace?.careerPreferences?.portfolioTagline ?? workspace?.profile?.bio ?? '',
  );
  const [publicVisible, setPublicVisible] = useState(
    workspace?.careerPreferences?.portfolioPublicVisible ?? false,
  );
  const [savingSettings, setSavingSettings] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const portfolioSummary = useMemo(
    () =>
      buildVerifiedPortfolioSummary({
        profile: workspace?.profile ?? null,
        skills: workspace?.skills ?? [],
        projects: workspace?.projects ?? [],
        blueprints: workspace?.projectBlueprints ?? [],
        certifications: workspace?.certifications ?? [],
        optionalSections: workspace?.optionalSections ?? [],
        careerPreferences: workspace?.careerPreferences ?? null,
      }),
    [workspace],
  );

  const privateSectionCount = useMemo(
    () => (workspace?.optionalSections ?? []).filter((s) => s.visibility === 'private').length,
    [workspace?.optionalSections],
  );

  async function handleGenerateBlueprint(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedCareerId) return;
    setCreatingBlueprint(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      await createAndSaveBlueprint(
        selectedCareerId,
        difficultyOverride === 'auto' ? undefined : difficultyOverride,
      );
      setNotice('Personalized project blueprint created and saved.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to generate project blueprint.');
    } finally {
      setCreatingBlueprint(false);
    }
  }

  async function handleToggleMilestone(bp: ProjectBlueprint, milestoneId: string) {
    setErrorMsg(null);
    const updatedMilestones = bp.milestones.map((m) =>
      m.id === milestoneId ? { ...m, completed: !m.completed } : m,
    );
    const doneCount = updatedMilestones.filter((m) => m.completed).length;
    const nextStatus: ProjectBlueprint['status'] =
      doneCount === updatedMilestones.length
        ? 'completed'
        : doneCount > 0
          ? 'in_progress'
          : 'planned';
    try {
      await updateBlueprint({
        ...bp,
        milestones: updatedMilestones,
        status: nextStatus,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update blueprint milestone.');
    }
  }

  async function handlePromoteToProject(bp: ProjectBlueprint) {
    setErrorMsg(null);
    setNotice(null);
    try {
      await promoteBlueprintToProject(bp, (repoUrls[bp.id] ?? '').trim());
      setNotice(`Added "${bp.title}" to your Verified Portfolio Projects.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to promote blueprint to portfolio project.');
    }
  }

  async function handleDeleteBlueprint(blueprintId: string) {
    setErrorMsg(null);
    try {
      await removeBlueprint(blueprintId);
      setNotice('Project blueprint removed.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to remove blueprint.');
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      await updatePortfolioSettings({
        portfolioTagline: taglineInput.trim(),
        portfolioPublicVisible: publicVisible,
      });
      setNotice('Portfolio display settings saved.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save portfolio settings.');
    } finally {
      setSavingSettings(false);
    }
  }

  return (
    <AppShell
      title="Project Builder & Verified Portfolio"
      breadcrumb="SkillMirror / Portfolio & Projects"
      actions={
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold whitespace-nowrap shrink-0"
        >
          <Printer className="w-3.5 h-3.5" />
          <span>Print Portfolio</span>
        </button>
      }
    >
      <div className="space-y-8">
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

        {/* Section 1: Project Builder Generator */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Career-Aligned Project Builder
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              Generates scoped project blueprints targeted at your missing career skills and calibrated to your current assessed readiness.
            </p>
          </div>

          <form onSubmit={handleGenerateBlueprint} className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
            <div className="md:col-span-5 space-y-1.5">
              <label htmlFor="bp-career-select" className="block text-xs font-semibold text-slate-700">
                Target Career
              </label>
              <select
                id="bp-career-select"
                value={selectedCareerId}
                onChange={(e) => setSelectedCareerId(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm bg-white"
              >
                {careers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-4 space-y-1.5">
              <label htmlFor="bp-difficulty-select" className="block text-xs font-semibold text-slate-700">
                Complexity Calibration
              </label>
              <select
                id="bp-difficulty-select"
                value={difficultyOverride}
                onChange={(e) => setDifficultyOverride(e.target.value as 'auto' | ProjectDifficulty)}
                className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="auto">Auto-Calibrated to Assessed Readiness</option>
                <option value="Foundational">Foundational (Starter Scope)</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Portfolio-Grade">Portfolio-Grade Capstone</option>
              </select>
            </div>

            <div className="md:col-span-3">
              <button
                type="submit"
                disabled={creatingBlueprint}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-semibold whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-4 h-4" />
                <span>{creatingBlueprint ? 'Generating...' : 'Generate Project Blueprint'}</span>
              </button>
            </div>
          </form>

          {/* Saved Project Blueprints */}
          {blueprints.length === 0 ? (
            <div className="p-6 rounded-lg bg-slate-50 border border-slate-200 text-center text-xs text-slate-600">
              No saved project blueprints yet. Generate one above to start tracking architecture and implementation milestones.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-2">
              {blueprints.map((bp) => {
                const completedMilestones = bp.milestones.filter((m) => m.completed).length;
                return (
                  <article
                    key={bp.id}
                    className="border border-slate-200 rounded-xl p-5 space-y-4 bg-slate-50/40"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="font-display text-base font-bold text-slate-900">{bp.title}</h3>
                        <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                          {bp.careerTitle} · {bp.difficulty} · {bp.status.replace('_', ' ')} ·{' '}
                          {completedMilestones}/{bp.milestones.length} milestones
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteBlueprint(bp.id)}
                        aria-label={`Delete ${bp.title}`}
                        className="p-1.5 rounded text-slate-400 hover:text-rose-600 shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <p className="text-xs text-slate-700 leading-relaxed">{bp.problemStatement}</p>

                    <div className="text-xs text-slate-600">
                      <span className="font-semibold text-slate-800">Stack &amp; Skills: </span>
                      <span>{[...bp.recommendedStack, ...bp.targetSkills].slice(0, 7).join(' · ')}</span>
                    </div>

                    <div className="space-y-2 bg-white border border-slate-200 rounded-lg p-3.5">
                      <p className="text-xs font-bold text-slate-800">Checkable Milestones</p>
                      <div className="space-y-2">
                        {bp.milestones.map((m) => (
                          <label key={m.id} className="flex items-start gap-2.5 text-xs cursor-pointer">
                            <input
                              type="checkbox"
                              checked={m.completed}
                              onChange={() => handleToggleMilestone(bp, m.id)}
                              className="mt-0.5 rounded border-slate-300 text-teal-600"
                            />
                            <span className={m.completed ? 'line-through text-slate-400' : 'text-slate-800'}>
                              <strong className="font-semibold">{m.title}:</strong> {m.deliverable}
                            </span>
                          </label>
                        ))}
                      </div>
                    </div>

                    {!bp.linkedProjectId ? (
                      <div className="flex flex-col sm:flex-row gap-2 pt-1">
                        <input
                          type="url"
                          value={repoUrls[bp.id] ?? ''}
                          onChange={(e) => setRepoUrls((prev) => ({ ...prev, [bp.id]: e.target.value }))}
                          placeholder="Optional repository or live demo URL"
                          className="flex-1 px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                        />
                        <button
                          type="button"
                          onClick={() => handlePromoteToProject(bp)}
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                        >
                          <FolderGit2 className="w-3.5 h-3.5" />
                          <span>Add Completed Project to Portfolio</span>
                        </button>
                      </div>
                    ) : (
                      <p className="text-xs font-semibold text-teal-700 flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Linked to your Verified Portfolio Projects</span>
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Section 2: Verified Portfolio Showcase */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-teal-600" />
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Verified Portfolio Showcase
                </h2>
              </div>
              <p className="text-sm font-semibold text-indigo-800">{portfolioSummary.headline}</p>
              {portfolioSummary.tagline && (
                <p className="text-xs text-slate-600">{portfolioSummary.tagline}</p>
              )}
            </div>

            <div className="text-left lg:text-right shrink-0">
              <p className="text-xs text-slate-500">Portfolio Completeness</p>
              <p className="font-mono text-2xl font-bold text-teal-700 tabular-nums">
                {portfolioSummary.readinessPercentage}%
              </p>
            </div>
          </div>

          <form onSubmit={handleSaveSettings} className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end bg-slate-50 p-4 rounded-lg border border-slate-200">
            <div className="lg:col-span-6 space-y-1">
              <label htmlFor="portfolio-tagline" className="block text-xs font-semibold text-slate-700">
                Portfolio Tagline
              </label>
              <input
                id="portfolio-tagline"
                type="text"
                value={taglineInput}
                onChange={(e) => setTaglineInput(e.target.value)}
                placeholder="e.g. Computer Science undergraduate building reliable backend systems"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
              />
            </div>
            <div className="lg:col-span-4">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer py-2">
                <input
                  type="checkbox"
                  checked={publicVisible}
                  onChange={(e) => setPublicVisible(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>Include Public Summary View</span>
              </label>
            </div>
            <div className="lg:col-span-2">
              <button
                type="submit"
                disabled={savingSettings}
                className="w-full px-3 py-2 rounded-lg bg-[#0f1b33] hover:bg-[#172747] text-white text-xs font-semibold"
              >
                {savingSettings ? 'Saving...' : 'Save Settings'}
              </button>
            </div>
          </form>

          {portfolioSummary.missingElements.length > 0 && (
            <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 space-y-1">
              <p className="text-xs font-bold text-amber-950">Checklist to Strengthen Your Portfolio</p>
              <ul className="text-xs text-amber-900 list-disc pl-4 space-y-0.5">
                {portfolioSummary.missingElements.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Grounded Skills & Projects Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Assessed Skills ({portfolioSummary.assessedSkills.length})
              </h3>
              {portfolioSummary.assessedSkills.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No skills verified by SkillMirror assessment yet. Only verified assessments are displayed here.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg px-3.5">
                  {portfolioSummary.assessedSkills.map((sk) => (
                    <div key={sk.id} className="py-2.5 flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-900">{sk.skillName}</span>
                      <span className="font-mono text-teal-700 tabular-nums">
                        Verified L{sk.assessedLevel ?? sk.proficiency}/5
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Verified Projects ({projects.length}) &amp; Certifications ({portfolioSummary.certifications.length})
              </h3>
              {projects.length === 0 && portfolioSummary.certifications.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Complete a Project Blueprint above or add projects/certifications in Profile &amp; Skills.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {projects.map((p) => (
                    <div key={p.id} className="p-3 rounded-lg border border-slate-200 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900">{p.title}</span>
                        {p.url && (
                          <a
                            href={p.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-indigo-700 font-semibold hover:underline"
                          >
                            <span>Link</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                      <p className="text-slate-600">{p.description}</p>
                      <p className="text-slate-500 font-mono">{p.techStack.join(' · ')}</p>
                    </div>
                  ))}
                  {portfolioSummary.certifications.map((cert) => (
                    <div key={cert.id} className="p-3 rounded-lg border border-slate-200 text-xs flex items-center justify-between">
                      <div>
                        <p className="font-semibold text-slate-900">{cert.title}</p>
                        <p className="text-slate-500">
                          {cert.issuer} · {cert.issuedDate}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Publicly Visible Optional Sections Only */}
          <div className="space-y-3 pt-3 border-t border-slate-100">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Visible Profile Sections ({portfolioSummary.visibleOptionalSections.length})
              </h3>
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                <Lock className="w-3.5 h-3.5" />
                <span>
                  {privateSectionCount} private section{privateSectionCount === 1 ? '' : 's'} hidden from showcase
                </span>
              </span>
            </div>

            {portfolioSummary.visibleOptionalSections.length === 0 ? (
              <p className="text-xs text-slate-500">
                No optional profile sections are set to Visible. Mark sections Visible in Profile &amp; Skills to include them here.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {portfolioSummary.visibleOptionalSections.map((sec) => (
                  <div key={sec.id} className="p-4 rounded-lg border border-slate-200 space-y-2">
                    <p className="text-sm font-bold text-slate-900">{sec.title}</p>
                    {sec.description && <p className="text-xs text-slate-600">{sec.description}</p>}
                    <div className="space-y-1.5">
                      {sec.entries.map((entry) => (
                        <div key={entry.id} className="text-xs border-t border-slate-100 pt-1.5">
                          <p className="font-semibold text-slate-800">{entry.title}</p>
                          {(entry.subtitle || entry.period) && (
                            <p className="text-slate-500">
                              {[entry.subtitle, entry.period].filter(Boolean).join(' · ')}
                            </p>
                          )}
                          {entry.description && <p className="text-slate-600 mt-0.5">{entry.description}</p>}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
