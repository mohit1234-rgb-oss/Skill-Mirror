import crypto from 'node:crypto';
import { z } from 'zod';
import type {
  MockInterviewQuestion,
  MockInterviewResponse,
  MockInterviewRubricItem,
  StudentProfile,
  StudentProject,
} from '../src/shared/types.ts';
import { getGeminiClient, runGeminiInteractionWithFallback } from './geminiClient.ts';

const INTERVIEW_TIMEOUT_MS = 20000;

const geminiQuestionsSchema = z.object({
  questions: z
    .array(
      z.object({
        type: z.enum(['technical', 'behavioral', 'scenario', 'system_design']),
        topic: z.string().min(2).max(100),
        skillFocus: z.string().min(2).max(80),
        difficulty: z.enum(['Foundational', 'Intermediate', 'Advanced']),
        prompt: z.string().min(12).max(500),
        rubricCriteria: z.array(z.string().max(160)).min(2).max(4),
      }),
    )
    .min(3)
    .max(5),
});

const geminiEvaluationSchema = z.object({
  overallScore: z.number().int().min(0).max(100),
  rubricBreakdown: z
    .array(
      z.object({
        topic: z.string().max(100),
        score: z.number().int().min(0).max(25),
        maxScore: z.number().int().min(10).max(25),
        feedback: z.string().max(320),
      }),
    )
    .min(1)
    .max(6),
  strengths: z.array(z.string().max(220)).min(1).max(5),
  improvements: z.array(z.string().max(220)).min(1).max(5),
  drillPlan: z.array(z.string().max(220)).min(1).max(5),
});

function buildDeterministicInterviewQuestions(params: {
  careerTitle: string;
  focusSkills: string[];
  weakSkills: string[];
  projects: StudentProject[];
}): MockInterviewQuestion[] {
  const primaryWeak = params.weakSkills[0] || params.focusSkills[0] || params.careerTitle;
  const secondarySkill = params.focusSkills[1] || params.weakSkills[1] || 'Problem Solving';
  const featuredProject = params.projects[0];

  return [
    {
      id: 'mi-q1',
      type: 'technical',
      topic: `${primaryWeak} Core Depth`,
      skillFocus: primaryWeak,
      difficulty: 'Intermediate',
      prompt: `For a ${params.careerTitle} role, explain the most important trade-offs and common failure modes when working with ${primaryWeak}. Give a concrete example of how you verify correctness.`,
      rubricCriteria: [
        `Identifies specific technical concepts or constraints in ${primaryWeak}`,
        'Explains failure modes and edge cases',
        'Includes concrete verification or testing method',
      ],
    },
    {
      id: 'mi-q2',
      type: 'scenario',
      topic: `${secondarySkill} Debugging & Reliability`,
      skillFocus: secondarySkill,
      difficulty: 'Intermediate',
      prompt: `Suppose a production or lab workflow relying on ${secondarySkill} suddenly degrades or throws intermittent errors. Walk step by step through how you isolate the root cause and fix it safely.`,
      rubricCriteria: [
        'Structured root-cause isolation steps',
        'Checks logs, metrics, or reproducible inputs first',
        'Proposes safe fix + regression prevention check',
      ],
    },
    {
      id: 'mi-q3',
      type: 'system_design',
      topic: `${params.careerTitle} Architecture`,
      skillFocus: params.careerTitle,
      difficulty: 'Foundational',
      prompt: featuredProject
        ? `Walk through the architecture of your project "${featuredProject.title}". What bottlenecks would appear if usage grew 20x, and what changes would you prioritize first?`
        : `Design a clean starter system for a ${params.careerTitle} task from input validation through storage and monitoring. What would you prioritize first for reliability?`,
      rubricCriteria: [
        'Clear component and data-flow breakdown',
        'Identifies scaling or reliability bottleneck',
        'Justifies practical engineering trade-offs',
      ],
    },
    {
      id: 'mi-q4',
      type: 'behavioral',
      topic: 'Ownership & Collaboration (STAR)',
      skillFocus: 'Communication',
      difficulty: 'Foundational',
      prompt: `Describe a challenging technical bug, coursework deadline, or team disagreement you navigated. Using Situation, Task, Action, and Result, explain what you did and what you changed afterward.`,
      rubricCriteria: [
        'Clear Situation and Task context',
        'Specific personal Action taken (not vague team claims)',
        'Concrete Result or measurable lesson learned',
      ],
    },
  ];
}

