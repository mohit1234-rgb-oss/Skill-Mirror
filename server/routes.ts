import { type RequestHandler, Router } from 'express';
import { z } from 'zod';
import {
  deleteSqlUserAndData,
  listAiGuidanceLogs,
  recordAiGuidanceLog,
  recordSqlMatchSnapshot,
  syncSqlUser,
} from '../src/db/repository.ts';
import { analyzeSkillGaps } from '../src/shared/skillGap.ts';
import { rankCareersForStudent } from '../src/shared/matching.ts';
import { SEED_CAREERS, SEED_RESOURCES, SEED_SKILLS } from '../src/shared/seedData.ts';
import { analyzeStudyPlanProgressForCoach } from '../src/shared/studyPlanner.ts';
import type {
  Career,
  IndividualAssessmentReport,
  LearningResource,
  MockInterviewQuestion,
  MockInterviewResponse,
  SkillCatalogItem,
  StudentCertification,
  StudentProfile,
  StudentProject,
  StudentSkill,
  StudyPlan,
} from '../src/shared/types.ts';
import { checkAiRateLimit, generateAssistantGuidance } from './aiService.ts';
import { startAssessmentSession, submitAssessmentSession } from './assessmentService.ts';
import {
  deleteAllUserProfileAttachments,
  deleteUserProfileAttachment,
  readUserProfileAttachment,
  saveUserProfileAttachment,
} from './attachmentService.ts';
import { fetchLiveIndustryIntelligence } from './industryService.ts';
import { evaluateAdaptiveMockInterview, startAdaptiveMockInterview } from './interviewService.ts';
import { fetchLiveJobsAndInternships } from './jobsService.ts';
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
  'Communication & Soft Skills',
  'Design & Product',
  'Business & Finance',
  'Research & Analytical',
  'Domain & Other',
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
    phone: z.string().max(30).optional(),
    location: z.string().max(120).optional(),
    bio: z.string().max(600).optional(),
    photoUrl: z.string().max(400).optional(),
    graduationYear: z.string().max(20).optional(),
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

const proficiencyUnion = z.union([
  z.literal(0),
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
]);

