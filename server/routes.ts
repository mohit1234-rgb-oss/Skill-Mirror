import { type RequestHandler, Router } from 'express';
import { z } from 'zod';
import {
  listAiGuidanceLogs,
  recordAiGuidanceLog,
  recordSqlMatchSnapshot,
  syncSqlUser,
} from '../src/db/repository.ts';
import { analyzeSkillGaps } from '../src/shared/skillGap.ts';
import { rankCareersForStudent } from '../src/shared/matching.ts';
import { SEED_CAREERS, SEED_RESOURCES, SEED_SKILLS } from '../src/shared/seedData.ts';
import type {
  Career,
  LearningResource,
  SkillCatalogItem,
  StudentCertification,
  StudentProfile,
  StudentProject,
  StudentSkill,
  StudyPlan,
} from '../src/shared/types.ts';
import { checkAiRateLimit, generateAssistantGuidance } from './aiService.ts';
import { requireFirebaseAuth, type FirebaseAuthRequest } from './middleware/auth.ts';

const BOOTSTRAPPED_ADMIN_EMAIL = 'anjalisinhabanka1@gmail.com';

const careerCategoryEnum = z.enum([
  'Software Engineering',
  'Data and Artificial Intelligence',
  'Cloud and Security',
  'Advanced Technical Careers',
]);

const skillCategoryEnum = z.enum([
  'Programming Languages',
  'Frameworks & Libraries',
  'Databases',
  'Developer Tools',
  'CS Fundamentals',
  'Cloud & DevOps',
  'Data & AI',
  'Security & Systems',
]);

const syncUserSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  college: z.string().trim().max(160).optional(),
  department: z.string().trim().max(100).optional(),
});

const studentProfileContextSchema = z
  .object({
    userId: z.string().max(128).optional().default(''),
    fullName: z.string().max(100).optional().default(''),
    email: z.string().max(160).optional().default(''),
    college: z.string().max(160).optional().default(''),
    department: z.string().max(100).optional().default(''),
    degree: z.string().max(60).optional().default(''),
    academicYear: z.string().max(60).optional().default(''),
    semester: z.string().max(60).optional().default(''),
    cgpaOrPercentage: z.string().max(40).optional().default(''),
    relevantSubjects: z.array(z.string().max(100)).max(30).optional().default([]),
    technicalInterests: z.array(z.string().max(100)).max(30).optional().default([]),
    preferredDomains: z.array(careerCategoryEnum).max(4).optional().default([]),
    careerObjectives: z.string().max(800).optional().default(''),
    learningPreferences: z.array(z.string().max(100)).max(15).optional().default([]),
    dailyStudyHours: z.number().min(0.5).max(12).optional().default(2),
    availableDays: z.array(z.string().max(20)).max(7).optional().default(['Mon', 'Tue', 'Wed', 'Thu', 'Fri']),
    preferredDurationWeeks: z.number().int().min(1).max(52).optional().default(6),
    targetCompletionDate: z.string().max(30).optional().default(''),
    onboardingCompleted: z.boolean().optional().default(false),
    onboardingStep: z.number().int().min(1).max(5).optional().default(1),
    updatedAt: z.string().max(60).optional().default(''),
  })
  .nullable();

const studentSkillContextSchema = z.object({
  id: z.string().max(80),
  skillId: z.string().max(80),
  skillName: z.string().max(100),
  category: skillCategoryEnum,
  proficiency: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
  assessed: z.boolean(),
  notes: z.string().max(400).optional().default(''),
  updatedAt: z.string().max(60).optional().default(''),
});

const studentProjectContextSchema = z.object({
  id: z.string().max(80),
  title: z.string().max(120),
  description: z.string().max(600),
  techStack: z.array(z.string().max(60)).max(20).optional().default([]),
  role: z.string().max(80).optional().default(''),
  url: z.string().max(400).optional().default(''),
  createdAt: z.string().max(60).optional().default(''),
});

