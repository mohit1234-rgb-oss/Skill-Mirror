import { z } from 'zod';
import { getCachedIndustryIntel, upsertIndustryIntelCache } from '../src/db/repository.ts';
import type {
  IndustryIntelligenceReport,
  IndustrySourceCitation,
} from '../src/shared/types.ts';
import {
  classifyGeminiError,
  getGeminiClient,
  runGeminiInteractionWithFallback,
} from './geminiClient.ts';

const GEMINI_SEARCH_TIMEOUT_MS = 40000;

const industrySchema = z.object({
  summary: z.string().min(10).max(1200),
  coreIndustrySkills: z.array(z.string().max(100)).min(2).max(12),
  emergingSkills: z.array(z.string().max(100)).max(10),
  employerExpectations: z.array(z.string().max(240)).min(1).max(8),
  qualificationsAndPrereqs: z.array(z.string().max(240)).max(8),
  careerStages: z.array(z.string().max(240)).max(6),
});

function extractCitedSourcesFromInteraction(interaction: unknown): IndustrySourceCitation[] {
  const byUrl = new Map<string, IndustrySourceCitation>();
  const steps = (interaction as { steps?: unknown[] } | null)?.steps ?? [];
  for (const step of steps) {
    if (!step || typeof step !== 'object') continue;
    const s = step as { type?: string; content?: unknown[] };
    if (s.type !== 'model_output' || !Array.isArray(s.content)) continue;
    for (const block of s.content) {
      if (!block || typeof block !== 'object') continue;
      const b = block as { type?: string; annotations?: unknown[] };
      if (b.type !== 'text' || !Array.isArray(b.annotations)) continue;
      for (const ann of b.annotations) {
        if (!ann || typeof ann !== 'object') continue;
        const a = ann as { type?: string; url?: string; title?: string };
        if (a.type === 'url_citation' && typeof a.url === 'string' && /^https?:\/\/.+/.test(a.url)) {
          if (!byUrl.has(a.url)) {
            let fallbackTitle = a.url;
            try {
              fallbackTitle = new URL(a.url).hostname;
            } catch {
              // ignore URL parse issues
            }
            byUrl.set(a.url, {
              url: a.url,
              title: (typeof a.title === 'string' && a.title.trim()) || fallbackTitle,
            });
          }
        }
      }
    }
  }
  return Array.from(byUrl.values()).slice(0, 10);
}

function parseJsonFromOutputText(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate) as Record<string, unknown>;
  } catch {
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        return JSON.parse(candidate.slice(firstBrace, lastBrace + 1)) as Record<string, unknown>;
      } catch {
        return null;
      }
    }
    return null;
  }
}

function buildUnavailableReport(input: {
  careerId: string;
  careerTitle: string;
  locationScope: string;
  technologies: string[];
  reason: string;
  sourceMode: 'unavailable-no-key' | 'unavailable-quota' | 'unavailable-error';
}): IndustryIntelligenceReport {
  return {
    careerId: input.careerId,
    careerTitle: input.careerTitle,
    locationScope: input.locationScope,
    summary: input.reason,
    coreIndustrySkills: input.technologies.slice(0, 8),
    emergingSkills: [],
    employerExpectations: [
      'Live web employer expectations could not be retrieved right now. Use catalog core skills and paste a real job description below for exact keyword comparison.',
    ],
    qualificationsAndPrereqs: [],
    careerStages: [],
    sources: [],
    sourceMode: input.sourceMode,
    lastVerifiedAt: new Date().toISOString(),
    disclaimer:
      'No live search sources were retrieved for this lookup. SkillMirror never fabricates salary ranges, market statistics, or external citation links.',
  };
}

