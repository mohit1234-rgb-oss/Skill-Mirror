import { z } from 'zod';
import type {
  CareerMatchResult,
  SkillGapReport,
  StudentProfile,
  StudentSkill,
  StudyPlan,
  UnifiedAiProposedAction,
} from '../src/shared/types.ts';
import { PROFICIENCY_LABELS } from '../src/shared/types.ts';
import {
  classifyGeminiError,
  getGeminiClient,
  runGeminiInteractionWithFallback,
} from './geminiClient.ts';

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
  proposedAction?: UnifiedAiProposedAction | null;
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

export interface AssistantContext {
  prompt: string;
  assistantMode: AssistantMode;
  profile: StudentProfile | null;
  skills: StudentSkill[];
  topMatches: CareerMatchResult[];
  gapReport: SkillGapReport | null;
  activePlan: StudyPlan | null;
  confirmedCareerTitle?: string | null;
  industryRadarSummary?: string | null;
  recentReportsSummary?: string | null;
  blueprintsCount?: number;
  jobApplicationsSummary?: string | null;
  mockInterviewSummary?: string | null;
}

function inferProposedAction(ctx: AssistantContext): UnifiedAiProposedAction | null {
  const lower = ctx.prompt.toLowerCase();
  const candidates: Array<{ index: number; action: UnifiedAiProposedAction }> = [];

  const blueprintMatch = lower.match(/blueprint|project idea|build a project|portfolio project/);
  if (blueprintMatch && (ctx.gapReport || ctx.topMatches[0])) {
    const cId = ctx.gapReport?.careerId || ctx.topMatches[0].careerId;
    const cTitle = ctx.gapReport?.careerTitle || ctx.topMatches[0].careerTitle;
    candidates.push({
      index: blueprintMatch.index ?? 0,
      action: {
        id: `act-bp-${cId}`,
        type: 'create_project_blueprint',
        title: `Generate Project Blueprint for ${cTitle}`,
        summary: `Creates a guided, milestone-tracked project blueprint targeting your current missing skills for ${cTitle}.`,
        payload: { careerId: cId, careerTitle: cTitle },
      },
    });
  }

  const planMatch = lower.match(/revise|reschedule|adjust plan|coach|study plan|roadmap/);
  if (planMatch && ctx.activePlan) {
    candidates.push({
      index: planMatch.index ?? 0,
      action: {
        id: `act-plan-${ctx.activePlan.id}`,
        type: 'revise_study_plan',
        title: `Run Learning Coach Review on "${ctx.activePlan.title}"`,
        summary: `Analyzes overdue tasks and recent assessment gaps and prepares non-destructive schedule edits for your approval.`,
        payload: { planId: ctx.activePlan.id },
      },
    });
  }

  const careerMatch = lower.match(/(switch|change|confirm|set)(?: my| the)?(?: target)? career/);
  if (careerMatch && ctx.topMatches[0]) {
    const candidate =
      ctx.topMatches.find((m) => lower.includes(m.careerTitle.toLowerCase())) ?? ctx.topMatches[0];
    candidates.push({
      index: careerMatch.index ?? 0,
      action: {
        id: `act-career-${candidate.careerId}`,
        type: 'switch_career',
        title: `Confirm Target Career: ${candidate.careerTitle}`,
        summary: `Sets "${candidate.careerTitle}" as your confirmed target career (${candidate.matchScore}% deterministic alignment). Nothing changes until you click Approve & Apply.`,
        payload: { careerId: candidate.careerId, careerTitle: candidate.careerTitle },
      },
    });
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => a.index - b.index);
  return candidates[0].action;
}