const studentCertificationContextSchema = z.object({
  id: z.string().max(80),
  title: z.string().max(140),
  issuer: z.string().max(120),
  issuedDate: z.string().max(30).optional().default(''),
  credentialUrl: z.string().max(400).optional().default(''),
  createdAt: z.string().max(60).optional().default(''),
});

const careerReqContextSchema = z.object({
  skillId: z.string().max(80),
  requiredLevel: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
  weight: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  importance: z.enum(['Core', 'Important', 'Supporting']),
});

const careerContextSchema = z.object({
  id: z.string().max(80),
  slug: z.string().max(80),
  title: z.string().max(100),
  category: careerCategoryEnum,
  description: z.string().max(800),
  responsibilities: z.array(z.string().max(250)).max(15).optional().default([]),
  requiredSkills: z.array(careerReqContextSchema).min(1).max(20),
  preferredSkills: z.array(careerReqContextSchema).max(15).optional().default([]),
  technologies: z.array(z.string().max(80)).max(25).optional().default([]),
  relevantSubjects: z.array(z.string().max(120)).max(20).optional().default([]),
  suggestedProjects: z.array(z.string().max(250)).max(15).optional().default([]),
  specialisations: z.array(z.string().max(120)).max(15).optional().default([]),
  updatedAt: z.string().max(60).optional().default(''),
});

const skillCatalogContextSchema = z.object({
  id: z.string().max(80),
  name: z.string().max(100),
  category: skillCategoryEnum,
  description: z.string().max(400),
  prerequisites: z.array(z.string().max(80)).max(15).optional().default([]),
});

const resourceContextSchema = z.object({
  id: z.string().max(80),
  title: z.string().max(160),
  description: z.string().max(500),
  provider: z.string().max(120),
  url: z.string().max(400),
  skillIds: z.array(z.string().max(80)).max(15),
  careerIds: z.array(z.string().max(80)).max(30),
  difficulty: z.enum(['Beginner', 'Intermediate', 'Advanced']),
  estimatedHours: z.number().min(0.5).max(200),
  resourceType: z.enum([
    'Documentation',
    'Course',
    'Video Tutorial',
    'Book',
    'Coding Practice',
    'Technical Article',
    'Project Guide',
  ]),
  verified: z.boolean(),
  accessType: z.enum(['Free', 'Free Audit / Paid Certificate', 'Freemium', 'Paid']),
});

const studyTaskContextSchema = z.object({
  id: z.string().max(80),
  planId: z.string().max(80),
  title: z.string().max(200),
  skillId: z.string().max(80),
  skillName: z.string().max(100),
  weekNumber: z.number().int().min(1).max(52),
  dayLabel: z.string().max(20),
  estimatedHours: z.number().min(0.5).max(12),
  priority: z.enum(['High', 'Medium', 'Low']),
  resourceId: z.string().max(80).nullable(),
  resourceTitle: z.string().max(180).nullable(),
  resourceUrl: z.string().max(400).nullable(),
  targetDate: z.string().max(30),
  completed: z.boolean(),
  completedAt: z.string().max(40).nullable(),
  sortOrder: z.number().int().min(1).max(1000),
});

const studyPlanContextSchema = z
  .object({
    id: z.string().max(80),
    userId: z.string().max(128),
    careerId: z.string().max(80),
    careerTitle: z.string().max(100),
    title: z.string().max(140),
    status: z.enum(['active', 'paused', 'completed']),
    weeklyHoursCapacity: z.number().min(0.5).max(84),
    totalWeeks: z.number().int().min(1).max(52),
    startDate: z.string().max(30),
    targetCompletionDate: z.string().max(30),
    createdAt: z.string().max(60),
    updatedAt: z.string().max(60),
    tasks: z.array(studyTaskContextSchema).max(400),
  })
  .nullable();

