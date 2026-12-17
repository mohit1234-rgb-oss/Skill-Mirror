import type { User } from 'firebase/auth';
import {
  type DocumentReference,
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  SEED_CAREERS,
  SEED_CAREER_CATEGORIES,
  SEED_RESOURCES,
  SEED_SKILLS,
} from '../shared/seedData.ts';
import {
  computeEvidenceForSkill,
  levelToSelfDeclaredTag,
} from '../shared/skillHelpers.ts';
import {
  normalizeOptionalSectionInput,
} from '../shared/profileValidation.ts';
import type {
  AssessmentDraftAnswer,
  AuthUser,
  Career,
  CareerCategory,
  CareerChangeRecord,
  CareerPreferences,
  FresherAssessmentReport,
  IndividualAssessmentReport,
  JobApplication,
  JobApplicationStatus,
  LearningResource,
  MockInterviewQuestion,
  MockInterviewResponse,
  MockInterviewRubricItem,
  MockInterviewSession,
  OptionalProfileSection,
  OptionalProfileTemplateKey,
  OptionalSectionEntry,
  ProficiencyLevel,
  ProgressEvent,
  ProjectBlueprint,
  ProjectDifficulty,
  ProjectMilestone,
  ResumeExperienceEntry,
  RoadmapPhase,
  SectionVisibility,
  SelfDeclaredTag,
  SkillAssessmentAttempt,
  SkillCatalogItem,
  StudentCertification,
  StudentProfile,
  StudentProject,
  StudentResume,
  StudentSkill,
  StudyPlan,
  StudyTask,
} from '../shared/types.ts';
import { ROADMAP_PHASES } from '../shared/types.ts';
import type { GeneratedStudyPlanDraft } from '../shared/studyPlanner.ts';
import { OperationType, db, handleFirestoreError } from './firebase.ts';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'anjalisinhabanka1@gmail.com';

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function sanitizeId(raw: string, fallbackPrefix = 'item'): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 76);
  return cleaned || makeUuidId(fallbackPrefix);
}

function normalizeOptionalHttpUrl(raw: string, fieldLabel: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (!/^https?:\/\/.+$/i.test(trimmed)) {
    throw new Error(`${fieldLabel} must start with http:// or https:// (or leave blank).`);
  }
  return trimmed.slice(0, 400);
}

function normalizeSafePhotoUrl(raw: string | undefined): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';
  if (/^\/avatars\/[a-zA-Z0-9_-]+\.svg$/.test(trimmed)) {
    return trimmed;
  }
  if (/^https?:\/\/.+$/i.test(trimmed)) {
    return trimmed.slice(0, 400);
  }
  throw new Error('Profile photo URL must start with https:// or select a built-in avatar.');
}

