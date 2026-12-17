import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import {
  type AssessmentQuestionWithKey,
  hasDomainQuestionBank,
  stripQuestionKeys,
} from '../src/shared/assessmentBank.ts';
import {
  buildDeterministicSkillQuestions,
  buildFresherDiscoveryQuestions,
  buildFresherDiscoveryReport,
  computeAdaptiveAssessmentContext,
  evaluateAssessmentResponses,
} from '../src/shared/assessmentEngine.ts';
import { SEED_CAREERS, SEED_RESOURCES, SEED_SKILLS } from '../src/shared/seedData.ts';
import type {
  AssessmentDraftAnswer,
  AssessmentMode,
  AssessmentQuestion,
  Career,
  FresherAssessmentReport,
  IndividualAssessmentReport,
  LearningResource,
  ProficiencyLevel,
  SkillCatalogItem,
  StudentProfile,
} from '../src/shared/types.ts';
import { getGeminiClient, runGeminiInteractionWithFallback } from './geminiClient.ts';

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getAssessmentHmacSecret(): string {
  return (
    process.env.ASSESSMENT_HMAC_SECRET?.trim() ||
    process.env.SESSION_SECRET?.trim() ||
    EPHEMERAL_FALLBACK_SECRET
  );
}

// Bounded LRU replay guard for submitted attemptIds persisted cleanly across restarts
const MAX_TRACKED_ATTEMPT_IDS = 10000;
const REPLAY_STORE_PATH = path.resolve(process.cwd(), 'data', 'submitted_attempts.json');
const completedAttemptIds = new Set<string>();
let replayStoreLoaded = false;

function ensureReplayStoreLoaded(): void {
  if (replayStoreLoaded) return;
  replayStoreLoaded = true;
  try {
    if (!fs.existsSync(REPLAY_STORE_PATH)) return;
    const raw = fs.readFileSync(REPLAY_STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      for (const item of parsed.slice(-MAX_TRACKED_ATTEMPT_IDS)) {
        if (typeof item === 'string' && item.length > 0) {
          completedAttemptIds.add(item);
        }
      }
    }
  } catch {
    // Non-fatal if store is unreadable or corrupt; in-memory guard still protects current process
  }
}

function recordSubmittedAttemptId(attemptId: string): void {
  ensureReplayStoreLoaded();
  if (completedAttemptIds.has(attemptId)) {
    completedAttemptIds.delete(attemptId);
  }
  completedAttemptIds.add(attemptId);
  while (completedAttemptIds.size > MAX_TRACKED_ATTEMPT_IDS) {
    const oldest = completedAttemptIds.values().next().value;
    if (typeof oldest !== 'string') break;
    completedAttemptIds.delete(oldest);
  }
  try {
    fs.mkdirSync(path.dirname(REPLAY_STORE_PATH), { recursive: true });
    fs.writeFileSync(
      REPLAY_STORE_PATH,
      JSON.stringify(Array.from(completedAttemptIds)),
      'utf8',
    );
  } catch {
    // Non-fatal in read-only or ephemeral test environments
  }
}

interface SignedAttemptPayload {
  attemptId: string;
  userId: string;
  mode: AssessmentMode;
  skillDocId: string | null;
  skillId: string;
  skillName: string;
  category: string;
  attemptNumber: number;
  selfDeclaredLevel: ProficiencyLevel;
  evidenceLevel: ProficiencyLevel | null;
  startedAt: string;
  expiresAt: string;
  generationSource: 'deterministic' | 'gemini-assisted';
  questions: AssessmentQuestionWithKey[];
}

export function signAttemptPayload(payload: SignedAttemptPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getAssessmentHmacSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyAttemptToken(token: string): SignedAttemptPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', getAssessmentHmacSecret())
    .update(encoded)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }
  try {
    const raw = Buffer.from(encoded, 'base64url').toString('utf8');
    return JSON.parse(raw) as SignedAttemptPayload;
  } catch {
    return null;
  }
}

const geminiQuestionsSchema = z.object({
  questions: z
    .array(
      z.object({
        type: z.enum(['mcq', 'scenario', 'code_analysis']),
        topic: z.string().min(2).max(90),
        difficulty: z.enum(['Foundational', 'Intermediate', 'Advanced']),
        prompt: z.string().min(10).max(500),
        codeSnippet: z.string().max(450).optional(),
        options: z.array(z.string().min(1).max(240)).length(4),
        correctIndex: z.number().int().min(0).max(3),
        explanation: z.string().min(5).max(300),
      }),
    )
    .min(3)
    .max(4),
});