const aiAssistSchema = z.object({
  prompt: z.string().trim().min(3).max(1200),
  assistantMode: z
    .enum(['career-explain', 'gap-roadmap', 'concept-tutor', 'project-ideas', 'plan-review', 'general'])
    .default('general'),
  careerId: z.string().trim().max(80).optional(),
  context: z
    .object({
      profile: studentProfileContextSchema.optional(),
      skills: z.array(studentSkillContextSchema).max(60).optional(),
      projects: z.array(studentProjectContextSchema).max(30).optional(),
      certifications: z.array(studentCertificationContextSchema).max(30).optional(),
      activePlan: studyPlanContextSchema.optional(),
      careers: z.array(careerContextSchema).max(40).optional(),
      skillsCatalog: z.array(skillCatalogContextSchema).max(80).optional(),
      resources: z.array(resourceContextSchema).max(100).optional(),
    })
    .optional(),
});

const snapshotSqlSchema = z.object({
  id: z.string().trim().min(2).max(80).regex(/^[a-zA-Z0-9_-]+$/),
  topCareerId: z.string().trim().min(2).max(80),
  topScore: z.number().int().min(0).max(100),
  items: z
    .array(
      z.object({
        careerId: z.string().max(80),
        careerTitle: z.string().max(100),
        matchScore: z.number().min(0).max(100),
      }),
    )
    .min(1)
    .max(10),
});

export interface ApiRouterDeps {
  authMiddleware?: RequestHandler;
  syncSqlUser?: typeof syncSqlUser;
  recordSqlMatchSnapshot?: typeof recordSqlMatchSnapshot;
  listAiGuidanceLogs?: typeof listAiGuidanceLogs;
  recordAiGuidanceLog?: typeof recordAiGuidanceLog;
  checkAiRateLimit?: typeof checkAiRateLimit;
  generateAssistantGuidance?: typeof generateAssistantGuidance;
}