export async function fetchLiveIndustryIntelligence(input: {
  careerId: string;
  careerTitle: string;
  careerCategory: string;
  technologies: string[];
  locationScope?: string;
  forceRefresh?: boolean;
}): Promise<IndustryIntelligenceReport> {
  const locationScope = (input.locationScope || 'Global / India Tech Hiring').trim();
  const cacheKey = `${input.careerId}__${locationScope.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`.slice(0, 120);

  const cached = await getCachedIndustryIntel(cacheKey, 24);
  if (cached && !cached.stale && !input.forceRefresh) {
    try {
      const parsed = JSON.parse(cached.row.reportJson) as IndustryIntelligenceReport;
      return {
        ...parsed,
        sourceMode: 'cached',
      };
    } catch {
      // fall through to live query
    }
  }

  const ai = getGeminiClient();
  if (!ai) {
    if (cached) {
      try {
        const parsed = JSON.parse(cached.row.reportJson) as IndustryIntelligenceReport;
        return { ...parsed, sourceMode: 'cached' };
      } catch {
        // fall through
      }
    }
    return buildUnavailableReport({
      careerId: input.careerId,
      careerTitle: input.careerTitle,
      locationScope,
      technologies: input.technologies,
      sourceMode: 'unavailable-no-key',
      reason: `Live Google Search industry intelligence is unavailable (Gemini API key not configured). Showing SkillMirror's verified catalog baseline for ${input.careerTitle}.`,
    });
  }

  try {
    const prompt = `Search current 2025-2026 hiring requirements, skills, emerging technologies, prerequisites/qualifications, and career progression stages for "${input.careerTitle}" (${input.careerCategory}) in ${locationScope}.
Return ONLY a valid JSON object (no markdown commentary outside the JSON) with these exact keys:
- "summary": 2-3 sentence factual overview of current employer expectations (do NOT invent salary numbers or hiring counts)
- "coreIndustrySkills": string[] (6-10 specific core skills employers actively require)
- "emergingSkills": string[] (3-6 emerging tools or practices gaining adoption)
- "employerExpectations": string[] (3-5 concrete expectations like testing, production deployment, portfolio depth)
- "qualificationsAndPrereqs": string[] (2-4 typical degree/prerequisite/certification expectations for entry-level candidates)
- "careerStages": string[] (3-4 progression stages from Entry/Intern -> Junior -> Mid -> Senior)`;

    const { interaction } = await runGeminiInteractionWithFallback({
      ai,
      timeoutMs: GEMINI_SEARCH_TIMEOUT_MS,
      buildRequest: (model) => ({
        model,
        system_instruction:
          'You are an engineering career research analyst. Use Google Search grounding to retrieve real, current employer skill expectations. Never fabricate salaries, hiring percentages, or URLs.',
        input: prompt,
        tools: [{ type: 'google_search' }],
        store: false,
      }),
    });

    const sources = extractCitedSourcesFromInteraction(interaction);
    const rawJson = parseJsonFromOutputText(interaction.output_text ?? '');
    const validated = rawJson ? industrySchema.safeParse(rawJson) : null;

    if (!validated || !validated.success) {
      if (cached) {
        const parsedCached = JSON.parse(cached.row.reportJson) as IndustryIntelligenceReport;
        return { ...parsedCached, sourceMode: 'cached' };
      }
      return buildUnavailableReport({
        careerId: input.careerId,
        careerTitle: input.careerTitle,
        locationScope,
        technologies: input.technologies,
        sourceMode: 'unavailable-error',
        reason: `Live search did not return structured industry output right now for ${input.careerTitle}. Showing catalog baseline instead.`,
      });
    }

    const report: IndustryIntelligenceReport = {
      careerId: input.careerId,
      careerTitle: input.careerTitle,
      locationScope,
      summary: validated.data.summary,
      coreIndustrySkills: validated.data.coreIndustrySkills,
      emergingSkills: validated.data.emergingSkills,
      employerExpectations: validated.data.employerExpectations,
      qualificationsAndPrereqs: validated.data.qualificationsAndPrereqs,
      careerStages: validated.data.careerStages,
      sources,
      sourceMode: 'live-search',
      lastVerifiedAt: new Date().toISOString(),
      disclaimer:
        'Grounded via live Google Search citations retrieved at verification time. Always inspect linked source articles directly; SkillMirror does not fabricate salaries or hiring guarantees.',
    };

    await upsertIndustryIntelCache({
      careerId: cacheKey,
      careerTitle: input.careerTitle,
      locationScope,
      reportJson: JSON.stringify(report),
      sourceMode: 'live-search',
    });

    return report;
  } catch (err) {
    console.warn('Live industry intelligence fallback:', err instanceof Error ? err.message : String(err));
    if (cached) {
      try {
        const parsed = JSON.parse(cached.row.reportJson) as IndustryIntelligenceReport;
        return { ...parsed, sourceMode: 'cached' };
      } catch {
        // ignore parse failure
      }
    }
    const category = classifyGeminiError(err);
    return buildUnavailableReport({
      careerId: input.careerId,
      careerTitle: input.careerTitle,
      locationScope,
      technologies: input.technologies,
      sourceMode: category === 'quota' ? 'unavailable-quota' : 'unavailable-error',
      reason:
        category === 'quota'
          ? `Live Google Search quota exceeded on your current Gemini API key tier for ${input.careerTitle}. Manage quota or select a billing-enabled key in Settings > Secrets. Showing SkillMirror's verified catalog baseline.`
          : category === 'invalid-key'
            ? `The configured Gemini API key was rejected when querying live search for ${input.careerTitle}. Check Settings > Secrets. Showing verified catalog baseline.`
            : `Unable to reach live industry search right now for ${input.careerTitle}. Showing verified catalog technologies.`,
    });
  }
}