export async function startAdaptiveMockInterview(params: {
  careerId: string;
  careerTitle: string;
  focusSkills: string[];
  weakSkills: string[];
  targetJdExcerpt?: string;
  projects?: StudentProject[];
  profile?: StudentProfile | null;
}): Promise<{
  sessionId: string;
  questions: MockInterviewQuestion[];
  generationSource: 'deterministic' | 'gemini-assisted';
}> {
  const sessionId = `mi-${crypto.randomUUID().slice(0, 12)}`;
  const fallbackQuestions = buildDeterministicInterviewQuestions({
    careerTitle: params.careerTitle,
    focusSkills: params.focusSkills,
    weakSkills: params.weakSkills,
    projects: params.projects ?? [],
  });

  const ai = getGeminiClient();
  if (!ai) {
    return { sessionId, questions: fallbackQuestions, generationSource: 'deterministic' };
  }

  try {
    const { interaction: res } = await runGeminiInteractionWithFallback({
      ai,
      timeoutMs: INTERVIEW_TIMEOUT_MS,
      buildRequest: (model, isFallbackModel) => ({
        model,
        system_instruction: `You are a technical interviewer designing a structured mock interview for a student targeting "${params.careerTitle}".
RULES:
1. Tailor 4 questions directly to the target role, weak/unassessed skills (${params.weakSkills.join(', ') || 'core fundamentals'}), and optional job description excerpt.
2. Reference ONLY real projects provided in context—never invent candidate projects or companies.
3. Include a mix of technical, scenario, system_design, and behavioral questions with concise rubricCriteria.
4. Output valid JSON matching the schema.`,
        input: JSON.stringify({
          careerTitle: params.careerTitle,
          focusSkills: params.focusSkills.slice(0, 6),
          weakOrUnassessedSkills: params.weakSkills.slice(0, 4),
          targetJdExcerpt: (params.targetJdExcerpt || '').slice(0, 800),
          studentProjects: (params.projects ?? []).slice(0, 3).map((p) => ({
            title: p.title,
            techStack: p.techStack,
          })),
          academicContext: `${params.profile?.degree || 'Engineering'} ${params.profile?.department || ''}`.trim(),
        }),
        generation_config: { thinking_level: isFallbackModel ? 'minimal' : 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              questions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    type: { type: 'string', enum: ['technical', 'behavioral', 'scenario', 'system_design'] },
                    topic: { type: 'string' },
                    skillFocus: { type: 'string' },
                    difficulty: { type: 'string', enum: ['Foundational', 'Intermediate', 'Advanced'] },
                    prompt: { type: 'string' },
                    rubricCriteria: { type: 'array', items: { type: 'string' } },
                  },
                  required: ['type', 'topic', 'skillFocus', 'difficulty', 'prompt', 'rubricCriteria'],
                },
              },
            },
            required: ['questions'],
          },
        },
      }),
    });

    const raw = (res.output_text ?? '').trim().replace(/^```(?:json)?\s*|\s*```$/gi, '');
    const parsed = geminiQuestionsSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) {
      return { sessionId, questions: fallbackQuestions, generationSource: 'deterministic' };
    }

    return {
      sessionId,
      questions: parsed.data.questions.map((q, idx) => ({
        id: `mi-q${idx + 1}`,
        ...q,
      })),
      generationSource: 'gemini-assisted',
    };
  } catch (err) {
    console.warn('Mock interview generation fallback:', err instanceof Error ? err.message : String(err));
    return { sessionId, questions: fallbackQuestions, generationSource: 'deterministic' };
  }
}

