import React, { useMemo, useState } from 'react';
import {
  BriefcaseBusiness,
  CheckCircle2,
  ExternalLink,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { AppShell } from '../../components/AppShell.tsx';
import { useApp } from '../../context/AppContext.tsx';
import type { JobApplication, JobApplicationStatus, LiveJobListing } from '../../shared/types.ts';

const JOB_STATUSES: JobApplicationStatus[] = [
  'Saved',
  'Applied',
  'Assessment',
  'Interview',
  'Offer',
  'Rejected',
];

export function JobsPage() {
  const {
    workspace,
    refreshLiveJobs,
    trackJobApplication,
    updateTrackedJobStatus,
    removeTrackedJob,
  } = useApp();

  const applications = workspace?.jobApplications ?? [];
  const confirmedCareer = workspace?.confirmedCareer;

  const [query, setQuery] = useState(confirmedCareer?.title ?? '');
  const [jobTypeFilter, setJobTypeFilter] = useState<'all' | 'internship' | 'full-time' | 'remote'>('all');
  const [loadingJobs, setLoadingJobs] = useState(false);
  const [liveJobs, setLiveJobs] = useState<LiveJobListing[]>([]);
  const [sourceSummary, setSourceSummary] = useState<string[]>([]);
  const [lastVerifiedAt, setLastVerifiedAt] = useState<string | null>(null);
  const [feedNotice, setFeedNotice] = useState<string | null>(null);
  const [feedMeta, setFeedMeta] = useState<{
    sourceMode: string;
    filteredExpiredCount: number;
    deduplicatedCount: number;
  } | null>(null);
  const [hasFetched, setHasFetched] = useState(false);

  const [statusFilter, setStatusFilter] = useState<'ALL' | JobApplicationStatus>('ALL');
  const [showManualForm, setShowManualForm] = useState(false);
  const [manualEmployer, setManualEmployer] = useState('');
  const [manualRole, setManualRole] = useState('');
  const [manualLocation, setManualLocation] = useState('Remote / India');
  const [manualType, setManualType] = useState('Full-time');
  const [manualUrl, setManualUrl] = useState('');
  const [manualStatus, setManualStatus] = useState<JobApplicationStatus>('Saved');
  const [manualDeadline, setManualDeadline] = useState('');
  const [manualNotes, setManualNotes] = useState('');

  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [draftDeadlines, setDraftDeadlines] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const pipelineCounts = useMemo(() => {
    const map = new Map<JobApplicationStatus, number>();
    for (const s of JOB_STATUSES) map.set(s, 0);
    for (const app of applications) {
      map.set(app.status, (map.get(app.status) ?? 0) + 1);
    }
    return map;
  }, [applications]);

  const filteredApplications = useMemo(() => {
    if (statusFilter === 'ALL') return applications;
    return applications.filter((a) => a.status === statusFilter);
  }, [applications, statusFilter]);

  async function handleRefreshFeed(e?: React.FormEvent) {
    if (e) e.preventDefault();
    setLoadingJobs(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await refreshLiveJobs({
        query: query.trim(),
        jobTypeFilter,
        targetCareerTitle: confirmedCareer?.title ?? null,
      });
      setLiveJobs(Array.isArray(res.jobs) ? res.jobs : []);
      setSourceSummary(Array.isArray(res.sourceSummary) ? res.sourceSummary : []);
      setLastVerifiedAt(res.lastVerifiedAt ?? null);
      setFeedNotice(res.notice ?? null);
      setFeedMeta({
        sourceMode: res.sourceMode,
        filteredExpiredCount: res.filteredExpiredCount,
        deduplicatedCount: res.deduplicatedCount,
      });
      setHasFetched(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to fetch live jobs.');
    } finally {
      setLoadingJobs(false);
    }
  }

  async function handleTrackListing(job: LiveJobListing) {
    setErrorMsg(null);
    setNotice(null);
    try {
      await trackJobApplication({
        externalJobId: job.id,
        employer: job.employer,
        roleTitle: job.roleTitle,
        location: job.location,
        jobType: job.jobType,
        applyUrl: job.applyUrl,
        sourceName: job.sourceName,
        careerId: confirmedCareer?.id ?? '',
        status: 'Saved',
        deadline: job.expiresAt ? job.expiresAt.slice(0, 10) : '',
        lastVerifiedAt: job.lastVerifiedAt,
        notes: `Match ${job.matchScore}% · ${job.eligibilityNote}`,
        appliedAt: '',
      });
      setNotice(`Added "${job.roleTitle}" at ${job.employer} to your Application Pipeline.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to track job role.');
    }
  }

  async function handleManualAdd(e: React.FormEvent) {
    e.preventDefault();
    if (manualEmployer.trim().length < 2 || manualRole.trim().length < 2) {
      setErrorMsg('Please enter both employer name and role title.');
      return;
    }
    setErrorMsg(null);
    setNotice(null);
    try {
      const today = new Date().toISOString().slice(0, 10);
      await trackJobApplication({
        externalJobId: `manual-${Date.now()}`,
        employer: manualEmployer.trim(),
        roleTitle: manualRole.trim(),
        location: manualLocation.trim() || 'Not specified',
        jobType: manualType.trim() || 'Full-time',
        applyUrl: manualUrl.trim(),
        sourceName: 'Manual Entry',
        careerId: confirmedCareer?.id ?? '',
        status: manualStatus,
        deadline: manualDeadline,
        lastVerifiedAt: new Date().toISOString(),
        notes: manualNotes.trim(),
        appliedAt: manualStatus === 'Applied' ? today : '',
      });
      setManualEmployer('');
      setManualRole('');
      setManualUrl('');
      setManualDeadline('');
      setManualNotes('');
      setShowManualForm(false);
      setNotice('Tracked manual job application.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to add job application.');
    }
  }

  async function handleStatusChange(app: JobApplication, nextStatus: JobApplicationStatus) {
    setErrorMsg(null);
    try {
      const today = new Date().toISOString().slice(0, 10);
      await updateTrackedJobStatus(app, {
        status: nextStatus,
        appliedAt: nextStatus === 'Applied' && !app.appliedAt ? today : app.appliedAt,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update application status.');
    }
  }

  async function handleSaveAppMeta(app: JobApplication) {
    setErrorMsg(null);
    setNotice(null);
    try {
      await updateTrackedJobStatus(app, {
        notes: draftNotes[app.id] !== undefined ? draftNotes[app.id] : app.notes,
        deadline: draftDeadlines[app.id] !== undefined ? draftDeadlines[app.id] : app.deadline,
      });
      setNotice(`Updated notes/deadline for ${app.roleTitle}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save application updates.');
    }
  }

  return (
    <AppShell
      title="Live Jobs Hub & Application Tracker"
      breadcrumb="SkillMirror / Live Jobs & Internships"
      actions={
        <button
          type="button"
          onClick={() => setShowManualForm((prev) => !prev)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0f1b33] hover:bg-[#172747] text-white text-xs font-semibold whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{showManualForm ? 'Hide Manual Form' : 'Add Manual Application'}</span>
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

        {/* Section 1: Live Verified Job & Internship Feed */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                Live Verified Jobs &amp; Internships
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Fetches active listings from verified public feeds (Remotive, Arbeitnow, The Muse) with skill-match scoring and expired-post filtering.
              </p>
            </div>
            {confirmedCareer && (
              <span className="text-xs font-semibold text-indigo-700 shrink-0">
                Target Career: {confirmedCareer.title}
              </span>
            )}
          </div>

          <form onSubmit={handleRefreshFeed} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-5 space-y-1">
              <label htmlFor="jobs-search-query" className="block text-xs font-semibold text-slate-700">
                Role / Skill Keyword
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="jobs-search-query"
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="e.g. backend, python, react intern, security"
                  className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-slate-300 text-sm"
                />
              </div>
            </div>

            <div className="md:col-span-4 space-y-1">
              <span className="block text-xs font-semibold text-slate-700">Opportunity Type</span>
              <div className="grid grid-cols-4 gap-1 bg-slate-100 p-1 rounded-lg">
                {(['all', 'internship', 'full-time', 'remote'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setJobTypeFilter(t)}
                    className={`py-1.5 rounded-md text-xs font-semibold capitalize whitespace-nowrap ${
                      jobTypeFilter === t ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            <div className="md:col-span-3">
              <button
                type="submit"
                disabled={loadingJobs}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-semibold whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`w-4 h-4 ${loadingJobs ? 'animate-spin' : ''}`} />
                <span>{loadingJobs ? 'Fetching Live Roles...' : 'Refresh Live Jobs'}</span>
              </button>
            </div>
          </form>

          {hasFetched && (
            <div className="space-y-2">
              <div className="text-xs text-slate-500 font-mono flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>Sources checked: {(sourceSummary ?? []).join(' · ') || 'None'}</span>
                {feedMeta && (
                  <span>
                    · Mode: {feedMeta.sourceMode} · Filtered expired: {feedMeta.filteredExpiredCount} · Deduplicated:{' '}
                    {feedMeta.deduplicatedCount}
                  </span>
                )}
                {lastVerifiedAt && <span>· Verified: {new Date(lastVerifiedAt).toLocaleString()}</span>}
              </div>
              {feedNotice && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs">
                  {feedNotice}
                </div>
              )}
            </div>
          )}

          {!hasFetched ? (
            <div className="p-6 rounded-lg bg-slate-50 border border-slate-200 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-800">
                Click &ldquo;Refresh Live Jobs&rdquo; to query current openings
              </p>
              <p className="text-xs text-slate-600">
                Every listing is scored against your assessed SkillMirror skills and links directly to the source posting.
              </p>
            </div>
          ) : liveJobs.length === 0 ? (
            <div className="p-6 rounded-lg bg-slate-50 border border-slate-200 text-center text-xs text-slate-600">
              No active non-expired postings matched that keyword and filter right now. Try broadening your query or switching Opportunity Type to &ldquo;all&rdquo;.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {liveJobs.map((job) => {
                const alreadyTracked = applications.some(
                  (a) => a.externalJobId === job.id || (a.applyUrl && a.applyUrl === job.applyUrl),
                );
                return (
                  <article
                    key={job.id}
                    className="border border-slate-200 rounded-xl p-5 space-y-3 hover:border-slate-300"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="font-display text-base font-bold text-slate-900">
                          {job.roleTitle}
                        </h3>
                        <p className="text-xs text-slate-600 mt-0.5">
                          {job.employer} · {job.location} · {job.jobType}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="font-mono text-lg font-bold text-teal-700 tabular-nums">
                          {job.matchScore}%
                        </span>
                        <p className="text-[11px] text-slate-500">Skill Match</p>
                      </div>
                    </div>

                    <p className="text-xs text-slate-700 line-clamp-2">{job.descriptionExcerpt}</p>

                    <div className="text-xs text-slate-600 space-y-1">
                      <p>
                        <strong className="text-slate-800">Eligibility:</strong> {job.eligibilityNote}
                      </p>
                      {job.matchedSkills.length > 0 && (
                        <p className="text-teal-800">
                          <strong>Matched:</strong> {job.matchedSkills.join(' · ')}
                        </p>
                      )}
                      {job.missingSkills.length > 0 && (
                        <p className="text-amber-800">
                          <strong>Gap / Unassessed:</strong> {job.missingSkills.join(' · ')}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 text-xs">
                      <span className="font-mono text-slate-500">
                        {job.sourceName} · {job.postedAt ? job.postedAt.slice(0, 10) : 'Recent'}
                      </span>
                      <div className="flex items-center gap-3">
                        <a
                          href={job.applyUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-indigo-700 hover:underline"
                        >
                          <span>Apply Externally</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                        <button
                          type="button"
                          disabled={alreadyTracked}
                          onClick={() => handleTrackListing(job)}
                          className="px-3 py-1.5 rounded-lg bg-[#0f1b33] hover:bg-[#172747] disabled:bg-slate-200 disabled:text-slate-600 text-white font-semibold whitespace-nowrap shrink-0"
                        >
                          {alreadyTracked ? 'Tracked' : 'Track Role'}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Manual Application Form */}
        {showManualForm && (
          <form
            onSubmit={handleManualAdd}
            className="bg-white border border-indigo-200 rounded-xl p-6 space-y-4"
          >
            <h2 className="font-display text-base font-bold text-slate-900">
              Track External or Campus Job Application
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">Employer *</label>
                <input
                  type="text"
                  required
                  value={manualEmployer}
                  onChange={(e) => setManualEmployer(e.target.value)}
                  placeholder="e.g. Acme Cloud Systems"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">Role Title *</label>
                <input
                  type="text"
                  required
                  value={manualRole}
                  onChange={(e) => setManualRole(e.target.value)}
                  placeholder="e.g. Software Engineer Intern"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">Status</label>
                <select
                  value={manualStatus}
                  onChange={(e) => setManualStatus(e.target.value as JobApplicationStatus)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  {JOB_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">Location</label>
                <input
                  type="text"
                  value={manualLocation}
                  onChange={(e) => setManualLocation(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">Job Type</label>
                <input
                  type="text"
                  value={manualType}
                  onChange={(e) => setManualType(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">Deadline</label>
                <input
                  type="date"
                  value={manualDeadline}
                  onChange={(e) => setManualDeadline(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="md:col-span-2 space-y-1">
                <label className="block text-xs font-semibold text-slate-700">Application URL</label>
                <input
                  type="url"
                  value={manualUrl}
                  onChange={(e) => setManualUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">Notes</label>
                <input
                  type="text"
                  value={manualNotes}
                  onChange={(e) => setManualNotes(e.target.value)}
                  placeholder="Referral, assessment window, etc."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowManualForm(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
              >
                Save Application
              </button>
            </div>
          </form>
        )}

        {/* Section 2: Application Pipeline Tracker */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BriefcaseBusiness className="w-5 h-5 text-indigo-600" />
              <h2 className="font-display text-lg font-bold text-slate-900">
                Application Pipeline Tracker ({applications.length})
              </h2>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setStatusFilter('ALL')}
              className={`px-3 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap ${
                statusFilter === 'ALL'
                  ? 'bg-[#0f1b33] text-white border-[#0f1b33]'
                  : 'bg-white text-slate-700 border-slate-300'
              }`}
            >
              All ({applications.length})
            </button>
            {JOB_STATUSES.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap tabular-nums ${
                  statusFilter === st
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-slate-700 border-slate-300'
                }`}
              >
                {st} ({pipelineCounts.get(st) ?? 0})
              </button>
            ))}
          </div>

          {filteredApplications.length === 0 ? (
            <div className="p-6 rounded-lg bg-slate-50 border border-slate-200 text-center text-xs text-slate-600">
              No tracked applications in this stage yet. Track roles from Live Jobs above or add a manual application.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
              {filteredApplications.map((app) => {
                const currentNote = draftNotes[app.id] !== undefined ? draftNotes[app.id] : app.notes;
                const currentDeadline =
                  draftDeadlines[app.id] !== undefined ? draftDeadlines[app.id] : app.deadline;
                return (
                  <div key={app.id} className="p-4 space-y-3 bg-white">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                      <div>
                        <h3 className="font-display text-sm font-bold text-slate-900">
                          {app.roleTitle} — {app.employer}
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {app.location} · {app.jobType} · Source: {app.sourceName}
                          {app.appliedAt ? ` · Applied ${app.appliedAt}` : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <select
                          aria-label={`Status for ${app.roleTitle}`}
                          value={app.status}
                          onChange={(e) => handleStatusChange(app, e.target.value as JobApplicationStatus)}
                          className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold bg-white"
                        >
                          {JOB_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                        {app.applyUrl && (
                          <a
                            href={app.applyUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-2 rounded-lg border border-slate-200 text-indigo-700 hover:bg-slate-50"
                            aria-label={`Open link for ${app.roleTitle}`}
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => removeTrackedJob(app.id)}
                          aria-label={`Delete ${app.roleTitle}`}
                          className="p-2 rounded-lg border border-slate-200 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                      <div className="md:col-span-3">
                        <input
                          type="date"
                          aria-label={`Deadline for ${app.roleTitle}`}
                          value={currentDeadline}
                          onChange={(e) =>
                            setDraftDeadlines((prev) => ({ ...prev, [app.id]: e.target.value }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                        />
                      </div>
                      <div className="md:col-span-7">
                        <input
                          type="text"
                          aria-label={`Notes for ${app.roleTitle}`}
                          value={currentNote}
                          onChange={(e) =>
                            setDraftNotes((prev) => ({ ...prev, [app.id]: e.target.value }))
                          }
                          placeholder="Add interview prep notes, recruiter contacts, or round status..."
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                        />
                      </div>
                      <div className="md:col-span-2">
                        <button
                          type="button"
                          onClick={() => handleSaveAppMeta(app)}
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700"
                        >
                          Save Notes
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
