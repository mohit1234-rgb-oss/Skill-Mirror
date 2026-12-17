import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import type {
  CareerMatchResult,
  SkillGapReport,
  StudentProfile,
  StudentSkill,
  StudyPlan,
} from '../src/shared/types.ts';
import { PROFICIENCY_LABELS } from '../src/shared/types.ts';

export type AssistantMode =
  | 'career-explain'
  | 'gap-roadmap'
  | 'concept-tutor'
  | 'project-ideas'
  | 'plan-review'
  | 'general';

export interface AssistantResponsePayload {
  mode: 'gemini' | 'deterministic-fallback';
  modelUsed: string;
  summary: string;
  keyInsights: string[];
  nextSteps: string[];
  projectIdeas: string[];
  conceptBreakdown: string;
  disclaimer: string;
}

const aiResponseSchema = z.object({
  summary: z.string().min(10).max(1200),
  keyInsights: z.array(z.string().max(400)).min(1).max(6),
  nextSteps: z.array(z.string().max(400)).min(1).max(6),
  projectIdeas: z.array(z.string().max(400)).max(4),
  conceptBreakdown: z.string().max(1600),
});

// Per-user sliding window rate limiter (20 requests per 15 minutes)
const rateBuckets = new Map<string, number[]>();
const RATE_LIMIT_MAX = 20;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const GEMINI_TIMEOUT_MS = 18000;

export function checkAiRateLimit(userId: string): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  if (rateBuckets.size > 2000) {
    for (const [k, v] of rateBuckets.entries()) {
      const active = v.filter((t) => now - t < RATE_WINDOW_MS);
      if (active.length === 0) rateBuckets.delete(k);
      else rateBuckets.set(k, active);
    }
  }
  const timestamps = (rateBuckets.get(userId) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  if (timestamps.length >= RATE_LIMIT_MAX) {
    const oldest = timestamps[0];
    const retryAfterSeconds = Math.max(1, Math.ceil((RATE_WINDOW_MS - (now - oldest)) / 1000));
    rateBuckets.set(userId, timestamps);
    return { allowed: false, retryAfterSeconds };
  }
  timestamps.push(now);
  rateBuckets.set(userId, timestamps);
  return { allowed: true, retryAfterSeconds: 0 };
}

function stripJsonCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

