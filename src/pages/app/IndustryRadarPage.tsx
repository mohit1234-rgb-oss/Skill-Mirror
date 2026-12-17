import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Globe,
  Radar,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { AppShell } from '../../components/AppShell.tsx';
import { useApp } from '../../context/AppContext.tsx';
import { buildIndustrySkillRadar } from '../../shared/industryRadar.ts';
import type { IndustryIntelligenceReport, IndustrySkillRadarItem } from '../../shared/types.ts';

function getDefaultCareerId(
  paramCareer: string | null,
  confirmedCareerId: string | undefined,
  topMatchCareerId: string | undefined,
  fallbackId: string | undefined,
): string {
  return paramCareer || confirmedCareerId || topMatchCareerId || fallbackId || 'backend-developer';
}

export function IndustryRadarPage() {
  const { workspace, publicCatalog, fetchIndustryIntelligence } = useApp();
  const [searchParams] = useSearchParams();
  const paramCareer = searchParams.get('career');

  const careers = workspace?.catalog.careers ?? publicCatalog.careers;
  const skillsCatalog = workspace?.catalog.skills ?? publicCatalog.skills;

  const [selectedCareerId, setSelectedCareerId] = useState<string>(() =>
    getDefaultCareerId(
      paramCareer,
      workspace?.confirmedCareer?.id,
      workspace?.matches[0]?.careerId,
      careers[0]?.id,
    ),
  );
  const [locationScope, setLocationScope] = useState('Global / India Tech Hiring');
  const [targetJd, setTargetJd] = useState('');
  const [intel, setIntel] = useState<IndustryIntelligenceReport | null>(null);
  const [loadingIntel, setLoadingIntel] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (paramCareer && careers.some((c) => c.id === paramCareer || c.slug === paramCareer)) {
      const matched = careers.find((c) => c.id === paramCareer || c.slug === paramCareer);
      if (matched) setSelectedCareerId(matched.id);
      return;
    }
    if (!careers.some((c) => c.id === selectedCareerId) && careers.length > 0) {
      setSelectedCareerId(
        workspace?.confirmedCareer?.id ?? workspace?.matches[0]?.careerId ?? careers[0].id,
      );
    }
  }, [careers, paramCareer, selectedCareerId, workspace?.confirmedCareer?.id, workspace?.matches]);

  const activeCareer = useMemo(
    () => careers.find((c) => c.id === selectedCareerId || c.slug === selectedCareerId) ?? careers[0] ?? null,
    [careers, selectedCareerId],
  );

  // Clear stale intelligence report when switching careers
  useEffect(() => {
    if (intel && activeCareer && intel.careerId !== activeCareer.id) {
      setIntel(null);
    }
  }, [activeCareer, intel]);

  const radarReport = useMemo(() => {
    if (!activeCareer) return null;
    return buildIndustrySkillRadar({
      career: activeCareer,
      studentSkills: workspace?.skills ?? [],
      skillsCatalog,
      industryIntel: intel && intel.careerId === activeCareer.id ? intel : null,
      targetJd,
    });
  }, [activeCareer, intel, skillsCatalog, targetJd, workspace?.skills]);

  async function handleFetchIntel(forceRefresh = false) {
    if (!activeCareer) return;
    setLoadingIntel(true);
    setErrorMsg(null);
    try {
      const report = await fetchIndustryIntelligence({
        careerId: activeCareer.id,
        locationScope: locationScope.trim() || 'Global / India Tech Hiring',
        forceRefresh,
      });
      setIntel(report);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to retrieve live industry intelligence.');
    } finally {
      setLoadingIntel(false);
    }
  }

  return (
    <AppShell
      title="Industry Skill Radar & Live Market Intelligence"
      breadcrumb="SkillMirror / Industry Skill Radar"
      actions={
        <div className="flex items-center gap-2">
          <Link
            to={activeCareer ? `/app/study-planner?career=${encodeURIComponent(activeCareer.id)}` : '/app/study-planner'}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0f1b33] hover:bg-[#172747] text-white text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <span>Open 7-Phase Roadmap</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      }
    >
      <div className="space-y-6">
        {errorMsg && (
          <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-900 text-xs">
            {errorMsg}
          </div>
        )}

        {/* Controls Bar */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 flex-1">
              <div className="space-y-1.5">
                <label htmlFor="radar-career-select" className="block text-xs font-semibold text-slate-700">
                  Target Career Benchmark
                </label>
                <select
                  id="radar-career-select"
                  value={activeCareer?.id ?? ''}
                  onChange={(e) => setSelectedCareerId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm bg-white font-medium"
                >
                  {careers.map((c) => {
                    const isConfirmed = workspace?.confirmedCareer?.id === c.id;
                    return (
                      <option key={c.id} value={c.id}>
                        {c.title}{isConfirmed ? ' (Confirmed Target)' : ''}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="radar-location-input" className="block text-xs font-semibold text-slate-700">
                  Hiring Market / Region Scope
                </label>
                <input
                  id="radar-location-input"
                  type="text"
                  value={locationScope}
                  onChange={(e) => setLocationScope(e.target.value)}
                  placeholder="e.g. India / Remote / United States"
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={loadingIntel || !activeCareer}
                onClick={() => handleFetchIntel(false)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Globe className="w-4 h-4" />
                <span>{loadingIntel ? 'Fetching Live Intel...' : 'Fetch Live Industry Intelligence'}</span>
              </button>
              {intel && (
                <button
                  type="button"
                  disabled={loadingIntel}
                  onClick={() => handleFetchIntel(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Force Refresh</span>
                </button>
              )}
            </div>
          </div>

          <div className="space-y-1.5 pt-2 border-t border-slate-100">
            <label htmlFor="radar-jd-textarea" className="block text-xs font-semibold text-slate-700">
              Optional: Paste a Target Job Description for Keyword &amp; Requirement Comparison
            </label>
            <textarea
              id="radar-jd-textarea"
              rows={3}
              value={targetJd}
              onChange={(e) => setTargetJd(e.target.value)}
              placeholder="Paste target job description requirements here (e.g. React, TypeScript, PostgreSQL, Docker, CI/CD, System Design)..."
              className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm"
            />
          </div>
        </section>

        {/* Live Industry Intelligence Report */}
        {intel && (
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-indigo-600" />
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Live Industry Intelligence — {intel.careerTitle}
                  </h2>
                </div>
                <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                  Scope: {intel.locationScope} · Source mode: {intel.sourceMode} · Verified:{' '}
                  {new Date(intel.lastVerifiedAt).toLocaleString()}
                </p>
              </div>
              {intel.sourceMode === 'unavailable-no-key' && (
                <span className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-lg shrink-0">
                  Live search unavailable (API key not configured)
                </span>
              )}
              {intel.sourceMode === 'unavailable-quota' && (
                <span className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-lg shrink-0">
                  Live search quota reached (Free Tier limit)
                </span>
              )}
              {intel.sourceMode === 'unavailable-error' && (
                <span className="text-xs font-semibold text-rose-800 bg-rose-50 border border-rose-200 px-3 py-1.5 rounded-lg shrink-0">
                  Live search temporarily unavailable
                </span>
              )}
            </div>

            <p className="text-sm text-slate-700 leading-relaxed">{intel.summary}</p>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Core Industry Skills
                </h3>
                {intel.coreIndustrySkills.length > 0 ? (
                  <ul className="space-y-1 text-xs text-slate-800 list-disc pl-4">
                    {intel.coreIndustrySkills.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-slate-500">No live search skills retrieved yet.</p>
                )}
              </div>

              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Emerging Trends
                </h3>
                {intel.emergingSkills.length > 0 ? (
                  <ul className="space-y-1 text-xs text-slate-800 list-disc pl-4">
                    {intel.emergingSkills.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-slate-500">No emerging trends retrieved.</p>
                )}
              </div>

              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Employer Expectations
                </h3>
                {intel.employerExpectations.length > 0 ? (
                  <ul className="space-y-1 text-xs text-slate-800 list-disc pl-4">
                    {intel.employerExpectations.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-slate-500">No expectations retrieved.</p>
                )}
              </div>

              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Career Progression Stages
                </h3>
                {intel.careerStages.length > 0 ? (
                  <ol className="space-y-1 text-xs text-slate-800 list-decimal pl-4">
                    {intel.careerStages.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ol>
                ) : (
                  <p className="text-xs text-slate-500">No stage notes retrieved.</p>
                )}
              </div>
            </div>

            {intel.qualificationsAndPrereqs.length > 0 && (
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
                <span className="font-semibold text-slate-900">Typical Prerequisites: </span>
                <span>{intel.qualificationsAndPrereqs.join(' · ')}</span>
              </div>
            )}

            <div className="space-y-2 pt-2 border-t border-slate-100">
              <p className="text-xs font-semibold text-slate-700">Verified Citation Sources</p>
              {intel.sources.length > 0 ? (
                <div className="flex flex-wrap gap-3">
                  {intel.sources.map((src) => (
                    <a
                      key={src.url}
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:underline"
                    >
                      <span>{src.title}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  No external web citations attached for this report ({intel.sourceMode}).
                </p>
              )}
              <p className="text-xs text-slate-500">{intel.disclaimer}</p>
            </div>
          </section>
        )}

        {/* Deterministic Skill Radar Comparison */}
        {radarReport && (
          <div className="space-y-6">
            <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Radar className="w-5 h-5 text-indigo-600" />
                    <h2 className="font-display text-lg font-bold text-slate-900">
                      Industry Skill Radar — {radarReport.careerTitle}
                    </h2>
                  </div>
                  <p className="text-sm text-slate-600">{radarReport.summary}</p>
                  <p className="text-xs text-slate-500">
                    Strict verification: only skills verified through SkillMirror assessments count toward readiness. Self-declared unassessed skills remain under Missing / Unassessed until evaluated.
                  </p>
                </div>

                <div className="flex items-center gap-6 shrink-0 border-t md:border-t-0 pt-3 md:pt-0 border-slate-100">
                  <div>
                    <p className="text-xs text-slate-500">Verified Readiness</p>
                    <p className="font-mono text-3xl font-bold text-indigo-700 tabular-nums">
                      {radarReport.overallIndustryReadiness}%
                    </p>
                  </div>
                  {radarReport.jdCoverageScore !== null && (
                    <div>
                      <p className="text-xs text-slate-500">Target JD Coverage</p>
                      <p className="font-mono text-3xl font-bold text-teal-700 tabular-nums">
                        {radarReport.jdCoverageScore}%
                      </p>
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
                <RadarStatTile label="Strengths" value={radarReport.strengths.length} tone="teal" />
                <RadarStatTile label="Needs Improvement" value={radarReport.needsImprovement.length} tone="amber" />
                <RadarStatTile label="Missing / Unassessed" value={radarReport.missingOrUnassessed.length} tone="rose" />
                <RadarStatTile label="Emerging Skills" value={radarReport.emergingSkills.length} tone="indigo" />
              </div>
            </section>

            {/* 4 Radar Quadrants */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <RadarBucketCard
                title="Verified Strengths"
                subtitle="Assessed at or above target career expectation."
                emptyText="No verified strengths meet the target threshold yet. Complete timed assessments to establish verified competence."
                items={radarReport.strengths}
                icon={<CheckCircle2 className="w-4 h-4 text-teal-600" />}
              />
              <RadarBucketCard
                title="Needs Improvement"
                subtitle="Assessed below the target requirement level."
                emptyText="No partially assessed skills below target."
                items={radarReport.needsImprovement}
                icon={<AlertTriangle className="w-4 h-4 text-amber-600" />}
              />
              <RadarBucketCard
                title="Missing or Unassessed"
                subtitle="Required/JD skills not yet verified by an assessment."
                emptyText="All benchmarked core skills are verified."
                items={radarReport.missingOrUnassessed}
                icon={<ShieldAlert className="w-4 h-4 text-rose-600" />}
                actionLink={{ to: '/app/assessments', label: 'Take Skill Assessment' }}
              />
              <RadarBucketCard
                title="Emerging Industry Skills"
                subtitle="Modern tooling and workflows highlighted in live market trends."
                emptyText="Fetch Live Industry Intelligence above to populate emerging trend signals."
                items={radarReport.emergingSkills}
                icon={<Sparkles className="w-4 h-4 text-indigo-600" />}
              />
            </div>

            {/* Ranked Learning Priorities */}
            <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Ranked Learning Priorities &amp; Why Each Matters
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Ordered by impact on {radarReport.careerTitle} hiring readiness, target JD overlap, and current verification gap.
                  </p>
                </div>
                <Link
                  to="/app/assessments"
                  className="text-xs font-semibold text-indigo-700 hover:underline whitespace-nowrap shrink-0"
                >
                  Verify Skills in Assessments →
                </Link>
              </div>

              {radarReport.learningPriorities.length === 0 ? (
                <p className="text-sm text-teal-800 bg-teal-50 border border-teal-200 rounded-lg p-4">
                  Every benchmarked skill meets or exceeds target level. Focus on building portfolio projects and practicing mock interviews.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {radarReport.learningPriorities.map((item, idx) => (
                    <div key={`${item.skillName}-${idx}`} className="py-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 text-sm font-semibold text-slate-900">
                          <span className="font-mono text-xs text-slate-500 tabular-nums">#{idx + 1}</span>
                          <span>{item.skillName}</span>
                          <span className="text-xs font-normal text-slate-500">
                            · {item.importance} · {item.status}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600">{item.whyItMatters}</p>
                        <p className="text-xs font-medium text-indigo-800">{item.recommendedAction}</p>
                      </div>
                      <div className="text-xs font-mono text-slate-600 tabular-nums shrink-0">
                        Assessed: {item.studentAssessed ? `L${item.studentAssessedLevel}/5` : 'Unassessed'} · Target: L{item.targetRequirementLevel}/5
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

function RadarStatTile({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: 'teal' | 'amber' | 'rose' | 'indigo';
}) {
  const colors = {
    teal: 'bg-teal-50 border-teal-200 text-teal-900',
    amber: 'bg-amber-50 border-amber-200 text-amber-900',
    rose: 'bg-rose-50 border-rose-200 text-rose-900',
    indigo: 'bg-indigo-50 border-indigo-200 text-indigo-900',
  }[tone];

  return (
    <div className={`p-3.5 rounded-lg border ${colors}`}>
      <p className="text-xs font-medium opacity-80">{label}</p>
      <p className="font-mono text-2xl font-bold tabular-nums mt-0.5">{value}</p>
    </div>
  );
}

function RadarBucketCard({
  title,
  subtitle,
  emptyText,
  items,
  icon,
  actionLink,
}: {
  title: string;
  subtitle: string;
  emptyText: string;
  items: IndustrySkillRadarItem[];
  icon: React.ReactNode;
  actionLink?: { to: string; label: string };
}) {
  return (
    <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            {icon}
            <h3 className="font-display text-sm font-bold text-slate-900">{title}</h3>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
        </div>
        <span className="font-mono text-xs font-bold text-slate-700 tabular-nums">{items.length}</span>
      </div>

      {items.length === 0 ? (
        <p className="text-xs text-slate-500 py-2">{emptyText}</p>
      ) : (
        <div className="divide-y divide-slate-100">
          {items.slice(0, 8).map((item) => (
            <div key={item.skillName} className="py-2.5 flex items-center justify-between gap-3 text-xs">
              <div className="min-w-0">
                <p className="font-semibold text-slate-900 truncate">{item.skillName}</p>
                <p className="text-slate-500 truncate">
                  {item.category} · {item.importance}
                </p>
              </div>
              <span className="font-mono text-slate-700 tabular-nums shrink-0">
                {item.studentAssessed ? `L${item.studentAssessedLevel}` : 'Unassessed'} / L{item.targetRequirementLevel}
              </span>
            </div>
          ))}
        </div>
      )}

      {actionLink && items.length > 0 && (
        <div className="pt-2 border-t border-slate-100">
          <Link to={actionLink.to} className="text-xs font-semibold text-indigo-700 hover:underline">
            {actionLink.label} →
          </Link>
        </div>
      )}
    </section>
  );
}