async function tryGenerateGeminiSkillQuestions(params: {
  skillName: string;
  category: string;
  selfDeclaredLevel: ProficiencyLevel;
  recommendedDifficulty?: 'Foundational' | 'Intermediate' | 'Advanced';
  weakTopics?: string[];
  confirmedCareerTitle?: string | null;
  profile: StudentProfile | null;
}): Promise<AssessmentQuestionWithKey[] | null> {
  const ai = getGeminiClient();
  if (!ai) return null;

  const targetDiff =
    params.recommendedDifficulty ??
    (params.selfDeclaredLevel >= 4 ? 'Advanced' : params.selfDeclaredLevel >= 2 ? 'Intermediate' : 'Foundational');
  const weakHint =
    params.weakTopics && params.weakTopics.length > 0
      ? `Prioritize and test weak topics from past attempts: ${params.weakTopics.join(', ')}.`
      : '';
  const careerHint = params.confirmedCareerTitle
    ? `Align scenarios with target career "${params.confirmedCareerTitle}".`
    : '';

  const systemInstruction = `You design accurate, realistic educational assessment questions for SkillMirror.
RULES:
1. Tailor questions strictly to the exact skill "${params.skillName}" (${params.category}) and student background (${params.profile?.degree || 'Student'} - ${params.profile?.department || 'General'} - ${params.profile?.academicYear || 'Student'}).
2. Target ${targetDiff} difficulty (self-declared level ${params.selfDeclaredLevel}/5). ${weakHint} ${careerHint}
3. For non-coding skills (e.g., Communication, Design, Finance), use realistic workplace/academic scenarios instead of code snippets.
4. Every MCQ/scenario MUST have 4 distinct options and exactly 1 clear correctIndex (0..3).
5. Return valid JSON matching the schema.`;

  try {
    const { interaction: res } = await runGeminiInteractionWithFallback({
      ai,
      timeoutMs: 20000,
      buildRequest: (model, isFallbackModel) => ({
        model,
        system_instruction: systemInstruction,
        input: `Generate 4 high-quality assessment questions for skill "${params.skillName}" in category "${params.category}".`,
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
                    type: { type: 'string', enum: ['mcq', 'scenario', 'code_analysis'] },
                    topic: { type: 'string' },
                    difficulty: { type: 'string', enum: ['Foundational', 'Intermediate', 'Advanced'] },
                    prompt: { type: 'string' },
                    codeSnippet: { type: 'string' },
                    options: { type: 'array', items: { type: 'string' } },
                    correctIndex: { type: 'integer' },
                    explanation: { type: 'string' },
                  },
                  required: ['type', 'topic', 'difficulty', 'prompt', 'options', 'correctIndex', 'explanation'],
                },
              },
            },
            required: ['questions'],
          },
        },
      }),
    });

    const raw = res.output_text?.trim();
    if (!raw) return null;
    const fenced = raw.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
    const cleaned = fenced ? fenced[1].trim() : raw;
    const parsed = geminiQuestionsSchema.safeParse(JSON.parse(cleaned));
    if (!parsed.success) return null;

    return parsed.data.questions.map((q, idx) => ({
      id: `ai-q-${idx + 1}`,
      type: q.type,
      topic: q.topic,
      difficulty: q.difficulty,
      prompt: q.prompt,
      ...(q.codeSnippet && q.codeSnippet.trim().length > 0 ? { codeSnippet: q.codeSnippet } : {}),
      options: q.options,
      correctIndex: q.correctIndex,
      maxPoints: 20,
      explanation: q.explanation,
    }));
  } catch (err) {
    console.warn(
      'Gemini assessment question generation fallback:',
      err instanceof Error ? err.message : String(err),
    );
    return null;
  }
}

async function tryExplainReportWithGemini(
  report: IndividualAssessmentReport,
  profile: StudentProfile | null,
): Promise<string | null> {
  const ai = getGeminiClient();
  if (!ai) return null;

  try {
    const { interaction: res } = await runGeminiInteractionWithFallback({
      ai,
      timeoutMs: 9000,
      buildRequest: (model, isFallbackModel) => ({
        model,
        system_instruction:
          'You are SkillMirror’s supportive academic advisor. Write a brief 2-3 sentence summary interpreting the student’s verified assessment numbers. Never change or invent scores, levels, or job promises.',
        input: JSON.stringify({
          skill: report.skillName,
          percentage: report.percentage,
          assessedLevel: report.assessedLevel,
          selfDeclaredLevel: report.selfDeclaredLevel,
          strengths: report.strengths,
          weaknesses: report.weaknesses,
          studentBranch: profile?.department || 'Engineering',
        }),
        generation_config: { thinking_level: isFallbackModel ? 'minimal' : 'low' },
        store: false,
      }),
    });

    const text = res.output_text?.trim();
    return text ? text.slice(0, 1500) : null;
  } catch (err) {
    console.warn(
      'Gemini report explanation fallback:',
      err instanceof Error ? err.message : String(err),
    );
    return null;
  }
}

