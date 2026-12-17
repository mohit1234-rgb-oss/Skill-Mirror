import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  type MultiFactorResolver,
  auth,
  authFetch,
  completeTotpMfaSignIn,
  deleteActiveFirebaseUser,
  isMultiFactorAuthRequiredError,
  logOutFirebase,
  loginWithEmailPassword,
  reauthenticateActiveUser,
  registerWithEmailPassword,
  sendResetPasswordEmail,
  signInWithGoogle,
} from '../lib/firebase.ts';
import {
  addStudentCertificationDoc,
  addStudentProjectDoc,
  addStudyTaskDoc,
  createGeneratedStudyPlanDoc,
  createJobApplicationDoc,
  createMockInterviewSessionDoc,
  createProjectBlueprintDoc,
  deleteAllUserFirestoreData,
  deleteJobApplicationDoc,
  deleteMockInterviewSessionDoc,
  deleteOptionalProfileSectionDoc,
  deleteProjectBlueprintDoc,
  deleteStudentCertificationDoc,
  deleteStudentProjectDoc,
  deleteStudentSkillDoc,
  deleteStudyPlanDoc,
  deleteStudyTaskDoc,
  discardAssessmentAttemptDoc,
  ensureUserAccountAndProfile,
  finalizeMockInterviewSessionDoc,
  finalizeSubmittedAssessmentDocs,
  loadPublicCatalog,
  loadUserWorkspaceData,
  logUserProgressEventDoc,
  saveCareerPreferencesDoc,
  saveOptionalProfileSectionDoc,
  saveRecommendationSnapshotDoc,
  saveSkillGapAssessmentDoc,
  saveStartedAssessmentAttemptDoc,
  saveStudentProfileDoc,
  saveStudentResumeDoc,
  syncAllSkillsEvidenceDocs,
  toggleResourceBookmarkDoc,
  toggleResourceCompletedDoc,
  toggleSavedCareerDoc,
  updateAssessmentDraftAnswersDoc,
  updateFresherAdoptionDoc,
  updateJobApplicationDoc,
  updateOptionalProfileSectionVisibilityDoc,
  updateProjectBlueprintDoc,
  updateStudyPlanStatusDoc,
  updateStudyTaskDoc,
  upsertStudentSkillDoc,
} from '../lib/firestoreService.ts';
import { validateAttachmentUploadInput } from '../shared/profileValidation.ts';
import { type AdaptiveAssessmentContext, buildConsolidatedSkillOverview } from '../shared/assessmentEngine.ts';
import { calculateProfileCompletion, rankCareersForStudent } from '../shared/matching.ts';
import { generateCareerProjectBlueprint } from '../shared/projectBuilder.ts';
import { analyzeSkillGaps } from '../shared/skillGap.ts';
import { levelToSelfDeclaredTag, matchCatalogSkillExactOrAlias, normalizeSkillSlug } from '../shared/skillHelpers.ts';
import { buildPersonalizedStudyPlan, computeProgressAnalytics } from '../shared/studyPlanner.ts';
import type {
  AssessmentDraftAnswer,
  AssessmentMode,
  AuthUser,
  Career,
  CareerMatchResult,
  CareerPreferences,
  CoachRevisionSuggestion,
  ConsolidatedSkillOverview,
  FresherAssessmentReport,
  IndividualAssessmentReport,
  IndustryIntelligenceReport,
  JobApplication,
  LearningResource,
  LiveJobListing,
  MockInterviewResponse,
  MockInterviewSession,
  OptionalProfileSection,
  OptionalProfileTemplateKey,
  ProficiencyLevel,
  ProfileCompletionResult,
  ProgressAnalytics,
  ProgressEvent,
  ProjectBlueprint,
  ProjectDifficulty,
  RecommendedSkillSuggestion,
  RoadmapPhase,
  SectionVisibility,
  SelfDeclaredTag,
  SkillAssessmentAttempt,
  SkillCatalogItem,
  SkillGapReport,
  StudentCertification,
  StudentProfile,
  StudentProject,
  StudentResume,
  StudentSkill,
  StudyPlan,
  StudyTask,
  UnifiedAiProposedAction,
} from '../shared/types.ts';

export type AssistantGuidanceMode =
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

export type StartableAssessmentAttempt = SkillAssessmentAttempt & {
  adaptiveContext?: AdaptiveAssessmentContext;
};

export interface RecommendationSnapshot {
  id: string;
  topCareerId: string;
  topScore: number;
  items: Array<{ careerId: string; careerTitle: string; matchScore: number }>;
  createdAt: string;
}

export interface WorkspaceState {
  profile: StudentProfile | null;
  skills: StudentSkill[];
  projects: StudentProject[];
  certifications: StudentCertification[];
  savedCareerIds: string[];
  bookmarkedResourceIds: string[];
  completedResourceIds: string[];
  studyPlans: StudyPlan[];
  progressEvents: ProgressEvent[];
  recommendationsHistory: RecommendationSnapshot[];
  assessmentAttempts: SkillAssessmentAttempt[];
  assessmentReports: IndividualAssessmentReport[];
  fresherAssessments: FresherAssessmentReport[];
  optionalSections: OptionalProfileSection[];
  careerPreferences: CareerPreferences | null;
  confirmedCareer: Career | null;
  projectBlueprints: ProjectBlueprint[];
  jobApplications: JobApplication[];
  resumes: StudentResume[];
  mockInterviews: MockInterviewSession[];
  consolidatedOverview: ConsolidatedSkillOverview;
  matches: CareerMatchResult[];
  profileCompletion: ProfileCompletionResult;
  progressAnalytics: ProgressAnalytics;
  catalog: {
    skills: SkillCatalogItem[];
    careers: Career[];
    resources: LearningResource[];
  };
}

