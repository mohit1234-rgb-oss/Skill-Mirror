import React, { useMemo, useState } from 'react';
import { Bookmark, BookmarkCheck, CheckCircle2, Circle, ExternalLink, Search } from 'lucide-react';
import { AppShell } from '../../components/AppShell.tsx';
import { useApp } from '../../context/AppContext.tsx';
import type { ResourceAccessType, ResourceType } from '../../shared/types.ts';

export function ResourcesPage() {
  const { workspace, publicCatalog, toggleResourceBookmark, toggleResourceCompleted } = useApp();
  const catalog = workspace?.catalog ?? publicCatalog;

  const [searchTerm, setSearchTerm] = useState('');
  const [skillFilter, setSkillFilter] = useState('All');
  const [careerFilter, setCareerFilter] = useState('All');
  const [typeFilter, setTypeFilter] = useState<'All' | ResourceType>('All');
  const [difficultyFilter, setDifficultyFilter] = useState<'All' | 'Beginner' | 'Intermediate' | 'Advanced'>('All');
  const [accessFilter, setAccessFilter] = useState<'All' | ResourceAccessType>('All');
  const [bookmarkedOnly, setBookmarkedOnly] = useState(false);
  const [busyResourceIds, setBusyResourceIds] = useState<Record<string, boolean>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const bookmarkedSet = new Set(workspace?.bookmarkedResourceIds ?? []);
  const completedSet = new Set(workspace?.completedResourceIds ?? []);

  async function handleToggleBookmark(resourceId: string) {
    if (busyResourceIds[resourceId]) return;
    setErrorMsg(null);
    setBusyResourceIds((prev) => ({ ...prev, [resourceId]: true }));
    try {
      await toggleResourceBookmark(resourceId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update bookmark.');
    } finally {
      setBusyResourceIds((prev) => {
        const next = { ...prev };
        delete next[resourceId];
        return next;
      });
    }
  }

  async function handleToggleCompleted(resource: (typeof catalog.resources)[number]) {
    if (busyResourceIds[resource.id]) return;
    setErrorMsg(null);
    setBusyResourceIds((prev) => ({ ...prev, [resource.id]: true }));
    try {
      await toggleResourceCompleted(resource);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update resource completion.');
    } finally {
      setBusyResourceIds((prev) => {
        const next = { ...prev };
        delete next[resource.id];
        return next;
      });
    }
  }
  const skillsMap = useMemo(
    () => new Map(catalog.skills.map((s) => [s.id, s.name])),
    [catalog.skills],
  );

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return catalog.resources.filter((res) => {
      if (bookmarkedOnly && !bookmarkedSet.has(res.id)) return false;
      if (skillFilter !== 'All' && !res.skillIds.includes(skillFilter)) return false;
      if (careerFilter !== 'All' && !res.careerIds.includes(careerFilter)) return false;
      if (typeFilter !== 'All' && res.resourceType !== typeFilter) return false;
      if (difficultyFilter !== 'All' && res.difficulty !== difficultyFilter) return false;
      if (accessFilter !== 'All' && res.accessType !== accessFilter) return false;
      if (!q) return true;
      return (
        res.title.toLowerCase().includes(q) ||
        res.provider.toLowerCase().includes(q) ||
        res.description.toLowerCase().includes(q)
      );
    });
  }, [
    accessFilter,
    bookmarkedOnly,
    bookmarkedSet,
    careerFilter,
    catalog.resources,
    difficultyFilter,
    searchTerm,
    skillFilter,
    typeFilter,
  ]);

  return (
    <AppShell
      title="Verified Learning Resource Library"
      breadcrumb="SkillMirror / Learning Resources"
      actions={
        <span className="font-mono text-xs text-teal-700 font-semibold tabular-nums">
          {completedSet.size} completed · {bookmarkedSet.size} bookmarked
        </span>
      }
    >
      <div className="space-y-6">
        {errorMsg && (
          <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-900 text-xs">
            {errorMsg}
          </div>
        )}

        {/* Filter Controls */}
        <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-4 relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search title, provider, topic..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div className="md:col-span-2">
              <select
                value={skillFilter}
                onChange={(e) => setSkillFilter(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs bg-white"
              >
                <option value="All">All Skills</option>
                {catalog.skills.map((sk) => (
                  <option key={sk.id} value={sk.id}>
                    {sk.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-2">
              <select
                value={careerFilter}
                onChange={(e) => setCareerFilter(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs bg-white"
              >
                <option value="All">All Careers</option>
                {catalog.careers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-2">
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as 'All' | ResourceType)}
                className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs bg-white"
              >
                <option value="All">All Formats</option>
                {['Documentation', 'Course', 'Video Tutorial', 'Book', 'Coding Practice', 'Technical Article', 'Project Guide'].map(
                  (t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ),
                )}
              </select>
            </div>
            <div className="md:col-span-2">
              <select
                value={difficultyFilter}
                onChange={(e) => setDifficultyFilter(e.target.value as typeof difficultyFilter)}
                className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs bg-white"
              >
                <option value="All">All Levels</option>
                <option value="Beginner">Beginner</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Advanced">Advanced</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <select
                value={accessFilter}
                onChange={(e) => setAccessFilter(e.target.value as 'All' | ResourceAccessType)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
              >
                <option value="All">All Access Types</option>
                <option value="Free">Free</option>
                <option value="Free Audit / Paid Certificate">Free Audit / Paid Certificate</option>
                <option value="Freemium">Freemium</option>
                <option value="Paid">Paid</option>
              </select>

              <label className="inline-flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={bookmarkedOnly}
                  onChange={(e) => setBookmarkedOnly(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>Bookmarked only</span>
              </label>
            </div>

            <span className="font-mono text-slate-500 tabular-nums">
              Showing {filtered.length} of {catalog.resources.length} verified resources
            </span>
          </div>
        </section>

        {/* Resource Cards */}
        {filtered.length === 0 ? (
          <div className="bg-white border border-dashed border-slate-300 rounded-xl p-10 text-center text-sm text-slate-500">
            No learning resources match these filters.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {filtered.map((res) => {
              const bookmarked = bookmarkedSet.has(res.id);
              const completed = completedSet.has(res.id);

              return (
                <article
                  key={res.id}
                  className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <p className="text-xs font-medium text-indigo-700">
                          {res.provider} · {res.resourceType} · {res.difficulty}
                        </p>
                        <h2 className="font-display text-base font-bold text-slate-900">
                          {res.title}
                        </h2>
                      </div>
                      <button
                        type="button"
                        disabled={Boolean(busyResourceIds[res.id])}
                        onClick={() => handleToggleBookmark(res.id)}
                        aria-label={bookmarked ? `Remove bookmark for ${res.title}` : `Bookmark ${res.title}`}
                        className={`p-2 rounded-lg border shrink-0 disabled:opacity-50 ${
                          bookmarked
                            ? 'bg-indigo-50 border-indigo-300 text-indigo-700'
                            : 'bg-white border-slate-200 text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        {bookmarked ? (
                          <BookmarkCheck className="w-4 h-4" />
                        ) : (
                          <Bookmark className="w-4 h-4" />
                        )}
                      </button>
                    </div>

                    <p className="text-xs text-slate-600 leading-relaxed">{res.description}</p>

                    <p className="text-xs text-slate-500">
                      <span className="font-semibold text-slate-700">Skills: </span>
                      {res.skillIds.map((id) => skillsMap.get(id) ?? id).join(' · ')}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <span className="font-mono text-slate-600 tabular-nums">
                      {res.accessType} · ~{res.estimatedHours}h
                    </span>

                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        disabled={Boolean(busyResourceIds[res.id])}
                        onClick={() => handleToggleCompleted(res)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 ${
                          completed
                            ? 'bg-teal-50 border-teal-300 text-teal-800'
                            : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {completed ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-teal-700" />
                        ) : (
                          <Circle className="w-3.5 h-3.5 text-slate-400" />
                        )}
                        <span>{completed ? 'Completed' : 'Mark Complete'}</span>
                      </button>

                      <a
                        href={res.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-indigo-700 hover:underline whitespace-nowrap shrink-0"
                      >
                        <span>Visit</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