export interface StartAssessmentInput {
  userId: string;
  mode: AssessmentMode;
  skillDocId?: string | null;
  skillId: string;
  skillName: string;
  category: string;
  attemptNumber?: number;
  selfDeclaredLevel?: ProficiencyLevel;
  evidenceLevel?: ProficiencyLevel | null;
  mappedCatalogSkillId?: string | null;
  profile?: StudentProfile | null;
  previousReports?: IndividualAssessmentReport[];
  confirmedCareerTitle?: string | null;
}

export interface StartAssessmentResult {
  attemptId: string;
  mode: AssessmentMode;
  skillDocId: string | null;
  skillId: string;
  skillName: string;
  category: string;
  attemptNumber: number;
  durationSeconds: number;
  startedAt: string;
  expiresAt: string;
  questions: AssessmentQuestion[];
  serverToken: string;
  generationSource: 'deterministic' | 'gemini-assisted';
  adaptiveContext?: string;
}

export async function startAssessmentSession(
  input: StartAssessmentInput,
): Promise<StartAssessmentResult> {
  const attemptId = `att-${crypto.randomUUID().slice(0, 12)}`;
  const adaptive = computeAdaptiveAssessmentContext({
    skillId: input.skillId,
    skillName: input.skillName,
    profile: input.profile ?? null,
    previousReports: input.previousReports ?? [],
    confirmedCareerTitle: input.confirmedCareerTitle ?? null,
    selfDeclaredLevel: input.selfDeclaredLevel ?? 0,
  });
  const attemptNumber = Math.max(adaptive.attemptNumber, input.attemptNumber ?? 1);
  const selfDeclaredLevel = (input.selfDeclaredLevel ?? 0) as ProficiencyLevel;
  const effectiveSeedLevel: ProficiencyLevel =
    adaptive.recommendedDifficulty === 'Advanced'
      ? Math.max(selfDeclaredLevel, 4) as ProficiencyLevel
      : adaptive.recommendedDifficulty === 'Intermediate'
        ? Math.max(selfDeclaredLevel, 2) as ProficiencyLevel
        : selfDeclaredLevel;
  const evidenceLevel = input.evidenceLevel ?? null;

  let questionsWithKeys: AssessmentQuestionWithKey[];
  let generationSource: 'deterministic' | 'gemini-assisted' = 'deterministic';
  let adaptiveContext: string;

  if (input.mode === 'fresher') {
    questionsWithKeys = buildFresherDiscoveryQuestions(input.profile ?? null);
    adaptiveContext = `Zero-prerequisite Fresher Discovery calibrated for ${input.profile?.department || 'Engineering'} (${input.profile?.academicYear || 'First Year'}). No prior coding knowledge assumed.`;
  } else {
    adaptiveContext = adaptive.adaptiveSummary;
    const bankFallback = buildDeterministicSkillQuestions(
      input.skillId,
      input.skillName,
      input.category,
      effectiveSeedLevel,
      input.mappedCatalogSkillId ?? null,
    );

    // Prioritize previously weak topics first in deterministic bank if repeat attempt
    if (adaptive.weakTopics.length > 0) {
      const weakSet = new Set(adaptive.weakTopics.map((t) => t.toLowerCase()));
      bankFallback.sort((a, b) => {
        if (a.type === 'written_rubric' && b.type !== 'written_rubric') return 1;
        if (b.type === 'written_rubric' && a.type !== 'written_rubric') return -1;
        const aWeak = weakSet.has(a.topic.toLowerCase()) ? 0 : 1;
        const bWeak = weakSet.has(b.topic.toLowerCase()) ? 0 : 1;
        return aWeak - bWeak;
      });
    }

    const hasSeedBank = hasDomainQuestionBank(
      input.skillId,
      input.mappedCatalogSkillId ?? null,
    );
    if (!hasSeedBank) {
      const aiQs = await tryGenerateGeminiSkillQuestions({
        skillName: input.skillName,
        category: input.category,
        selfDeclaredLevel,
        recommendedDifficulty: adaptive.recommendedDifficulty,
        weakTopics: adaptive.weakTopics,
        confirmedCareerTitle: input.confirmedCareerTitle ?? null,
        profile: input.profile ?? null,
      });
      if (aiQs && aiQs.length >= 3) {
        const writtenPrompt = bankFallback.find((q) => q.type === 'written_rubric');
        questionsWithKeys = writtenPrompt ? [...aiQs, writtenPrompt] : aiQs;
        generationSource = 'gemini-assisted';
      } else {
        questionsWithKeys = bankFallback;
      }
    } else {
      questionsWithKeys = bankFallback;
    }
  }

  const durationSeconds = input.mode === 'fresher' ? 360 : 420;
  const now = Date.now();
  const startedAt = new Date(now).toISOString();
  const expiresAt = new Date(now + durationSeconds * 1000).toISOString();

  const payload: SignedAttemptPayload = {
    attemptId,
    userId: input.userId,
    mode: input.mode,
    skillDocId: input.skillDocId ?? null,
    skillId: input.skillId,
    skillName: input.skillName,
    category: input.category,
    attemptNumber,
    selfDeclaredLevel,
    evidenceLevel,
    startedAt,
    expiresAt,
    generationSource,
    questions: questionsWithKeys,
  };

  const serverToken = signAttemptPayload(payload);

  return {
    attemptId,
    mode: input.mode,
    skillDocId: payload.skillDocId,
    skillId: payload.skillId,
    skillName: payload.skillName,
    category: payload.category,
    attemptNumber,
    durationSeconds,
    startedAt,
    expiresAt,
    questions: stripQuestionKeys(questionsWithKeys),
    serverToken,
    generationSource,
    adaptiveContext,
  };
}

