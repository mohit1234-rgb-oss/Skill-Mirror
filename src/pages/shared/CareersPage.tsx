import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  ExternalLink,
  GitCompare,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { AppShell } from '../../components/AppShell.tsx';
import { PublicShell } from '../../components/PublicShell.tsx';
import { useApp } from '../../context/AppContext.tsx';
import { PROFICIENCY_LABELS, type Career, type CareerCategory } from '../../shared/types.ts';

const CATEGORIES: Array<'All' | CareerCategory> = [
  'All',
  'Software Engineering',
  'Data and Artificial Intelligence',
  'Cloud and Security',
  'Advanced Technical Careers',
];

export function CareersPage({ inWorkspace = false }: { inWorkspace?: boolean }) {
  const { slug } = useParams();
  const navigate = useNavigate();
  const {
    user,
    workspace,
    publicCatalog,
    toggleSavedCareer,
    confirmTargetCareer,
    toggleShortlistCareer,
  } = useApp();

  const catalog = workspace?.catalog ?? publicCatalog;
  const careers = catalog.careers;
  const skillsMap = useMemo(
    () => new Map(catalog.skills.map((s) => [s.id, s])),
    [catalog.skills],
  );

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'All' | CareerCategory>('All');
  const [selectedSkillFilter, setSelectedSkillFilter] = useState('All');
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [showCompare, setShowCompare] = useState(false);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const basePath = inWorkspace ? '/app/careers' : '/careers';

  const selectedCareer: Career | undefined = useMemo(
    () => (slug ? careers.find((c) => c.slug === slug || c.id === slug) : undefined),
    [careers, slug],
  );

  const filteredCareers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return careers.filter((c) => {
      if (selectedCategory !== 'All' && c.category !== selectedCategory) return false;
      if (
        selectedSkillFilter !== 'All' &&
        !c.requiredSkills.some((r) => r.skillId === selectedSkillFilter) &&
        !c.preferredSkills.some((p) => p.skillId === selectedSkillFilter)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.technologies.some((t) => t.toLowerCase().includes(q)) ||
        c.specialisations.some((sp) => sp.toLowerCase().includes(q))
      );
    });
  }, [careers, searchTerm, selectedCategory, selectedSkillFilter]);

  const compareCareers = useMemo(
    () => careers.filter((c) => compareIds.includes(c.id)),
    [careers, compareIds],
  );

  function toggleCompare(careerId: string) {
    setCompareIds((prev) => {
      if (prev.includes(careerId)) return prev.filter((id) => id !== careerId);
      if (prev.length >= 3) return [...prev.slice(1), careerId];
      return [...prev, careerId];
    });
  }

  async function handleSaveToggle(careerId: string) {
    if (!user) {
      navigate('/login');
      return;
    }
    setErrorMsg(null);
    try {
      await toggleSavedCareer(careerId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update saved career.');
    }
  }

  async function handleConfirmCareer(careerId: string, careerTitle: string) {
    if (!user) {
      navigate('/login');
      return;
    }
    setErrorMsg(null);
    setActionMsg(null);
    setConfirmingId(careerId);
    try {
      await confirmTargetCareer(careerId);
      setActionMsg(`Confirmed "${careerTitle}" as your target career. Skill Radar, Roadmaps, and Mock Interviews now personalize to this role.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to confirm target career.');
    } finally {
      setConfirmingId(null);
    }
  }

  async function handleShortlistToggle(careerId: string) {
    if (!user) {
      navigate('/login');
      return;
    }
    setErrorMsg(null);
    try {
      await toggleShortlistCareer(careerId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update shortlisted careers.');
    }
  }

  const confirmedCareerId = workspace?.confirmedCareer?.id ?? '';
  const shortlistedIds = workspace?.careerPreferences?.shortlistedCareerIds ?? [];

  const content = selectedCareer ? (
    <CareerDetailView
      career={selectedCareer}
      basePath={basePath}
      skillsMap={skillsMap}
      resources={catalog.resources.filter((r) => r.careerIds.includes(selectedCareer.id))}
      saved={Boolean(workspace?.savedCareerIds.includes(selectedCareer.id))}
      isConfirmed={confirmedCareerId === selectedCareer.id}
      confirming={confirmingId === selectedCareer.id}
      shortlisted={shortlistedIds.includes(selectedCareer.id)}
      matchResult={workspace?.matches.find((m) => m.careerId === selectedCareer.id) ?? null}
      onToggleSave={() => handleSaveToggle(selectedCareer.id)}
      onConfirmCareer={() => handleConfirmCareer(selectedCareer.id, selectedCareer.title)}
      onToggleShortlist={() => handleShortlistToggle(selectedCareer.id)}
      inWorkspace={inWorkspace}
      isSignedIn={Boolean(user)}
    />
  ) : (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold uppercase tracking-widest text-indigo-700">
            Engineering Career Catalogue
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
            Explore {careers.length} Technical Career Tracks
          </h2>
          <p className="text-sm text-slate-600 max-w-2xl">
            Inspect required proficiency rubrics, prerequisites, progression stages, and confirm your target career. Switch anytime.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {inWorkspace && shortlistedIds.length >= 2 && (
            <button
              type="button"
              onClick={() => {
                setCompareIds(shortlistedIds.slice(0, 3));
                setShowCompare(true);
              }}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-900 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <span>Compare Shortlist ({shortlistedIds.length})</span>
            </button>
          )}
          {compareIds.length >= 2 && (
            <button
              type="button"
              onClick={() => setShowCompare((prev) => !prev)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0f1b33] hover:bg-[#172747] text-white text-sm font-semibold whitespace-nowrap shrink-0"
            >
              <GitCompare className="w-4 h-4 text-teal-300" />
              <span>Compare Selected ({compareIds.length})</span>
            </button>
          )}
        </div>
      </div>

      {inWorkspace && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs sm:text-sm text-slate-700">
            {workspace?.confirmedCareer ? (
              <span>
                Confirmed Target Career:{' '}
                <strong className="text-slate-900">{workspace.confirmedCareer.title}</strong>
                <span className="text-slate-500"> · {workspace.confirmedCareer.category}</span>
              </span>
            ) : (
              <span>
                No target career confirmed yet. Explore profiles below and click{' '}
                <strong className="text-slate-900">Confirm Target</strong> to lock in personalized radar, roadmaps, and prep.
              </span>
            )}
          </div>
          {workspace?.confirmedCareer && (
            <div className="flex items-center gap-3 text-xs font-semibold shrink-0">
              <Link to="/app/industry-radar" className="text-indigo-700 hover:underline whitespace-nowrap">
                Open Industry Radar
              </Link>
              <Link to="/app/study-planner" className="text-teal-700 hover:underline whitespace-nowrap">
                Build 7-Phase Roadmap
              </Link>
            </div>
          )}
        </div>
      )}

      {/* Search & Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-6 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search role, technology (e.g. Docker, SQL, PyTorch)..."
              aria-label="Search engineering careers"
              className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>

          <div className="md:col-span-3">
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value as 'All' | CareerCategory)}
              aria-label="Filter by career domain"
              className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-600"
            >
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat === 'All' ? 'All Domains (4)' : cat}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <select
              value={selectedSkillFilter}
              onChange={(e) => setSelectedSkillFilter(e.target.value)}
              aria-label="Filter by required skill"
              className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-600"
            >
              <option value="All">All Technical Skills</option>
              {catalog.skills.map((sk) => (
                <option key={sk.id} value={sk.id}>
                  {sk.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span className="font-mono tabular-nums">
            Showing {filteredCareers.length} of {careers.length} roles
          </span>
          <span>Select 2–3 careers to compare requirements side by side.</span>
        </div>
      </div>

      {/* Side-by-side Comparison Drawer/Table */}
      {showCompare && compareCareers.length >= 2 && (
        <section
          aria-label="Side-by-side career comparison"
          className="bg-white border border-indigo-200 rounded-xl p-5 space-y-4 shadow-sm"
        >
          <div className="flex items-center justify-between gap-4">
            <h3 className="font-display text-lg font-bold text-slate-900">
              Side-by-Side Career Comparison
            </h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setCompareIds([]);
                  setShowCompare(false);
                }}
                className="text-xs font-semibold text-slate-600 hover:text-slate-900 px-2.5 py-1.5 rounded border border-slate-200"
              >
                Clear All
              </button>
              <button
                type="button"
                onClick={() => setShowCompare(false)}
                aria-label="Close comparison"
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className="py-2.5 pr-4 text-xs font-semibold text-slate-500 uppercase w-44">
                    Dimension
                  </th>
                  {compareCareers.map((c) => (
                    <th key={c.id} className="py-2.5 px-3 font-display font-bold text-slate-900 min-w-[210px]">
                      {c.title}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 align-top">
                <tr>
                  <td className="py-3 pr-4 text-xs font-semibold text-slate-600">Domain</td>
                  {compareCareers.map((c) => (
                    <td key={c.id} className="py-3 px-3 text-xs text-indigo-700 font-medium">
                      {c.category}
                    </td>
                  ))}
                </tr>
                {workspace && (
                  <tr>
                    <td className="py-3 pr-4 text-xs font-semibold text-slate-600">
                      Est. Alignment
                    </td>
                    {compareCareers.map((c) => {
                      const m = workspace.matches.find((item) => item.careerId === c.id);
                      return (
                        <td key={c.id} className="py-3 px-3 font-mono text-xs font-semibold tabular-nums text-teal-700">
                          {m ? `${m.matchScore}% (${m.assessedRatio}% assessed)` : '—'}
                        </td>
                      );
                    })}
                  </tr>
                )}
                <tr>
                  <td className="py-3 pr-4 text-xs font-semibold text-slate-600">Required Skills</td>
                  {compareCareers.map((c) => (
                    <td key={c.id} className="py-3 px-3 text-xs text-slate-700 space-y-1">
                      {c.requiredSkills.map((req) => (
                        <div key={req.skillId} className="flex items-center justify-between gap-2">
                          <span>{skillsMap.get(req.skillId)?.name ?? req.skillId}</span>
                          <span className="font-mono text-slate-500 tabular-nums">
                            L{req.requiredLevel}
                          </span>
                        </div>
                      ))}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-3 pr-4 text-xs font-semibold text-slate-600">Technologies</td>
                  {compareCareers.map((c) => (
                    <td key={c.id} className="py-3 px-3 text-xs text-slate-600">
                      {c.technologies.join(' · ')}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-3 pr-4 text-xs font-semibold text-slate-600">Subjects</td>
                  {compareCareers.map((c) => (
                    <td key={c.id} className="py-3 px-3 text-xs text-slate-600">
                      {c.relevantSubjects.join(' · ')}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Career Cards Grid */}
      {filteredCareers.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-300 rounded-xl p-10 text-center space-y-2">
          <p className="font-semibold text-slate-800">No matching careers found</p>
          <p className="text-sm text-slate-500">
            Try clearing your skill filter or searching a broader engineering domain.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredCareers.map((career) => {
            const isSaved = Boolean(workspace?.savedCareerIds.includes(career.id));
            const isCompared = compareIds.includes(career.id);
            const match = workspace?.matches.find((m) => m.careerId === career.id);

            return (
              <div
                key={career.id}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4 hover:border-slate-300 transition-colors"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <p className="text-xs font-semibold text-indigo-700">{career.category}</p>
                      <h3 className="font-display text-lg font-bold text-slate-900">
                        <Link to={`${basePath}/${career.slug}`} className="hover:text-indigo-700">
                          {career.title}
                        </Link>
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleSaveToggle(career.id)}
                      aria-label={isSaved ? `Remove ${career.title} from saved careers` : `Save ${career.title}`}
                      className={`p-2 rounded-lg border transition-colors shrink-0 ${
                        isSaved
                          ? 'bg-teal-50 border-teal-300 text-teal-700'
                          : 'bg-white border-slate-200 text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      {isSaved ? <BookmarkCheck className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
                    </button>
                  </div>

                  <p className="text-sm text-slate-600 line-clamp-3 leading-relaxed">
                    {career.description}
                  </p>

                  <div className="text-xs text-slate-500 space-y-1">
                    <p className="font-medium text-slate-700">Core Stack</p>
                    <p className="truncate">{career.technologies.slice(0, 5).join(' · ')}</p>
                  </div>

                  {match && (
                    <div className="pt-1 flex items-center justify-between text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                      <span className="text-slate-600 font-sans">Est. Alignment</span>
                      <span className="font-bold text-teal-700">{match.matchScore}%</span>
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={isCompared}
                      onChange={() => toggleCompare(career.id)}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
                    />
                    <span>Compare</span>
                  </label>

                  <div className="flex flex-wrap items-center gap-3">
                    {inWorkspace && (
                      <button
                        type="button"
                        onClick={() => handleConfirmCareer(career.id, career.title)}
                        disabled={confirmingId === career.id}
                        className={`text-xs font-semibold whitespace-nowrap ${
                          confirmedCareerId === career.id
                            ? 'text-teal-700'
                            : 'text-slate-700 hover:text-indigo-700'
                        }`}
                      >
                        {confirmedCareerId === career.id
                          ? 'Confirmed Target'
                          : confirmingId === career.id
                            ? 'Confirming...'
                            : 'Confirm Target'}
                      </button>
                    )}
                    <Link
                      to={`${basePath}/${career.slug}`}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:text-indigo-800 whitespace-nowrap"
                    >
                      <span>Details</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  if (inWorkspace) {
    return (
      <AppShell
        title={selectedCareer ? selectedCareer.title : 'Career Exploration'}
        breadcrumb={selectedCareer ? `Career Catalogue / ${selectedCareer.title}` : 'SkillMirror / Career Catalogue'}
      >
        {actionMsg && (
          <div className="mb-4 p-3.5 rounded-lg bg-teal-50 border border-teal-200 text-teal-900 text-xs">
            {actionMsg}
          </div>
        )}
        {errorMsg && (
          <div className="mb-4 p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-900 text-xs">
            {errorMsg}
          </div>
        )}
        {content}
      </AppShell>
    );
  }

  return (
    <PublicShell>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        {errorMsg && (
          <div className="mb-4 p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-900 text-xs">
            {errorMsg}
          </div>
        )}
        {content}
      </div>
    </PublicShell>
  );
}

function CareerDetailView({
  career,
  basePath,
  skillsMap,
  resources,
  saved,
  isConfirmed,
  confirming,
  shortlisted,
  matchResult,
  onToggleSave,
  onConfirmCareer,
  onToggleShortlist,
  inWorkspace,
  isSignedIn,
}: {
  career: Career;
  basePath: string;
  skillsMap: Map<string, { id: string; name: string; prerequisites?: string[] }>;
  resources: Array<{
    id: string;
    title: string;
    provider: string;
    url: string;
    difficulty: string;
    resourceType: string;
    accessType: string;
    estimatedHours: number;
  }>;
  saved: boolean;
  isConfirmed: boolean;
  confirming: boolean;
  shortlisted: boolean;
  matchResult: {
    matchScore: number;
    assessedRequiredCount: number;
    totalRequiredCount: number;
    explanation: string;
    missingOrUnassessedSkills?: Array<{ skillName: string }>;
  } | null;
  onToggleSave: () => void;
  onConfirmCareer: () => void;
  onToggleShortlist: () => void;
  inWorkspace: boolean;
  isSignedIn: boolean;
}) {
  const prerequisiteNames = Array.from(
    new Set(
      career.requiredSkills.flatMap((req) =>
        (skillsMap.get(req.skillId)?.prerequisites ?? []).map((pid) => skillsMap.get(pid)?.name ?? pid),
      ),
    ),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link
          to={basePath}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Career Catalogue</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2.5">
          {inWorkspace && (
            <>
              <button
                type="button"
                onClick={onConfirmCareer}
                disabled={confirming || isConfirmed}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  isConfirmed
                    ? 'bg-teal-600 text-white'
                    : 'bg-[#0f1b33] hover:bg-[#172747] text-white'
                }`}
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {isConfirmed
                    ? 'Confirmed Target Career'
                    : confirming
                      ? 'Confirming...'
                      : 'Confirm Target Career'}
                </span>
              </button>
              <button
                type="button"
                onClick={onToggleShortlist}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  shortlisted
                    ? 'bg-indigo-50 border-indigo-300 text-indigo-800'
                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span>{shortlisted ? 'Shortlisted' : 'Shortlist'}</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onToggleSave}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg border text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
              saved
                ? 'bg-teal-50 border-teal-300 text-teal-800'
                : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50'
            }`}
          >
            {saved ? <BookmarkCheck className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
            <span>{saved ? 'Saved Career' : 'Save Career'}</span>
          </button>

          <Link
            to={isSignedIn ? `/app/skill-gap?career=${career.id}` : '/register'}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>{isSignedIn ? 'Analyze Skill Gap' : 'Sign Up to Analyze Gap'}</span>
          </Link>
        </div>
      </div>

      {/* Overview Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
          <div className="space-y-2 max-w-3xl">
            <p className="text-xs font-semibold uppercase tracking-widest text-indigo-700">
              {career.category}
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
              {career.title}
            </h1>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed">{career.description}</p>
            {matchResult && inWorkspace && (
              <p className="text-xs text-slate-700 pt-1 leading-relaxed">
                <strong className="text-slate-900">Why this fits your profile: </strong>
                {matchResult.explanation}
              </p>
            )}
          </div>

          {matchResult && inWorkspace && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 min-w-[240px] space-y-1.5">
              <p className="text-xs font-semibold text-slate-500">Estimated Profile Alignment</p>
              <p className="font-display text-2xl font-bold text-teal-700 font-mono tabular-nums">
                {matchResult.matchScore}%
              </p>
              <p className="text-xs text-slate-600">
                {matchResult.assessedRequiredCount}/{matchResult.totalRequiredCount} required skills assessed
              </p>
              {matchResult.missingOrUnassessedSkills && matchResult.missingOrUnassessedSkills.length > 0 && (
                <p className="text-[11px] text-amber-800 pt-1">
                  Missing/Unassessed: {matchResult.missingOrUnassessedSkills.slice(0, 3).map((s) => s.skillName).join(', ')}
                </p>
              )}
            </div>
          )}
        </div>

        <div className="pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs text-slate-600">
          <div>
            <span className="font-semibold text-slate-800">Core Technologies: </span>
            <span>{career.technologies.join(' · ')}</span>
          </div>
          <div>
            <span className="font-semibold text-slate-800">Specialisations: </span>
            <span>{career.specialisations.join(' · ')}</span>
          </div>
        </div>
      </div>

      {/* Required & Preferred Skills */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="font-display text-lg font-bold text-slate-900">
            Required Technical Skills ({career.requiredSkills.length})
          </h2>
          <div className="divide-y divide-slate-100">
            {career.requiredSkills.map((req) => (
              <div key={req.skillId} className="py-3 flex items-center justify-between gap-4 text-sm">
                <div>
                  <p className="font-semibold text-slate-800">
                    {skillsMap.get(req.skillId)?.name ?? req.skillId}
                  </p>
                  <p className="text-xs text-slate-500">
                    {req.importance} · Weight {req.weight}/3
                  </p>
                </div>
                <span className="font-mono text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2.5 py-1 rounded tabular-nums shrink-0">
                  Level {req.requiredLevel} ({PROFICIENCY_LABELS[req.requiredLevel]})
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="font-display text-lg font-bold text-slate-900">
            Preferred Skills & Core Responsibilities
          </h2>
          {career.preferredSkills.length > 0 && (
            <div className="space-y-2 pb-3 border-b border-slate-100">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Preferred Complementary Skills
              </p>
              <div className="divide-y divide-slate-100">
                {career.preferredSkills.map((pref) => (
                  <div key={pref.skillId} className="py-2 flex items-center justify-between text-sm">
                    <span className="text-slate-700">
                      {skillsMap.get(pref.skillId)?.name ?? pref.skillId}
                    </span>
                    <span className="font-mono text-xs text-slate-500 tabular-nums">
                      Target L{pref.requiredLevel} ({PROFICIENCY_LABELS[pref.requiredLevel]})
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Typical Engineering Responsibilities
            </p>
            <ul className="space-y-2 text-sm text-slate-700">
              {career.responsibilities.map((resp) => (
                <li key={resp} className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                  <span>{resp}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>

      {/* Prerequisites, Academic Subjects & Career Progression Stages */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <h2 className="font-display text-lg font-bold text-slate-900">Prerequisites & Subjects</h2>
          {prerequisiteNames.length > 0 && (
            <p className="text-xs text-slate-600">
              <strong className="text-slate-800">Foundational Prerequisites: </strong>
              {prerequisiteNames.join(' · ')}
            </p>
          )}
          <ul className="space-y-2 text-sm text-slate-700 list-disc pl-5">
            {career.relevantSubjects.map((sub) => (
              <li key={sub}>{sub}</li>
            ))}
          </ul>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <h2 className="font-display text-lg font-bold text-slate-900">Career Progression Stages</h2>
          <ol className="space-y-2.5 text-sm text-slate-700 list-decimal pl-5">
            <li>
              <strong>Intern / Entry-Level:</strong> Core foundations in{' '}
              {career.requiredSkills.slice(0, 2).map((r) => skillsMap.get(r.skillId)?.name ?? r.skillId).join(' & ')}.
            </li>
            <li>
              <strong>Mid-Level Engineer:</strong> Production systems, testing, and specialisation in{' '}
              {career.specialisations[0] ?? career.category}.
            </li>
            <li>
              <strong>Senior / Specialist:</strong> Architecture leadership across{' '}
              {career.specialisations.slice(0, 2).join(' and ') || career.technologies.slice(0, 3).join(', ')}.
            </li>
          </ol>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <h2 className="font-display text-lg font-bold text-slate-900">Suggested Practice Projects</h2>
          <ul className="space-y-2 text-sm text-slate-700 list-disc pl-5">
            {career.suggestedProjects.map((proj) => (
              <li key={proj}>{proj}</li>
            ))}
          </ul>
        </section>
      </div>

      {/* Verified Learning Resources */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <h2 className="font-display text-lg font-bold text-slate-900">
            Verified Learning Resources ({resources.length})
          </h2>
          {inWorkspace && (
            <Link to="/app/resources" className="text-xs font-semibold text-indigo-700 hover:underline">
              Open Full Resource Library
            </Link>
          )}
        </div>
        {resources.length === 0 ? (
          <p className="text-sm text-slate-500">
            Browse the full Resource Library to filter by individual required skills.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {resources.map((res) => (
              <div
                key={res.id}
                className="p-4 rounded-lg border border-slate-200 bg-slate-50/60 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1">
                  <p className="text-xs text-slate-500">
                    {res.provider} · {res.resourceType} · {res.difficulty}
                  </p>
                  <p className="font-semibold text-sm text-slate-900">{res.title}</p>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono text-slate-600 tabular-nums">
                    {res.accessType} · ~{res.estimatedHours}h
                  </span>
                  <a
                    href={res.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-indigo-700 hover:underline"
                  >
                    <span>Open Resource</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