export function createApiRouter(deps: ApiRouterDeps = {}): Router {
  const router = Router();
  const authGuard = deps.authMiddleware ?? (requireFirebaseAuth as RequestHandler);
  const doSyncSqlUser = deps.syncSqlUser ?? syncSqlUser;
  const doRecordSnapshot = deps.recordSqlMatchSnapshot ?? recordSqlMatchSnapshot;
  const doListAiLogs = deps.listAiGuidanceLogs ?? listAiGuidanceLogs;
  const doRecordAiLog = deps.recordAiGuidanceLog ?? recordAiGuidanceLog;
  const doCheckRateLimit = deps.checkAiRateLimit ?? checkAiRateLimit;
  const doGenerateGuidance = deps.generateAssistantGuidance ?? generateAssistantGuidance;

  // Public catalog reference endpoint (returns verified catalog counts)
  router.get('/catalog/summary', (_req, res) => {
    res.json({
      skillsCount: SEED_SKILLS.length,
      careersCount: SEED_CAREERS.length,
      resourcesCount: SEED_RESOURCES.length,
    });
  });

  // Synchronize authenticated Firebase user into Cloud SQL PostgreSQL
  // Role is derived strictly server-side from verified identity claims, never from client input.
  router.post('/users/sync', authGuard, async (req: FirebaseAuthRequest, res) => {
    const parsed = syncUserSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid user sync payload.' });
      return;
    }
    try {
      const uid = req.firebaseUser!.uid;
      const email = req.firebaseUser!.email ?? '';
      const isBootstrappedAdmin =
        Boolean(req.firebaseUser!.email_verified) &&
        email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

      const userRow = await doSyncSqlUser({
        uid,
        email,
        fullName: parsed.data.fullName,
        role: isBootstrappedAdmin ? 'admin' : 'student',
        college: parsed.data.college,
        department: parsed.data.department,
      });
      res.json({ user: userRow });
    } catch {
      res.status(500).json({ error: 'Unable to synchronize user record.' });
    }
  });

  // Record deterministic recommendation snapshot in Cloud SQL
  router.post('/matches/snapshot', authGuard, async (req: FirebaseAuthRequest, res) => {
    const parsed = snapshotSqlSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid match snapshot payload.' });
      return;
    }
    try {
      const row = await doRecordSnapshot({
        id: parsed.data.id,
        userUid: req.firebaseUser!.uid,
        topCareerId: parsed.data.topCareerId,
        topScore: parsed.data.topScore,
        snapshotJson: JSON.stringify(parsed.data.items),
      });
      res.status(201).json({ snapshot: row });
    } catch {
      res.status(500).json({ error: 'Unable to save match snapshot.' });
    }
  });

  // Fetch authenticated user's AI guidance history from Cloud SQL
  router.get('/ai/history', authGuard, async (req: FirebaseAuthRequest, res) => {
    try {
      const logs = await doListAiLogs(req.firebaseUser!.uid);
      res.json({ history: logs });
    } catch {
      res.status(500).json({ error: 'Unable to load AI history.' });
    }
  });

  // Server-side Gemini AI Assistant with strict Zod context validation & deterministic fallback
  router.post('/ai/assist', authGuard, async (req: FirebaseAuthRequest, res) => {
    const parsed = aiAssistSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Please enter a valid assistant request.' });
      return;
    }

    const uid = req.firebaseUser!.uid;
    const limitCheck = doCheckRateLimit(uid);
    if (!limitCheck.allowed) {
      res.status(429).json({
        error: `AI request limit reached. Please wait ${limitCheck.retryAfterSeconds} seconds before asking again.`,
      });
      return;
    }

    try {
      const ctxData = parsed.data.context ?? {};
      const profile = (ctxData.profile ?? null) as StudentProfile | null;
      const skills = (ctxData.skills ?? []) as StudentSkill[];
      const projects = (ctxData.projects ?? []) as StudentProject[];
      const certifications = (ctxData.certifications ?? []) as StudentCertification[];
      const careers = (ctxData.careers && ctxData.careers.length > 0 ? ctxData.careers : SEED_CAREERS) as Career[];
      const skillsCatalog = (
        ctxData.skillsCatalog && ctxData.skillsCatalog.length > 0 ? ctxData.skillsCatalog : SEED_SKILLS
      ) as SkillCatalogItem[];
      const resources = (
        ctxData.resources && ctxData.resources.length > 0 ? ctxData.resources : SEED_RESOURCES
      ) as LearningResource[];
      const activePlan = (ctxData.activePlan ?? null) as StudyPlan | null;

      const topMatches = rankCareersForStudent(
        careers,
        profile,
        skills,
        skillsCatalog,
        projects,
        certifications,
      );

      const targetCareerId = parsed.data.careerId || activePlan?.careerId || topMatches[0]?.careerId;
      const targetCareer = careers.find((c) => c.id === targetCareerId) ?? careers[0];
      const gapReport = targetCareer
        ? analyzeSkillGaps(targetCareer, skills, skillsCatalog, resources, profile, projects, certifications)
        : null;

      const result = await doGenerateGuidance({
        prompt: parsed.data.prompt,
        assistantMode: parsed.data.assistantMode,
        profile,
        skills,
        topMatches,
        gapReport,
        activePlan,
      });

      try {
        await doRecordAiLog({
          userUid: uid,
          assistantMode: parsed.data.assistantMode,
          careerId: targetCareer?.id ?? '',
          prompt: parsed.data.prompt,
          responseMode: result.mode,
          modelUsed: result.modelUsed,
          summary: result.summary,
        });
      } catch (err) {
        console.warn('Non-fatal: unable to persist AI log to Cloud SQL:', err instanceof Error ? err.message : String(err));
      }

      res.json(result);
    } catch (err) {
      console.error('AI assistant route error:', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Unable to process AI guidance request right now.' });
    }
  });

  // Always return structured JSON 404 for unknown /api/* endpoints
  router.use((_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  return router;
}

export const apiRouter = createApiRouter();
