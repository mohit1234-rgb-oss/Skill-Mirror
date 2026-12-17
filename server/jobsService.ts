import crypto from 'node:crypto';
import { listCachedJobListings, upsertJobListingsCache } from '../src/db/repository.ts';
import { extractKeywordsFromJobDescription } from '../src/shared/industryRadar.ts';
import { resolveEffectiveSkillProficiency } from '../src/shared/skillHelpers.ts';
import type {
  LiveJobListing,
  SkillCatalogItem,
  StudentSkill,
} from '../src/shared/types.ts';

const FETCH_TIMEOUT_MS = 8000;
const MAX_POST_AGE_DAYS = 45;

// Hardcoded SSRF-safe public job API allowlist (no client-controlled URLs ever fetched)
const ALLOWED_JOB_FEED_HOSTS = new Set([
  'remotive.com',
  'www.arbeitnow.com',
  'www.themuse.com',
]);

export function isAllowlistedJobHost(urlStr: string): boolean {
  try {
    const u = new URL(urlStr);
    return u.protocol === 'https:' && ALLOWED_JOB_FEED_HOSTS.has(u.hostname);
  } catch {
    return false;
  }
}

export interface NormalizedExternalJob {
  id: string;
  employer: string;
  roleTitle: string;
  location: string;
  jobType: string;
  applyUrl: string;
  sourceName: string;
  postedAt: string;
  expiresAt: string;
  isExpired: boolean;
  lastVerifiedAt: string;
  descriptionExcerpt: string;
  requiredSkills: string[];
  isDirectEmployer: boolean;
}

