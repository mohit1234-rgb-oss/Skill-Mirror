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
import type {
  AuthUser,
  Career,
  CareerCategory,
  LearningResource,
  ProficiencyLevel,
  ProgressEvent,
  SkillCatalogItem,
  StudentCertification,
  StudentProfile,
  StudentProject,
  StudentSkill,
  StudyPlan,
  StudyTask,
} from '../shared/types.ts';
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
    ] = await Promise.all([
      getDoc(doc(db, 'users', uid, 'profiles', 'main')),
      getDocs(query(collection(db, 'users', uid, 'studentSkills'), where('userId', '==', uid), limit(60))),
      getDocs(query(collection(db, 'users', uid, 'projects'), where('userId', '==', uid), limit(30))),
      getDocs(query(collection(db, 'users', uid, 'certifications'), where('userId', '==', uid), limit(30))),
      getDocs(query(collection(db, 'users', uid, 'savedCareers'), where('userId', '==', uid), limit(30))),
      getDocs(query(collection(db, 'users', uid, 'bookmarkedResources'), where('userId', '==', uid), limit(80))),
      getDocs(query(collection(db, 'users', uid, 'studyPlans'), where('userId', '==', uid), limit(20))),
      getDocs(query(collection(db, 'users', uid, 'studyTasks'), where('userId', '==', uid), limit(500))),
      getDocs(query(collection(db, 'users', uid, 'progressEvents'), where('userId', '==', uid), orderBy('createdAt', 'desc'), limit(60))),
      getDocs(query(collection(db, 'users', uid, 'careerRecommendations'), where('userId', '==', uid), orderBy('createdAt', 'desc'), limit(10))),
    ]);

    const profile: StudentProfile | null = profileSnap.exists()
      ? (() => {
          const d = profileSnap.data();
          return {
            userId: String(d.userId ?? uid),
            fullName: String(d.fullName ?? ''),
            email: String(d.email ?? ''),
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
        return {
          id: String(data.id ?? d.id),
          skillId: String(data.skillId ?? d.id),
          skillName: String(data.skillName ?? ''),
          category: data.category as StudentSkill['category'],
          proficiency: Number(data.proficiency ?? 0) as ProficiencyLevel,
          assessed: Boolean(data.assessed),
          notes: String(data.notes ?? ''),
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
      return {
        id: String(data.id ?? d.id),
        planId: String(data.planId ?? ''),
        title: String(data.title ?? ''),
        skillId: String(data.skillId ?? ''),
        skillName: String(data.skillName ?? ''),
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

    const editableFields = {
      fullName: cleanName,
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
    skillId: string;
    skillName: string;
    category: StudentSkill['category'];
    proficiency: ProficiencyLevel;
    assessed: boolean;
    notes: string;
  },
): Promise<void> {
  const safeSkillId = sanitizeId(input.skillId);
  const path = `users/${uid}/studentSkills/${safeSkillId}`;
  try {
    const ref = doc(db, 'users', uid, 'studentSkills', safeSkillId);
    const snap = await getDoc(ref);
    const assessed = input.assessed && input.proficiency > 0;
    const proficiency = assessed ? input.proficiency : 0;
    const previousProficiency = snap.exists() ? Number(snap.data().proficiency ?? 0) : null;

    const batch = writeBatch(db);
    if (!snap.exists()) {
      batch.set(ref, {
        id: safeSkillId,
        userId: uid,
        skillId: safeSkillId,
        skillName: input.skillName.trim().slice(0, 100),
        category: input.category.slice(0, 60),
        proficiency,
        assessed,
        notes: input.notes.trim().slice(0, 400),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(ref, {
        skillName: input.skillName.trim().slice(0, 100),
        category: input.category.slice(0, 60),
        proficiency,
        assessed,
        notes: input.notes.trim().slice(0, 400),
        updatedAt: serverTimestamp(),
      });
    }

    if (previousProficiency === null || previousProficiency !== proficiency) {
      const eventId = makeUuidId('ev');
      batch.set(doc(db, 'users', uid, 'progressEvents', eventId), {
        id: eventId,
        userId: uid,
        eventType: 'skill_updated',
        title: `Updated ${input.skillName.trim().slice(0, 100)} proficiency`,
        skillId: safeSkillId,
        hoursLogged: 0,
        proficiencyBefore: previousProficiency,
        proficiencyAfter: proficiency,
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
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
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
      await updateDoc(ref, {
        bookmarked: !current.bookmarked,
        updatedAt: serverTimestamp(),
      });
    }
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
    const snap = await getDoc(ref);
    const nextCompleted = snap.exists() ? !snap.data().completed : true;
    const nowIso = new Date().toISOString();

    const batch = writeBatch(db);
    if (!snap.exists()) {
      batch.set(ref, {
        userId: uid,
        resourceId: resource.id,
        bookmarked: true,
        completed: true,
        completedAt: nowIso,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(ref, {
        completed: nextCompleted,
        completedAt: nextCompleted ? nowIso : null,
        updatedAt: serverTimestamp(),
      });
    }

    if (nextCompleted) {
      const evId = makeUuidId('ev');
      batch.set(doc(db, 'users', uid, 'progressEvents', evId), {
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

    await batch.commit();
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

      batch.set(doc(db, 'users', uid, 'studyTasks', taskId), {
        id: taskId,
        planId,
        userId: uid,
        title: t.title.trim().slice(0, 200) || 'Study session',
        skillId: sanitizeId(t.skillId, 'skill'),
        skillName: t.skillName.trim().slice(0, 100) || 'Technical Skill',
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

    const CHUNK = 450;
    if (allTaskIds.length === 0) {
      await deleteDoc(doc(db, 'users', uid, 'studyPlans', planId));
      return;
    }

    for (let i = 0; i < allTaskIds.length; i += CHUNK) {
      const slice = allTaskIds.slice(i, i + CHUNK);
      const batch = writeBatch(db);
      for (const taskId of slice) {
        batch.delete(doc(db, 'users', uid, 'studyTasks', taskId));
      }
      const isLastChunk = i + CHUNK >= allTaskIds.length;
      if (isLastChunk) {
        batch.delete(doc(db, 'users', uid, 'studyPlans', planId));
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
  patch: Partial<Pick<StudyTask, 'completed' | 'title' | 'priority' | 'targetDate' | 'estimatedHours' | 'weekNumber' | 'sortOrder'>>,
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

    batch.update(taskRef, {
      completed: nextCompleted,
      completedAt: nextCompletedAt,
      title: cleanTitle.slice(0, 200),
      priority: patch.priority ?? task.priority,
      targetDate: (patch.targetDate ?? task.targetDate).slice(0, 30),
      estimatedHours: safeHours,
      weekNumber: safeWeek,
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