export interface SubmitAssessmentInput {
  userId: string;
  serverToken: string;
  answers: AssessmentDraftAnswer[];
  profile?: StudentProfile | null;
  skillsCatalog?: SkillCatalogItem[];
  careers?: Career[];
  resources?: LearningResource[];
}

export interface SubmitAssessmentResult {
  attemptStatus: 'submitted' | 'expired';
  submittedAt: string;
  individualReport: IndividualAssessmentReport;
  fresherReport: FresherAssessmentReport | null;
}

export async function submitAssessmentSession(
  input: SubmitAssessmentInput,
): Promise<SubmitAssessmentResult> {
  const payload = verifyAttemptToken(input.serverToken);
  if (!payload) {
    const err = new Error('Invalid or tampered assessment verification token.');
    (err as { status?: number }).status = 400;
    throw err;
  }

  if (payload.userId !== input.userId) {
    const err = new Error('Assessment token does not belong to the signed-in user.');
    (err as { status?: number }).status = 403;
    throw err;
  }

  ensureReplayStoreLoaded();
  if (completedAttemptIds.has(payload.attemptId)) {
    const err = new Error('This assessment attempt has already been submitted.');
    (err as { status?: number }).status = 409;
    throw err;
  }

  const nowMs = Date.now();
  const expiresMs = Date.parse(payload.expiresAt);
  const expiredAutoSubmitted = Number.isFinite(expiresMs) && nowMs > expiresMs + 15000;
  const submittedAt = expiredAutoSubmitted ? payload.expiresAt : new Date(nowMs).toISOString();
  const reportId = `rep-${crypto.randomUUID().slice(0, 12)}`;

  const resources =
    input.resources && input.resources.length > 0 ? input.resources : SEED_RESOURCES;
  const skillsCatalog =
    input.skillsCatalog && input.skillsCatalog.length > 0 ? input.skillsCatalog : SEED_SKILLS;
  const careers = input.careers && input.careers.length > 0 ? input.careers : SEED_CAREERS;

  const individualReport = evaluateAssessmentResponses({
    attemptId: payload.attemptId,
    userId: payload.userId,
    reportId,
    mode: payload.mode,
    skillDocId: payload.skillDocId,
    skillId: payload.skillId,
    skillName: payload.skillName,
    category: payload.category,
    attemptNumber: payload.attemptNumber,
    selfDeclaredLevel: payload.selfDeclaredLevel,
    evidenceLevel: payload.evidenceLevel,
    questions: payload.questions,
    answers: input.answers,
    startedAt: payload.startedAt,
    submittedAt,
    expiredAutoSubmitted,
    resources,
  });

  individualReport.generationSource = payload.generationSource;

  const aiExplanation = await tryExplainReportWithGemini(individualReport, input.profile ?? null);
  if (aiExplanation) {
    individualReport.aiExplanation = aiExplanation;
    individualReport.generationSource = 'gemini-assisted';
  }

  const fresherReport =
    payload.mode === 'fresher'
      ? buildFresherDiscoveryReport({
          reportId,
          attemptId: payload.attemptId,
          userId: payload.userId,
          profile: input.profile ?? null,
          individualReport,
          skillsCatalog,
          careers,
        })
      : null;

  recordSubmittedAttemptId(payload.attemptId);

  return {
    attemptStatus: expiredAutoSubmitted ? 'expired' : 'submitted',
    submittedAt,
    individualReport,
    fresherReport,
  };
}