export function evaluateInterviewDeterministic(params: {
  careerTitle: string;
  questions: MockInterviewQuestion[];
  responses: MockInterviewResponse[];
}): {
  overallScore: number;
  rubricBreakdown: MockInterviewRubricItem[];
  strengths: string[];
  improvements: string[];
  drillPlan: string[];
  generationSource: 'deterministic';
} {
  const responseMap = new Map(params.responses.map((r) => [r.questionId, r.answer.trim()]));
  const rubricBreakdown: MockInterviewRubricItem[] = [];
  const strengths: string[] = [];
  const improvements: string[] = [];
  const drillPlan: string[] = [];

  let totalEarned = 0;
  let totalMax = 0;

  for (const q of params.questions) {
    const maxScore = 25;
    totalMax += maxScore;
    const ans = responseMap.get(q.id) ?? '';
    const lower = ans.toLowerCase();

    let score = 0;
    if (ans.length >= 180) score += 12;
    else if (ans.length >= 80) score += 8;
    else if (ans.length >= 25) score += 4;

    const criteriaWords = q.rubricCriteria
      .join(' ')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 5);
    const matches = criteriaWords.filter((w) => lower.includes(w)).length;
    if (matches >= 4) score += 8;
    else if (matches >= 2) score += 5;
    else if (matches >= 1) score += 3;

    if (/because|therefore|example|for instance|test|verify|trade-off|edge case|metric|result/.test(lower)) {
      score += 5;
    }

    score = Math.min(maxScore, score);
    totalEarned += score;

    const feedback =
      score >= 19
        ? `Strong structured answer covering ${q.skillFocus} depth and rationale.`
        : score >= 12
          ? `Solid start, but expand concrete failure modes, metrics, or verification steps for ${q.topic}.`
          : `Brief or missing depth on ${q.topic}. Practice articulating specific mechanisms and examples.`;

    rubricBreakdown.push({
      topic: q.topic,
      score,
      maxScore,
      feedback,
    });

    if (score >= 18) {
      strengths.push(`${q.topic}: clear technical reasoning (${score}/${maxScore})`);
    } else {
      improvements.push(`${q.topic}: strengthen concrete examples and rubric points (${score}/${maxScore})`);
      drillPlan.push(`Run a 15-minute spoken + written drill on ${q.skillFocus}: ${q.rubricCriteria[0] || q.topic}.`);
    }
  }

  const overallScore = totalMax > 0 ? Math.round((totalEarned / totalMax) * 100) : 0;
  if (strengths.length === 0) {
    strengths.push('Completed full mock interview session — use the rubric feedback below to structure STAR and technical trade-off answers.');
  }
  if (improvements.length === 0) {
    improvements.push(`Raise complexity with timed system-design trade-off questions for ${params.careerTitle}.`);
  }
  if (drillPlan.length === 0) {
    drillPlan.push(`Retake a higher-difficulty ${params.careerTitle} mock interview after completing your next project milestone.`);
  }

  return {
    overallScore,
    rubricBreakdown,
    strengths: strengths.slice(0, 5),
    improvements: improvements.slice(0, 5),
    drillPlan: drillPlan.slice(0, 5),
    generationSource: 'deterministic',
  };
}

export async function evaluateAdaptiveMockInterview(params: {
  careerTitle: string;
  questions: MockInterviewQuestion[];
  responses: MockInterviewResponse[];
}): Promise<{
  overallScore: number;
  rubricBreakdown: MockInterviewRubricItem[];
  strengths: string[];
  improvements: string[];
  drillPlan: string[];
  generationSource: 'deterministic' | 'gemini-assisted';
}> {
  const deterministicFallback = evaluateInterviewDeterministic(params);
  const ai = getGeminiClient();
  if (!ai) return deterministicFallback;

  const nonEmptyResponses = params.responses.filter((r) => r.answer.trim().length > 0);
  if (nonEmptyResponses.length === 0) {
    return deterministicFallback;
  }

  try {
    const { interaction: res } = await runGeminiInteractionWithFallback({
      ai,
      timeoutMs: INTERVIEW_TIMEOUT_MS,
      buildRequest: (model, isFallbackModel) => ({
        model,
        system_instruction: `You are an engineering interviewer evaluating a student's mock interview responses for "${params.careerTitle}".
Score honestly and strictly against each question's rubricCriteria. Empty or off-topic answers must receive low scores. Never promise jobs. Return valid JSON matching the schema.`,
        input: JSON.stringify({
          careerTitle: params.careerTitle,
          qaPairs: params.questions.map((q) => ({
            id: q.id,
            topic: q.topic,
            skillFocus: q.skillFocus,
            prompt: q.prompt,
            rubricCriteria: q.rubricCriteria,
            studentAnswer:
              params.responses.find((r) => r.questionId === q.id)?.answer ?? '',
          })),
        }),
        generation_config: { thinking_level: isFallbackModel ? 'minimal' : 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              overallScore: { type: 'integer' },
              rubricBreakdown: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    topic: { type: 'string' },
                    score: { type: 'integer' },
                    maxScore: { type: 'integer' },
                    feedback: { type: 'string' },
                  },
                  required: ['topic', 'score', 'maxScore', 'feedback'],
                },
              },
              strengths: { type: 'array', items: { type: 'string' } },
              improvements: { type: 'array', items: { type: 'string' } },
              drillPlan: { type: 'array', items: { type: 'string' } },
            },
            required: ['overallScore', 'rubricBreakdown', 'strengths', 'improvements', 'drillPlan'],
          },
        },
      }),
    });

    const raw = (res.output_text ?? '').trim().replace(/^```(?:json)?\s*|\s*```$/gi, '');
    const parsed = geminiEvaluationSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return deterministicFallback;

    return {
      ...parsed.data,
      generationSource: 'gemini-assisted',
    };
  } catch (err) {
    console.warn('Mock interview evaluation fallback:', err instanceof Error ? err.message : String(err));
    return deterministicFallback;
  }
}