function getGeminiClient(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY' || key.length < 12) {
    return null;
  }
  return new GoogleGenAI({
    apiKey: key,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export interface AssistantContext {
  prompt: string;
  assistantMode: AssistantMode;
  profile: StudentProfile | null;
  skills: StudentSkill[];
  topMatches: CareerMatchResult[];
  gapReport: SkillGapReport | null;
  activePlan: StudyPlan | null;
}

function buildDeterministicFallback(ctx: AssistantContext, reason: string): AssistantResponsePayload {
  const topMatch = ctx.topMatches[0];
  const gapReport = ctx.gapReport;
  const assessedSkills = ctx.skills.filter((s) => s.assessed && s.proficiency > 0);
  const unassessedSkills = ctx.skills.filter((s) => !s.assessed || s.proficiency === 0);

  const keyInsights: string[] = [];
  if (assessedSkills.length > 0) {
    keyInsights.push(
      `Your assessed strengths currently include ${assessedSkills
        .slice(0, 4)
        .map((s) => `${s.skillName} (${PROFICIENCY_LABELS[s.proficiency]})`)
        .join(', ')}.`,
    );
  } else {
    keyInsights.push('You have not evaluated any skills yet. Assess at least 3 core skills to unlock reliable alignment estimates.');
  }

  if (unassessedSkills.length > 0) {
    keyInsights.push(
      `${unassessedSkills.length} skill(s) in your profile are marked Unassessed (${unassessedSkills
        .slice(0, 3)
        .map((s) => s.skillName)
        .join(', ')}) and are kept separate from confirmed Beginner ratings.`,
    );
  }

  if (gapReport) {
    keyInsights.push(
      `For ${gapReport.careerTitle}, deterministic alignment is ${gapReport.overallMatchScore}% with ${gapReport.assessedRequiredCount}/${gapReport.totalRequiredCount} required skills assessed.`,
    );
  } else if (topMatch) {
    keyInsights.push(
      `Top deterministic career alignment: ${topMatch.careerTitle} (${topMatch.matchScore}% estimated alignment, ${topMatch.assessedRequiredCount}/${topMatch.totalRequiredCount} required skills assessed).`,
    );
  }

  const nextSteps: string[] = [];
  if (gapReport && gapReport.recommendedSequence.length > 0) {
    for (const item of gapReport.recommendedSequence.slice(0, 3)) {
      const resourceHint = item.resources[0] ? ` using "${item.resources[0].title}"` : '';
      nextSteps.push(
        `Priority #${item.recommendedOrder} (${item.priorityTier}): ${item.skillName} — ${item.recommendedNextStep}${resourceHint}.`,
      );
    }
  } else {
    nextSteps.push('Select a target career in Career Exploration or Career Matching to view a prerequisite-ordered skill-gap roadmap.');
  }

  if (ctx.activePlan) {
    const pending = ctx.activePlan.tasks.filter((t) => !t.completed);
    nextSteps.push(
      `Active Study Plan ("${ctx.activePlan.title}"): ${pending.length} pending task(s) scheduled within your ${ctx.activePlan.weeklyHoursCapacity} hrs/week capacity.`,
    );
  }

  const projectIdeas: string[] = [];
  if (gapReport) {
    const topSkillNames = gapReport.recommendedSequence.slice(0, 2).map((g) => g.skillName);
    projectIdeas.push(
      `Build a scoped engineering prototype for ${gapReport.careerTitle} practicing ${topSkillNames.join(' and ') || 'core fundamentals'}, complete with unit tests and README documentation.`,
    );
    projectIdeas.push(
      `Refactor an existing academic lab project from ${ctx.profile?.department || 'your coursework'} to add automated validation, clean Git history, and documented architecture notes.`,
    );
  } else {
    projectIdeas.push(
      'Create a small well-tested repository demonstrating your strongest programming language paired with SQL or automated testing.',
    );
  }

  const conceptBreakdown =
    ctx.assistantMode === 'concept-tutor' && ctx.prompt.trim().length > 0
      ? `Study approach for "${ctx.prompt.trim().slice(0, 120)}": Start by reviewing the official documentation in your Learning Resource Library, trace a minimal working example line by line, and verify edge cases with small self-written tests before combining it with other modules.`
      : `${reason} Deterministic guidance is generated directly from your persisted SkillMirror profile, weighted skill-gap priority order, and verified catalog resources.`;

  return {
    mode: 'deterministic-fallback',
    modelUsed: 'deterministic-engine',
    summary:
      gapReport
        ? `Guidance for ${gapReport.careerTitle} grounded in your current SkillMirror records (${gapReport.recommendedSequence.length} active skill gap(s) identified).`
        : 'Personalized academic & skill-planning guidance grounded in your current SkillMirror profile.',
    keyInsights,
    nextSteps,
    projectIdeas,
    conceptBreakdown,
    disclaimer:
      'All alignment percentages and skill levels shown come exclusively from SkillMirror’s deterministic engine and your saved records. This platform provides learning guidance, not placement guarantees.',
  };
}

export async function generateAssistantGuidance(
  ctx: AssistantContext,
): Promise<AssistantResponsePayload> {
  const ai = getGeminiClient();
  if (!ai) {
    return buildDeterministicFallback(
      ctx,
      'Gemini API key is not configured in this environment, so SkillMirror used its deterministic advisory engine.',
    );
  }

  const contextSnapshot = {
    mode: ctx.assistantMode,
    studentQuestion: ctx.prompt,
    studentAcademicContext: {
      college: ctx.profile?.college || 'Not specified',
      department: ctx.profile?.department || 'Not specified',
      academicYear: ctx.profile?.academicYear || 'Not specified',
      objectives: ctx.profile?.careerObjectives || 'Not specified',
      weeklyCapacityHours:
        (ctx.profile?.dailyStudyHours ?? 2) * (ctx.profile?.availableDays?.length ?? 5),
    },
    assessedSkills: ctx.skills
      .filter((s) => s.assessed && s.proficiency > 0)
      .map((s) => ({ name: s.skillName, level: PROFICIENCY_LABELS[s.proficiency] })),
    unassessedSkills: ctx.skills
      .filter((s) => !s.assessed || s.proficiency === 0)
      .map((s) => s.skillName),
    deterministicTopMatches: ctx.topMatches.slice(0, 3).map((m) => ({
      career: m.careerTitle,
      deterministicScorePercent: m.matchScore,
      assessedRatio: `${m.assessedRequiredCount}/${m.totalRequiredCount}`,
    })),
    selectedCareerGapReport: ctx.gapReport
      ? {
          career: ctx.gapReport.careerTitle,
          topGaps: ctx.gapReport.recommendedSequence.slice(0, 5).map((g) => ({
            skill: g.skillName,
            current: PROFICIENCY_LABELS[g.currentLevel],
            target: PROFICIENCY_LABELS[g.requiredLevel],
            priority: g.priorityTier,
            prerequisiteReady: g.prerequisiteReady,
            verifiedResourceTitles: g.resources.map((r) => r.title),
          })),
        }
      : null,
    activeStudyPlan: ctx.activePlan
      ? {
          title: ctx.activePlan.title,
          status: ctx.activePlan.status,
          completedTasks: ctx.activePlan.tasks.filter((t) => t.completed).length,
          totalTasks: ctx.activePlan.tasks.length,
        }
      : null,
  };

  const systemInstruction = `You are SkillMirror's academic and engineering study coach for engineering students (including MITAOE students).
STRICT SAFETY & ACCURACY RULES:
1. Never invent or alter match percentages, skill proficiency ratings, completed tasks, or academic achievements. Reference only the numbers provided in the JSON context.
2. Never invent external URLs. You may only mention verified resource titles already listed in verifiedResourceTitles.
3. Never promise jobs, internships, placements, or guaranteed salaries.
4. Keep explanations practical, encouraging, technically accurate, and structured.
5. Output valid JSON matching the exact requested schema.`;

  try {
    let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
    const interactionPromise = ai.interactions.create({
      model: 'gemini-4-hydrogen',
      system_instruction: systemInstruction,
      input: `Student request and verified profile context:\n${JSON.stringify(contextSnapshot, null, 2)}`,
      generation_config: { thinking_level: 'medium' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            summary: { type: 'string', description: 'Concise 2-3 sentence direct answer grounded in the student data.' },
            keyInsights: {
              type: 'array',
              items: { type: 'string' },
              description: '2-4 specific observations referencing the student actual skills, unassessed gaps, or plan.',
            },
            nextSteps: {
              type: 'array',
              items: { type: 'string' },
              description: '2-4 concrete, prioritized study actions respecting prerequisites and weekly study hours.',
            },
            projectIdeas: {
              type: 'array',
              items: { type: 'string' },
              description: '1-3 scoped engineering project ideas bridging the student current skills to target gaps.',
            },
            conceptBreakdown: {
              type: 'string',
              description: 'Clear technical explanation or study strategy addressing the student question.',
            },
          },
          required: ['summary', 'keyInsights', 'nextSteps', 'projectIdeas', 'conceptBreakdown'],
        },
      },
    });

    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      timeoutHandle = setTimeout(() => {
        reject(new Error(`Gemini assistant timed out after ${GEMINI_TIMEOUT_MS}ms`));
      }, GEMINI_TIMEOUT_MS);
    });

    let interaction;
    try {
      interaction = await Promise.race([interactionPromise, timeoutPromise]);
    } finally {
      if (timeoutHandle !== undefined) clearTimeout(timeoutHandle);
    }

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      return buildDeterministicFallback(ctx, 'AI response was empty; showing deterministic guidance instead.');
    }
    const parsed = aiResponseSchema.safeParse(JSON.parse(stripJsonCodeFences(rawText)));
    if (!parsed.success) {
      return buildDeterministicFallback(ctx, 'AI output failed schema validation; showing deterministic guidance instead.');
    }

    return {
      mode: 'gemini',
      modelUsed: 'gemini-4-hydrogen',
      ...parsed.data,
      disclaimer:
        'AI explanations interpret your saved SkillMirror profile and deterministic calculations. Match scores, skill levels, and resource links remain strictly deterministic.',
    };
  } catch (err) {
    console.warn('Gemini assistant fallback activated:', err instanceof Error ? err.message : String(err));
    return buildDeterministicFallback(
      ctx,
      'Live Gemini generation was temporarily unavailable, so SkillMirror generated deterministic guidance from your records.',
    );
  }
}