function makeUuidId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 12)
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}-${rand}`;
}

export interface CatalogBundle {
  skills: SkillCatalogItem[];
  careers: Career[];
  resources: LearningResource[];
  firestoreSeeded: boolean;
}

export async function loadPublicCatalog(): Promise<CatalogBundle> {
  try {
    const [skillsSnap, careersSnap, resourcesSnap] = await Promise.all([
      getDocs(query(collection(db, 'skills'), limit(120))),
      getDocs(query(collection(db, 'careers'), limit(60))),
      getDocs(query(collection(db, 'learningResources'), limit(150))),
    ]);

    const firestoreSeeded = !skillsSnap.empty && !careersSnap.empty && !resourcesSnap.empty;

    const skills: SkillCatalogItem[] = skillsSnap.empty
      ? SEED_SKILLS
      : skillsSnap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: String(data.id ?? d.id),
              name: String(data.name ?? ''),
              category: data.category as SkillCatalogItem['category'],
              description: String(data.description ?? ''),
              prerequisites: Array.isArray(data.prerequisites) ? data.prerequisites.map(String) : [],
            };
          })
          .sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));

    const careers: Career[] = careersSnap.empty
      ? SEED_CAREERS
      : careersSnap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: String(data.id ?? d.id),
              slug: String(data.slug ?? d.id),
              title: String(data.title ?? ''),
              category: data.category as CareerCategory,
              description: String(data.description ?? ''),
              responsibilities: Array.isArray(data.responsibilities) ? data.responsibilities.map(String) : [],
              requiredSkills: Array.isArray(data.requiredSkills) ? data.requiredSkills : [],
              preferredSkills: Array.isArray(data.preferredSkills) ? data.preferredSkills : [],
              technologies: Array.isArray(data.technologies) ? data.technologies.map(String) : [],
              relevantSubjects: Array.isArray(data.relevantSubjects) ? data.relevantSubjects.map(String) : [],
              suggestedProjects: Array.isArray(data.suggestedProjects) ? data.suggestedProjects.map(String) : [],
              specialisations: Array.isArray(data.specialisations) ? data.specialisations.map(String) : [],
              updatedAt: toIsoString(data.updatedAt),
            };
          })
          .sort((a, b) => a.category.localeCompare(b.category) || a.title.localeCompare(b.title));

    const resources: LearningResource[] = resourcesSnap.empty
      ? SEED_RESOURCES
      : resourcesSnap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: String(data.id ?? d.id),
              title: String(data.title ?? ''),
              description: String(data.description ?? ''),
              provider: String(data.provider ?? ''),
              url: String(data.url ?? ''),
              skillIds: Array.isArray(data.skillIds) ? data.skillIds.map(String) : [],
              careerIds: Array.isArray(data.careerIds) ? data.careerIds.map(String) : [],
              difficulty: data.difficulty as LearningResource['difficulty'],
              estimatedHours: Number(data.estimatedHours ?? 1),
              resourceType: data.resourceType as LearningResource['resourceType'],
              verified: Boolean(data.verified),
              accessType: data.accessType as LearningResource['accessType'],
            };
          })
          .sort((a, b) => Number(b.verified) - Number(a.verified) || a.title.localeCompare(b.title));

    return { skills, careers, resources, firestoreSeeded };
  } catch (error) {
    console.warn('Public catalog Firestore read fallback:', error instanceof Error ? error.message : String(error));
    return {
      skills: SEED_SKILLS,
      careers: SEED_CAREERS,
      resources: SEED_RESOURCES,
      firestoreSeeded: false,
    };
  }
}

const inFlightEnsureUser = new Map<string, Promise<AuthUser>>();

async function getDocPreferServer(ref: DocumentReference) {
  try {
    return await getDocFromServer(ref);
  } catch {
    return await getDoc(ref);
  }
}

export async function ensureUserAccountAndProfile(
  firebaseUser: User,
  overrides?: { fullName?: string; college?: string; department?: string },
): Promise<AuthUser> {
  const uid = firebaseUser.uid;
  const existingPromise = inFlightEnsureUser.get(uid);
  if (existingPromise) {
    return existingPromise;
  }

  const run = (async (): Promise<AuthUser> => {
    // Ensure the fresh Auth ID token is ready before issuing Firestore rules-protected writes
    try {
      await firebaseUser.getIdToken();
    } catch {
      // Proceed; Firestore SDK will still attach active session if available
    }

    const email = (firebaseUser.email ?? `${uid}@skillmirror.local`).toLowerCase().slice(0, 160);
    const rawName = (overrides?.fullName ?? firebaseUser.displayName ?? email.split('@')[0] ?? 'Engineering Student').trim();
    const fullName = rawName.length >= 2 ? rawName.slice(0, 100) : 'Engineering Student';

    const isBootstrappedAdmin =
      Boolean(firebaseUser.emailVerified) && email === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

    let hasAdminAllowlist = false;
    if (firebaseUser.emailVerified) {
      try {
        const adminSnap = await getDoc(doc(db, 'adminUsers', uid));
        hasAdminAllowlist = adminSnap.exists();
      } catch {
        hasAdminAllowlist = false;
      }
    }

    const userPath = `users/${uid}`;
    let existingRole: 'student' | 'admin' = isBootstrappedAdmin || hasAdminAllowlist ? 'admin' : 'student';

    try {
      const userDocRef = doc(db, 'users', uid);
      const userSnap = await getDocPreferServer(userDocRef);

      if (!userSnap.exists()) {
        await setDoc(userDocRef, {
          uid,
          email,
          fullName,
          role: existingRole,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const existingData = userSnap.data();
        if (isBootstrappedAdmin || hasAdminAllowlist) {
          existingRole = 'admin';
        } else {
          existingRole = 'student';
        }
        if (
          overrides?.fullName &&
          overrides.fullName.trim().length >= 2 &&
          overrides.fullName.trim().slice(0, 100) !== existingData.fullName
        ) {
          await updateDoc(userDocRef, {
            fullName: overrides.fullName.trim().slice(0, 100),
            updatedAt: serverTimestamp(),
          });
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, userPath);
    }

    // Ensure default student profile document exists
    const profilePath = `users/${uid}/profiles/main`;
    try {
      const profileRef = doc(db, 'users', uid, 'profiles', 'main');
      const profileSnap = await getDocPreferServer(profileRef);
      if (!profileSnap.exists()) {
        await setDoc(profileRef, {
          userId: uid,
          fullName,
          email,
          phone: '',
          location: '',
          bio: '',
          photoUrl: '',
          graduationYear: '',
          college: (overrides?.college?.trim() || 'MIT Academy of Engineering (MITAOE), Alandi, Pune').slice(0, 160),
          department: (overrides?.department?.trim() || 'Computer Engineering').slice(0, 100),
          degree: 'B.Tech',
          academicYear: 'Third Year (TY)',
          semester: 'Semester 5',
          cgpaOrPercentage: '',
          relevantSubjects: ['Data Structures & Algorithms', 'Database Management Systems'],
          technicalInterests: [],
          preferredDomains: ['Software Engineering'],
          careerObjectives: '',
          learningPreferences: ['Official Documentation'],
          dailyStudyHours: 2,
          availableDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
          preferredDurationWeeks: 6,
          targetCompletionDate: '',
          onboardingCompleted: false,
          onboardingStep: 1,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, profilePath);
    }

    return {
      id: uid,
      email,
      fullName,
      role: existingRole,
    };
  })();

  inFlightEnsureUser.set(uid, run);
  try {
    return await run;
  } finally {
    inFlightEnsureUser.delete(uid);
  }
}

export interface RawWorkspaceData {
  profile: StudentProfile | null;
  skills: StudentSkill[];
  projects: StudentProject[];
  certifications: StudentCertification[];
  savedCareerIds: string[];
  bookmarkedResourceIds: string[];
  completedResourceIds: string[];
  studyPlans: StudyPlan[];
  progressEvents: ProgressEvent[];
  recommendationsHistory: Array<{
    id: string;
    topCareerId: string;
    topScore: number;
    items: Array<{ careerId: string; careerTitle: string; matchScore: number }>;
    createdAt: string;
  }>;
  assessmentAttempts: SkillAssessmentAttempt[];
  assessmentReports: IndividualAssessmentReport[];
  fresherAssessments: FresherAssessmentReport[];
  optionalSections: OptionalProfileSection[];
  careerPreferences: CareerPreferences | null;
  projectBlueprints: ProjectBlueprint[];
  jobApplications: JobApplication[];
  resumes: StudentResume[];
  mockInterviews: MockInterviewSession[];
}

export async function loadUserWorkspaceData(uid: string): Promise<RawWorkspaceData> {
  try {
    const [
      profileSnap,
      skillsSnap,
      projectsSnap,
      certsSnap,
      savedSnap,
      bookmarksSnap,
      plansSnap,
      tasksSnap,
      eventsSnap,
      recsSnap,
      attemptsSnap,
      reportsSnap,
      fresherSnap,
      optionalSnap,
      prefsSnap,
      blueprintsSnap,
      jobsSnap,
      resumesSnap,
      interviewsSnap,
    ] = await Promise.all([
      getDoc(doc(db, 'users', uid, 'profiles', 'main')),
      getDocs(query(collection(db, 'users', uid, 'studentSkills'), where('userId', '==', uid), limit(100))),
      getDocs(query(collection(db, 'users', uid, 'projects'), where('userId', '==', uid), limit(30))),
      getDocs(query(collection(db, 'users', uid, 'certifications'), where('userId', '==', uid), limit(30))),
      getDocs(query(collection(db, 'users', uid, 'savedCareers'), where('userId', '==', uid), limit(30))),
      getDocs(query(collection(db, 'users', uid, 'bookmarkedResources'), where('userId', '==', uid), limit(80))),
      getDocs(query(collection(db, 'users', uid, 'studyPlans'), where('userId', '==', uid), limit(20))),
      getDocs(query(collection(db, 'users', uid, 'studyTasks'), where('userId', '==', uid), limit(500))),
      getDocs(query(collection(db, 'users', uid, 'progressEvents'), where('userId', '==', uid), orderBy('createdAt', 'desc'), limit(60))),
      getDocs(query(collection(db, 'users', uid, 'careerRecommendations'), where('userId', '==', uid), orderBy('createdAt', 'desc'), limit(10))),
      getDocs(query(collection(db, 'users', uid, 'skillAssessments'), where('userId', '==', uid), orderBy('createdAt', 'desc'), limit(40))),
      getDocs(query(collection(db, 'users', uid, 'assessmentReports'), where('userId', '==', uid), orderBy('createdAt', 'desc'), limit(50))),
      getDocs(query(collection(db, 'users', uid, 'fresherAssessments'), where('userId', '==', uid), orderBy('createdAt', 'desc'), limit(15))),
      getDocs(query(collection(db, 'users', uid, 'optionalSections'), where('userId', '==', uid), limit(40))),
      getDoc(doc(db, 'users', uid, 'careerPreferences', 'main')),
      getDocs(query(collection(db, 'users', uid, 'projectBlueprints'), where('userId', '==', uid), limit(30))),
      getDocs(query(collection(db, 'users', uid, 'jobApplications'), where('userId', '==', uid), limit(80))),
      getDocs(query(collection(db, 'users', uid, 'resumes'), where('userId', '==', uid), limit(20))),
      getDocs(query(collection(db, 'users', uid, 'mockInterviews'), where('userId', '==', uid), orderBy('createdAt', 'desc'), limit(30))),
    ]);

    const profile: StudentProfile | null = profileSnap.exists()
      ? (() => {
          const d = profileSnap.data();
          return {
            userId: String(d.userId ?? uid),
            fullName: String(d.fullName ?? ''),
            email: String(d.email ?? ''),
            phone: String(d.phone ?? ''),
            location: String(d.location ?? ''),
            bio: String(d.bio ?? ''),
            photoUrl: String(d.photoUrl ?? ''),
            graduationYear: String(d.graduationYear ?? ''),
            college: String(d.college ?? ''),
            department: String(d.department ?? ''),
            degree: String(d.degree ?? ''),
            academicYear: String(d.academicYear ?? ''),
            semester: String(d.semester ?? ''),
            cgpaOrPercentage: String(d.cgpaOrPercentage ?? ''),
            relevantSubjects: Array.isArray(d.relevantSubjects) ? d.relevantSubjects.map(String) : [],
            technicalInterests: Array.isArray(d.technicalInterests) ? d.technicalInterests.map(String) : [],
            preferredDomains: Array.isArray(d.preferredDomains) ? (d.preferredDomains as CareerCategory[]) : [],
            careerObjectives: String(d.careerObjectives ?? ''),
            learningPreferences: Array.isArray(d.learningPreferences) ? d.learningPreferences.map(String) : [],
            dailyStudyHours: Number(d.dailyStudyHours ?? 2),
            availableDays: Array.isArray(d.availableDays) ? d.availableDays.map(String) : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
            preferredDurationWeeks: Number(d.preferredDurationWeeks ?? 6),
            targetCompletionDate: String(d.targetCompletionDate ?? ''),
            onboardingCompleted: Boolean(d.onboardingCompleted),
            onboardingStep: Number(d.onboardingStep ?? 1),
            updatedAt: toIsoString(d.updatedAt),
          };
        })()
      : null;

    const skills: StudentSkill[] = skillsSnap.docs
      .map((d) => {
        const data = d.data();
        const prof = Number(data.proficiency ?? 0) as ProficiencyLevel;
        const selfLevel =
          data.selfDeclaredLevel !== undefined
            ? (Number(data.selfDeclaredLevel) as ProficiencyLevel)
            : Boolean(data.assessed)
              ? prof
              : 0;
        const assessedLvl =
          data.assessedLevel !== undefined && data.assessedLevel !== null
            ? (Number(data.assessedLevel) as ProficiencyLevel)
            : null;
        const evidenceLvl =
          data.evidenceLevel !== undefined && data.evidenceLevel !== null
            ? (Number(data.evidenceLevel) as ProficiencyLevel)
            : null;
        return {
          id: String(data.id ?? d.id),
          skillId: String(data.skillId ?? d.id),
          skillName: String(data.skillName ?? ''),
          category: data.category as StudentSkill['category'],
          proficiency: prof,
          assessed: Boolean(data.assessed),
          notes: String(data.notes ?? ''),
          selfDeclaredTag: (data.selfDeclaredTag as SelfDeclaredTag) ?? levelToSelfDeclaredTag(selfLevel),
          selfDeclaredLevel: selfLevel,
          assessedLevel: assessedLvl,
          evidenceLevel: evidenceLvl,
          evidenceCount: Number(data.evidenceCount ?? 0),
          isCustom: Boolean(data.isCustom),
          mappedCatalogSkillId: data.mappedCatalogSkillId ? String(data.mappedCatalogSkillId) : null,
          lastAssessedAt: data.lastAssessedAt ? String(data.lastAssessedAt) : null,
          latestReportId: data.latestReportId ? String(data.latestReportId) : null,
          assessmentAttemptsCount: Number(data.assessmentAttemptsCount ?? 0),
          updatedAt: toIsoString(data.updatedAt),
        };
      })
      .sort((a, b) => Number(b.assessed) - Number(a.assessed) || b.proficiency - a.proficiency || a.skillName.localeCompare(b.skillName));

    const projects: StudentProject[] = projectsSnap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id ?? d.id),
          title: String(data.title ?? ''),
          description: String(data.description ?? ''),
          techStack: Array.isArray(data.techStack) ? data.techStack.map(String) : [],
          role: String(data.role ?? ''),
          url: String(data.url ?? ''),
          createdAt: toIsoString(data.createdAt),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const certifications: StudentCertification[] = certsSnap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id ?? d.id),
          title: String(data.title ?? ''),
          issuer: String(data.issuer ?? ''),
          issuedDate: String(data.issuedDate ?? ''),
          credentialUrl: String(data.credentialUrl ?? ''),
          createdAt: toIsoString(data.createdAt),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const savedCareerIds = savedSnap.docs.map((d) => String(d.data().careerId ?? d.id));
    const bookmarkedResourceIds = bookmarksSnap.docs
      .filter((d) => Boolean(d.data().bookmarked))
      .map((d) => String(d.data().resourceId ?? d.id));
    const completedResourceIds = bookmarksSnap.docs
      .filter((d) => Boolean(d.data().completed))
      .map((d) => String(d.data().resourceId ?? d.id));

    const allTasks: StudyTask[] = tasksSnap.docs.map((d) => {
      const data = d.data();
      const rawPhase = typeof data.phase === 'string' && (ROADMAP_PHASES as string[]).includes(data.phase)
        ? (data.phase as RoadmapPhase)
        : undefined;
      return {
        id: String(data.id ?? d.id),
        planId: String(data.planId ?? ''),
        title: String(data.title ?? ''),
        skillId: String(data.skillId ?? ''),
        skillName: String(data.skillName ?? ''),
        ...(rawPhase ? { phase: rawPhase } : {}),
        weekNumber: Number(data.weekNumber ?? 1),
        dayLabel: String(data.dayLabel ?? 'Mon'),
        estimatedHours: Number(data.estimatedHours ?? 1),
        priority: data.priority as StudyTask['priority'],
        resourceId: data.resourceId ? String(data.resourceId) : null,
        resourceTitle: data.resourceTitle ? String(data.resourceTitle) : null,
        resourceUrl: data.resourceUrl ? String(data.resourceUrl) : null,
        targetDate: String(data.targetDate ?? ''),
        completed: Boolean(data.completed),
        completedAt: data.completedAt ? String(data.completedAt) : null,
        sortOrder: Number(data.sortOrder ?? 1),
      };
    });

    const studyPlans: StudyPlan[] = plansSnap.docs
      .map((d) => {
        const data = d.data();
        const planId = String(data.id ?? d.id);
        const tasks = allTasks
          .filter((t) => t.planId === planId)
          .sort((a, b) => a.weekNumber - b.weekNumber || a.sortOrder - b.sortOrder);
        return {
          id: planId,
          userId: String(data.userId ?? uid),
          careerId: String(data.careerId ?? ''),
          careerTitle: String(data.careerTitle ?? ''),
          title: String(data.title ?? ''),
          status: data.status as StudyPlan['status'],
          weeklyHoursCapacity: Number(data.weeklyHoursCapacity ?? 10),
          totalWeeks: Number(data.totalWeeks ?? 4),
          startDate: String(data.startDate ?? ''),
          targetCompletionDate: String(data.targetCompletionDate ?? ''),
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
          tasks,
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const progressEvents: ProgressEvent[] = eventsSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id ?? d.id),
        userId: String(data.userId ?? uid),
        eventType: data.eventType as ProgressEvent['eventType'],
        title: String(data.title ?? ''),
        skillId: data.skillId ? String(data.skillId) : null,
        hoursLogged: Number(data.hoursLogged ?? 0),
        proficiencyBefore: data.proficiencyBefore === null || data.proficiencyBefore === undefined ? null : Number(data.proficiencyBefore),
        proficiencyAfter: data.proficiencyAfter === null || data.proficiencyAfter === undefined ? null : Number(data.proficiencyAfter),
        createdAt: toIsoString(data.createdAt),
      };
    });

    const recommendationsHistory = recsSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id ?? d.id),
        topCareerId: String(data.topCareerId ?? ''),
        topScore: Number(data.topScore ?? 0),
        items: Array.isArray(data.items) ? data.items : [],
        createdAt: toIsoString(data.createdAt),
      };
    });

    const assessmentAttempts: SkillAssessmentAttempt[] = attemptsSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id ?? d.id),
        userId: String(data.userId ?? uid),
        mode: (data.mode === 'fresher' ? 'fresher' : 'skill') as SkillAssessmentAttempt['mode'],
        skillDocId: data.skillDocId ? String(data.skillDocId) : null,
        skillId: String(data.skillId ?? ''),
        skillName: String(data.skillName ?? ''),
        category: String(data.category ?? ''),
        status: (data.status as SkillAssessmentAttempt['status']) ?? 'in_progress',
        durationSeconds: Number(data.durationSeconds ?? 420),
        startedAt: String(data.startedAt ?? ''),
        expiresAt: String(data.expiresAt ?? ''),
        submittedAt: data.submittedAt ? String(data.submittedAt) : null,
        questions: Array.isArray(data.questions) ? data.questions : [],
        answers: Array.isArray(data.answers) ? data.answers : [],
        attemptNumber: Number(data.attemptNumber ?? 1),
        serverToken: String(data.serverToken ?? ''),
        reportId: data.reportId ? String(data.reportId) : null,
        updatedAt: toIsoString(data.updatedAt),
      };
    });

    const assessmentReports: IndividualAssessmentReport[] = reportsSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id ?? d.id),
        userId: String(data.userId ?? uid),
        attemptId: String(data.attemptId ?? ''),
        mode: (data.mode === 'fresher' ? 'fresher' : 'skill') as IndividualAssessmentReport['mode'],
        skillDocId: data.skillDocId ? String(data.skillDocId) : null,
        skillId: String(data.skillId ?? ''),
        skillName: String(data.skillName ?? ''),
        category: String(data.category ?? ''),
        attemptNumber: Number(data.attemptNumber ?? 1),
        completedAt: String(data.completedAt ?? toIsoString(data.createdAt)),
        durationTakenSeconds: Number(data.durationTakenSeconds ?? 0),
        expiredAutoSubmitted: Boolean(data.expiredAutoSubmitted),
        rawScore: Number(data.rawScore ?? 0),
        maxScore: Number(data.maxScore ?? 100),
        percentage: Number(data.percentage ?? 0),
        assessedLevel: Number(data.assessedLevel ?? 1) as ProficiencyLevel,
        selfDeclaredLevel: Number(data.selfDeclaredLevel ?? 0) as ProficiencyLevel,
        evidenceLevel:
          data.evidenceLevel !== undefined && data.evidenceLevel !== null
            ? (Number(data.evidenceLevel) as ProficiencyLevel)
            : null,
        topicBreakdown: Array.isArray(data.topicBreakdown) ? data.topicBreakdown : [],
        strengths: Array.isArray(data.strengths) ? data.strengths.map(String) : [],
        weaknesses: Array.isArray(data.weaknesses) ? data.weaknesses.map(String) : [],
        knowledgeGaps: Array.isArray(data.knowledgeGaps) ? data.knowledgeGaps.map(String) : [],
        areasForImprovement: Array.isArray(data.areasForImprovement) ? data.areasForImprovement.map(String) : [],
        suggestedExercises: Array.isArray(data.suggestedExercises) ? data.suggestedExercises.map(String) : [],
        recommendedResources: Array.isArray(data.recommendedResources) ? data.recommendedResources : [],
        nextSteps: Array.isArray(data.nextSteps) ? data.nextSteps.map(String) : [],
        aiExplanation: data.aiExplanation ? String(data.aiExplanation) : null,
        generationSource: data.generationSource === 'gemini-assisted' ? 'gemini-assisted' : 'deterministic',
        disclaimer: String(data.disclaimer ?? ''),
      };
    });

    const fresherAssessments: FresherAssessmentReport[] = fresherSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id ?? d.id),
        userId: String(data.userId ?? uid),
        attemptId: String(data.attemptId ?? ''),
        completedAt: String(data.completedAt ?? toIsoString(data.createdAt)),
        expiredAutoSubmitted: Boolean(data.expiredAutoSubmitted),
        rawScore: Number(data.rawScore ?? 0),
        maxScore: Number(data.maxScore ?? 100),
        percentage: Number(data.percentage ?? 0),
        topicBreakdown: Array.isArray(data.topicBreakdown) ? data.topicBreakdown : [],
        knowledgeSummary: String(data.knowledgeSummary ?? ''),
        strengths: Array.isArray(data.strengths) ? data.strengths.map(String) : [],
        growthAreas: Array.isArray(data.growthAreas) ? data.growthAreas.map(String) : [],
        recommendedSkills: Array.isArray(data.recommendedSkills) ? data.recommendedSkills : [],
        learningSequence: Array.isArray(data.learningSequence) ? data.learningSequence.map(String) : [],
        suitableCareers: Array.isArray(data.suitableCareers) ? data.suitableCareers : [],
        nextSteps: Array.isArray(data.nextSteps) ? data.nextSteps.map(String) : [],
        adoptedSkillIds: Array.isArray(data.adoptedSkillIds) ? data.adoptedSkillIds.map(String) : [],
        rejectedSkillIds: Array.isArray(data.rejectedSkillIds) ? data.rejectedSkillIds.map(String) : [],
        aiExplanation: data.aiExplanation ? String(data.aiExplanation) : null,
        disclaimer: String(data.disclaimer ?? ''),
      };
    });

    const optionalSections: OptionalProfileSection[] = optionalSnap.docs
      .map((d) => {
        const data = d.data();
        const rawEntries = Array.isArray(data.entries) ? data.entries : [];
        const entries: OptionalSectionEntry[] = rawEntries.map((item: Record<string, unknown>, idx: number) => ({
          id: String(item.id ?? `entry-${idx + 1}`),
          title: String(item.title ?? ''),
          subtitle: String(item.subtitle ?? ''),
          period: String(item.period ?? ''),
          url: String(item.url ?? ''),
          description: String(item.description ?? ''),
          tags: Array.isArray(item.tags) ? item.tags.map(String) : [],
          attachmentId: item.attachmentId ? String(item.attachmentId) : null,
          attachmentName: item.attachmentName ? String(item.attachmentName) : null,
          attachmentMime: item.attachmentMime ? String(item.attachmentMime) : null,
          attachmentSizeBytes:
            typeof item.attachmentSizeBytes === 'number' ? item.attachmentSizeBytes : null,
        }));
        return {
          id: String(data.id ?? d.id),
          userId: String(data.userId ?? uid),
          templateKey: (data.templateKey as OptionalProfileTemplateKey) ?? 'custom',
          title: String(data.title ?? ''),
          description: String(data.description ?? ''),
          visibility: data.visibility === 'visible' ? 'visible' : 'private',
          isCustom: Boolean(data.isCustom),
          entries,
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        } satisfies OptionalProfileSection;
      })
      .sort((a, b) => a.title.localeCompare(b.title));

    const careerPreferences: CareerPreferences | null = prefsSnap.exists()
      ? (() => {
          const d = prefsSnap.data();
          const historyRaw = Array.isArray(d.careerChangeHistory) ? d.careerChangeHistory : [];
          const careerChangeHistory: CareerChangeRecord[] = historyRaw.map((h: Record<string, unknown>) => ({
            careerId: String(h.careerId ?? ''),
            careerTitle: String(h.careerTitle ?? ''),
            confirmedAt: String(h.confirmedAt ?? ''),
          }));
          return {
            id: String(d.id ?? prefsSnap.id),
            userId: String(d.userId ?? uid),
            selectedCareerId: String(d.selectedCareerId ?? ''),
            selectedCareerTitle: String(d.selectedCareerTitle ?? ''),
            confirmedAt: String(d.confirmedAt ?? ''),
            shortlistedCareerIds: Array.isArray(d.shortlistedCareerIds) ? d.shortlistedCareerIds.map(String) : [],
            careerChangeHistory,
            portfolioTagline: String(d.portfolioTagline ?? ''),
            portfolioPublicVisible: Boolean(d.portfolioPublicVisible),
            createdAt: toIsoString(d.createdAt),
            updatedAt: toIsoString(d.updatedAt),
          };
        })()
      : null;

    const projectBlueprints: ProjectBlueprint[] = blueprintsSnap.docs
      .map((d) => {
        const data = d.data();
        const milestonesRaw = Array.isArray(data.milestones) ? data.milestones : [];
        const milestones: ProjectMilestone[] = milestonesRaw.map((m: Record<string, unknown>, idx: number) => ({
          id: String(m.id ?? `m-${idx + 1}`),
          title: String(m.title ?? ''),
          deliverable: String(m.deliverable ?? ''),
          completed: Boolean(m.completed),
        }));
        return {
          id: String(data.id ?? d.id),
          userId: String(data.userId ?? uid),
          careerId: String(data.careerId ?? ''),
          careerTitle: String(data.careerTitle ?? ''),
          title: String(data.title ?? ''),
          problemStatement: String(data.problemStatement ?? ''),
          targetSkills: Array.isArray(data.targetSkills) ? data.targetSkills.map(String) : [],
          recommendedStack: Array.isArray(data.recommendedStack) ? data.recommendedStack.map(String) : [],
          milestones,
          expectedOutcomes: Array.isArray(data.expectedOutcomes) ? data.expectedOutcomes.map(String) : [],
          difficulty: (data.difficulty as ProjectDifficulty) ?? 'Intermediate',
          status: (data.status as ProjectBlueprint['status']) ?? 'planned',
          linkedProjectId: data.linkedProjectId ? String(data.linkedProjectId) : null,
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    const jobApplications: JobApplication[] = jobsSnap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id ?? d.id),
          userId: String(data.userId ?? uid),
          externalJobId: String(data.externalJobId ?? ''),
          employer: String(data.employer ?? ''),
          roleTitle: String(data.roleTitle ?? ''),
          location: String(data.location ?? ''),
          jobType: String(data.jobType ?? ''),
          applyUrl: String(data.applyUrl ?? ''),
          sourceName: String(data.sourceName ?? ''),
          careerId: String(data.careerId ?? ''),
          status: (data.status as JobApplicationStatus) ?? 'Saved',
          deadline: String(data.deadline ?? ''),
          lastVerifiedAt: String(data.lastVerifiedAt ?? ''),
          notes: String(data.notes ?? ''),
          appliedAt: String(data.appliedAt ?? ''),
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    const resumes: StudentResume[] = resumesSnap.docs
      .map((d) => {
        const data = d.data();
        const expRaw = Array.isArray(data.experienceEntries) ? data.experienceEntries : [];
        const experienceEntries: ResumeExperienceEntry[] = expRaw.map((e: Record<string, unknown>, idx: number) => ({
          id: String(e.id ?? `exp-${idx + 1}`),
          title: String(e.title ?? ''),
          organization: String(e.organization ?? ''),
          period: String(e.period ?? ''),
          bullets: Array.isArray(e.bullets) ? e.bullets.map(String) : [],
        }));
        return {
          id: String(data.id ?? d.id),
          userId: String(data.userId ?? uid),
          title: String(data.title ?? ''),
          targetCareerId: String(data.targetCareerId ?? ''),
          headline: String(data.headline ?? ''),
          summary: String(data.summary ?? ''),
          skillsList: Array.isArray(data.skillsList) ? data.skillsList.map(String) : [],
          projectIds: Array.isArray(data.projectIds) ? data.projectIds.map(String) : [],
          certIds: Array.isArray(data.certIds) ? data.certIds.map(String) : [],
          includedOptionalSectionIds: Array.isArray(data.includedOptionalSectionIds)
            ? data.includedOptionalSectionIds.map(String)
            : [],
          experienceEntries,
          educationSummary: String(data.educationSummary ?? ''),
          customNotes: String(data.customNotes ?? ''),
          coverLetterDraft: String(data.coverLetterDraft ?? ''),
          lastTargetJd: String(data.lastTargetJd ?? ''),
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    const mockInterviews: MockInterviewSession[] = interviewsSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id ?? d.id),
        userId: String(data.userId ?? uid),
        careerId: String(data.careerId ?? ''),
        careerTitle: String(data.careerTitle ?? ''),
        focusSkills: Array.isArray(data.focusSkills) ? data.focusSkills.map(String) : [],
        targetJdExcerpt: String(data.targetJdExcerpt ?? ''),
        status: data.status === 'completed' ? 'completed' : 'in_progress',
        questions: (Array.isArray(data.questions) ? data.questions : []) as MockInterviewQuestion[],
        responses: (Array.isArray(data.responses) ? data.responses : []) as MockInterviewResponse[],
        overallScore:
          data.overallScore === null || data.overallScore === undefined ? null : Number(data.overallScore),
        rubricBreakdown: (Array.isArray(data.rubricBreakdown) ? data.rubricBreakdown : []) as MockInterviewRubricItem[],
        strengths: Array.isArray(data.strengths) ? data.strengths.map(String) : [],
        improvements: Array.isArray(data.improvements) ? data.improvements.map(String) : [],
        drillPlan: Array.isArray(data.drillPlan) ? data.drillPlan.map(String) : [],
        generationSource: data.generationSource === 'gemini-assisted' ? 'gemini-assisted' : 'deterministic',
        createdAt: toIsoString(data.createdAt),
        updatedAt: toIsoString(data.updatedAt),
      };
    });

    return {
      profile,
      skills,
      projects,
      certifications,
      savedCareerIds,
      bookmarkedResourceIds,
      completedResourceIds,
      studyPlans,
      progressEvents,
      recommendationsHistory,
      assessmentAttempts,
      assessmentReports,
      fresherAssessments,
      optionalSections,
      careerPreferences,
      projectBlueprints,
      jobApplications,
      resumes,
      mockInterviews,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${uid}`);
  }
}