function stripHtmlTags(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function computeIsExpired(postedAt: string, expiresAt: string, nowMs = Date.now()): boolean {
  if (expiresAt) {
    const expMs = Date.parse(expiresAt);
    if (Number.isFinite(expMs) && expMs < nowMs) return true;
  }
  if (postedAt) {
    const postMs = Date.parse(postedAt);
    if (Number.isFinite(postMs) && nowMs - postMs > MAX_POST_AGE_DAYS * 24 * 60 * 60 * 1000) {
      return true;
    }
  }
  return false;
}

export function deduplicateAndFilterJobs(
  jobs: NormalizedExternalJob[],
  nowMs = Date.now(),
): { activeJobs: NormalizedExternalJob[]; filteredExpiredCount: number; deduplicatedCount: number } {
  const seenKeys = new Set<string>();
  const seenUrls = new Set<string>();
  const activeJobs: NormalizedExternalJob[] = [];
  let filteredExpiredCount = 0;
  let deduplicatedCount = 0;

  for (const job of jobs) {
    const expired = job.isExpired || computeIsExpired(job.postedAt, job.expiresAt, nowMs);
    if (expired) {
      filteredExpiredCount += 1;
      continue;
    }
    if (!/^https?:\/\/.+/.test(job.applyUrl)) continue;

    const dedupeKey = `${job.employer.trim().toLowerCase()}::${job.roleTitle.trim().toLowerCase()}`;
    const canonicalUrl = job.applyUrl.split('?')[0].trim().toLowerCase();
    if (seenKeys.has(dedupeKey) || seenUrls.has(canonicalUrl)) {
      deduplicatedCount += 1;
      continue;
    }
    seenKeys.add(dedupeKey);
    seenUrls.add(canonicalUrl);
    activeJobs.push({ ...job, isExpired: false });
  }

  return { activeJobs, filteredExpiredCount, deduplicatedCount };
}

export function computeJobMatchForStudent(
  job: NormalizedExternalJob,
  studentSkills: StudentSkill[],
  targetCareerTitle?: string | null,
): LiveJobListing {
  const assessedMap = new Map<string, number>();
  for (const sk of studentSkills) {
    const resolved = resolveEffectiveSkillProficiency(sk);
    if (resolved.assessed && resolved.effectiveLevel > 0) {
      assessedMap.set(sk.skillName.toLowerCase(), resolved.effectiveLevel);
    }
  }

  const matchedSkills: string[] = [];
  const missingSkills: string[] = [];

  for (const req of job.requiredSkills) {
    const reqLower = req.toLowerCase();
    const hit = Array.from(assessedMap.keys()).some(
      (skName) => skName === reqLower || skName.includes(reqLower) || reqLower.includes(skName),
    );
    if (hit) matchedSkills.push(req);
    else missingSkills.push(req);
  }

  const baseSkillRatio =
    job.requiredSkills.length > 0 ? Math.round((matchedSkills.length / job.requiredSkills.length) * 100) : 50;
  const titleBoost =
    targetCareerTitle &&
    job.roleTitle.toLowerCase().includes(targetCareerTitle.split(' ')[0].toLowerCase())
      ? 10
      : 0;
  const matchScore = Math.min(100, baseSkillRatio + titleBoost);

  const eligibilityNote =
    job.requiredSkills.length === 0
      ? `Review full posting on ${job.sourceName} for role eligibility.`
      : matchedSkills.length === job.requiredSkills.length
        ? `Strong assessed match (${matchedSkills.length}/${job.requiredSkills.length} detected skills verified).`
        : `Matches ${matchedSkills.length}/${job.requiredSkills.length} detected skills; prepare ${missingSkills.slice(0, 3).join(', ')} before applying.`;

  return {
    ...job,
    matchedSkills,
    missingSkills,
    matchScore,
    eligibilityNote,
  };
}

async function fetchJsonWithTimeout(url: string): Promise<unknown> {
  if (!isAllowlistedJobHost(url)) {
    throw new Error('Blocked non-allowlisted external job feed URL');
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json', 'User-Agent': 'SkillMirror-CareerHub/1.0' },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function makeStableJobId(source: string, externalId: string): string {
  const hash = crypto.createHash('sha1').update(`${source}:${externalId}`).digest('hex').slice(0, 14);
  return `job-${hash}`;
}

export async function fetchLiveJobsAndInternships(params: {
  query: string;
  jobTypeFilter?: 'all' | 'internship' | 'full-time' | 'remote';
  studentSkills: StudentSkill[];
  skillsCatalog: SkillCatalogItem[];
  targetCareerTitle?: string | null;
}): Promise<{
  listings: LiveJobListing[];
  feedSourcesUsed: string[];
  filteredExpiredCount: number;
  deduplicatedCount: number;
  sourceMode: 'live' | 'cached' | 'unavailable';
  fetchedAt: string;
  notice: string | null;
}> {
  const cleanQuery = params.query.trim().slice(0, 80);
  const nowIso = new Date().toISOString();
  const rawCollected: NormalizedExternalJob[] = [];
  const feedSourcesUsed: string[] = [];

  const remotiveUrl = new URL('https://remotive.com/api/remote-jobs');
  remotiveUrl.searchParams.set('limit', '20');
  if (cleanQuery) remotiveUrl.searchParams.set('search', cleanQuery);

  const arbeitnowUrl = 'https://www.arbeitnow.com/api/job-board-api';
  const museUrl = new URL('https://www.themuse.com/api/public/jobs');
  museUrl.searchParams.set('page', '1');
  if (params.jobTypeFilter === 'internship') {
    museUrl.searchParams.set('level', 'Internship');
  }

  const [remotiveRes, arbeitnowRes, museRes] = await Promise.allSettled([
    fetchJsonWithTimeout(remotiveUrl.toString()),
    fetchJsonWithTimeout(arbeitnowUrl),
    fetchJsonWithTimeout(museUrl.toString()),
  ]);

  if (remotiveRes.status === 'fulfilled') {
    const payload = remotiveRes.value as { jobs?: Array<Record<string, unknown>> };
    const jobs = Array.isArray(payload?.jobs) ? payload.jobs : [];
    if (jobs.length > 0) feedSourcesUsed.push('Remotive API');
    for (const j of jobs.slice(0, 20)) {
      const title = String(j.title ?? '').trim();
      const company = String(j.company_name ?? '').trim();
      const url = String(j.url ?? '').trim();
      const desc = stripHtmlTags(String(j.description ?? '')).slice(0, 420);
      const tags = Array.isArray(j.tags) ? j.tags.map((t) => String(t)) : [];
      const extracted = extractKeywordsFromJobDescription(`${title} ${tags.join(' ')} ${desc}`, params.skillsCatalog);
      const postedAt = String(j.publication_date ?? nowIso);
      const expiresAt = new Date(Date.parse(postedAt || nowIso) + 35 * 86400 * 1000).toISOString();
      if (!title || !company || !/^https?:\/\//.test(url)) continue;
      rawCollected.push({
        id: makeStableJobId('remotive', String(j.id ?? url)),
        employer: company.slice(0, 140),
        roleTitle: title.slice(0, 160),
        location: String(j.candidate_required_location || 'Remote').slice(0, 120),
        jobType: String(j.job_type || 'Full-Time').slice(0, 60),
        applyUrl: url.slice(0, 400),
        sourceName: 'Remotive',
        postedAt,
        expiresAt,
        isExpired: false,
        lastVerifiedAt: nowIso,
        descriptionExcerpt: desc || `${title} at ${company}`,
        requiredSkills: extracted.slice(0, 8),
        isDirectEmployer: false,
      });
    }
  }

  if (arbeitnowRes.status === 'fulfilled') {
    const payload = arbeitnowRes.value as { data?: Array<Record<string, unknown>> };
    const jobs = Array.isArray(payload?.data) ? payload.data : [];
    if (jobs.length > 0) feedSourcesUsed.push('Arbeitnow API');
    for (const j of jobs.slice(0, 20)) {
      const title = String(j.title ?? '').trim();
      const company = String(j.company_name ?? '').trim();
      const url = String(j.url ?? '').trim();
      const desc = stripHtmlTags(String(j.description ?? '')).slice(0, 420);
      const tags = Array.isArray(j.tags) ? j.tags.map((t) => String(t)) : [];
      const extracted = extractKeywordsFromJobDescription(`${title} ${tags.join(' ')} ${desc}`, params.skillsCatalog);
      const createdAtUnix = typeof j.created_at === 'number' ? j.created_at * 1000 : Date.now();
      const postedAt = new Date(createdAtUnix).toISOString();
      const expiresAt = new Date(createdAtUnix + 35 * 86400 * 1000).toISOString();
      if (!title || !company || !/^https?:\/\//.test(url)) continue;
      rawCollected.push({
        id: makeStableJobId('arbeitnow', String(j.slug ?? url)),
        employer: company.slice(0, 140),
        roleTitle: title.slice(0, 160),
        location: (j.remote ? 'Remote · ' : '') + String(j.location || 'Hybrid / Onsite').slice(0, 100),
        jobType: Array.isArray(j.job_types) && j.job_types[0] ? String(j.job_types[0]) : 'Full-Time',
        applyUrl: url.slice(0, 400),
        sourceName: 'Arbeitnow',
        postedAt,
        expiresAt,
        isExpired: false,
        lastVerifiedAt: nowIso,
        descriptionExcerpt: desc || `${title} at ${company}`,
        requiredSkills: extracted.slice(0, 8),
        isDirectEmployer: false,
      });
    }
  }

  if (museRes.status === 'fulfilled') {
    const payload = museRes.value as { results?: Array<Record<string, unknown>> };
    const jobs = Array.isArray(payload?.results) ? payload.results : [];
    if (jobs.length > 0) feedSourcesUsed.push('The Muse API');
    for (const j of jobs.slice(0, 20)) {
      const title = String(j.name ?? '').trim();
      const companyObj = j.company as { name?: string } | undefined;
      const company = String(companyObj?.name ?? '').trim();
      const refs = j.refs as { landing_page?: string } | undefined;
      const url = String(refs?.landing_page ?? '').trim();
      const desc = stripHtmlTags(String(j.contents ?? '')).slice(0, 420);
      const locs = Array.isArray(j.locations)
        ? (j.locations as Array<{ name?: string }>).map((l) => l.name).filter(Boolean).join(', ')
        : 'Various';
      const levels = Array.isArray(j.levels)
        ? (j.levels as Array<{ name?: string }>).map((l) => l.name).filter(Boolean).join(', ')
        : 'Entry / Full-Time';
      const extracted = extractKeywordsFromJobDescription(`${title} ${desc}`, params.skillsCatalog);
      const postedAt = String(j.publication_date ?? nowIso);
      const expiresAt = new Date(Date.parse(postedAt || nowIso) + 35 * 86400 * 1000).toISOString();
      if (!title || !company || !/^https?:\/\//.test(url)) continue;
      rawCollected.push({
        id: makeStableJobId('themuse', String(j.id ?? url)),
        employer: company.slice(0, 140),
        roleTitle: title.slice(0, 160),
        location: (locs || 'Various').slice(0, 120),
        jobType: (levels || 'Full-Time').slice(0, 60),
        applyUrl: url.slice(0, 400),
        sourceName: 'The Muse',
        postedAt,
        expiresAt,
        isExpired: false,
        lastVerifiedAt: nowIso,
        descriptionExcerpt: desc || `${title} at ${company}`,
        requiredSkills: extracted.slice(0, 8),
        isDirectEmployer: false,
      });
    }
  }

  let sourceMode: 'live' | 'cached' | 'unavailable' = 'live';
  let workingPool = rawCollected;
  let notice: string | null = null;

  if (workingPool.length === 0) {
    const cachedRows = await listCachedJobListings(40);
    if (cachedRows.length > 0) {
      sourceMode = 'cached';
      notice = 'Live job feeds are temporarily rate-limited or unreachable. Showing recently cached verified listings.';
      workingPool = cachedRows
        .map((row) => {
          try {
            return JSON.parse(row.rawJson) as NormalizedExternalJob;
          } catch {
            return null;
          }
        })
        .filter((x): x is NormalizedExternalJob => x !== null);
    } else {
      sourceMode = 'unavailable';
      notice = 'Live job feeds could not be reached right now and no cached listings are stored yet. You can still add and track manual applications below.';
    }
  } else {
    await upsertJobListingsCache(
      workingPool.map((item) => ({
        id: item.id,
        sourceName: item.sourceName,
        employer: item.employer,
        roleTitle: item.roleTitle,
        location: item.location,
        jobType: item.jobType,
        applyUrl: item.applyUrl,
        postedAt: item.postedAt,
        expiresAt: item.expiresAt,
        isExpired: item.isExpired ? 1 : 0,
        lastVerifiedAt: item.lastVerifiedAt,
        rawJson: JSON.stringify(item),
      })),
    );
  }

  const { activeJobs, filteredExpiredCount, deduplicatedCount } = deduplicateAndFilterJobs(workingPool);

  // Filter by query & jobTypeFilter if present
  const queryTokens = cleanQuery.toLowerCase().split(/\s+/).filter((t) => t.length >= 2);
  let filtered = activeJobs;
  if (queryTokens.length > 0) {
    const queryMatched = activeJobs.filter((j) => {
      const hay = `${j.roleTitle} ${j.employer} ${j.requiredSkills.join(' ')} ${j.descriptionExcerpt}`.toLowerCase();
      return queryTokens.some((tok) => hay.includes(tok));
    });
    if (queryMatched.length > 0) filtered = queryMatched;
  }

  if (params.jobTypeFilter === 'internship') {
    const internOnly = filtered.filter((j) => /intern|trainee|apprentice|co-op/i.test(`${j.roleTitle} ${j.jobType}`));
    if (internOnly.length > 0) filtered = internOnly;
  } else if (params.jobTypeFilter === 'remote') {
    const remoteOnly = filtered.filter((j) => /remote/i.test(`${j.location} ${j.jobType}`));
    if (remoteOnly.length > 0) filtered = remoteOnly;
  }

  const listings = filtered
    .map((j) => computeJobMatchForStudent(j, params.studentSkills, params.targetCareerTitle))
    .sort((a, b) => b.matchScore - a.matchScore || b.postedAt.localeCompare(a.postedAt))
    .slice(0, 24);

  return {
    listings,
    feedSourcesUsed,
    filteredExpiredCount,
    deduplicatedCount,
    sourceMode,
    fetchedAt: nowIso,
    notice,
  };
}