function buildDeterministicFallback(ctx: AssistantContext, reason: string): AssistantResponsePayload {
  const topMatch = ctx.topMatches[0];
  const gapReport = ctx.gapReport;
  const assessedSkills = ctx.skills.filter((s) => s.assessed && s.proficiency > 0);
  const unassessedSkills = ctx.skills.filter((s) => !s.assessed || s.proficiency === 0);

  const keyInsights: string[] = [];
  if (ctx.confirmedCareerTitle) {
    keyInsights.push(`Confirmed Target Career: ${ctx.confirmedCareerTitle}.`);
  }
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

  if (ctx.industryRadarSummary) {
    keyInsights.push(`Industry Radar: ${ctx.industryRadarSummary}`);
  } else if (gapReport) {
    keyInsights.push(
      `For ${gapReport.careerTitle}, deterministic alignment is ${gapReport.overallMatchScore}% with ${gapReport.assessedRequiredCount}/${gapReport.totalRequiredCount} required skills assessed.`,
    );
  } else if (topMatch) {
    keyInsights.push(
      `Top deterministic career alignment: ${topMatch.careerTitle} (${topMatch.matchScore}% estimated alignment, ${topMatch.assessedRequiredCount}/${topMatch.totalRequiredCount} required skills assessed).`,
    );
  }

  if (ctx.mockInterviewSummary) {
    keyInsights.push(`Mock Interviews: ${ctx.mockInterviewSummary}`);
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
    nextSteps.push('Select and confirm a target career in Career Discovery to unlock a 7-phase skill-gap roadmap.');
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
    keyInsights: keyInsights.slice(0, 6),
    nextSteps: nextSteps.slice(0, 6),
    projectIdeas,
    conceptBreakdown,
    proposedAction: inferProposedAction(ctx),
    disclaimer:
      'All alignment percentages and skill levels shown come exclusively from SkillMirror’s deterministic engine and your saved records. Recommendations are educational guidance, not placement guarantees, and any proposed profile/plan action requires your explicit approval.',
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
    confirmedTargetCareer: ctx.confirmedCareerTitle || 'Not confirmed yet',
    industryRadarSummary: ctx.industryRadarSummary || null,
    recentAssessmentsSummary: ctx.recentReportsSummary || null,
    projectBlueprintsCount: ctx.blueprintsCount ?? 0,
    jobApplicationsSummary: ctx.jobApplicationsSummary || null,
    mockInterviewSummary: ctx.mockInterviewSummary || null,
  };

  const systemInstruction = `You are SkillMirror's academic and engineering study coach for engineering students (including MITAOE students).
STRICT SAFETY & ACCURACY RULES:
1. Never invent or alter match percentages, skill proficiency ratings, completed tasks, or academic achievements. Reference only the numbers provided in the JSON context.
2. Never invent external URLs. You may only mention verified resource titles already listed in verifiedResourceTitles.
3. Never promise jobs, internships, placements, or guaranteed salaries.
4. Keep explanations practical, encouraging, technically accurate, and structured.
5. Output valid JSON matching the exact requested schema.`;

  try {
    const { interaction, modelUsed } = await runGeminiInteractionWithFallback({
      ai,
      timeoutMs: GEMINI_TIMEOUT_MS,
      buildRequest: (model, isFallbackModel) => ({
        model,
        system_instruction: systemInstruction,
        input: `Student request and verified profile context:\n${JSON.stringify(contextSnapshot, null, 2)}`,
        generation_config: { thinking_level: isFallbackModel ? 'minimal' : 'medium' },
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
      }),
    });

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
      modelUsed,
      ...parsed.data,
      proposedAction: inferProposedAction(ctx),
      disclaimer:
        'AI explanations interpret your saved SkillMirror profile and deterministic calculations. Match scores, skill levels, and resource links remain strictly deterministic; proposed actions require explicit confirmation.',
    };
  } catch (err) {
    console.warn('Gemini assistant fallback activated:', err instanceof Error ? err.message : String(err));
    const category = classifyGeminiError(err);
    const reason =
      category === 'quota'
        ? 'Live Gemini API quota/rate limit was reached on the current Free Tier key (check Settings > Secrets to use a billing-enabled key), so SkillMirror generated deterministic guidance from your records.'
        : category === 'invalid-key'
          ? 'The configured Gemini API key was rejected upstream (check Settings > Secrets), so SkillMirror generated deterministic guidance from your records.'
          : 'Live Gemini generation was temporarily unavailable, so SkillMirror generated deterministic guidance from your records.';
    return buildDeterministicFallback(ctx, reason);
  }
}