interface AppContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  user: AuthUser | null;
  workspace: WorkspaceState | null;
  publicCatalog: {
    skills: SkillCatalogItem[];
    careers: Career[];
    resources: LearningResource[];
  };
  loadingWorkspace: boolean;
  error: string | null;
  clearError: () => void;
  loginWithEmail: (email: string, password: string) => Promise<AuthUser>;
  registerWithEmail: (payload: {
    fullName: string;
    email: string;
    password: string;
    college?: string;
    department?: string;
  }) => Promise<AuthUser>;
  loginWithGoogle: () => Promise<AuthUser>;
  completeMfaLogin: (resolver: MultiFactorResolver, verificationCode: string) => Promise<AuthUser>;
  requestPasswordReset: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshWorkspace: () => Promise<void>;
  refreshPublicCatalog: () => Promise<void>;
  saveProfile: (payload: Omit<StudentProfile, 'userId' | 'email' | 'updatedAt'>) => Promise<void>;
  upsertSkill: (input: {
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
  }) => Promise<void>;
  deleteSkill: (skillDocId: string) => Promise<void>;
  addProject: (input: {
    title: string;
    description: string;
    techStack: string[];
    role: string;
    url: string;
  }) => Promise<void>;
  deleteProject: (projectId: string) => Promise<void>;
  addCertification: (input: {
    title: string;
    issuer: string;
    issuedDate: string;
    credentialUrl: string;
  }) => Promise<void>;
  deleteCertification: (certId: string) => Promise<void>;
  saveOptionalSection: (input: {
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
  }) => Promise<string>;
  toggleOptionalSectionVisibility: (sectionId: string, visibility: SectionVisibility) => Promise<void>;
  deleteOptionalSection: (sectionId: string) => Promise<void>;
  uploadProfileAttachment: (file: File) => Promise<{
    attachmentId: string;
    filename: string;
    mimeType: string;
    sizeBytes: number;
  }>;
  downloadProfileAttachment: (attachmentId: string, filename: string) => Promise<void>;
  deleteProfileAttachment: (attachmentId: string) => Promise<void>;
  toggleSavedCareer: (careerId: string) => Promise<void>;
  saveMatchSnapshot: () => Promise<void>;
  getSkillGapReport: (careerId: string) => SkillGapReport | null;
  persistSkillGapAssessment: (report: SkillGapReport) => Promise<void>;
  toggleResourceBookmark: (resourceId: string) => Promise<void>;
  toggleResourceCompleted: (resource: LearningResource) => Promise<void>;
  generateStudyPlan: (options: {
    careerId: string;
    dailyStudyHours?: number;
    availableDays?: string[];
    preferredDurationWeeks?: number;
    startDate?: string;
  }) => Promise<string>;
  updateStudyPlanStatus: (planId: string, status: StudyPlan['status']) => Promise<void>;
  deleteStudyPlan: (planId: string) => Promise<void>;
  addStudyTask: (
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
      resourceId: string | null;
    },
  ) => Promise<void>;
  updateStudyTask: (
    task: StudyTask,
    patch: Partial<
      Pick<
        StudyTask,
        'completed' | 'title' | 'priority' | 'targetDate' | 'estimatedHours' | 'weekNumber' | 'phase' | 'sortOrder'
      >
    >,
  ) => Promise<void>;
  deleteStudyTask: (taskId: string) => Promise<void>;
  startTimedAssessment: (input: {
    mode: AssessmentMode;
    skillDocId?: string | null;
    skillId: string;
    skillName: string;
    category: StudentSkill['category'] | string;
    selfDeclaredLevel?: ProficiencyLevel;
    evidenceLevel?: ProficiencyLevel | null;
    mappedCatalogSkillId?: string | null;
  }) => Promise<StartableAssessmentAttempt>;
  saveAssessmentDraft: (attemptId: string, answers: AssessmentDraftAnswer[]) => Promise<void>;
  submitTimedAssessment: (input: {
    attempt: SkillAssessmentAttempt;
    answers: AssessmentDraftAnswer[];
  }) => Promise<{
    individualReport: IndividualAssessmentReport;
    fresherReport: FresherAssessmentReport | null;
  }>;
  discardAssessmentAttempt: (attemptId: string) => Promise<void>;
  adoptFresherSkills: (input: {
    reportId: string;
    acceptedSkills: RecommendedSkillSuggestion[];
    rejectedSkillIds: string[];
  }) => Promise<void>;
  confirmTargetCareer: (careerId: string) => Promise<void>;
  toggleShortlistCareer: (careerId: string) => Promise<void>;
  updatePortfolioSettings: (input: {
    portfolioTagline: string;
    portfolioPublicVisible: boolean;
  }) => Promise<void>;
  fetchIndustryIntelligence: (input: {
    careerId: string;
    locationScope?: string;
    forceRefresh?: boolean;
  }) => Promise<IndustryIntelligenceReport>;
  refreshLiveJobs: (input: {
    query?: string;
    jobTypeFilter?: 'all' | 'internship' | 'full-time' | 'remote';
    targetCareerTitle?: string | null;
  }) => Promise<{
    jobs: LiveJobListing[];
    sourceSummary: string[];
    lastVerifiedAt: string;
    sourceMode: 'live' | 'cached' | 'unavailable';
    filteredExpiredCount: number;
    deduplicatedCount: number;
    notice: string | null;
  }>;
  requestCoachAnalysis: (planId?: string) => Promise<CoachRevisionSuggestion>;
  applyCoachRevision: (planId: string, suggestion: CoachRevisionSuggestion) => Promise<void>;
  createAndSaveBlueprint: (careerId: string, difficultyOverride?: ProjectDifficulty) => Promise<string>;
  updateBlueprint: (blueprint: ProjectBlueprint) => Promise<void>;
  removeBlueprint: (blueprintId: string) => Promise<void>;
  promoteBlueprintToProject: (blueprint: ProjectBlueprint, repoUrl?: string) => Promise<void>;
  trackJobApplication: (
    input: Omit<JobApplication, 'id' | 'userId' | 'createdAt' | 'updatedAt'>,
  ) => Promise<string>;
  updateTrackedJobStatus: (
    app: JobApplication,
    patch: Partial<Pick<JobApplication, 'status' | 'deadline' | 'lastVerifiedAt' | 'notes' | 'appliedAt'>>,
  ) => Promise<void>;
  removeTrackedJob: (appId: string) => Promise<void>;
  saveResume: (
    input: Omit<StudentResume, 'userId' | 'createdAt' | 'updatedAt'>,
  ) => Promise<string>;
  startMockInterview: (input: {
    careerId: string;
    targetJdExcerpt?: string;
    weakSkills?: string[];
  }) => Promise<MockInterviewSession>;
  submitMockInterviewEvaluation: (
    session: MockInterviewSession,
    responses: MockInterviewResponse[],
  ) => Promise<MockInterviewSession>;
  removeMockInterview: (sessionId: string) => Promise<void>;
  askAiAssistant: (input: {
    prompt: string;
    assistantMode: AssistantGuidanceMode;
    careerId?: string;
    industryRadarSummary?: string | null;
  }) => Promise<AssistantResponsePayload>;
  applyAssistantProposedAction: (action: UnifiedAiProposedAction) => Promise<string>;
  deleteEntireAccount: (currentPassword?: string) => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function formatFirebaseAuthError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('auth/invalid-credential') || raw.includes('auth/wrong-password') || raw.includes('auth/user-not-found')) {
    return 'Incorrect email or password. Please verify your credentials or reset your password.';
  }
  if (raw.includes('auth/email-already-in-use')) {
    return 'An account with this email already exists. Please sign in instead.';
  }
  if (raw.includes('auth/weak-password')) {
    return 'Please choose a stronger password with at least 8 characters.';
  }
  if (raw.includes('auth/popup-closed-by-user')) {
    return 'Google Sign-In popup was closed before finishing.';
  }
  if (raw.includes('auth/operation-not-allowed')) {
    return 'Email/Password sign-in is not yet enabled in Firebase Console (Authentication > Sign-in method). You can use Google Sign-In immediately or enable Email/Password in Firebase Console.';
  }
  if (raw.includes('auth/too-many-requests')) {
    return 'Too many attempts. Please wait a moment before trying again.';
  }
  return raw || 'Authentication failed. Please try again.';
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [workspace, setWorkspace] = useState<WorkspaceState | null>(null);
  const [publicCatalog, setPublicCatalog] = useState<{
    skills: SkillCatalogItem[];
    careers: Career[];
    resources: LearningResource[];
  }>({ skills: [], careers: [], resources: [] });
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pendingRegOverridesRef = useRef<{
    email: string;
    fullName?: string;
    college?: string;
    department?: string;
  } | null>(null);

  const clearError = useCallback(() => setError(null), []);

  const refreshPublicCatalog = useCallback(async () => {
    const bundle = await loadPublicCatalog();
    setPublicCatalog({
      skills: bundle.skills,
      careers: bundle.careers,
      resources: bundle.resources,
    });
  }, []);

  const assembleWorkspace = useCallback(
    async (uid: string, catalogOverride?: { skills: SkillCatalogItem[]; careers: Career[]; resources: LearningResource[] }) => {
      setLoadingWorkspace(true);
      try {
        const [raw, catalog] = await Promise.all([
          loadUserWorkspaceData(uid),
          catalogOverride ? Promise.resolve(catalogOverride) : loadPublicCatalog(),
        ]);

        const matches = rankCareersForStudent(
          catalog.careers,
          raw.profile,
          raw.skills,
          catalog.skills,
          raw.projects,
          raw.certifications,
        );
        const profileCompletion = calculateProfileCompletion(
          raw.profile,
          raw.skills,
          raw.projects,
          raw.certifications,
        );
        const progressAnalytics = computeProgressAnalytics(
          raw.studyPlans,
          raw.progressEvents,
          raw.skills,
          raw.completedResourceIds,
        );
        const consolidatedOverview = buildConsolidatedSkillOverview(
          raw.skills,
          raw.assessmentReports,
          raw.projects,
          raw.certifications,
        );

        const confirmedCareer =
          raw.careerPreferences?.selectedCareerId
            ? catalog.careers.find((c) => c.id === raw.careerPreferences?.selectedCareerId) ?? null
            : null;

        setPublicCatalog({
          skills: catalog.skills,
          careers: catalog.careers,
          resources: catalog.resources,
        });
        setWorkspace({
          ...raw,
          confirmedCareer,
          consolidatedOverview,
          matches,
          profileCompletion,
          progressAnalytics,
          catalog: {
            skills: catalog.skills,
            careers: catalog.careers,
            resources: catalog.resources,
          },
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load SkillMirror workspace.');
      } finally {
        setLoadingWorkspace(false);
      }
    },
    [],
  );

  const syncUserToCloudSql = useCallback(
    async (authUser: AuthUser, overrides?: { college?: string; department?: string }) => {
      try {
        await authFetch('/api/users/sync', {
          method: 'POST',
          body: JSON.stringify({
            fullName: authUser.fullName,
            college: overrides?.college,
            department: overrides?.department,
          }),
        });
      } catch {
        // Non-blocking: Firestore remains primary real-time store
      }
    },
    [],
  );

  useEffect(() => {
    let mounted = true;
    void refreshPublicCatalog();

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!mounted) return;
      setFirebaseUser(fbUser);

      if (!fbUser) {
        setUser(null);
        setWorkspace(null);
        setAuthReady(true);
        return;
      }

      try {
        const pending = pendingRegOverridesRef.current;
        const matchedOverrides =
          pending && fbUser.email && pending.email.toLowerCase() === fbUser.email.toLowerCase()
            ? { fullName: pending.fullName, college: pending.college, department: pending.department }
            : undefined;
        const authUser = await ensureUserAccountAndProfile(fbUser, matchedOverrides);
        if (!mounted) return;
        setUser(authUser);
        await assembleWorkspace(fbUser.uid);
        void syncUserToCloudSql(authUser, matchedOverrides);
        if (matchedOverrides) {
          pendingRegOverridesRef.current = null;
        }
      } catch (err) {
        if (mounted) {
          setError(err instanceof Error ? err.message : 'Failed to initialize user session.');
        }
      } finally {
        if (mounted) setAuthReady(true);
      }
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [assembleWorkspace, refreshPublicCatalog, syncUserToCloudSql]);

  const refreshWorkspace = useCallback(async () => {
    if (!firebaseUser) return;
    await assembleWorkspace(firebaseUser.uid);
  }, [assembleWorkspace, firebaseUser]);

  const loginWithEmail = useCallback(
    async (email: string, password: string): Promise<AuthUser> => {
      setError(null);
      try {
        const cred = await loginWithEmailPassword(email, password);
        const authUser = await ensureUserAccountAndProfile(cred.user);
        setUser(authUser);
        await assembleWorkspace(cred.user.uid);
        void syncUserToCloudSql(authUser);
        return authUser;
      } catch (err) {
        if (isMultiFactorAuthRequiredError(err)) {
          throw err;
        }
        const msg = formatFirebaseAuthError(err);
        setError(msg);
        throw new Error(msg);
      }
    },
    [assembleWorkspace, syncUserToCloudSql],
  );

  const registerWithEmail = useCallback(
    async (payload: {
      fullName: string;
      email: string;
      password: string;
      college?: string;
      department?: string;
    }): Promise<AuthUser> => {
      setError(null);
      pendingRegOverridesRef.current = {
        email: payload.email.trim(),
        fullName: payload.fullName,
        college: payload.college,
        department: payload.department,
      };
      try {
        const fbUser = await registerWithEmailPassword(payload.email, payload.password, payload.fullName);
        const authUser = await ensureUserAccountAndProfile(fbUser, {
          fullName: payload.fullName,
          college: payload.college,
          department: payload.department,
        });
        setUser(authUser);
        await assembleWorkspace(fbUser.uid);
        void syncUserToCloudSql(authUser, {
          college: payload.college,
          department: payload.department,
        });
        pendingRegOverridesRef.current = null;
        return authUser;
      } catch (err) {
        pendingRegOverridesRef.current = null;
        const msg = formatFirebaseAuthError(err);
        setError(msg);
        throw new Error(msg);
      }
    },
    [assembleWorkspace, syncUserToCloudSql],
  );

  const loginWithGoogle = useCallback(async (): Promise<AuthUser> => {
    setError(null);
    try {
      const cred = await signInWithGoogle();
      const authUser = await ensureUserAccountAndProfile(cred.user);
      setUser(authUser);
      await assembleWorkspace(cred.user.uid);
      void syncUserToCloudSql(authUser);
      return authUser;
    } catch (err) {
      if (isMultiFactorAuthRequiredError(err)) {
        throw err;
      }
      const msg = formatFirebaseAuthError(err);
      setError(msg);
      throw new Error(msg);
    }
  }, [assembleWorkspace, syncUserToCloudSql]);

  const completeMfaLogin = useCallback(
    async (resolver: MultiFactorResolver, verificationCode: string): Promise<AuthUser> => {
      setError(null);
      try {
        const cred = await completeTotpMfaSignIn(resolver, verificationCode);
        const authUser = await ensureUserAccountAndProfile(cred.user);
        setUser(authUser);
        await assembleWorkspace(cred.user.uid);
        void syncUserToCloudSql(authUser);
        return authUser;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Two-step verification failed.';
        setError(msg);
        throw new Error(msg);
      }
    },
    [assembleWorkspace, syncUserToCloudSql],
  );

  const requestPasswordReset = useCallback(async (email: string) => {
    setError(null);
    try {
      await sendResetPasswordEmail(email);
    } catch (err) {
      const msg = formatFirebaseAuthError(err);
      setError(msg);
      throw new Error(msg);
    }
  }, []);

  const logout = useCallback(async () => {
    await logOutFirebase();
    setUser(null);
    setWorkspace(null);
  }, []);

  const saveProfile = useCallback(
    async (payload: Omit<StudentProfile, 'userId' | 'email' | 'updatedAt'>) => {
      if (!firebaseUser) throw new Error('Authentication required.');
      await saveStudentProfileDoc(firebaseUser.uid, payload, firebaseUser.email ?? '');
      await assembleWorkspace(firebaseUser.uid);
      if (user) {
        void syncUserToCloudSql(
          { ...user, fullName: payload.fullName },
          { college: payload.college, department: payload.department },
        );
      }
    },
    [assembleWorkspace, firebaseUser, syncUserToCloudSql, user],
  );

  const upsertSkill = useCallback(
    async (input: {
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
    }) => {
      if (!firebaseUser) throw new Error('Authentication required.');
      await upsertStudentSkillDoc(firebaseUser.uid, {
        ...input,
        projects: workspace?.projects ?? [],
        certifications: workspace?.certifications ?? [],
      });
      await assembleWorkspace(firebaseUser.uid);
    },
    [assembleWorkspace, firebaseUser, workspace?.certifications, workspace?.projects],
  );

  const deleteSkill = useCallback(
    async (skillDocId: string) => {
      if (!firebaseUser) throw new Error('Authentication required.');
      await deleteStudentSkillDoc(firebaseUser.uid, skillDocId);
      await assembleWorkspace(firebaseUser.uid);
    },
    [assembleWorkspace, firebaseUser],
  );

  const addProject = useCallback(
    async (input: {
      title: string;
      description: string;
      techStack: string[];
      role: string;
      url: string;
    }) => {
      if (!firebaseUser) throw new Error('Authentication required.');
      await addStudentProjectDoc(firebaseUser.uid, input);
      const updated = await loadUserWorkspaceData(firebaseUser.uid);
      await syncAllSkillsEvidenceDocs(
        firebaseUser.uid,
        updated.skills,
        updated.projects,
        updated.certifications,
      );
      await assembleWorkspace(firebaseUser.uid);
    },
    [assembleWorkspace, firebaseUser],
  );

  const deleteProject = useCallback(
    async (projectId: string) => {
      if (!firebaseUser) throw new Error('Authentication required.');
      await deleteStudentProjectDoc(firebaseUser.uid, projectId);
      const updated = await loadUserWorkspaceData(firebaseUser.uid);
      await syncAllSkillsEvidenceDocs(
        firebaseUser.uid,
        updated.skills,
        updated.projects,
        updated.certifications,
      );
      await assembleWorkspace(firebaseUser.uid);
    },
    [assembleWorkspace, firebaseUser],
  );

  const addCertification = useCallback(
    async (input: {
      title: string;
      issuer: string;
      issuedDate: string;
      credentialUrl: string;
    }) => {
      if (!firebaseUser) throw new Error('Authentication required.');
      await addStudentCertificationDoc(firebaseUser.uid, input);
      const updated = await loadUserWorkspaceData(firebaseUser.uid);
      await syncAllSkillsEvidenceDocs(
        firebaseUser.uid,
        updated.skills,
        updated.projects,
        updated.certifications,
      );
      await assembleWorkspace(firebaseUser.uid);
    },
    [assembleWorkspace, firebaseUser],
  );

  const deleteCertification = useCallback(
    async (certId: string) => {
      if (!firebaseUser) throw new Error('Authentication required.');
      await deleteStudentCertificationDoc(firebaseUser.uid, certId);
      const updated = await loadUserWorkspaceData(firebaseUser.uid);
      await syncAllSkillsEvidenceDocs(
        firebaseUser.uid,
        updated.skills,
        updated.projects,
        updated.certifications,
      );
      await assembleWorkspace(firebaseUser.uid);
    },
    [assembleWorkspace, firebaseUser],
  );

  const saveOptionalSection = useCallback(
    async (input: {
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
    }) => {
      if (!firebaseUser) throw new Error('Authentication required.');
      const sectionId = await saveOptionalProfileSectionDoc(firebaseUser.uid, input);
      await assembleWorkspace(firebaseUser.uid);
      return sectionId;
    },
    [assembleWorkspace, firebaseUser],
  );

  const toggleOptionalSectionVisibility = useCallback(
    async (sectionId: string, visibility: SectionVisibility) => {
      if (!firebaseUser) throw new Error('Authentication required.');
      await updateOptionalProfileSectionVisibilityDoc(firebaseUser.uid, sectionId, visibility);
      await assembleWorkspace(firebaseUser.uid);
    },
    [assembleWorkspace, firebaseUser],
  );

  const deleteProfileAttachment = useCallback(
    async (attachmentId: string) => {
      if (!firebaseUser) throw new Error('Authentication required.');
      const resp = await authFetch(`/api/profile/attachments/${encodeURIComponent(attachmentId)}`, {
        method: 'DELETE',
      });
      if (!resp.ok) {
        const json = await resp.json().catch(() => ({}));
        throw new Error(json?.error || 'Unable to delete attachment.');
      }
    },
    [firebaseUser],
  );

  const deleteOptionalSection = useCallback(
    async (sectionId: string) => {
      if (!firebaseUser) throw new Error('Authentication required.');
      const existing = workspace?.optionalSections.find((s) => s.id === sectionId);
      if (existing) {
        for (const entry of existing.entries) {
          if (entry.attachmentId) {
            await deleteProfileAttachment(entry.attachmentId).catch(() => {});
          }
        }
      }
      await deleteOptionalProfileSectionDoc(firebaseUser.uid, sectionId);
      await assembleWorkspace(firebaseUser.uid);
    },
    [assembleWorkspace, deleteProfileAttachment, firebaseUser, workspace?.optionalSections],
  );

  const uploadProfileAttachment = useCallback(
    async (file: File) => {
      if (!firebaseUser) throw new Error('Authentication required.');
      const check = validateAttachmentUploadInput({
        filename: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
      });
      if (!check.valid) {
        throw new Error(check.error || 'Unsupported file selected.');
      }
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      let binary = '';
      const chunkSize = 0x8000;
      for (let i = 0; i < bytes.length; i += chunkSize) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
      }
      const dataBase64 = btoa(binary);

      const resp = await authFetch('/api/profile/attachments', {
        method: 'POST',
        body: JSON.stringify({
          filename: file.name,
          mimeType: check.normalizedMime,
          dataBase64,
        }),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(json?.error || 'Unable to upload attachment.');
      }
      return {
        attachmentId: String(json.attachmentId),
        filename: String(json.filename),
        mimeType: String(json.mimeType),
        sizeBytes: Number(json.sizeBytes),
      };
    },
    [firebaseUser],
  );

  const downloadProfileAttachment = useCallback(
    async (attachmentId: string, filename: string) => {
      if (!firebaseUser) throw new Error('Authentication required.');
      const resp = await authFetch(`/api/profile/attachments/${encodeURIComponent(attachmentId)}`);
      if (!resp.ok) {
        const json = await resp.json().catch(() => ({}));
        throw new Error(json?.error || 'Unable to download attachment.');
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename || 'attachment';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    [firebaseUser],
  );

  const toggleSavedCareer = useCallback(
    async (careerId: string) => {
      if (!firebaseUser || !workspace) throw new Error('Authentication required.');
      const currentlySaved = workspace.savedCareerIds.includes(careerId);
      await toggleSavedCareerDoc(firebaseUser.uid, careerId, currentlySaved);
      await assembleWorkspace(firebaseUser.uid);
    },
    [assembleWorkspace, firebaseUser, workspace],
  );

  const saveMatchSnapshot = useCallback(async () => {
    if (!firebaseUser || !workspace) throw new Error('Authentication required.');
    const top = workspace.matches[0];
    if (!top) return;
    const randSuffix =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().slice(0, 12)
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const id = `rec-${randSuffix}`;
    const items = workspace.matches.slice(0, 5).map((m) => ({
      careerId: m.careerId,
      careerTitle: m.careerTitle,
      matchScore: m.matchScore,
    }));
    await saveRecommendationSnapshotDoc(firebaseUser.uid, {
      id,
      topCareerId: top.careerId,
      topScore: top.matchScore,
      items,
    });
    void authFetch('/api/matches/snapshot', {
      method: 'POST',
      body: JSON.stringify({
        id,
        topCareerId: top.careerId,
        topScore: top.matchScore,
        items,
      }),
    }).catch(() => {});
    await assembleWorkspace(firebaseUser.uid);
  }, [assembleWorkspace, firebaseUser, workspace]);

  const getSkillGapReport = useCallback(
    (careerId: string): SkillGapReport | null => {
      const catalog = workspace?.catalog ?? publicCatalog;
      const career = catalog.careers.find((c) => c.id === careerId || c.slug === careerId);
      if (!career) return null;
      return analyzeSkillGaps(
        career,
        workspace?.skills ?? [],
        catalog.skills,
        catalog.resources,
        workspace?.profile ?? null,
        workspace?.projects ?? [],
        workspace?.certifications ?? [],
      );
    },
    [publicCatalog, workspace],
  );

  const persistSkillGapAssessment = useCallback(
    async (report: SkillGapReport) => {
      if (!firebaseUser) throw new Error('Authentication required.');
      await saveSkillGapAssessmentDoc(firebaseUser.uid, {
        careerId: report.careerId,
        careerTitle: report.careerTitle,
        overallMatchScore: report.overallMatchScore,
        assessedRequiredCount: report.assessedRequiredCount,
        totalRequiredCount: report.totalRequiredCount,
        topGapSkillIds: report.recommendedSequence.slice(0, 8).map((g) => g.skillId),
      });
    },
    [firebaseUser],
  );

  const toggleResourceBookmark = useCallback(
    async (resourceId: string) => {
      if (!firebaseUser) throw new Error('Authentication required.');
      await toggleResourceBookmarkDoc(firebaseUser.uid, resourceId);
      await assembleWorkspace(firebaseUser.uid);
    },
    [assembleWorkspace, firebaseUser],
  );

  const toggleResourceCompleted = useCallback(
    async (resource: LearningResource) => {
      if (!firebaseUser) throw new Error('Authentication required.');
      await toggleResourceCompletedDoc(firebaseUser.uid, resource);
      await assembleWorkspace(firebaseUser.uid);
    },
    [assembleWorkspace, firebaseUser],
  );

  const generateStudyPlan = useCallback(
    async (options: {
      careerId: string;
      dailyStudyHours?: number;
      availableDays?: string[];
      preferredDurationWeeks?: number;
      startDate?: string;
    }) => {
      if (!firebaseUser || !workspace) throw new Error('Authentication required.');
      const career = workspace.catalog.careers.find((c) => c.id === options.careerId);
      if (!career) throw new Error('Target career not found.');
      const gapReport = analyzeSkillGaps(
        career,
        workspace.skills,
        workspace.catalog.skills,
        workspace.catalog.resources,
        workspace.profile,
        workspace.projects,
        workspace.certifications,
      );
      const draft = buildPersonalizedStudyPlan(gapReport, workspace.profile, options);
      const planId = await createGeneratedStudyPlanDoc(firebaseUser.uid, draft);
      await assembleWorkspace(firebaseUser.uid);
      return planId;
    },
    [assembleWorkspace, firebaseUser, workspace],
  );

  const updateStudyPlanStatus = useCallback(
    async (planId: string, status: StudyPlan['status']) => {
      if (!firebaseUser) throw new Error('Authentication required.');
      await updateStudyPlanStatusDoc(firebaseUser.uid, planId, status);
      await assembleWorkspace(firebaseUser.uid);
    },
    [assembleWorkspace, firebaseUser],
  );

  const deleteStudyPlan = useCallback(
    async (planId: string) => {
      if (!firebaseUser || !workspace) throw new Error('Authentication required.');
      const plan = workspace.studyPlans.find((p) => p.id === planId);
      const taskIds = plan ? plan.tasks.map((t) => t.id) : [];
      await deleteStudyPlanDoc(firebaseUser.uid, planId, taskIds);
      await assembleWorkspace(firebaseUser.uid);
    },
    [assembleWorkspace, firebaseUser, workspace],
  );

  const addStudyTask = useCallback(
    async (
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
        resourceId: string | null;
      },
    ) => {
      if (!firebaseUser || !workspace) throw new Error('Authentication required.');
      const plan = workspace.studyPlans.find((p) => p.id === planId);
      const maxSort = plan ? plan.tasks.reduce((m, t) => Math.max(m, t.sortOrder), 0) : 0;
      const resource = input.resourceId
        ? workspace.catalog.resources.find((r) => r.id === input.resourceId) ?? null
        : null;
      await addStudyTaskDoc(firebaseUser.uid, planId, {
        title: input.title,
        skillId: input.skillId,
        skillName: input.skillName,
        phase: input.phase,
        weekNumber: input.weekNumber,
        dayLabel: input.dayLabel,
        estimatedHours: input.estimatedHours,
        priority: input.priority,
        targetDate: input.targetDate,
        resource,
        sortOrder: maxSort + 1,
      });
      await assembleWorkspace(firebaseUser.uid);
    },
    [assembleWorkspace, firebaseUser, workspace],
  );

  const updateStudyTask = useCallback(
    async (
      task: StudyTask,
      patch: Partial<
        Pick<
          StudyTask,
          'completed' | 'title' | 'priority' | 'targetDate' | 'estimatedHours' | 'weekNumber' | 'phase' | 'sortOrder'
        >
      >,
    ) => {
      if (!firebaseUser) throw new Error('Authentication required.');
      await updateStudyTaskDoc(firebaseUser.uid, task, patch);
      await assembleWorkspace(firebaseUser.uid);
    },
    [assembleWorkspace, firebaseUser],
  );

  const deleteStudyTask = useCallback(
    async (taskId: string) => {
      if (!firebaseUser) throw new Error('Authentication required.');
      await deleteStudyTaskDoc(firebaseUser.uid, taskId);
      await assembleWorkspace(firebaseUser.uid);
    },
    [assembleWorkspace, firebaseUser],
  );

  const startTimedAssessment = useCallback(
    async (input: {
      mode: AssessmentMode;
      skillDocId?: string | null;
      skillId: string;
      skillName: string;
      category: StudentSkill['category'] | string;
      selfDeclaredLevel?: ProficiencyLevel;
      evidenceLevel?: ProficiencyLevel | null;
      mappedCatalogSkillId?: string | null;
    }): Promise<StartableAssessmentAttempt> => {
      if (!firebaseUser || !workspace) throw new Error('Authentication required.');
      const existingSkill =
        input.skillDocId
          ? workspace.skills.find((s) => s.id === input.skillDocId) ?? null
          : workspace.skills.find((s) => s.skillId === input.skillId) ?? null;

      const priorAttempts = workspace.assessmentReports.filter(
        (r) => r.mode === input.mode && (input.mode === 'fresher' || r.skillId === input.skillId),
      ).length;

      const previousReportsPayload = workspace.assessmentReports.slice(0, 20).map((r) => ({
        id: r.id,
        mode: r.mode,
        skillId: r.skillId,
        skillName: r.skillName,
        attemptNumber: r.attemptNumber,
        completedAt: r.completedAt,
        percentage: r.percentage,
        topicBreakdown: r.topicBreakdown.slice(0, 12),
      }));

      const resp = await authFetch('/api/assessments/start', {
        method: 'POST',
        body: JSON.stringify({
          mode: input.mode,
          skillDocId: existingSkill?.id ?? input.skillDocId ?? null,
          skillId: input.skillId,
          skillName: input.skillName,
          category: String(input.category || 'Domain & Other'),
          attemptNumber: priorAttempts + 1,
          selfDeclaredLevel:
            input.selfDeclaredLevel ??
            existingSkill?.selfDeclaredLevel ??
            (existingSkill?.assessed ? existingSkill.proficiency : 0),
          evidenceLevel: input.evidenceLevel ?? existingSkill?.evidenceLevel ?? null,
          mappedCatalogSkillId:
            input.mappedCatalogSkillId ?? existingSkill?.mappedCatalogSkillId ?? null,
          profile: workspace.profile,
          previousReports: previousReportsPayload,
          confirmedCareerTitle: workspace.confirmedCareer?.title ?? null,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        throw new Error(json?.error || 'Unable to initialize timed assessment.');
      }

      await saveStartedAssessmentAttemptDoc(firebaseUser.uid, {
        attemptId: json.attemptId,
        mode: json.mode,
        skillDocId: json.skillDocId ?? null,
        skillId: json.skillId,
        skillName: json.skillName,
        category: json.category,
        attemptNumber: json.attemptNumber,
        durationSeconds: json.durationSeconds,
        startedAt: json.startedAt,
        expiresAt: json.expiresAt,
        questions: json.questions,
        serverToken: json.serverToken,
      });

      await assembleWorkspace(firebaseUser.uid);

      return {
        id: json.attemptId,
        userId: firebaseUser.uid,
        mode: json.mode,
        skillDocId: json.skillDocId ?? null,
        skillId: json.skillId,
        skillName: json.skillName,
        category: json.category,
        status: 'in_progress',
        durationSeconds: json.durationSeconds,
        startedAt: json.startedAt,
        expiresAt: json.expiresAt,
        submittedAt: null,
        questions: json.questions,
        answers: [],
        attemptNumber: json.attemptNumber,
        serverToken: json.serverToken,
        reportId: null,
        updatedAt: new Date().toISOString(),
        adaptiveContext: json.adaptiveContext ?? undefined,
      };
    },
    [assembleWorkspace, firebaseUser, workspace],
  );

  const saveAssessmentDraft = useCallback(
    async (attemptId: string, answers: AssessmentDraftAnswer[]) => {
      if (!firebaseUser) return;
      await updateAssessmentDraftAnswersDoc(firebaseUser.uid, attemptId, answers);
    },
    [firebaseUser],
  );

  const submitTimedAssessment = useCallback(
    async (input: {
      attempt: SkillAssessmentAttempt;
      answers: AssessmentDraftAnswer[];
    }): Promise<{
      individualReport: IndividualAssessmentReport;
      fresherReport: FresherAssessmentReport | null;
    }> => {
      if (!firebaseUser || !workspace) throw new Error('Authentication required.');
      const catalog = workspace.catalog ?? publicCatalog;
      const resp = await authFetch('/api/assessments/submit', {
        method: 'POST',
        body: JSON.stringify({
          serverToken: input.attempt.serverToken,
          answers: input.answers,
          profile: workspace.profile,
          careers: catalog.careers.slice(0, 40),
          skillsCatalog: catalog.skills.slice(0, 80),
          resources: catalog.resources.slice(0, 100),
        }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        throw new Error(json?.error || 'Unable to submit assessment.');
      }

      const targetSkillDoc =
        (input.attempt.skillDocId
          ? workspace.skills.find((s) => s.id === input.attempt.skillDocId)
          : null) ??
        workspace.skills.find((s) => s.skillId === input.attempt.skillId) ??
        null;

      const matchedCat = matchCatalogSkillExactOrAlias(
        input.attempt.skillName,
        catalog.skills,
      );

      await finalizeSubmittedAssessmentDocs({
        uid: firebaseUser.uid,
        attemptId: input.attempt.id,
        attemptStatus: json.attemptStatus,
        submittedAt: json.submittedAt,
        answers: input.answers,
        individualReport: json.individualReport,
        fresherReport: json.fresherReport ?? null,
        targetSkillDoc,
        fallbackSkillInput:
          input.attempt.mode === 'skill'
            ? {
                skillId: input.attempt.skillId,
                skillName: input.attempt.skillName,
                category: (input.attempt.category as StudentSkill['category']) || 'Domain & Other',
                isCustom: !matchedCat,
                mappedCatalogSkillId: matchedCat?.id ?? null,
                projects: workspace.projects,
                certifications: workspace.certifications,
              }
            : undefined,
      });

      await assembleWorkspace(firebaseUser.uid);
      return {
        individualReport: json.individualReport,
        fresherReport: json.fresherReport ?? null,
      };
    },
    [assembleWorkspace, firebaseUser, publicCatalog, workspace],
  );

  const discardAssessmentAttempt = useCallback(
    async (attemptId: string) => {
      if (!firebaseUser) throw new Error('Authentication required.');
      await discardAssessmentAttemptDoc(firebaseUser.uid, attemptId);
      await assembleWorkspace(firebaseUser.uid);
    },
    [assembleWorkspace, firebaseUser],
  );

  const adoptFresherSkills = useCallback(
    async (input: {
      reportId: string;
      acceptedSkills: RecommendedSkillSuggestion[];
      rejectedSkillIds: string[];
    }) => {
      if (!firebaseUser || !workspace) throw new Error('Authentication required.');
      const adoptedIds: string[] = [];
      for (const sk of input.acceptedSkills) {
        const slugId = normalizeSkillSlug(sk.skillId || sk.skillName);
        await upsertStudentSkillDoc(firebaseUser.uid, {
          skillDocId: slugId,
          skillId: slugId,
          skillName: sk.skillName,
          category: sk.category,
          proficiency: sk.suggestedLevel,
          assessed: sk.suggestedLevel > 0,
          notes: 'Adopted from Fresher Discovery Assessment',
          selfDeclaredTag: levelToSelfDeclaredTag(sk.suggestedLevel),
          selfDeclaredLevel: sk.suggestedLevel,
          isCustom: sk.isCustom,
          mappedCatalogSkillId: sk.mappedCatalogSkillId,
          projects: workspace.projects,
          certifications: workspace.certifications,
        });
        adoptedIds.push(slugId);
      }
      await updateFresherAdoptionDoc(
        firebaseUser.uid,
        input.reportId,
        adoptedIds,
        input.rejectedSkillIds,
      );
      await assembleWorkspace(firebaseUser.uid);
    },
    [assembleWorkspace, firebaseUser, workspace],
  );

  const confirmTargetCareer = useCallback(
    async (careerId: string) => {
      if (!firebaseUser || !workspace) throw new Error('Authentication required.');
      const career = workspace.catalog.careers.find((c) => c.id === careerId || c.slug === careerId);
      if (!career) throw new Error('Selected career was not found in the catalog.');
      const nowIso = new Date().toISOString();
      const prev = workspace.careerPreferences;
      const history = [
        { careerId: career.id, careerTitle: career.title, confirmedAt: nowIso },
        ...(prev?.careerChangeHistory ?? []).filter((h) => h.careerId !== career.id || h.confirmedAt !== nowIso),
      ].slice(0, 20);

      await saveCareerPreferencesDoc(
        firebaseUser.uid,
        {
          selectedCareerId: career.id,
          selectedCareerTitle: career.title,
          confirmedAt: nowIso,
          shortlistedCareerIds: prev?.shortlistedCareerIds ?? [],
          careerChangeHistory: history,
          portfolioTagline: prev?.portfolioTagline ?? '',
          portfolioPublicVisible: prev?.portfolioPublicVisible ?? false,
        },
        true,
      );
      await assembleWorkspace(firebaseUser.uid);
    },
    [assembleWorkspace, firebaseUser, workspace],
  );

  const toggleShortlistCareer = useCallback(
    async (careerId: string) => {
      if (!firebaseUser || !workspace) throw new Error('Authentication required.');
      const prev = workspace.careerPreferences;
      const current = prev?.shortlistedCareerIds ?? [];
      const exists = current.includes(careerId);
      const next = exists ? current.filter((id) => id !== careerId) : [...current, careerId].slice(0, 6);
      await saveCareerPreferencesDoc(firebaseUser.uid, {
        selectedCareerId: prev?.selectedCareerId ?? '',
        selectedCareerTitle: prev?.selectedCareerTitle ?? '',
        confirmedAt: prev?.confirmedAt ?? '',
        shortlistedCareerIds: next,
        careerChangeHistory: prev?.careerChangeHistory ?? [],
        portfolioTagline: prev?.portfolioTagline ?? '',
        portfolioPublicVisible: prev?.portfolioPublicVisible ?? false,
      });
      await assembleWorkspace(firebaseUser.uid);
    },
    [assembleWorkspace, firebaseUser, workspace],
  );

  const updatePortfolioSettings = useCallback(
    async (input: { portfolioTagline: string; portfolioPublicVisible: boolean }) => {
      if (!firebaseUser || !workspace) throw new Error('Authentication required.');
      const prev = workspace.careerPreferences;
      await saveCareerPreferencesDoc(firebaseUser.uid, {
        selectedCareerId: prev?.selectedCareerId ?? '',
        selectedCareerTitle: prev?.selectedCareerTitle ?? '',
        confirmedAt: prev?.confirmedAt ?? '',
        shortlistedCareerIds: prev?.shortlistedCareerIds ?? [],
        careerChangeHistory: prev?.careerChangeHistory ?? [],
        portfolioTagline: input.portfolioTagline,
        portfolioPublicVisible: input.portfolioPublicVisible,
      });
      await assembleWorkspace(firebaseUser.uid);
    },
    [assembleWorkspace, firebaseUser, workspace],
  );

  const fetchIndustryIntelligence = useCallback(
    async (input: {
      careerId: string;
      locationScope?: string;
      forceRefresh?: boolean;
    }): Promise<IndustryIntelligenceReport> => {
      if (!firebaseUser || !workspace) throw new Error('Authentication required.');
      const career = workspace.catalog.careers.find((c) => c.id === input.careerId || c.slug === input.careerId);
      if (!career) throw new Error('Target career not found.');
      const resp = await authFetch('/api/industry/intelligence', {
        method: 'POST',
        body: JSON.stringify({
          careerId: career.id,
          careerTitle: career.title,
          careerCategory: career.category,
          technologies: career.technologies.slice(0, 20),
          locationScope: input.locationScope || 'Global / India Tech Hiring',
          forceRefresh: Boolean(input.forceRefresh),
        }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        throw new Error(json?.error || 'Unable to fetch industry intelligence.');
      }
      return json as IndustryIntelligenceReport;
    },
    [firebaseUser, workspace],
  );

  const refreshLiveJobs = useCallback(
    async (input: {
      query?: string;
      jobTypeFilter?: 'all' | 'internship' | 'full-time' | 'remote';
      targetCareerTitle?: string | null;
    }) => {
      if (!firebaseUser || !workspace) throw new Error('Authentication required.');
      const resp = await authFetch('/api/jobs/live', {
        method: 'POST',
        body: JSON.stringify({
          query: input.query ?? '',
          jobTypeFilter: input.jobTypeFilter ?? 'all',
          skills: workspace.skills.slice(0, 50),
          skillsCatalog: workspace.catalog.skills.slice(0, 80),
          targetCareerTitle: input.targetCareerTitle ?? workspace.confirmedCareer?.title ?? null,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        throw new Error(json?.error || 'Unable to fetch live jobs.');
      }
      return {
        jobs: Array.isArray(json?.listings) ? (json.listings as LiveJobListing[]) : [],
        sourceSummary: Array.isArray(json?.feedSourcesUsed)
          ? (json.feedSourcesUsed as string[])
          : [],
        lastVerifiedAt: typeof json?.fetchedAt === 'string' ? json.fetchedAt : new Date().toISOString(),
        sourceMode:
          json?.sourceMode === 'live' || json?.sourceMode === 'cached' ? json.sourceMode : 'unavailable',
        filteredExpiredCount: Number(json?.filteredExpiredCount ?? 0),
        deduplicatedCount: Number(json?.deduplicatedCount ?? 0),
        notice: typeof json?.notice === 'string' ? json.notice : null,
      };
    },
    [firebaseUser, workspace],
  );

  const requestCoachAnalysis = useCallback(
    async (planId?: string): Promise<CoachRevisionSuggestion> => {
      if (!firebaseUser || !workspace) throw new Error('Authentication required.');
      const targetPlan =
        (planId ? workspace.studyPlans.find((p) => p.id === planId) : null) ??
        workspace.studyPlans.find((p) => p.status === 'active') ??
        workspace.studyPlans[0] ??
        null;

      const resp = await authFetch('/api/coach/analyze', {
        method: 'POST',
        body: JSON.stringify({
          activePlan: targetPlan,
          reports: workspace.assessmentReports.slice(0, 20).map((r) => ({
            id: r.id,
            mode: r.mode,
            skillId: r.skillId,
            skillName: r.skillName,
            attemptNumber: r.attemptNumber,
            completedAt: r.completedAt,
            percentage: r.percentage,
            topicBreakdown: r.topicBreakdown.slice(0, 12),
          })),
          profile: workspace.profile,
          todayIso: new Date().toISOString().slice(0, 10),
        }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        throw new Error(json?.error || 'Unable to analyze study roadmap.');
      }
      return json as CoachRevisionSuggestion;
    },
    [firebaseUser, workspace],
  );

  const applyCoachRevision = useCallback(
    async (planId: string, suggestion: CoachRevisionSuggestion) => {
      if (!firebaseUser || !workspace) throw new Error('Authentication required.');
      const plan = workspace.studyPlans.find((p) => p.id === planId);
      if (!plan) throw new Error('Study plan not found.');
      let nextSort = plan.tasks.reduce((m, t) => Math.max(m, t.sortOrder), 0) + 1;

      for (const ch of suggestion.proposedChanges.slice(0, 6)) {
        if (ch.action === 'reschedule' && ch.taskId) {
          const existingTask = plan.tasks.find((t) => t.id === ch.taskId);
          if (existingTask && !existingTask.completed) {
            await updateStudyTaskDoc(firebaseUser.uid, existingTask, {
              weekNumber: ch.weekNumber,
              priority: ch.priority,
            });
          }
        } else if (ch.action === 'add') {
          const futureDate = new Date();
          futureDate.setDate(futureDate.getDate() + Math.max(1, ch.weekNumber) * 7);
          await addStudyTaskDoc(firebaseUser.uid, plan.id, {
            title: ch.title,
            skillId: ch.skillId || 'general',
            skillName: ch.skillName || 'Core Skill',
            phase: ch.phase ?? 'Core Technical Skills',
            weekNumber: ch.weekNumber,
            dayLabel: ch.dayLabel || 'Wed',
            estimatedHours: ch.estimatedHours || 2,
            priority: ch.priority || 'High',
            targetDate: futureDate.toISOString().slice(0, 10),
            resource: null,
            sortOrder: nextSort++,
          });
        }
      }

      await logUserProgressEventDoc(firebaseUser.uid, {
        eventType: 'coach_applied',
        title: `Applied Learning Coach revision to ${plan.title}`,
        hoursLogged: 0,
      });

      await assembleWorkspace(firebaseUser.uid);
    },
    [assembleWorkspace, firebaseUser, workspace],
  );

  const createAndSaveBlueprint = useCallback(
    async (careerId: string, difficultyOverride?: ProjectDifficulty): Promise<string> => {
      if (!firebaseUser || !workspace) throw new Error('Authentication required.');
      const career = workspace.catalog.careers.find((c) => c.id === careerId || c.slug === careerId);
      if (!career) throw new Error('Target career not found.');
      const gapReport = analyzeSkillGaps(
        career,
        workspace.skills,
        workspace.catalog.skills,
        workspace.catalog.resources,
        workspace.profile,
        workspace.projects,
        workspace.certifications,
      );
      const rand =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID().slice(0, 10)
          : `${Date.now().toString(36)}`;
      const draft = generateCareerProjectBlueprint({
        blueprintId: `bp-${rand}`,
        userId: firebaseUser.uid,
        career,
        profile: workspace.profile,
        studentSkills: workspace.skills,
        gapReport,
        difficultyOverride,
      });
      const id = await createProjectBlueprintDoc(firebaseUser.uid, draft);
      await assembleWorkspace(firebaseUser.uid);
      return id;
    },
    [assembleWorkspace, firebaseUser, workspace],
  );

  const updateBlueprint = useCallback(
    async (blueprint: ProjectBlueprint) => {
      if (!firebaseUser) throw new Error('Authentication required.');
      await updateProjectBlueprintDoc(firebaseUser.uid, blueprint);
      await assembleWorkspace(firebaseUser.uid);
    },
    [assembleWorkspace, firebaseUser],
  );

  const removeBlueprint = useCallback(
    async (blueprintId: string) => {
      if (!firebaseUser) throw new Error('Authentication required.');
      await deleteProjectBlueprintDoc(firebaseUser.uid, blueprintId);
      await assembleWorkspace(firebaseUser.uid);
    },
    [assembleWorkspace, firebaseUser],
  );

  const promoteBlueprintToProject = useCallback(
    async (blueprint: ProjectBlueprint, repoUrl = '') => {
      if (!firebaseUser || !workspace) throw new Error('Authentication required.');
      await addStudentProjectDoc(firebaseUser.uid, {
        title: blueprint.title,
        description: `${blueprint.problemStatement} Milestones completed: ${blueprint.milestones.filter((m) => m.completed).length}/${blueprint.milestones.length}.`.slice(0, 600),
        techStack: blueprint.recommendedStack.slice(0, 12),
        role: `Builder (${blueprint.difficulty})`,
        url: repoUrl,
      });
      const updatedBeforeLink = await loadUserWorkspaceData(firebaseUser.uid);
      const newestProject = updatedBeforeLink.projects[0];
      await updateProjectBlueprintDoc(firebaseUser.uid, {
        ...blueprint,
        status: 'completed',
        linkedProjectId: newestProject?.id ?? blueprint.linkedProjectId ?? null,
      });
      await logUserProgressEventDoc(firebaseUser.uid, {
        eventType: 'blueprint_completed',
        title: `Completed project blueprint: ${blueprint.title}`,
        hoursLogged: 2,
      });
      await syncAllSkillsEvidenceDocs(
        firebaseUser.uid,
        updatedBeforeLink.skills,
        updatedBeforeLink.projects,
        updatedBeforeLink.certifications,
      );
      await assembleWorkspace(firebaseUser.uid);
    },
    [assembleWorkspace, firebaseUser, workspace],
  );

  const trackJobApplication = useCallback(
    async (input: Omit<JobApplication, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => {
      if (!firebaseUser) throw new Error('Authentication required.');
      const id = await createJobApplicationDoc(firebaseUser.uid, input);
      await assembleWorkspace(firebaseUser.uid);
      return id;
    },
    [assembleWorkspace, firebaseUser],
  );

  const updateTrackedJobStatus = useCallback(
    async (
      app: JobApplication,
      patch: Partial<Pick<JobApplication, 'status' | 'deadline' | 'lastVerifiedAt' | 'notes' | 'appliedAt'>>,
    ) => {
      if (!firebaseUser) throw new Error('Authentication required.');
      await updateJobApplicationDoc(firebaseUser.uid, app.id, patch, app);
      await assembleWorkspace(firebaseUser.uid);
    },
    [assembleWorkspace, firebaseUser],
  );

  const removeTrackedJob = useCallback(
    async (appId: string) => {
      if (!firebaseUser) throw new Error('Authentication required.');
      await deleteJobApplicationDoc(firebaseUser.uid, appId);
      await assembleWorkspace(firebaseUser.uid);
    },
    [assembleWorkspace, firebaseUser],
  );

  const saveResume = useCallback(
    async (input: Omit<StudentResume, 'userId' | 'createdAt' | 'updatedAt'>) => {
      if (!firebaseUser) throw new Error('Authentication required.');
      const id = await saveStudentResumeDoc(firebaseUser.uid, input);
      await assembleWorkspace(firebaseUser.uid);
      return id;
    },
    [assembleWorkspace, firebaseUser],
  );

  const startMockInterview = useCallback(
    async (input: {
      careerId: string;
      targetJdExcerpt?: string;
      weakSkills?: string[];
    }): Promise<MockInterviewSession> => {
      if (!firebaseUser || !workspace) throw new Error('Authentication required.');
      const career =
        workspace.catalog.careers.find((c) => c.id === input.careerId || c.slug === input.careerId) ??
        workspace.confirmedCareer ??
        workspace.catalog.careers[0];
      if (!career) throw new Error('Career role is required to start mock interview.');

      const gap = analyzeSkillGaps(
        career,
        workspace.skills,
        workspace.catalog.skills,
        workspace.catalog.resources,
        workspace.profile,
        workspace.projects,
        workspace.certifications,
      );
      const focusSkills = career.requiredSkills
        .map((r) => workspace.catalog.skills.find((s) => s.id === r.skillId)?.name ?? r.skillId)
        .slice(0, 6);
      const weakSkills =
        input.weakSkills && input.weakSkills.length > 0
          ? input.weakSkills
          : gap.recommendedSequence.slice(0, 4).map((g) => g.skillName);

      const resp = await authFetch('/api/interviews/start', {
        method: 'POST',
        body: JSON.stringify({
          careerId: career.id,
          careerTitle: career.title,
          focusSkills,
          weakSkills,
          targetJdExcerpt: (input.targetJdExcerpt ?? '').slice(0, 1200),
          projects: workspace.projects.slice(0, 5),
          profile: workspace.profile,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        throw new Error(json?.error || 'Unable to start adaptive mock interview.');
      }

      const id = await createMockInterviewSessionDoc(firebaseUser.uid, {
        careerId: career.id,
        careerTitle: career.title,
        focusSkills,
        targetJdExcerpt: input.targetJdExcerpt ?? '',
        questions: json.questions,
        generationSource: json.generationSource ?? 'deterministic',
      });
      await assembleWorkspace(firebaseUser.uid);

      return {
        id,
        userId: firebaseUser.uid,
        careerId: career.id,
        careerTitle: career.title,
        focusSkills,
        targetJdExcerpt: input.targetJdExcerpt ?? '',
        status: 'in_progress',
        questions: json.questions,
        responses: [],
        overallScore: null,
        rubricBreakdown: [],
        strengths: [],
        improvements: [],
        drillPlan: [],
        generationSource: json.generationSource ?? 'deterministic',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
    },
    [assembleWorkspace, firebaseUser, workspace],
  );

  const submitMockInterviewEvaluation = useCallback(
    async (
      session: MockInterviewSession,
      responses: MockInterviewResponse[],
    ): Promise<MockInterviewSession> => {
      if (!firebaseUser) throw new Error('Authentication required.');
      const resp = await authFetch('/api/interviews/evaluate', {
        method: 'POST',
        body: JSON.stringify({
          careerTitle: session.careerTitle,
          questions: session.questions,
          responses,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        throw new Error(json?.error || 'Unable to evaluate mock interview.');
      }
      await finalizeMockInterviewSessionDoc(firebaseUser.uid, session.id, session.careerTitle, {
        responses,
        overallScore: json.overallScore,
        rubricBreakdown: json.rubricBreakdown,
        strengths: json.strengths,
        improvements: json.improvements,
        drillPlan: json.drillPlan,
      });
      await assembleWorkspace(firebaseUser.uid);
      return {
        ...session,
        status: 'completed',
        responses,
        overallScore: json.overallScore,
        rubricBreakdown: json.rubricBreakdown,
        strengths: json.strengths,
        improvements: json.improvements,
        drillPlan: json.drillPlan,
        updatedAt: new Date().toISOString(),
      };
    },
    [assembleWorkspace, firebaseUser],
  );

  const removeMockInterview = useCallback(
    async (sessionId: string) => {
      if (!firebaseUser) throw new Error('Authentication required.');
      await deleteMockInterviewSessionDoc(firebaseUser.uid, sessionId);
      await assembleWorkspace(firebaseUser.uid);
    },
    [assembleWorkspace, firebaseUser],
  );

  const askAiAssistant = useCallback(
    async (input: {
      prompt: string;
      assistantMode: AssistantGuidanceMode;
      careerId?: string;
      industryRadarSummary?: string | null;
    }): Promise<AssistantResponsePayload> => {
      if (!firebaseUser || !workspace) throw new Error('Authentication required.');
      const activePlan =
        workspace.studyPlans.find((p) => p.status === 'active') ?? workspace.studyPlans[0] ?? null;
      const targetCareerId = input.careerId || workspace.confirmedCareer?.id || workspace.matches[0]?.careerId;
      const recentReportsSummary =
        workspace.assessmentReports.length > 0
          ? workspace.assessmentReports
              .slice(0, 3)
              .map((r) => `${r.skillName}: ${r.percentage}% (L${r.assessedLevel})`)
              .join('; ')
          : null;
      const jobApplicationsSummary =
        workspace.jobApplications.length > 0
          ? `${workspace.jobApplications.length} tracked application(s), including ${workspace.jobApplications.filter((j) => j.status === 'Applied' || j.status === 'Interview').length} active.`
          : null;
      const completedInterviews = workspace.mockInterviews.filter((m) => m.status === 'completed');
      const mockInterviewSummary =
        completedInterviews.length > 0
          ? `${completedInterviews.length} completed mock interview(s); latest score ${completedInterviews[0].overallScore ?? 0}% for ${completedInterviews[0].careerTitle}.`
          : null;

      const resp = await authFetch('/api/ai/assist', {
        method: 'POST',
        body: JSON.stringify({
          prompt: input.prompt,
          assistantMode: input.assistantMode,
          careerId: targetCareerId,
          context: {
            profile: workspace.profile,
            skills: workspace.skills.slice(0, 50),
            projects: workspace.projects.slice(0, 20),
            certifications: workspace.certifications.slice(0, 20),
            activePlan,
            careers: workspace.catalog.careers.slice(0, 30),
            skillsCatalog: workspace.catalog.skills.slice(0, 80),
            resources: workspace.catalog.resources.slice(0, 80),
            confirmedCareerTitle: workspace.confirmedCareer?.title ?? null,
            industryRadarSummary: input.industryRadarSummary ?? null,
            recentReportsSummary,
            blueprintsCount: workspace.projectBlueprints.length,
            jobApplicationsSummary,
            mockInterviewSummary,
          },
        }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        throw new Error(json?.error || 'Unable to generate AI career guidance.');
      }
      return json as AssistantResponsePayload;
    },
    [firebaseUser, workspace],
  );

  const applyAssistantProposedAction = useCallback(
    async (action: UnifiedAiProposedAction): Promise<string> => {
      if (!firebaseUser || !workspace) throw new Error('Authentication required.');
      if (action.type === 'switch_career') {
        const careerId = String(action.payload?.careerId ?? '');
        if (!careerId) throw new Error('Missing career identifier in action payload.');
        await confirmTargetCareer(careerId);
        return `Confirmed target career: ${String(action.payload?.careerTitle ?? careerId)}.`;
      }
      if (action.type === 'create_project_blueprint') {
        const careerId =
          String(action.payload?.careerId ?? '') ||
          workspace.confirmedCareer?.id ||
          workspace.matches[0]?.careerId ||
          '';
        if (!careerId) throw new Error('Select or confirm a career first.');
        await createAndSaveBlueprint(careerId);
        return `Created and saved a new Project Blueprint for ${String(action.payload?.careerTitle ?? careerId)}. View it in Portfolio & Projects.`;
      }
      if (action.type === 'revise_study_plan') {
        const planId = String(action.payload?.planId ?? '') || workspace.studyPlans[0]?.id;
        if (!planId) throw new Error('Create a study plan in Study Planner first.');
        const suggestion = await requestCoachAnalysis(planId);
        await applyCoachRevision(planId, suggestion);
        return `Personal Learning Coach analyzed your plan (${suggestion.pacingStatus.replace('_', ' ')}) and applied approved updates.`;
      }
      throw new Error('Unsupported assistant action type.');
    },
    [
      applyCoachRevision,
      confirmTargetCareer,
      createAndSaveBlueprint,
      firebaseUser,
      requestCoachAnalysis,
      workspace,
    ],
  );

  const deleteEntireAccount = useCallback(
    async (currentPassword?: string) => {
      if (!firebaseUser) throw new Error('Authentication required.');
      const uid = firebaseUser.uid;
      // 1. Mandatory reauthentication before any destructive removal
      await reauthenticateActiveUser(currentPassword);
      // 2. Delete all user-owned Cloud SQL rows while Firebase ID token is still valid (non-fatal if offline)
      try {
        await authFetch('/api/account', { method: 'DELETE' });
      } catch {
        // Proceed cleanly so Firestore and Auth account deletion still complete
      }
      // 3. Delete all 19 Firestore user subcollections + root users/{uid} doc
      await deleteAllUserFirestoreData(uid);
      // 4. Permanently delete Firebase Auth user account
      await deleteActiveFirebaseUser();
      setUser(null);
      setWorkspace(null);
    },
    [firebaseUser],
  );

  return (
    <AppContext.Provider
      value={{
        authReady,
        firebaseUser,
        user,
        workspace,
        publicCatalog,
        loadingWorkspace,
        error,
        clearError,
        loginWithEmail,
        registerWithEmail,
        loginWithGoogle,
        completeMfaLogin,
        requestPasswordReset,
        logout,
        refreshWorkspace,
        refreshPublicCatalog,
        saveProfile,
        upsertSkill,
        deleteSkill,
        addProject,
        deleteProject,
        addCertification,
        deleteCertification,
        saveOptionalSection,
        toggleOptionalSectionVisibility,
        deleteOptionalSection,
        uploadProfileAttachment,
        downloadProfileAttachment,
        deleteProfileAttachment,
        toggleSavedCareer,
        saveMatchSnapshot,
        getSkillGapReport,
        persistSkillGapAssessment,
        toggleResourceBookmark,
        toggleResourceCompleted,
        generateStudyPlan,
        updateStudyPlanStatus,
        deleteStudyPlan,
        addStudyTask,
        updateStudyTask,
        deleteStudyTask,
        startTimedAssessment,
        saveAssessmentDraft,
        submitTimedAssessment,
        discardAssessmentAttempt,
        adoptFresherSkills,
        confirmTargetCareer,
        toggleShortlistCareer,
        updatePortfolioSettings,
        fetchIndustryIntelligence,
        refreshLiveJobs,
        requestCoachAnalysis,
        applyCoachRevision,
        createAndSaveBlueprint,
        updateBlueprint,
        removeBlueprint,
        promoteBlueprintToProject,
        trackJobApplication,
        updateTrackedJobStatus,
        removeTrackedJob,
        saveResume,
        startMockInterview,
        submitMockInterviewEvaluation,
        removeMockInterview,
        askAiAssistant,
        applyAssistantProposedAction,
        deleteEntireAccount,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