export async function saveStudentProfileDoc(
  uid: string,
  payload: Omit<StudentProfile, 'userId' | 'email' | 'updatedAt'>,
  emailFallback = '',
): Promise<void> {
  const path = `users/${uid}/profiles/main`;
  try {
    const profileRef = doc(db, 'users', uid, 'profiles', 'main');
    const rawName = payload.fullName.trim();
    const cleanName = (rawName.length >= 2 ? rawName : 'Engineering Student').slice(0, 100);
    const parsedDaily = Number(payload.dailyStudyHours);
    const dailyStudyHours = Number.isFinite(parsedDaily)
      ? Math.max(0.5, Math.min(12, parsedDaily))
      : 2;
    const parsedWeeks = Number(payload.preferredDurationWeeks);
    const preferredDurationWeeks = Number.isFinite(parsedWeeks)
      ? Math.max(1, Math.min(52, Math.round(parsedWeeks)))
      : 6;
    const parsedStep = Number(payload.onboardingStep);
    const onboardingStep = Number.isFinite(parsedStep)
      ? Math.max(1, Math.min(5, Math.round(parsedStep)))
      : 1;
    const safePhotoUrl = normalizeSafePhotoUrl(payload.photoUrl);

    const editableFields = {
      fullName: cleanName,
      phone: (payload.phone ?? '').trim().slice(0, 30),
      location: (payload.location ?? '').trim().slice(0, 120),
      bio: (payload.bio ?? '').trim().slice(0, 600),
      photoUrl: safePhotoUrl,
      graduationYear: (payload.graduationYear ?? '').trim().slice(0, 20),
      college: payload.college.trim().slice(0, 160),
      department: payload.department.trim().slice(0, 100),
      degree: payload.degree.trim().slice(0, 60),
      academicYear: payload.academicYear.trim().slice(0, 60),
      semester: payload.semester.trim().slice(0, 60),
      cgpaOrPercentage: payload.cgpaOrPercentage.trim().slice(0, 40),
      relevantSubjects: payload.relevantSubjects.slice(0, 20).map((s) => s.trim().slice(0, 80)).filter(Boolean),
      technicalInterests: payload.technicalInterests.slice(0, 20).map((s) => s.trim().slice(0, 80)).filter(Boolean),
      preferredDomains: payload.preferredDomains.slice(0, 4),
      careerObjectives: payload.careerObjectives.trim().slice(0, 800),
      learningPreferences: payload.learningPreferences.slice(0, 10).map((s) => s.trim().slice(0, 80)).filter(Boolean),
      dailyStudyHours,
      availableDays: payload.availableDays.length > 0 ? payload.availableDays.slice(0, 7) : ['Mon'],
      preferredDurationWeeks,
      targetCompletionDate: payload.targetCompletionDate.trim().slice(0, 30),
      onboardingCompleted: Boolean(payload.onboardingCompleted),
      onboardingStep,
      updatedAt: serverTimestamp(),
    };

    const existingSnap = await getDocPreferServer(profileRef);
    if (!existingSnap.exists()) {
      await setDoc(profileRef, {
        userId: uid,
        email: (emailFallback || `${uid}@skillmirror.local`).toLowerCase().slice(0, 160),
        ...editableFields,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(profileRef, editableFields);
    }

    const userSnap = await getDocPreferServer(doc(db, 'users', uid));
    if (userSnap.exists()) {
      await updateDoc(doc(db, 'users', uid), {
        fullName: cleanName,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function upsertStudentSkillDoc(
  uid: string,
  input: {
    skillDocId?: string;
    skillId: string;
    skillName: string;
    category: StudentSkill['category'];
    proficiency: ProficiencyLevel;
    assessed: boolean;
    notes: string;
    selfDeclaredTag?: SelfDeclaredTag;
    selfDeclaredLevel?: ProficiencyLevel;
    isCustom?: boolean;
    mappedCatalogSkillId?: string | null;
    projects?: StudentProject[];
    certifications?: StudentCertification[];
  },
): Promise<void> {
  const safeSkillId = sanitizeId(input.skillId);
  const safeDocId = sanitizeId(input.skillDocId || input.skillId);
  const path = `users/${uid}/studentSkills/${safeDocId}`;
  try {
    const ref = doc(db, 'users', uid, 'studentSkills', safeDocId);
    const snap = await getDoc(ref);
    const existingData = snap.exists() ? snap.data() : null;

    const cleanName = input.skillName.trim().slice(0, 100);
    if (!cleanName) {
      throw new Error('Skill name is required.');
    }

    const selfLevel =
      input.selfDeclaredLevel !== undefined
        ? input.selfDeclaredLevel
        : input.assessed && input.proficiency > 0
          ? input.proficiency
          : 0;
    const selfTag = input.selfDeclaredTag ?? levelToSelfDeclaredTag(selfLevel);

    // Preserve verified assessment track if it already exists!
    const existingAssessedLevel =
      existingData && existingData.assessedLevel !== undefined && existingData.assessedLevel !== null
        ? (Number(existingData.assessedLevel) as ProficiencyLevel)
        : null;

    const effectiveLevel: ProficiencyLevel =
      existingAssessedLevel !== null && existingAssessedLevel > 0
        ? existingAssessedLevel
        : selfLevel;
    const effectiveAssessed = effectiveLevel > 0;

    const evidence = computeEvidenceForSkill(
      cleanName,
      input.mappedCatalogSkillId ?? (input.isCustom ? null : safeSkillId),
      input.projects ?? [],
      input.certifications ?? [],
    );

    const previousProficiency = existingData ? Number(existingData.proficiency ?? 0) : null;

    const batch = writeBatch(db);
    if (!snap.exists()) {
      batch.set(ref, {
        id: safeDocId,
        userId: uid,
        skillId: safeSkillId,
        skillName: cleanName,
        category: input.category.slice(0, 60),
        proficiency: effectiveLevel,
        assessed: effectiveAssessed,
        notes: input.notes.trim().slice(0, 400),
        selfDeclaredTag: selfTag,
        selfDeclaredLevel: selfLevel,
        assessedLevel: null,
        evidenceLevel: evidence.evidenceLevel,
        evidenceCount: evidence.evidenceCount,
        isCustom: Boolean(input.isCustom),
        mappedCatalogSkillId: input.mappedCatalogSkillId ? sanitizeId(input.mappedCatalogSkillId) : null,
        lastAssessedAt: null,
        latestReportId: null,
        assessmentAttemptsCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(ref, {
        skillName: cleanName,
        category: input.category.slice(0, 60),
        proficiency: effectiveLevel,
        assessed: effectiveAssessed,
        notes: input.notes.trim().slice(0, 400),
        selfDeclaredTag: selfTag,
        selfDeclaredLevel: selfLevel,
        evidenceLevel: evidence.evidenceLevel,
        evidenceCount: evidence.evidenceCount,
        isCustom: existingData?.isCustom !== undefined ? Boolean(existingData.isCustom) : Boolean(input.isCustom),
        mappedCatalogSkillId:
          input.mappedCatalogSkillId !== undefined
            ? input.mappedCatalogSkillId
              ? sanitizeId(input.mappedCatalogSkillId)
              : null
            : existingData?.mappedCatalogSkillId ?? null,
        updatedAt: serverTimestamp(),
      });
    }

    if (previousProficiency === null || previousProficiency !== effectiveLevel) {
      const eventId = makeUuidId('ev');
      batch.set(doc(db, 'users', uid, 'progressEvents', eventId), {
        id: eventId,
        userId: uid,
        eventType: 'skill_updated',
        title: `Updated ${cleanName} (${selfTag})`,
        skillId: safeSkillId,
        hoursLogged: 0,
        proficiencyBefore: previousProficiency,
        proficiencyAfter: effectiveLevel,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteStudentSkillDoc(uid: string, skillDocId: string): Promise<void> {
  const path = `users/${uid}/studentSkills/${skillDocId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'studentSkills', skillDocId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function addStudentProjectDoc(
  uid: string,
  input: { title: string; description: string; techStack: string[]; role: string; url: string },
): Promise<void> {
  const cleanTitle = input.title.trim();
  if (cleanTitle.length < 2) {
    throw new Error('Project title must be at least 2 characters.');
  }
  const cleanDesc = input.description.trim();
  if (cleanDesc.length < 4) {
    throw new Error('Project description must be at least 4 characters.');
  }
  const cleanUrl = normalizeOptionalHttpUrl(input.url, 'Project URL');
  const projectId = makeUuidId('proj');
  const path = `users/${uid}/projects/${projectId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'projects', projectId), {
      id: projectId,
      userId: uid,
      title: cleanTitle.slice(0, 120),
      description: cleanDesc.slice(0, 600),
      techStack: input.techStack
        .slice(0, 15)
        .map((s) => s.trim().slice(0, 50))
        .filter(Boolean),
      role: input.role.trim().slice(0, 80),
      url: cleanUrl,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteStudentProjectDoc(uid: string, projectId: string): Promise<void> {
  const path = `users/${uid}/projects/${projectId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'projects', projectId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function addStudentCertificationDoc(
  uid: string,
  input: { title: string; issuer: string; issuedDate: string; credentialUrl: string },
): Promise<void> {
  const cleanTitle = input.title.trim();
  if (cleanTitle.length < 2) {
    throw new Error('Certification title must be at least 2 characters.');
  }
  const cleanIssuer = input.issuer.trim();
  if (cleanIssuer.length < 2) {
    throw new Error('Certification issuer must be at least 2 characters.');
  }
  const cleanUrl = normalizeOptionalHttpUrl(input.credentialUrl, 'Credential URL');
  const certId = makeUuidId('cert');
  const path = `users/${uid}/certifications/${certId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'certifications', certId), {
      id: certId,
      userId: uid,
      title: cleanTitle.slice(0, 140),
      issuer: cleanIssuer.slice(0, 120),
      issuedDate: input.issuedDate.trim().slice(0, 30),
      credentialUrl: cleanUrl,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteStudentCertificationDoc(uid: string, certId: string): Promise<void> {
  const path = `users/${uid}/certifications/${certId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'certifications', certId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveOptionalProfileSectionDoc(
  uid: string,
  input: {
    id?: string;
    templateKey: OptionalProfileTemplateKey;
    title: string;
    description?: string;
    visibility?: SectionVisibility;
    isCustom?: boolean;
    entries: Array<{
      id?: string;
      title: string;
      subtitle?: string;
      period?: string;
      url?: string;
      description?: string;
      tags?: string[];
      attachmentId?: string | null;
      attachmentName?: string | null;
      attachmentMime?: string | null;
      attachmentSizeBytes?: number | null;
    }>;
  },
): Promise<string> {
  const normalized = normalizeOptionalSectionInput(input);
  if (!normalized.valid || !normalized.section) {
    throw new Error(normalized.error || 'Invalid optional profile section.');
  }
  const sec = normalized.section;
  const safeSectionId = sanitizeId(sec.id, 'sec');
  const path = `users/${uid}/optionalSections/${safeSectionId}`;

  try {
    const ref = doc(db, 'users', uid, 'optionalSections', safeSectionId);
    const snap = await getDocPreferServer(ref);
    const firestoreEntries = sec.entries.map((entry) => ({
      id: entry.id,
      title: entry.title,
      subtitle: entry.subtitle,
      period: entry.period,
      url: entry.url,
      description: entry.description,
      tags: entry.tags,
      attachmentId: entry.attachmentId,
      attachmentName: entry.attachmentName,
      attachmentMime: entry.attachmentMime,
      attachmentSizeBytes: entry.attachmentSizeBytes,
    }));

    if (!snap.exists()) {
      await setDoc(ref, {
        id: safeSectionId,
        userId: uid,
        templateKey: sec.templateKey,
        title: sec.title,
        description: sec.description,
        visibility: sec.visibility,
        isCustom: sec.isCustom,
        entries: firestoreEntries,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        templateKey: sec.templateKey,
        title: sec.title,
        description: sec.description,
        visibility: sec.visibility,
        isCustom: sec.isCustom,
        entries: firestoreEntries,
        updatedAt: serverTimestamp(),
      });
    }
    return safeSectionId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateOptionalProfileSectionVisibilityDoc(
  uid: string,
  sectionId: string,
  visibility: SectionVisibility,
): Promise<void> {
  const safeId = sanitizeId(sectionId, 'sec');
  const path = `users/${uid}/optionalSections/${safeId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'optionalSections', safeId), {
      visibility: visibility === 'visible' ? 'visible' : 'private',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteOptionalProfileSectionDoc(
  uid: string,
  sectionId: string,
): Promise<void> {
  const safeId = sanitizeId(sectionId, 'sec');
  const path = `users/${uid}/optionalSections/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'optionalSections', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function toggleSavedCareerDoc(
  uid: string,
  careerId: string,
  currentlySaved: boolean,
): Promise<void> {
  const path = `users/${uid}/savedCareers/${careerId}`;
  try {
    const ref = doc(db, 'users', uid, 'savedCareers', careerId);
    if (currentlySaved) {
      await deleteDoc(ref);
    } else {
      await setDoc(ref, {
        userId: uid,
        careerId,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveRecommendationSnapshotDoc(
  uid: string,
  snapshot: {
    id: string;
    topCareerId: string;
    topScore: number;
    items: Array<{ careerId: string; careerTitle: string; matchScore: number }>;
  },
): Promise<void> {
  const path = `users/${uid}/careerRecommendations/${snapshot.id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'careerRecommendations', snapshot.id), {
      id: snapshot.id,
      userId: uid,
      topCareerId: snapshot.topCareerId,
      topScore: Math.max(0, Math.min(100, Math.round(snapshot.topScore))),
      items: snapshot.items.slice(0, 10),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveSkillGapAssessmentDoc(
  uid: string,
  input: {
    careerId: string;
    careerTitle: string;
    overallMatchScore: number;
    assessedRequiredCount: number;
    totalRequiredCount: number;
    topGapSkillIds: string[];
  },
): Promise<void> {
  const path = `users/${uid}/skillGapAssessments/${input.careerId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'skillGapAssessments', input.careerId), {
      careerId: input.careerId,
      userId: uid,
      careerTitle: input.careerTitle.slice(0, 100),
      overallMatchScore: Math.max(0, Math.min(100, Math.round(input.overallMatchScore))),
      assessedRequiredCount: Math.max(0, Math.round(input.assessedRequiredCount)),
      totalRequiredCount: Math.max(0, Math.round(input.totalRequiredCount)),
      topGapSkillIds: input.topGapSkillIds.slice(0, 15),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function toggleResourceBookmarkDoc(uid: string, resourceId: string): Promise<void> {
  const path = `users/${uid}/bookmarkedResources/${resourceId}`;
  try {
    const ref = doc(db, 'users', uid, 'bookmarkedResources', resourceId);
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        tx.set(ref, {
          userId: uid,
          resourceId,
          bookmarked: true,
          completed: false,
          completedAt: null,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const current = snap.data();
        tx.update(ref, {
          bookmarked: !current.bookmarked,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function toggleResourceCompletedDoc(
  uid: string,
  resource: LearningResource,
): Promise<void> {
  const path = `users/${uid}/bookmarkedResources/${resource.id}`;
  try {
    const ref = doc(db, 'users', uid, 'bookmarkedResources', resource.id);
    const nowIso = new Date().toISOString();

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const nextCompleted = snap.exists() ? !snap.data().completed : true;

      if (!snap.exists()) {
        tx.set(ref, {
          userId: uid,
          resourceId: resource.id,
          bookmarked: true,
          completed: true,
          completedAt: nowIso,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.update(ref, {
          completed: nextCompleted,
          completedAt: nextCompleted ? nowIso : null,
          updatedAt: serverTimestamp(),
        });
      }

      if (nextCompleted) {
        const evId = makeUuidId('ev');
        tx.set(doc(db, 'users', uid, 'progressEvents', evId), {
          id: evId,
          userId: uid,
          eventType: 'resource_completed',
          title: `Completed ${resource.title}`.slice(0, 220),
          skillId: resource.skillIds[0] ?? null,
          hoursLogged: Math.min(resource.estimatedHours, 4),
          proficiencyBefore: null,
          proficiencyAfter: null,
          createdAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function createGeneratedStudyPlanDoc(
  uid: string,
  draft: GeneratedStudyPlanDraft,
): Promise<string> {
  const planId = makeUuidId('plan');
  const path = `users/${uid}/studyPlans/${planId}`;
  try {
    const batch = writeBatch(db);
    const planRef = doc(db, 'users', uid, 'studyPlans', planId);
    const safeCapacity = Number.isFinite(draft.weeklyHoursCapacity)
      ? Math.max(0.5, Math.min(84, draft.weeklyHoursCapacity))
      : 10;
    const safeWeeks = Number.isFinite(draft.totalWeeks)
      ? Math.max(1, Math.min(52, Math.round(draft.totalWeeks)))
      : 4;

    batch.set(planRef, {
      id: planId,
      userId: uid,
      careerId: sanitizeId(draft.careerId, 'career'),
      careerTitle: draft.careerTitle.trim().slice(0, 100) || 'Engineering Career',
      title: draft.title.trim().slice(0, 140) || 'Study Roadmap',
      status: 'active',
      weeklyHoursCapacity: safeCapacity,
      totalWeeks: safeWeeks,
      startDate: draft.startDate || new Date().toISOString().slice(0, 10),
      targetCompletionDate: draft.targetCompletionDate.slice(0, 30),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    for (const t of draft.tasks.slice(0, 400)) {
      const taskId = makeUuidId('task');
      const safeHours = Number.isFinite(t.estimatedHours)
        ? Math.max(0.5, Math.min(12, t.estimatedHours))
        : 1;
      const safeWeek = Number.isFinite(t.weekNumber)
        ? Math.max(1, Math.min(52, Math.round(t.weekNumber)))
        : 1;
      const safeSort = Number.isFinite(t.sortOrder)
        ? Math.max(1, Math.min(1000, Math.round(t.sortOrder)))
        : 1;
      const safeUrl =
        t.resourceUrl && /^https?:\/\/.+$/i.test(t.resourceUrl.trim())
          ? t.resourceUrl.trim().slice(0, 400)
          : null;

      const validPhase =
        t.phase && (ROADMAP_PHASES as string[]).includes(t.phase)
          ? t.phase
          : undefined;

      batch.set(doc(db, 'users', uid, 'studyTasks', taskId), {
        id: taskId,
        planId,
        userId: uid,
        title: t.title.trim().slice(0, 200) || 'Study session',
        skillId: sanitizeId(t.skillId, 'skill'),
        skillName: t.skillName.trim().slice(0, 100) || 'Technical Skill',
        ...(validPhase ? { phase: validPhase } : {}),
        weekNumber: safeWeek,
        dayLabel: t.dayLabel.trim().slice(0, 20) || 'Mon',
        estimatedHours: safeHours,
        priority: t.priority,
        resourceId: t.resourceId ? sanitizeId(t.resourceId, 'res') : null,
        resourceTitle: t.resourceTitle ? t.resourceTitle.trim().slice(0, 180) : null,
        resourceUrl: safeUrl,
        targetDate: t.targetDate.slice(0, 30),
        completed: false,
        completedAt: null,
        sortOrder: safeSort,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const evId = makeUuidId('ev');
    batch.set(doc(db, 'users', uid, 'progressEvents', evId), {
      id: evId,
      userId: uid,
      eventType: 'plan_created',
      title: `Created study plan: ${draft.title}`.slice(0, 220),
      skillId: null,
      hoursLogged: 0,
      proficiencyBefore: null,
      proficiencyAfter: null,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return planId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateStudyPlanStatusDoc(
  uid: string,
  planId: string,
  status: StudyPlan['status'],
): Promise<void> {
  const path = `users/${uid}/studyPlans/${planId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'studyPlans', planId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteStudyPlanDoc(uid: string, planId: string, taskIds: string[]): Promise<void> {
  const path = `users/${uid}/studyPlans/${planId}`;
  try {
    const tasksSnap = await getDocs(
      query(collection(db, 'users', uid, 'studyTasks'), where('userId', '==', uid), limit(500)),
    );
    const serverTaskIds = tasksSnap.docs
      .filter((d) => String(d.data().planId ?? '') === planId)
      .map((d) => d.id);
    const allTaskIds = Array.from(new Set([...taskIds, ...serverTaskIds]));

    const CHUNK = 449;
    if (allTaskIds.length === 0) {
      await deleteDoc(doc(db, 'users', uid, 'studyPlans', planId));
      return;
    }

    const planRef = doc(db, 'users', uid, 'studyPlans', planId);
    for (let i = 0; i < allTaskIds.length; i += CHUNK) {
      const slice = allTaskIds.slice(i, i + CHUNK);
      const batch = writeBatch(db);
      // Delete the parent studyPlan in the FIRST batch so !existsAfter(planRef) passes for all task chunks (even >450 tasks)
      if (i === 0) {
        batch.delete(planRef);
      }
      for (const taskId of slice) {
        batch.delete(doc(db, 'users', uid, 'studyTasks', taskId));
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function addStudyTaskDoc(
  uid: string,
  planId: string,
  input: {
    title: string;
    skillId: string;
    skillName: string;
    phase?: RoadmapPhase;
    weekNumber: number;
    dayLabel: string;
    estimatedHours: number;
    priority: StudyTask['priority'];
    targetDate: string;
    resource: LearningResource | null;
    sortOrder: number;
  },
): Promise<void> {
  const cleanTitle = input.title.trim();
  if (cleanTitle.length < 2) {
    throw new Error('Study task title must be at least 2 characters.');
  }
  const safeWeek = Number.isFinite(input.weekNumber)
    ? Math.max(1, Math.min(52, Math.round(input.weekNumber)))
    : 1;
  const safeHours = Number.isFinite(input.estimatedHours)
    ? Math.max(0.5, Math.min(12, input.estimatedHours))
    : 1;
  const safeSort = Number.isFinite(input.sortOrder)
    ? Math.max(1, Math.min(1000, Math.round(input.sortOrder)))
    : 1;
  const validPhase =
    input.phase && (ROADMAP_PHASES as string[]).includes(input.phase)
      ? input.phase
      : undefined;
  const taskId = makeUuidId('task');
  const path = `users/${uid}/studyTasks/${taskId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'studyTasks', taskId), {
      id: taskId,
      planId,
      userId: uid,
      title: cleanTitle.slice(0, 200),
      skillId: sanitizeId(input.skillId || 'general', 'skill'),
      skillName: input.skillName.trim().slice(0, 100) || 'General Study',
      ...(validPhase ? { phase: validPhase } : {}),
      weekNumber: safeWeek,
      dayLabel: input.dayLabel.trim().slice(0, 20) || 'Mon',
      estimatedHours: safeHours,
      priority: input.priority,
      resourceId: input.resource?.id ? sanitizeId(input.resource.id, 'res') : null,
      resourceTitle: input.resource?.title ? input.resource.title.trim().slice(0, 180) : null,
      resourceUrl:
        input.resource?.url && /^https?:\/\/.+$/i.test(input.resource.url.trim())
          ? input.resource.url.trim().slice(0, 400)
          : null,
      targetDate: input.targetDate.slice(0, 30),
      completed: false,
      completedAt: null,
      sortOrder: safeSort,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateStudyTaskDoc(
  uid: string,
  task: StudyTask,
  patch: Partial<Pick<StudyTask, 'completed' | 'title' | 'priority' | 'targetDate' | 'estimatedHours' | 'weekNumber' | 'phase' | 'sortOrder'>>,
): Promise<void> {
  const cleanTitle = (patch.title ?? task.title).trim();
  if (cleanTitle.length < 2) {
    throw new Error('Study task title must be at least 2 characters.');
  }
  const safeWeek = Number.isFinite(patch.weekNumber ?? task.weekNumber)
    ? Math.max(1, Math.min(52, Math.round(patch.weekNumber ?? task.weekNumber)))
    : task.weekNumber;
  const safeHours = Number.isFinite(patch.estimatedHours ?? task.estimatedHours)
    ? Math.max(0.5, Math.min(12, patch.estimatedHours ?? task.estimatedHours))
    : task.estimatedHours;
  const safeSort = Number.isFinite(patch.sortOrder ?? task.sortOrder)
    ? Math.max(1, Math.min(1000, Math.round(patch.sortOrder ?? task.sortOrder)))
    : task.sortOrder;

  const path = `users/${uid}/studyTasks/${task.id}`;
  try {
    const batch = writeBatch(db);
    const taskRef = doc(db, 'users', uid, 'studyTasks', task.id);
    const nextCompleted = patch.completed !== undefined ? patch.completed : task.completed;
    const nowIso = new Date().toISOString();
    const nextCompletedAt = nextCompleted ? task.completedAt ?? nowIso : null;
    const nextPhase = patch.phase ?? task.phase;
    const validPhase =
      nextPhase && (ROADMAP_PHASES as string[]).includes(nextPhase)
        ? nextPhase
        : undefined;

    batch.update(taskRef, {
      completed: nextCompleted,
      completedAt: nextCompletedAt,
      title: cleanTitle.slice(0, 200),
      priority: patch.priority ?? task.priority,
      targetDate: (patch.targetDate ?? task.targetDate).slice(0, 30),
      estimatedHours: safeHours,
      weekNumber: safeWeek,
      ...(validPhase ? { phase: validPhase } : {}),
      sortOrder: safeSort,
      updatedAt: serverTimestamp(),
    });

    if (patch.completed !== undefined && patch.completed !== task.completed) {
      const evId = makeUuidId('ev');
      batch.set(doc(db, 'users', uid, 'progressEvents', evId), {
        id: evId,
        userId: uid,
        eventType: nextCompleted ? 'task_completed' : 'task_reopened',
        title: cleanTitle.slice(0, 220),
        skillId: task.skillId,
        hoursLogged: nextCompleted ? safeHours : 0,
        proficiencyBefore: null,
        proficiencyAfter: null,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteStudyTaskDoc(uid: string, taskId: string): Promise<void> {
  const path = `users/${uid}/studyTasks/${taskId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'studyTasks', taskId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// -----------------------------------------------------------------------------
// Administrator Operations (Protected by Firestore Security Rules)
// -----------------------------------------------------------------------------

export interface AdminUserListItem {
  uid: string;
  email: string;
  fullName: string;
  role: 'student' | 'admin';
  createdAt: string;
}

export interface AdminOverviewData {
  stats: {
    totalUsers: number;
    totalCareers: number;
    totalSkills: number;
    totalResources: number;
    verifiedResources: number;
    firestoreCatalogSeeded: boolean;
  };
  users: AdminUserListItem[];
  adminUids: string[];
}

export async function loadAdminOverviewData(): Promise<AdminOverviewData> {
  try {
    const [usersCountSnap, usersSnap, adminsSnap, catalog] = await Promise.all([
      getCountFromServer(collection(db, 'users')),
      getDocs(query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(50))),
      getDocs(query(collection(db, 'adminUsers'), limit(50))),
      loadPublicCatalog(),
    ]);

    const users: AdminUserListItem[] = usersSnap.docs.map((d) => {
      const data = d.data();
      return {
        uid: String(data.uid ?? d.id),
        email: String(data.email ?? ''),
        fullName: String(data.fullName ?? ''),
        role: data.role === 'admin' ? 'admin' : 'student',
        createdAt: toIsoString(data.createdAt),
      };
    });

    const adminUids = adminsSnap.docs.map((d) => d.id);

    return {
      stats: {
        totalUsers: usersCountSnap.data().count,
        totalCareers: catalog.careers.length,
        totalSkills: catalog.skills.length,
        totalResources: catalog.resources.length,
        verifiedResources: catalog.resources.filter((r) => r.verified).length,
        firestoreCatalogSeeded: catalog.firestoreSeeded,
      },
      users,
      adminUids,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }
}

export async function seedDefaultCatalogToFirestore(): Promise<void> {
  try {
    const batch = writeBatch(db);
    for (const cat of SEED_CAREER_CATEGORIES) {
      batch.set(doc(db, 'careerCategories', cat.id), {
        ...cat,
        updatedAt: serverTimestamp(),
      });
    }
    for (const sk of SEED_SKILLS) {
      batch.set(doc(db, 'skills', sk.id), {
        ...sk,
        updatedAt: serverTimestamp(),
      });
    }
    for (const c of SEED_CAREERS) {
      batch.set(doc(db, 'careers', c.id), {
        ...c,
        updatedAt: serverTimestamp(),
      });
    }
    for (const r of SEED_RESOURCES) {
      batch.set(doc(db, 'learningResources', r.id), {
        ...r,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'careers');
  }
}

export async function saveAdminCareerDoc(career: Omit<Career, 'updatedAt'>): Promise<void> {
  const cleanTitle = career.title.trim();
  if (cleanTitle.length < 2) {
    throw new Error('Career title must be at least 2 characters.');
  }
  const cleanDesc = career.description.trim();
  if (cleanDesc.length < 10) {
    throw new Error('Career description must be at least 10 characters.');
  }
  const id = sanitizeId(career.id || cleanTitle, 'career');
  const path = `careers/${id}`;
  try {
    await setDoc(doc(db, 'careers', id), {
      id,
      slug: id,
      title: cleanTitle.slice(0, 100),
      category: career.category,
      description: cleanDesc.slice(0, 800),
      responsibilities: career.responsibilities.slice(0, 10),
      requiredSkills: career.requiredSkills.slice(0, 15),
      preferredSkills: career.preferredSkills.slice(0, 12),
      technologies: career.technologies.slice(0, 20),
      relevantSubjects: career.relevantSubjects.slice(0, 15),
      suggestedProjects: career.suggestedProjects.slice(0, 10),
      specialisations: career.specialisations.slice(0, 10),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteAdminCareerDoc(careerId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'careers', careerId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `careers/${careerId}`);
  }
}

export async function saveAdminSkillDoc(skill: SkillCatalogItem): Promise<void> {
  const cleanName = skill.name.trim();
  if (cleanName.length < 2) {
    throw new Error('Skill name must be at least 2 characters.');
  }
  const cleanDesc = skill.description.trim();
  if (cleanDesc.length < 4) {
    throw new Error('Skill description must be at least 4 characters.');
  }
  const id = sanitizeId(skill.id || cleanName, 'skill');
  const path = `skills/${id}`;
  try {
    await setDoc(doc(db, 'skills', id), {
      id,
      name: cleanName.slice(0, 100),
      category: skill.category,
      description: cleanDesc.slice(0, 400),
      prerequisites: skill.prerequisites.slice(0, 12),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveAdminResourceDoc(resource: LearningResource): Promise<void> {
  const cleanTitle = resource.title.trim();
  const cleanProvider = resource.provider.trim();
  const cleanDesc = resource.description.trim();
  const cleanUrl = resource.url.trim();
  if (cleanTitle.length < 2) {
    throw new Error('Resource title must be at least 2 characters.');
  }
  if (cleanProvider.length < 2) {
    throw new Error('Resource provider must be at least 2 characters.');
  }
  if (cleanDesc.length < 5) {
    throw new Error('Resource description must be at least 5 characters.');
  }
  if (cleanUrl.length < 10 || !/^https?:\/\/.+$/i.test(cleanUrl)) {
    throw new Error('Resource URL must be a valid http:// or https:// link (at least 10 characters).');
  }
  const skillIds = resource.skillIds.map((s) => s.trim()).filter(Boolean).slice(0, 12);
  if (skillIds.length === 0) {
    throw new Error('Please specify at least one skill ID for the learning resource.');
  }
  const id = sanitizeId(resource.id || makeUuidId('res'), 'res');
  const path = `learningResources/${id}`;
  const rawHours = Number(resource.estimatedHours);
  const safeHours = Number.isFinite(rawHours) ? Math.max(0.5, Math.min(200, rawHours)) : 2;
  try {
    await setDoc(doc(db, 'learningResources', id), {
      id,
      title: cleanTitle.slice(0, 160),
      description: cleanDesc.slice(0, 500),
      provider: cleanProvider.slice(0, 120),
      url: cleanUrl.slice(0, 400),
      skillIds,
      careerIds: resource.careerIds.map((s) => s.trim()).filter(Boolean).slice(0, 25),
      difficulty: resource.difficulty,
      estimatedHours: safeHours,
      resourceType: resource.resourceType,
      verified: Boolean(resource.verified),
      accessType: resource.accessType,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteAdminResourceDoc(resourceId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'learningResources', resourceId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `learningResources/${resourceId}`);
  }
}

export async function setAdminUserRoleDoc(
  targetUser: AdminUserListItem,
  nextRole: 'student' | 'admin',
  grantedByEmail: string,
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', targetUser.uid), {
      role: nextRole,
      updatedAt: serverTimestamp(),
    });
    if (nextRole === 'admin') {
      batch.set(doc(db, 'adminUsers', targetUser.uid), {
        uid: targetUser.uid,
        email: targetUser.email,
        grantedBy: grantedByEmail,
        createdAt: serverTimestamp(),
      });
    } else {
      batch.delete(doc(db, 'adminUsers', targetUser.uid));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${targetUser.uid}`);
  }
}

// -----------------------------------------------------------------------------
// Evidence Sync, Timed Skill Assessments, Reports, Fresher Discovery & Deletion
// -----------------------------------------------------------------------------

export async function syncAllSkillsEvidenceDocs(
  uid: string,
  skills: StudentSkill[],
  projects: StudentProject[],
  certifications: StudentCertification[],
): Promise<void> {
  if (skills.length === 0) return;
  try {
    const batch = writeBatch(db);
    let dirty = 0;
    for (const sk of skills) {
      const evidence = computeEvidenceForSkill(
        sk.skillName,
        sk.mappedCatalogSkillId ?? (sk.isCustom ? null : sk.skillId),
        projects,
        certifications,
      );
      const prevLevel = sk.evidenceLevel ?? null;
      const prevCount = sk.evidenceCount ?? 0;
      if (evidence.evidenceLevel !== prevLevel || evidence.evidenceCount !== prevCount) {
        batch.update(doc(db, 'users', uid, 'studentSkills', sk.id), {
          evidenceLevel: evidence.evidenceLevel,
          evidenceCount: evidence.evidenceCount,
          updatedAt: serverTimestamp(),
        });
        dirty += 1;
      }
    }
    if (dirty > 0) {
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}/studentSkills`);
  }
}

function cleanFirestoreQuestion(q: SkillAssessmentAttempt['questions'][number]) {
  return {
    id: String(q.id),
    type: q.type,
    topic: String(q.topic ?? '').slice(0, 120),
    difficulty: q.difficulty,
    prompt: String(q.prompt ?? '').slice(0, 800),
    ...(q.codeSnippet ? { codeSnippet: String(q.codeSnippet).slice(0, 800) } : {}),
    ...(Array.isArray(q.options) ? { options: q.options.map(String) } : {}),
    ...(Array.isArray(q.rubricCriteria) ? { rubricCriteria: q.rubricCriteria.map(String) } : {}),
    ...(typeof q.minChars === 'number' ? { minChars: q.minChars } : {}),
    maxPoints: Number(q.maxPoints ?? 20),
  };
}

function cleanFirestoreAnswer(a: AssessmentDraftAnswer) {
  return {
    questionId: String(a.questionId),
    ...(a.selectedIndex !== undefined && a.selectedIndex !== null
      ? { selectedIndex: Number(a.selectedIndex) }
      : {}),
    ...(typeof a.writtenResponse === 'string' && a.writtenResponse.length > 0
      ? { writtenResponse: a.writtenResponse.slice(0, 3000) }
      : {}),
  };
}

export async function saveStartedAssessmentAttemptDoc(
  uid: string,
  session: {
    attemptId: string;
    mode: SkillAssessmentAttempt['mode'];
    skillDocId: string | null;
    skillId: string;
    skillName: string;
    category: string;
    attemptNumber: number;
    durationSeconds: number;
    startedAt: string;
    expiresAt: string;
    questions: SkillAssessmentAttempt['questions'];
    serverToken: string;
  },
): Promise<void> {
  const safeAttemptId = sanitizeId(session.attemptId, 'att');
  const path = `users/${uid}/skillAssessments/${safeAttemptId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'skillAssessments', safeAttemptId), {
      id: safeAttemptId,
      userId: uid,
      mode: session.mode,
      skillDocId: session.skillDocId ? sanitizeId(session.skillDocId) : null,
      skillId: sanitizeId(session.skillId, 'skill'),
      skillName: session.skillName.trim().slice(0, 100) || 'Skill Assessment',
      category: session.category.trim().slice(0, 60) || 'Domain & Other',
      status: 'in_progress',
      durationSeconds: Math.max(60, Math.min(3600, Math.round(session.durationSeconds))),
      startedAt: session.startedAt.slice(0, 40),
      expiresAt: session.expiresAt.slice(0, 40),
      submittedAt: null,
      questions: session.questions.slice(0, 20).map(cleanFirestoreQuestion),
      answers: [],
      attemptNumber: Math.max(1, Math.min(500, Math.round(session.attemptNumber))),
      serverToken: session.serverToken.slice(0, 8192),
      reportId: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateAssessmentDraftAnswersDoc(
  uid: string,
  attemptId: string,
  answers: AssessmentDraftAnswer[],
): Promise<void> {
  const safeAttemptId = sanitizeId(attemptId, 'att');
  const path = `users/${uid}/skillAssessments/${safeAttemptId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'skillAssessments', safeAttemptId), {
      answers: answers.slice(0, 20).map(cleanFirestoreAnswer),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal if attempt was already finalized concurrently
  }
}

export async function discardAssessmentAttemptDoc(
  uid: string,
  attemptId: string,
): Promise<void> {
  const safeAttemptId = sanitizeId(attemptId, 'att');
  const path = `users/${uid}/skillAssessments/${safeAttemptId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'skillAssessments', safeAttemptId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function finalizeSubmittedAssessmentDocs(params: {
  uid: string;
  attemptId: string;
  attemptStatus: 'submitted' | 'expired';
  submittedAt: string;
  answers: AssessmentDraftAnswer[];
  individualReport: IndividualAssessmentReport;
  fresherReport: FresherAssessmentReport | null;
  targetSkillDoc: StudentSkill | null;
  fallbackSkillInput?: {
    skillId: string;
    skillName: string;
    category: StudentSkill['category'];
    isCustom: boolean;
    mappedCatalogSkillId: string | null;
    projects: StudentProject[];
    certifications: StudentCertification[];
  };
}): Promise<void> {
  const safeAttemptId = sanitizeId(params.attemptId, 'att');
  const safeReportId = sanitizeId(params.individualReport.id, 'rep');
  const path = `users/${params.uid}/assessmentReports/${safeReportId}`;

  try {
    const attemptRef = doc(db, 'users', params.uid, 'skillAssessments', safeAttemptId);
    const attemptSnap = await getDoc(attemptRef);
    if (attemptSnap.exists() && attemptSnap.data().status !== 'in_progress') {
      throw new Error('This assessment attempt has already been submitted or finalized.');
    }

    const batch = writeBatch(db);
    const rep = params.individualReport;

    // 1. Lock attempt document if it exists and is still in_progress
    if (attemptSnap.exists()) {
      batch.update(attemptRef, {
        status: params.attemptStatus,
        submittedAt: params.submittedAt.slice(0, 40),
        answers: params.answers.slice(0, 20).map(cleanFirestoreAnswer),
        reportId: safeReportId,
        updatedAt: serverTimestamp(),
      });
    }

    // 2. Write immutable individual assessment report
    batch.set(doc(db, 'users', params.uid, 'assessmentReports', safeReportId), {
      id: safeReportId,
      userId: params.uid,
      attemptId: safeAttemptId,
      mode: rep.mode,
      skillDocId: rep.skillDocId ? sanitizeId(rep.skillDocId) : null,
      skillId: sanitizeId(rep.skillId, 'skill'),
      skillName: rep.skillName.slice(0, 100),
      category: rep.category.slice(0, 60),
      attemptNumber: Math.max(1, Math.round(rep.attemptNumber)),
      completedAt: rep.completedAt.slice(0, 40),
      durationTakenSeconds: Math.max(0, Math.min(7200, Math.round(rep.durationTakenSeconds))),
      expiredAutoSubmitted: Boolean(rep.expiredAutoSubmitted),
      rawScore: Math.max(0, Math.min(200, Number(rep.rawScore))),
      maxScore: Math.max(1, Math.min(200, Number(rep.maxScore))),
      percentage: Math.max(0, Math.min(100, Math.round(rep.percentage))),
      assessedLevel: Math.max(0, Math.min(5, Math.round(rep.assessedLevel))),
      selfDeclaredLevel: Math.max(0, Math.min(5, Math.round(rep.selfDeclaredLevel))),
      evidenceLevel:
        rep.evidenceLevel !== null && rep.evidenceLevel !== undefined
          ? Math.max(0, Math.min(5, Math.round(rep.evidenceLevel)))
          : null,
      topicBreakdown: rep.topicBreakdown.slice(0, 15),
      strengths: rep.strengths.slice(0, 10),
      weaknesses: rep.weaknesses.slice(0, 10),
      knowledgeGaps: rep.knowledgeGaps.slice(0, 10),
      areasForImprovement: rep.areasForImprovement.slice(0, 10),
      suggestedExercises: rep.suggestedExercises.slice(0, 8),
      recommendedResources: rep.recommendedResources.slice(0, 6),
      nextSteps: rep.nextSteps.slice(0, 8),
      aiExplanation: rep.aiExplanation ? rep.aiExplanation.slice(0, 1600) : null,
      generationSource: rep.generationSource,
      disclaimer: rep.disclaimer.slice(0, 500),
      createdAt: serverTimestamp(),
    });

    // 3. Write Fresher discovery report if fresher mode
    if (params.fresherReport) {
      const fr = params.fresherReport;
      batch.set(doc(db, 'users', params.uid, 'fresherAssessments', safeReportId), {
        id: safeReportId,
        userId: params.uid,
        attemptId: safeAttemptId,
        completedAt: fr.completedAt.slice(0, 40),
        expiredAutoSubmitted: Boolean(fr.expiredAutoSubmitted),
        rawScore: Math.max(0, Math.min(200, Number(fr.rawScore))),
        maxScore: Math.max(1, Math.min(200, Number(fr.maxScore))),
        percentage: Math.max(0, Math.min(100, Math.round(fr.percentage))),
        topicBreakdown: fr.topicBreakdown.slice(0, 15),
        knowledgeSummary: fr.knowledgeSummary.slice(0, 1200),
        strengths: fr.strengths.slice(0, 10),
        growthAreas: fr.growthAreas.slice(0, 10),
        recommendedSkills: fr.recommendedSkills.slice(0, 20),
        learningSequence: fr.learningSequence.slice(0, 10),
        suitableCareers: fr.suitableCareers.slice(0, 6),
        nextSteps: fr.nextSteps.slice(0, 8),
        adoptedSkillIds: [],
        rejectedSkillIds: [],
        aiExplanation: fr.aiExplanation ? fr.aiExplanation.slice(0, 1600) : null,
        disclaimer: fr.disclaimer.slice(0, 500),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 4. Update ONLY assessed track & effective proficiency on target studentSkill (preserving selfDeclaredLevel!)
    if (rep.mode === 'skill') {
      const existingSkill = params.targetSkillDoc;
      if (existingSkill) {
        const skillRef = doc(db, 'users', params.uid, 'studentSkills', existingSkill.id);
        batch.update(skillRef, {
          assessedLevel: rep.assessedLevel,
          proficiency: rep.assessedLevel,
          assessed: rep.assessedLevel > 0,
          lastAssessedAt: rep.completedAt.slice(0, 40),
          latestReportId: safeReportId,
          assessmentAttemptsCount: Math.min(
            500,
            (existingSkill.assessmentAttemptsCount ?? 0) + 1,
          ),
          updatedAt: serverTimestamp(),
        });
      } else if (params.fallbackSkillInput) {
        const safeSkillId = sanitizeId(params.fallbackSkillInput.skillId, 'skill');
        const ev = computeEvidenceForSkill(
          params.fallbackSkillInput.skillName,
          params.fallbackSkillInput.mappedCatalogSkillId,
          params.fallbackSkillInput.projects,
          params.fallbackSkillInput.certifications,
        );
        batch.set(doc(db, 'users', params.uid, 'studentSkills', safeSkillId), {
          id: safeSkillId,
          userId: params.uid,
          skillId: safeSkillId,
          skillName: params.fallbackSkillInput.skillName.trim().slice(0, 100),
          category: params.fallbackSkillInput.category.slice(0, 60),
          proficiency: rep.assessedLevel,
          assessed: rep.assessedLevel > 0,
          notes: '',
          selfDeclaredTag: 'Not Sure',
          selfDeclaredLevel: 0,
          assessedLevel: rep.assessedLevel,
          evidenceLevel: ev.evidenceLevel,
          evidenceCount: ev.evidenceCount,
          isCustom: params.fallbackSkillInput.isCustom,
          mappedCatalogSkillId: params.fallbackSkillInput.mappedCatalogSkillId
            ? sanitizeId(params.fallbackSkillInput.mappedCatalogSkillId)
            : null,
          lastAssessedAt: rep.completedAt.slice(0, 40),
          latestReportId: safeReportId,
          assessmentAttemptsCount: 1,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    // 5. Append progress timeline event
    const evId = makeUuidId('ev');
    batch.set(doc(db, 'users', params.uid, 'progressEvents', evId), {
      id: evId,
      userId: params.uid,
      eventType: rep.mode === 'fresher' ? 'fresher_completed' : 'assessment_completed',
      title:
        rep.mode === 'fresher'
          ? `Completed Fresher Discovery Assessment (${rep.percentage}%)`
          : `Assessed ${rep.skillName}: ${rep.percentage}% (Level ${rep.assessedLevel}/5)`,
      skillId: rep.mode === 'fresher' ? null : sanitizeId(rep.skillId, 'skill'),
      hoursLogged: 0,
      proficiencyBefore: params.targetSkillDoc?.assessedLevel ?? params.targetSkillDoc?.proficiency ?? null,
      proficiencyAfter: rep.mode === 'fresher' ? null : rep.assessedLevel,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateFresherAdoptionDoc(
  uid: string,
  reportId: string,
  adoptedSkillIds: string[],
  rejectedSkillIds: string[],
): Promise<void> {
  const safeId = sanitizeId(reportId, 'rep');
  const path = `users/${uid}/fresherAssessments/${safeId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'fresherAssessments', safeId), {
      adoptedSkillIds: adoptedSkillIds.slice(0, 30),
      rejectedSkillIds: rejectedSkillIds.slice(0, 30),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// -----------------------------------------------------------------------------
// Personalized Career Confirmation, Blueprints, Jobs, Resume & Mock Interviews
// -----------------------------------------------------------------------------

export async function logUserProgressEventDoc(
  uid: string,
  event: {
    eventType: ProgressEvent['eventType'];
    title: string;
    skillId?: string | null;
    hoursLogged?: number;
  },
): Promise<void> {
  const evId = makeUuidId('ev');
  const path = `users/${uid}/progressEvents/${evId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'progressEvents', evId), {
      id: evId,
      userId: uid,
      eventType: event.eventType,
      title: event.title.trim().slice(0, 220) || 'Milestone recorded',
      skillId: event.skillId ? sanitizeId(event.skillId, 'skill') : null,
      hoursLogged: Math.max(0, Math.min(24, Number(event.hoursLogged ?? 0))),
      proficiencyBefore: null,
      proficiencyAfter: null,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveCareerPreferencesDoc(
  uid: string,
  input: {
    selectedCareerId: string;
    selectedCareerTitle: string;
    confirmedAt: string;
    shortlistedCareerIds: string[];
    careerChangeHistory: CareerChangeRecord[];
    portfolioTagline: string;
    portfolioPublicVisible: boolean;
  },
  logCareerEvent = false,
): Promise<void> {
  const path = `users/${uid}/careerPreferences/main`;
  try {
    const ref = doc(db, 'users', uid, 'careerPreferences', 'main');
    const existing = await getDoc(ref);
    const sanitizedHistory = input.careerChangeHistory.slice(0, 25).map((h) => ({
      careerId: sanitizeId(h.careerId, 'career'),
      careerTitle: h.careerTitle.trim().slice(0, 120),
      confirmedAt: h.confirmedAt.slice(0, 40),
    }));
    const payload = {
      selectedCareerId: input.selectedCareerId ? sanitizeId(input.selectedCareerId, 'career') : '',
      selectedCareerTitle: input.selectedCareerTitle.trim().slice(0, 120),
      confirmedAt: input.confirmedAt.slice(0, 40),
      shortlistedCareerIds: Array.from(
        new Set(input.shortlistedCareerIds.filter(Boolean).map((id) => sanitizeId(id, 'career'))),
      ).slice(0, 10),
      careerChangeHistory: sanitizedHistory,
      portfolioTagline: input.portfolioTagline.trim().slice(0, 240),
      portfolioPublicVisible: Boolean(input.portfolioPublicVisible),
      updatedAt: serverTimestamp(),
    };

    const batch = writeBatch(db);
    if (!existing.exists()) {
      batch.set(ref, {
        id: 'main',
        userId: uid,
        ...payload,
        createdAt: serverTimestamp(),
      });
    } else {
      batch.update(ref, payload);
    }

    if (logCareerEvent && payload.selectedCareerTitle) {
      const evId = makeUuidId('ev');
      batch.set(doc(db, 'users', uid, 'progressEvents', evId), {
        id: evId,
        userId: uid,
        eventType: 'career_confirmed',
        title: `Confirmed Target Career: ${payload.selectedCareerTitle}`.slice(0, 220),
        skillId: null,
        hoursLogged: 0,
        proficiencyBefore: null,
        proficiencyAfter: null,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function createProjectBlueprintDoc(
  uid: string,
  blueprint: Omit<ProjectBlueprint, 'userId' | 'createdAt' | 'updatedAt'>,
): Promise<string> {
  const id = blueprint.id ? sanitizeId(blueprint.id, 'bp') : makeUuidId('bp');
  const path = `users/${uid}/projectBlueprints/${id}`;
  try {
    const safeMilestones = blueprint.milestones.slice(0, 12).map((m, idx) => ({
      id: m.id || `m-${idx + 1}`,
      title: m.title.trim().slice(0, 140),
      deliverable: m.deliverable.trim().slice(0, 300),
      completed: Boolean(m.completed),
    }));
    await setDoc(doc(db, 'users', uid, 'projectBlueprints', id), {
      id,
      userId: uid,
      careerId: sanitizeId(blueprint.careerId, 'career'),
      careerTitle: blueprint.careerTitle.trim().slice(0, 120) || 'Target Career',
      title: blueprint.title.trim().slice(0, 140) || 'Portfolio Project Blueprint',
      problemStatement: blueprint.problemStatement.trim().slice(0, 800),
      targetSkills: blueprint.targetSkills.slice(0, 15).map((s) => s.trim().slice(0, 60)).filter(Boolean),
      recommendedStack: blueprint.recommendedStack.slice(0, 20).map((s) => s.trim().slice(0, 60)).filter(Boolean),
      milestones: safeMilestones.length > 0 ? safeMilestones : [{ id: 'm-1', title: 'Initial Architecture', deliverable: 'Design repository & schema', completed: false }],
      expectedOutcomes: blueprint.expectedOutcomes.slice(0, 10).map((s) => s.trim().slice(0, 200)).filter(Boolean),
      difficulty: blueprint.difficulty,
      status: blueprint.status,
      linkedProjectId: blueprint.linkedProjectId ? sanitizeId(blueprint.linkedProjectId, 'proj') : null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateProjectBlueprintDoc(
  uid: string,
  blueprint: ProjectBlueprint,
): Promise<void> {
  const safeId = sanitizeId(blueprint.id, 'bp');
  const path = `users/${uid}/projectBlueprints/${safeId}`;
  try {
    const safeMilestones = blueprint.milestones.slice(0, 12).map((m, idx) => ({
      id: m.id || `m-${idx + 1}`,
      title: m.title.trim().slice(0, 140),
      deliverable: m.deliverable.trim().slice(0, 300),
      completed: Boolean(m.completed),
    }));
    await updateDoc(doc(db, 'users', uid, 'projectBlueprints', safeId), {
      careerTitle: blueprint.careerTitle.trim().slice(0, 120) || 'Target Career',
      title: blueprint.title.trim().slice(0, 140) || 'Portfolio Project Blueprint',
      problemStatement: blueprint.problemStatement.trim().slice(0, 800),
      targetSkills: blueprint.targetSkills.slice(0, 15).map((s) => s.trim().slice(0, 60)).filter(Boolean),
      recommendedStack: blueprint.recommendedStack.slice(0, 20).map((s) => s.trim().slice(0, 60)).filter(Boolean),
      milestones: safeMilestones,
      expectedOutcomes: blueprint.expectedOutcomes.slice(0, 10).map((s) => s.trim().slice(0, 200)).filter(Boolean),
      difficulty: blueprint.difficulty,
      status: blueprint.status,
      linkedProjectId: blueprint.linkedProjectId ? sanitizeId(blueprint.linkedProjectId, 'proj') : null,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteProjectBlueprintDoc(uid: string, blueprintId: string): Promise<void> {
  const safeId = sanitizeId(blueprintId, 'bp');
  const path = `users/${uid}/projectBlueprints/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'projectBlueprints', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createJobApplicationDoc(
  uid: string,
  input: Omit<JobApplication, 'id' | 'userId' | 'createdAt' | 'updatedAt'>,
): Promise<string> {
  const id = makeUuidId('job');
  const path = `users/${uid}/jobApplications/${id}`;
  try {
    const safeUrl = normalizeOptionalHttpUrl(input.applyUrl, 'Apply URL');
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', uid, 'jobApplications', id), {
      id,
      userId: uid,
      externalJobId: input.externalJobId.trim().slice(0, 120),
      employer: input.employer.trim().slice(0, 140) || 'Hiring Organization',
      roleTitle: input.roleTitle.trim().slice(0, 160) || 'Engineering Role',
      location: input.location.trim().slice(0, 120),
      jobType: input.jobType.trim().slice(0, 60),
      applyUrl: safeUrl,
      sourceName: input.sourceName.trim().slice(0, 80),
      careerId: input.careerId ? sanitizeId(input.careerId, 'career') : '',
      status: input.status,
      deadline: input.deadline.trim().slice(0, 40),
      lastVerifiedAt: input.lastVerifiedAt.trim().slice(0, 40),
      notes: input.notes.trim().slice(0, 600),
      appliedAt: input.appliedAt.trim().slice(0, 40),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const evId = makeUuidId('ev');
    batch.set(doc(db, 'users', uid, 'progressEvents', evId), {
      id: evId,
      userId: uid,
      eventType: 'job_tracked',
      title: `Tracked role: ${input.roleTitle} at ${input.employer}`.slice(0, 220),
      skillId: null,
      hoursLogged: 0,
      proficiencyBefore: null,
      proficiencyAfter: null,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateJobApplicationDoc(
  uid: string,
  appId: string,
  patch: Partial<Pick<JobApplication, 'status' | 'deadline' | 'lastVerifiedAt' | 'notes' | 'appliedAt'>>,
  current: JobApplication,
): Promise<void> {
  const safeId = sanitizeId(appId, 'job');
  const path = `users/${uid}/jobApplications/${safeId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'jobApplications', safeId), {
      status: patch.status ?? current.status,
      deadline: (patch.deadline ?? current.deadline).trim().slice(0, 40),
      lastVerifiedAt: (patch.lastVerifiedAt ?? current.lastVerifiedAt).trim().slice(0, 40),
      notes: (patch.notes ?? current.notes).trim().slice(0, 600),
      appliedAt: (patch.appliedAt ?? current.appliedAt).trim().slice(0, 40),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteJobApplicationDoc(uid: string, appId: string): Promise<void> {
  const safeId = sanitizeId(appId, 'job');
  const path = `users/${uid}/jobApplications/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'jobApplications', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveStudentResumeDoc(
  uid: string,
  input: Omit<StudentResume, 'userId' | 'createdAt' | 'updatedAt'>,
): Promise<string> {
  const id = input.id ? sanitizeId(input.id, 'res') : makeUuidId('res');
  const path = `users/${uid}/resumes/${id}`;
  try {
    const ref = doc(db, 'users', uid, 'resumes', id);
    const existing = await getDoc(ref);
    const payload = {
      title: input.title.trim().slice(0, 140) || 'Primary Engineering Resume',
      targetCareerId: input.targetCareerId ? sanitizeId(input.targetCareerId, 'career') : '',
      headline: input.headline.trim().slice(0, 180),
      summary: input.summary.trim().slice(0, 1200),
      skillsList: input.skillsList.slice(0, 40).map((s) => s.trim().slice(0, 80)).filter(Boolean),
      projectIds: input.projectIds.slice(0, 20).map((s) => sanitizeId(s, 'proj')),
      certIds: input.certIds.slice(0, 20).map((s) => sanitizeId(s, 'cert')),
      includedOptionalSectionIds: input.includedOptionalSectionIds
        .slice(0, 20)
        .map((s) => sanitizeId(s, 'sec')),
      experienceEntries: input.experienceEntries.slice(0, 20).map((e, idx) => ({
        id: e.id || `exp-${idx + 1}`,
        title: e.title.trim().slice(0, 140),
        organization: e.organization.trim().slice(0, 140),
        period: e.period.trim().slice(0, 60),
        bullets: e.bullets.slice(0, 8).map((b) => b.trim().slice(0, 260)).filter(Boolean),
      })),
      educationSummary: input.educationSummary.trim().slice(0, 400),
      customNotes: input.customNotes.trim().slice(0, 800),
      coverLetterDraft: input.coverLetterDraft.trim().slice(0, 4000),
      lastTargetJd: input.lastTargetJd.trim().slice(0, 4000),
      updatedAt: serverTimestamp(),
    };

    if (!existing.exists()) {
      await setDoc(ref, {
        id,
        userId: uid,
        ...payload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, payload);
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function createMockInterviewSessionDoc(
  uid: string,
  input: {
    id?: string;
    careerId: string;
    careerTitle: string;
    focusSkills: string[];
    targetJdExcerpt: string;
    questions: MockInterviewQuestion[];
    generationSource: MockInterviewSession['generationSource'];
  },
): Promise<string> {
  const id = input.id ? sanitizeId(input.id, 'intv') : makeUuidId('intv');
  const path = `users/${uid}/mockInterviews/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'mockInterviews', id), {
      id,
      userId: uid,
      careerId: input.careerId ? sanitizeId(input.careerId, 'career') : '',
      careerTitle: input.careerTitle.trim().slice(0, 120) || 'Engineering Role',
      focusSkills: input.focusSkills.slice(0, 15).map((s) => s.trim().slice(0, 80)).filter(Boolean),
      targetJdExcerpt: input.targetJdExcerpt.trim().slice(0, 1200),
      status: 'in_progress',
      questions: input.questions.slice(0, 10),
      responses: [],
      overallScore: null,
      rubricBreakdown: [],
      strengths: [],
      improvements: [],
      drillPlan: [],
      generationSource: input.generationSource,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function finalizeMockInterviewSessionDoc(
  uid: string,
  sessionId: string,
  careerTitle: string,
  evaluation: {
    responses: MockInterviewResponse[];
    overallScore: number;
    rubricBreakdown: MockInterviewRubricItem[];
    strengths: string[];
    improvements: string[];
    drillPlan: string[];
  },
): Promise<void> {
  const safeId = sanitizeId(sessionId, 'intv');
  const path = `users/${uid}/mockInterviews/${safeId}`;
  try {
    const batch = writeBatch(db);
    const ref = doc(db, 'users', uid, 'mockInterviews', safeId);
    const safeScore = Math.max(0, Math.min(100, Math.round(evaluation.overallScore)));
    batch.update(ref, {
      status: 'completed',
      responses: evaluation.responses.slice(0, 10),
      overallScore: safeScore,
      rubricBreakdown: evaluation.rubricBreakdown.slice(0, 10),
      strengths: evaluation.strengths.slice(0, 10).map((s) => s.slice(0, 240)),
      improvements: evaluation.improvements.slice(0, 10).map((s) => s.slice(0, 240)),
      drillPlan: evaluation.drillPlan.slice(0, 10).map((s) => s.slice(0, 240)),
      updatedAt: serverTimestamp(),
    });

    const evId = makeUuidId('ev');
    batch.set(doc(db, 'users', uid, 'progressEvents', evId), {
      id: evId,
      userId: uid,
      eventType: 'interview_completed',
      title: `Completed Mock Interview for ${careerTitle} (${safeScore}%)`.slice(0, 220),
      skillId: null,
      hoursLogged: 0.5,
      proficiencyBefore: null,
      proficiencyAfter: null,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMockInterviewSessionDoc(uid: string, sessionId: string): Promise<void> {
  const safeId = sanitizeId(sessionId, 'intv');
  const path = `users/${uid}/mockInterviews/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'mockInterviews', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteAllUserFirestoreData(uid: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    // 1. Delete studyPlans FIRST so studyTasks deletion rule (!existsAfter(studyPlan)) passes even for completed plans
    const plansSnap = await getDocs(
      query(collection(db, 'users', uid, 'studyPlans'), where('userId', '==', uid), limit(100)),
    );
    if (!plansSnap.empty) {
      const planBatch = writeBatch(db);
      for (const d of plansSnap.docs) {
        planBatch.delete(d.ref);
      }
      await planBatch.commit();
    }

    // 2. Delete all remaining user-owned subcollections
    const remainingCollections = [
      'studyTasks',
      'profiles',
      'studentSkills',
      'projects',
      'certifications',
      'savedCareers',
      'bookmarkedResources',
      'progressEvents',
      'careerRecommendations',
      'skillGapAssessments',
      'skillAssessments',
      'assessmentReports',
      'fresherAssessments',
      'optionalSections',
      'careerPreferences',
      'projectBlueprints',
      'jobApplications',
      'resumes',
      'mockInterviews',
    ] as const;

    const snaps = await Promise.all(
      remainingCollections.map((sub) =>
        getDocs(query(collection(db, 'users', uid, sub), where('userId', '==', uid), limit(500))),
      ),
    );

    const refsToDelete = snaps.flatMap((s) => s.docs.map((d) => d.ref));
    // Fallback explicit profile/main ref in case query missed anything
    const mainProfileRef = doc(db, 'users', uid, 'profiles', 'main');
    if (!refsToDelete.some((r) => r.path === mainProfileRef.path)) {
      const mainSnap = await getDoc(mainProfileRef);
      if (mainSnap.exists()) refsToDelete.push(mainProfileRef);
    }

    const CHUNK = 400;
    for (let i = 0; i < refsToDelete.length; i += CHUNK) {
      const batch = writeBatch(db);
      for (const ref of refsToDelete.slice(i, i + CHUNK)) {
        batch.delete(ref);
      }
      await batch.commit();
    }

    // 3. Delete root user account document
    const userRef = doc(db, 'users', uid);
    const userSnap = await getDoc(userRef);
    if (userSnap.exists()) {
      await deleteDoc(userRef);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