const studentSkillContextSchema = z.object({
  id: z.string().max(80),
  skillId: z.string().max(80),
  skillName: z.string().max(100),
  category: skillCategoryEnum,
  proficiency: proficiencyUnion,
  assessed: z.boolean(),
  notes: z.string().max(400).optional().default(''),
  updatedAt: z.string().max(60).optional().default(''),
  selfDeclaredTag: z.enum(['Not Sure', 'Beginner', 'Intermediate', 'Advanced']).optional(),
  selfDeclaredLevel: proficiencyUnion.optional(),
  assessedLevel: proficiencyUnion.nullable().optional(),
  evidenceLevel: proficiencyUnion.nullable().optional(),
  evidenceCount: z.number().int().min(0).max(100).optional(),
  isCustom: z.boolean().optional(),
  mappedCatalogSkillId: z.string().max(80).nullable().optional(),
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
  phase: z
    .enum([
      'Foundations',
      'Core Technical Skills',
      'Practical Projects',
      'Portfolio',
      'ATS Resume',
      'Mock Interviews',
      'Job Preparation',
    ])
    .optional(),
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
      confirmedCareerTitle: z.string().max(120).nullable().optional(),
      industryRadarSummary: z.string().max(600).nullable().optional(),
      recentReportsSummary: z.string().max(600).nullable().optional(),
      blueprintsCount: z.number().int().min(0).max(50).optional(),
      jobApplicationsSummary: z.string().max(400).nullable().optional(),
      mockInterviewSummary: z.string().max(400).nullable().optional(),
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

const priorReportSummarySchema = z.object({
  id: z.string().max(80),
  userId: z.string().max(128).optional().default(''),
  attemptId: z.string().max(80).optional().default(''),
  mode: z.enum(['skill', 'fresher']),
  skillId: z.string().max(80),
  skillName: z.string().max(100),
  category: z.string().max(60).optional().default(''),
  attemptNumber: z.number().int().min(1).max(500).optional().default(1),
  completedAt: z.string().max(40),
  percentage: z.number().int().min(0).max(100),
  topicBreakdown: z
    .array(
      z.object({
        topic: z.string().max(120),
        earnedPoints: z.number().min(0).max(200),
        maxPoints: z.number().min(0).max(200),
        percentage: z.number().min(0).max(100),
        status: z.enum(['Strong', 'Developing', 'Gap']),
      }),
    )
    .max(15)
    .optional()
    .default([]),
});

const startAssessmentSchema = z.object({
  mode: z.enum(['skill', 'fresher']),
  skillDocId: z.string().max(80).nullable().optional(),
  skillId: z.string().trim().min(1).max(80),
  skillName: z.string().trim().min(1).max(100),
  category: z.string().trim().min(1).max(60),
  attemptNumber: z.number().int().min(1).max(500).optional().default(1),
  selfDeclaredLevel: proficiencyUnion.optional().default(0),
  evidenceLevel: proficiencyUnion.nullable().optional().default(null),
  mappedCatalogSkillId: z.string().max(80).nullable().optional().default(null),
  profile: studentProfileContextSchema.optional(),
  previousReports: z.array(priorReportSummarySchema).max(30).optional().default([]),
  confirmedCareerTitle: z.string().max(120).nullable().optional(),
});

const submitAssessmentSchema = z.object({
  serverToken: z.string().min(20).max(16384),
  answers: z
    .array(
      z.object({
        questionId: z.string().min(1).max(80),
        selectedIndex: z.number().int().min(0).max(10).nullable().optional(),
        writtenResponse: z.string().max(2500).optional(),
      }),
    )
    .max(20),
  profile: studentProfileContextSchema.optional(),
  careers: z.array(careerContextSchema).max(40).optional(),
  skillsCatalog: z.array(skillCatalogContextSchema).max(80).optional(),
  resources: z.array(resourceContextSchema).max(100).optional(),
});

const uploadAttachmentSchema = z.object({
  filename: z.string().trim().min(1).max(160),
  mimeType: z.string().trim().min(1).max(100),
  dataBase64: z.string().min(4).max(3_200_000),
});

const industryIntelSchema = z.object({
  careerId: z.string().trim().min(1).max(80),
  careerTitle: z.string().trim().min(2).max(120),
  careerCategory: z.string().trim().min(2).max(80).optional().default('Software Engineering'),
  technologies: z.array(z.string().max(80)).max(25).optional().default([]),
  locationScope: z.string().trim().max(80).optional().default('Global / India Tech Hiring'),
  forceRefresh: z.boolean().optional().default(false),
});

const liveJobsQuerySchema = z.object({
  query: z.string().max(80).optional().default(''),
  jobTypeFilter: z.enum(['all', 'internship', 'full-time', 'remote']).optional().default('all'),
  skills: z.array(studentSkillContextSchema).max(60).optional().default([]),
  skillsCatalog: z.array(skillCatalogContextSchema).max(80).optional(),
  targetCareerTitle: z.string().max(120).nullable().optional(),
});

const coachAnalyzeSchema = z.object({
  activePlan: studyPlanContextSchema,
  reports: z.array(priorReportSummarySchema).max(40).optional().default([]),
  profile: studentProfileContextSchema.optional(),
  todayIso: z.string().max(20).optional(),
});

const startMockInterviewSchema = z.object({
  careerId: z.string().trim().min(1).max(80),
  careerTitle: z.string().trim().min(2).max(120),
  focusSkills: z.array(z.string().max(80)).max(15).optional().default([]),
  weakSkills: z.array(z.string().max(80)).max(10).optional().default([]),
  targetJdExcerpt: z.string().max(1200).optional().default(''),
  projects: z.array(studentProjectContextSchema).max(10).optional().default([]),
  profile: studentProfileContextSchema.optional(),
});

const evaluateMockInterviewSchema = z.object({
  careerTitle: z.string().trim().min(2).max(120),
  questions: z
    .array(
      z.object({
        id: z.string().min(1).max(40),
        type: z.enum(['technical', 'behavioral', 'scenario', 'system_design']),
        topic: z.string().max(120),
        skillFocus: z.string().max(80),
        difficulty: z.enum(['Foundational', 'Intermediate', 'Advanced']),
        prompt: z.string().max(600),
        rubricCriteria: z.array(z.string().max(200)).max(6),
      }),
    )
    .min(1)
    .max(10),
  responses: z
    .array(
      z.object({
        questionId: z.string().min(1).max(40),
        answer: z.string().max(4000),
      }),
    )
    .max(10),
});

export interface ApiRouterDeps {
  authMiddleware?: RequestHandler;
  syncSqlUser?: typeof syncSqlUser;
  deleteSqlUserAndData?: typeof deleteSqlUserAndData;
  recordSqlMatchSnapshot?: typeof recordSqlMatchSnapshot;
  listAiGuidanceLogs?: typeof listAiGuidanceLogs;
  recordAiGuidanceLog?: typeof recordAiGuidanceLog;
  checkAiRateLimit?: typeof checkAiRateLimit;
  generateAssistantGuidance?: typeof generateAssistantGuidance;
  startAssessmentSession?: typeof startAssessmentSession;
  submitAssessmentSession?: typeof submitAssessmentSession;
  saveUserProfileAttachment?: typeof saveUserProfileAttachment;
  readUserProfileAttachment?: typeof readUserProfileAttachment;
  deleteUserProfileAttachment?: typeof deleteUserProfileAttachment;
  deleteAllUserProfileAttachments?: typeof deleteAllUserProfileAttachments;
  fetchLiveIndustryIntelligence?: typeof fetchLiveIndustryIntelligence;
  fetchLiveJobsAndInternships?: typeof fetchLiveJobsAndInternships;
  startAdaptiveMockInterview?: typeof startAdaptiveMockInterview;
  evaluateAdaptiveMockInterview?: typeof evaluateAdaptiveMockInterview;
}

export function createApiRouter(deps: ApiRouterDeps = {}): Router {
  const router = Router();
  const authGuard = deps.authMiddleware ?? (requireFirebaseAuth as RequestHandler);
  const doSyncSqlUser = deps.syncSqlUser ?? syncSqlUser;
  const doDeleteSqlUserAndData = deps.deleteSqlUserAndData ?? deleteSqlUserAndData;
  const doRecordSnapshot = deps.recordSqlMatchSnapshot ?? recordSqlMatchSnapshot;
  const doListAiLogs = deps.listAiGuidanceLogs ?? listAiGuidanceLogs;
  const doRecordAiLog = deps.recordAiGuidanceLog ?? recordAiGuidanceLog;
  const doCheckRateLimit = deps.checkAiRateLimit ?? checkAiRateLimit;
  const doGenerateGuidance = deps.generateAssistantGuidance ?? generateAssistantGuidance;
  const doStartAssessment = deps.startAssessmentSession ?? startAssessmentSession;
  const doSubmitAssessment = deps.submitAssessmentSession ?? submitAssessmentSession;
  const doSaveAttachment = deps.saveUserProfileAttachment ?? saveUserProfileAttachment;
  const doReadAttachment = deps.readUserProfileAttachment ?? readUserProfileAttachment;
  const doDeleteAttachment = deps.deleteUserProfileAttachment ?? deleteUserProfileAttachment;
  const doDeleteAllAttachments = deps.deleteAllUserProfileAttachments ?? deleteAllUserProfileAttachments;
  const doFetchIndustryIntel = deps.fetchLiveIndustryIntelligence ?? fetchLiveIndustryIntelligence;
  const doFetchLiveJobs = deps.fetchLiveJobsAndInternships ?? fetchLiveJobsAndInternships;
  const doStartMockInterview = deps.startAdaptiveMockInterview ?? startAdaptiveMockInterview;
  const doEvaluateMockInterview = deps.evaluateAdaptiveMockInterview ?? evaluateAdaptiveMockInterview;

  // Public catalog reference endpoint (returns verified catalog counts)
  router.get('/catalog/summary', (_req, res) => {
    res.json({
      skillsCount: SEED_SKILLS.length,
      careersCount: SEED_CAREERS.length,
      resourcesCount: SEED_RESOURCES.length,
    });
  });

  // Synchronize authenticated Firebase user into Cloud SQL PostgreSQL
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

  // Permanently delete all Cloud SQL user records & stored profile attachments for the authenticated UID
  router.delete('/account', authGuard, async (req: FirebaseAuthRequest, res) => {
    try {
      const uid = req.firebaseUser!.uid;
      await doDeleteAllAttachments(uid);
      const result = await doDeleteSqlUserAndData(uid);
      res.json(result);
    } catch {
      res.status(500).json({ error: 'Unable to remove relational database records for this account.' });
    }
  });

  // Upload validated optional Resume / Portfolio attachment (UID-isolated)
  router.post('/profile/attachments', authGuard, async (req: FirebaseAuthRequest, res) => {
    const parsed = uploadAttachmentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid attachment upload payload.' });
      return;
    }
    try {
      const meta = await doSaveAttachment({
        uid: req.firebaseUser!.uid,
        filename: parsed.data.filename,
        mimeType: parsed.data.mimeType,
        dataBase64: parsed.data.dataBase64,
      });
      res.status(201).json({
        attachmentId: meta.attachmentId,
        filename: meta.filename,
        mimeType: meta.mimeType,
        sizeBytes: meta.sizeBytes,
        createdAt: meta.createdAt,
      });
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (status === 400 || status === 403) {
        res.status(status).json({ error: err instanceof Error ? err.message : 'Invalid file attachment.' });
        return;
      }
      res.status(500).json({ error: 'Unable to store profile attachment.' });
    }
  });

  // Download an owner's Resume / Portfolio attachment safely
  router.get('/profile/attachments/:attachmentId', authGuard, async (req: FirebaseAuthRequest, res) => {
    try {
      const attachmentId = String(req.params.attachmentId ?? '');
      const found = await doReadAttachment(req.firebaseUser!.uid, attachmentId);
      if (!found) {
        res.status(404).json({ error: 'Attachment not found.' });
        return;
      }
      res.setHeader('Content-Type', found.meta.mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('Content-Disposition', `attachment; filename="${found.meta.filename}"`);
      res.send(found.buffer);
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (status === 400 || status === 403) {
        res.status(status).json({ error: err instanceof Error ? err.message : 'Invalid attachment request.' });
        return;
      }
      res.status(500).json({ error: 'Unable to read attachment.' });
    }
  });

  // Delete an owner's Resume / Portfolio attachment
  router.delete('/profile/attachments/:attachmentId', authGuard, async (req: FirebaseAuthRequest, res) => {
    try {
      const attachmentId = String(req.params.attachmentId ?? '');
      const removed = await doDeleteAttachment(req.firebaseUser!.uid, attachmentId);
      res.json({ deleted: removed });
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (status === 400 || status === 403) {
        res.status(status).json({ error: err instanceof Error ? err.message : 'Invalid attachment request.' });
        return;
      }
      res.status(500).json({ error: 'Unable to delete attachment.' });
    }
  });

  // Start a timed skill or fresher discovery assessment with server-signed deadline & question set
  router.post('/assessments/start', authGuard, async (req: FirebaseAuthRequest, res) => {
    const parsed = startAssessmentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid assessment start request.' });
      return;
    }
    try {
      const result = await doStartAssessment({
        userId: req.firebaseUser!.uid,
        mode: parsed.data.mode,
        skillDocId: parsed.data.skillDocId ?? null,
        skillId: parsed.data.skillId,
        skillName: parsed.data.skillName,
        category: parsed.data.category,
        attemptNumber: parsed.data.attemptNumber,
        selfDeclaredLevel: parsed.data.selfDeclaredLevel,
        evidenceLevel: parsed.data.evidenceLevel ?? null,
        mappedCatalogSkillId: parsed.data.mappedCatalogSkillId ?? null,
        profile: (parsed.data.profile ?? null) as StudentProfile | null,
        previousReports: (parsed.data.previousReports ?? []) as unknown as IndividualAssessmentReport[],
        confirmedCareerTitle: parsed.data.confirmedCareerTitle ?? null,
      });
      res.status(201).json(result);
    } catch (err) {
      console.error('Failed to start assessment session:', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Unable to initialize timed assessment session.' });
    }
  });

  // Submit & score an assessment attempt deterministically server-side
  router.post('/assessments/submit', authGuard, async (req: FirebaseAuthRequest, res) => {
    const parsed = submitAssessmentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid assessment submission payload.' });
      return;
    }
    try {
      const result = await doSubmitAssessment({
        userId: req.firebaseUser!.uid,
        serverToken: parsed.data.serverToken,
        answers: parsed.data.answers,
        profile: (parsed.data.profile ?? null) as StudentProfile | null,
        careers: (parsed.data.careers ?? undefined) as Career[] | undefined,
        skillsCatalog: (parsed.data.skillsCatalog ?? undefined) as SkillCatalogItem[] | undefined,
        resources: (parsed.data.resources ?? undefined) as LearningResource[] | undefined,
      });
      res.json(result);
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (status === 400 || status === 403 || status === 409) {
        res.status(status).json({ error: err instanceof Error ? err.message : 'Invalid assessment submission.' });
        return;
      }
      console.error('Failed to submit assessment session:', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Unable to evaluate assessment responses.' });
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
        confirmedCareerTitle: ctxData.confirmedCareerTitle ?? null,
        industryRadarSummary: ctxData.industryRadarSummary ?? null,
        recentReportsSummary: ctxData.recentReportsSummary ?? null,
        blueprintsCount: ctxData.blueprintsCount ?? 0,
        jobApplicationsSummary: ctxData.jobApplicationsSummary ?? null,
        mockInterviewSummary: ctxData.mockInterviewSummary ?? null,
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

  // Live Industry Intelligence via Gemini Search Grounding + Cloud SQL cache
  router.post('/industry/intelligence', authGuard, async (req: FirebaseAuthRequest, res) => {
    const parsed = industryIntelSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid industry intelligence request.' });
      return;
    }
    try {
      const report = await doFetchIndustryIntel({
        careerId: parsed.data.careerId,
        careerTitle: parsed.data.careerTitle,
        careerCategory: parsed.data.careerCategory,
        technologies: parsed.data.technologies,
        locationScope: parsed.data.locationScope,
        forceRefresh: parsed.data.forceRefresh,
      });
      res.json(report);
    } catch (err) {
      console.error('Industry intelligence error:', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Unable to fetch industry intelligence right now.' });
    }
  });

  // Live Jobs & Internships feed (SSRF-safe allowlisted public job APIs + deduplication + skill match)
  router.post('/jobs/live', authGuard, async (req: FirebaseAuthRequest, res) => {
    const parsed = liveJobsQuerySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid job search request.' });
      return;
    }
    try {
      const skillsCatalog = (
        parsed.data.skillsCatalog && parsed.data.skillsCatalog.length > 0 ? parsed.data.skillsCatalog : SEED_SKILLS
      ) as SkillCatalogItem[];
      const result = await doFetchLiveJobs({
        query: parsed.data.query,
        jobTypeFilter: parsed.data.jobTypeFilter,
        studentSkills: parsed.data.skills as StudentSkill[],
        skillsCatalog,
        targetCareerTitle: parsed.data.targetCareerTitle ?? null,
      });
      res.json(result);
    } catch (err) {
      console.error('Live jobs route error:', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Unable to retrieve job listings right now.' });
    }
  });

  // Personal Learning Coach non-destructive study plan analysis
  router.post('/coach/analyze', authGuard, async (req: FirebaseAuthRequest, res) => {
    const parsed = coachAnalyzeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid study coach payload.' });
      return;
    }
    try {
      const suggestion = analyzeStudyPlanProgressForCoach({
        plan: (parsed.data.activePlan ?? null) as StudyPlan | null,
        reports: parsed.data.reports as unknown as IndividualAssessmentReport[],
        profile: (parsed.data.profile ?? null) as StudentProfile | null,
        todayIso: parsed.data.todayIso,
      });
      res.json(suggestion);
    } catch (err) {
      console.error('Learning coach error:', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Unable to analyze study plan right now.' });
    }
  });

  // Adaptive Mock Interview Start
  router.post('/interviews/start', authGuard, async (req: FirebaseAuthRequest, res) => {
    const parsed = startMockInterviewSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid mock interview request.' });
      return;
    }
    try {
      const session = await doStartMockInterview({
        careerId: parsed.data.careerId,
        careerTitle: parsed.data.careerTitle,
        focusSkills: parsed.data.focusSkills,
        weakSkills: parsed.data.weakSkills,
        targetJdExcerpt: parsed.data.targetJdExcerpt,
        projects: parsed.data.projects as StudentProject[],
        profile: (parsed.data.profile ?? null) as StudentProfile | null,
      });
      res.status(201).json(session);
    } catch (err) {
      console.error('Mock interview start error:', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Unable to start mock interview session.' });
    }
  });

  // Adaptive Mock Interview Evaluate
  router.post('/interviews/evaluate', authGuard, async (req: FirebaseAuthRequest, res) => {
    const parsed = evaluateMockInterviewSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid mock interview responses.' });
      return;
    }
    try {
      const evaluation = await doEvaluateMockInterview({
        careerTitle: parsed.data.careerTitle,
        questions: parsed.data.questions as MockInterviewQuestion[],
        responses: parsed.data.responses as MockInterviewResponse[],
      });
      res.json(evaluation);
    } catch (err) {
      console.error('Mock interview evaluation error:', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Unable to evaluate mock interview.' });
    }
  });

  // Always return structured JSON 404 for unknown /api/* endpoints
  router.use((_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  return router;
}

export const apiRouter = createApiRouter();
