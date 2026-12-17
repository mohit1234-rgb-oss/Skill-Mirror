export type ProficiencyLevel = 0 | 1 | 2 | 3 | 4 | 5;

export const PROFICIENCY_LABELS: Record<ProficiencyLevel, string> = {
  0: 'Unassessed',
  1: 'Beginner',
  2: 'Basic',
  3: 'Intermediate',
  4: 'Advanced',
  5: 'Proficient',
};

export const PROFICIENCY_DESCRIPTIONS: Record<ProficiencyLevel, string> = {
  0: 'Not Sure / Unassessed — excluded from confirmed proficiency until evaluated',
  1: 'Initial exposure to core syntax or concepts',
  2: 'Can follow examples and solve guided exercises',
  3: 'Builds working modules independently with documentation',
  4: 'Designs clean, optimized solutions and debugs edge cases',
  5: 'Deep mastery; mentors peers and architects systems cleanly',
};

export type SelfDeclaredTag = 'Not Sure' | 'Beginner' | 'Intermediate' | 'Advanced';

export type SkillCategory =
  | 'Programming Languages'
  | 'Frameworks & Libraries'
  | 'Databases'
  | 'Developer Tools'
  | 'CS Fundamentals'
  | 'Cloud & DevOps'
  | 'Data & AI'
  | 'Security & Systems'
  | 'Communication & Soft Skills'
  | 'Design & Product'
  | 'Business & Finance'
  | 'Research & Analytical'
  | 'Domain & Other';

export const ALL_SKILL_CATEGORIES: SkillCategory[] = [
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
];

export type CareerCategory =
  | 'Software Engineering'
  | 'Data and Artificial Intelligence'
  | 'Cloud and Security'
  | 'Advanced Technical Careers';

export type ResourceType =
  | 'Documentation'
  | 'Course'
  | 'Video Tutorial'
  | 'Book'
  | 'Coding Practice'
  | 'Technical Article'
  | 'Project Guide';

export type ResourceAccessType =
  | 'Free'
  | 'Free Audit / Paid Certificate'
  | 'Freemium'
  | 'Paid';

export interface SkillCatalogItem {
  id: string;
  name: string;
  category: SkillCategory;
  description: string;
  prerequisites: string[];
}

export interface CareerRequirement {
  skillId: string;
  requiredLevel: 1 | 2 | 3 | 4 | 5;
  weight: 1 | 2 | 3;
  importance: 'Core' | 'Important' | 'Supporting';
}

export interface Career {
  id: string;
  slug: string;
  title: string;
  category: CareerCategory;
  description: string;
  responsibilities: string[];
  requiredSkills: CareerRequirement[];
  preferredSkills: CareerRequirement[];
  technologies: string[];
  relevantSubjects: string[];
  suggestedProjects: string[];
  specialisations: string[];
  updatedAt: string;
}

export interface LearningResource {
  id: string;
  title: string;
  description: string;
  provider: string;
  url: string;
  skillIds: string[];
  careerIds: string[];
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  estimatedHours: number;
  resourceType: ResourceType;
  verified: boolean;
  accessType: ResourceAccessType;
}

export interface StudentProfile {
  userId: string;
  fullName: string;
  email: string;
  phone?: string;
  location?: string;
  bio?: string;
  photoUrl?: string;
  graduationYear?: string;
  college: string;
  department: string;
  degree: string;
  academicYear: string;
  semester: string;
  cgpaOrPercentage: string;
  relevantSubjects: string[];
  technicalInterests: string[];
  preferredDomains: CareerCategory[];
  careerObjectives: string;
  learningPreferences: string[];
  dailyStudyHours: number;
  availableDays: string[];
  preferredDurationWeeks: number;
  targetCompletionDate: string;
  onboardingCompleted: boolean;
  onboardingStep: number;
  updatedAt: string;
}

export interface StudentSkill {
  id: string;
  skillId: string;
  skillName: string;
  category: SkillCategory;
  proficiency: ProficiencyLevel;
  assessed: boolean;
  notes: string;
  updatedAt: string;
  selfDeclaredTag?: SelfDeclaredTag;
  selfDeclaredLevel?: ProficiencyLevel;
  assessedLevel?: ProficiencyLevel | null;
  evidenceLevel?: ProficiencyLevel | null;
  evidenceCount?: number;
  isCustom?: boolean;
  mappedCatalogSkillId?: string | null;
  lastAssessedAt?: string | null;
  latestReportId?: string | null;
  assessmentAttemptsCount?: number;
}

export interface StudentProject {
  id: string;
  title: string;
  description: string;
  techStack: string[];
  role: string;
  url: string;
  createdAt: string;
}

export interface StudentCertification {
  id: string;
  title: string;
  issuer: string;
  issuedDate: string;
  credentialUrl: string;
  createdAt: string;
}

export interface SkillAlignmentDetail {
  skillId: string;
  skillName: string;
  requiredLevel: number;
  currentLevel: ProficiencyLevel;
  assessed: boolean;
  importance: 'Core' | 'Important' | 'Supporting';
  weight: number;
  creditRatio: number;
}

export interface CareerMatchResult {
  careerId: string;
  slug: string;
  careerTitle: string;
  category: CareerCategory;
  matchScore: number;
  assessedRequiredCount: number;
  totalRequiredCount: number;
  assessedRatio: number;
  unassessedCount: number;
  scoreBreakdown: {
    requiredSkillsScore: number;
    preferredSkillsScore: number;
    interestAlignmentScore: number;
    academicProjectScore: number;
  };
  matchingSkills: SkillAlignmentDetail[];
  skillsNeedingImprovement: SkillAlignmentDetail[];
  missingOrUnassessedSkills: SkillAlignmentDetail[];
  explanation: string;
  disclaimer: string;
}

export interface SkillGapItem {
  skillId: string;
  skillName: string;
  category: SkillCategory;
  requirementType: 'Required' | 'Preferred';
  importance: 'Core' | 'Important' | 'Supporting';
  currentLevel: ProficiencyLevel;
  assessed: boolean;
  requiredLevel: 1 | 2 | 3 | 4 | 5;
  gap: number;
  priorityScore: number;
  priorityTier: 'Critical' | 'High' | 'Moderate' | 'Low' | 'Met';
  prerequisiteReady: boolean;
  unmetPrerequisites: string[];
  recommendedOrder: number;
  recommendedNextStep: string;
  resources: LearningResource[];
}

export interface SkillGapReport {
  careerId: string;
  careerTitle: string;
  category: CareerCategory;
  overallMatchScore: number;
  assessedRequiredCount: number;
  totalRequiredCount: number;
  averageCurrentAssessedLevel: number;
  averageRequiredLevel: number;
  items: SkillGapItem[];
  recommendedSequence: SkillGapItem[];
  summary: string;
}

export interface StudyTask {
  id: string;
  planId: string;
  title: string;
  skillId: string;
  skillName: string;
  weekNumber: number;
  dayLabel: string;
  estimatedHours: number;
  priority: 'High' | 'Medium' | 'Low';
  resourceId: string | null;
  resourceTitle: string | null;
  resourceUrl: string | null;
  targetDate: string;
  completed: boolean;
  completedAt: string | null;
  sortOrder: number;
}

export interface StudyPlan {
  id: string;
  userId: string;
  careerId: string;
  careerTitle: string;
  title: string;
  status: 'active' | 'paused' | 'completed';
  weeklyHoursCapacity: number;
  totalWeeks: number;
  startDate: string;
  targetCompletionDate: string;
  createdAt: string;
  updatedAt: string;
  tasks: StudyTask[];
}

export interface ProgressEvent {
  id: string;
  userId: string;
  eventType:
    | 'task_completed'
    | 'task_reopened'
    | 'skill_updated'
    | 'resource_completed'
    | 'plan_created'
    | 'assessment_completed'
    | 'fresher_completed';
  title: string;
  skillId: string | null;
  hoursLogged: number;
  proficiencyBefore: number | null;
  proficiencyAfter: number | null;
  createdAt: string;
}

export interface WeeklyActivityPoint {
  weekLabel: string;
  hoursCompleted: number;
  tasksCompleted: number;
}

export interface ProgressAnalytics {
  totalTasks: number;
  completedTasks: number;
  pendingTasks: number;
  completionPercentage: number;
  totalCompletedHours: number;
  totalPlannedHours: number;
  assessedSkillsCount: number;
  averageAssessedProficiency: number;
  completedResourcesCount: number;
  weeklyActivity: WeeklyActivityPoint[];
}

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: 'student' | 'admin';
}

export interface ProfileCompletionResult {
  percentage: number;
  completedSections: string[];
  missingSections: string[];
}

// -----------------------------------------------------------------------------
// Timed Skill Assessment, Reports & Fresher Discovery Types
// -----------------------------------------------------------------------------

export type AssessmentMode = 'skill' | 'fresher';

export type AssessmentQuestionType = 'mcq' | 'scenario' | 'code_analysis' | 'written_rubric';

export interface AssessmentQuestion {
  id: string;
  type: AssessmentQuestionType;
  topic: string;
  difficulty: 'Foundational' | 'Intermediate' | 'Advanced';
  prompt: string;
  codeSnippet?: string;
  options?: string[];
  rubricCriteria?: string[];
  minChars?: number;
  maxPoints: number;
}

export interface AssessmentDraftAnswer {
  questionId: string;
  selectedIndex?: number | null;
  writtenResponse?: string;
}

export interface SkillAssessmentAttempt {
  id: string;
  userId: string;
  mode: AssessmentMode;
  skillDocId: string | null;
  skillId: string;
  skillName: string;
  category: string;
  status: 'in_progress' | 'submitted' | 'expired';
  durationSeconds: number;
  startedAt: string;
  expiresAt: string;
  submittedAt: string | null;
  questions: AssessmentQuestion[];
  answers: AssessmentDraftAnswer[];
  attemptNumber: number;
  serverToken: string;
  reportId: string | null;
  updatedAt: string;
}

export interface TopicScoreBreakdown {
  topic: string;
  earnedPoints: number;
  maxPoints: number;
  percentage: number;
  status: 'Strong' | 'Developing' | 'Gap';
}

export interface RecommendedResourceBrief {
  id: string;
  title: string;
  provider: string;
  url: string;
  difficulty: string;
}

export interface IndividualAssessmentReport {
  id: string;
  userId: string;
  attemptId: string;
  mode: AssessmentMode;
  skillDocId: string | null;
  skillId: string;
  skillName: string;
  category: string;
  attemptNumber: number;
  completedAt: string;
  durationTakenSeconds: number;
  expiredAutoSubmitted: boolean;
  rawScore: number;
  maxScore: number;
  percentage: number;
  assessedLevel: ProficiencyLevel;
  selfDeclaredLevel: ProficiencyLevel;
  evidenceLevel: ProficiencyLevel | null;
  topicBreakdown: TopicScoreBreakdown[];
  strengths: string[];
  weaknesses: string[];
  knowledgeGaps: string[];
  areasForImprovement: string[];
  suggestedExercises: string[];
  recommendedResources: RecommendedResourceBrief[];
  nextSteps: string[];
  aiExplanation: string | null;
  generationSource: 'deterministic' | 'gemini-assisted';
  disclaimer: string;
}

export interface RecommendedSkillSuggestion {
  skillId: string;
  skillName: string;
  category: SkillCategory;
  isCustom: boolean;
  mappedCatalogSkillId: string | null;
  suggestedLevel: ProficiencyLevel;
  reason: string;
  priority: 'Core Foundation' | 'Recommended Next' | 'Interest Aligned';
}

export interface FresherAssessmentReport {
  id: string;
  userId: string;
  attemptId: string;
  completedAt: string;
  expiredAutoSubmitted: boolean;
  rawScore: number;
  maxScore: number;
  percentage: number;
  topicBreakdown: TopicScoreBreakdown[];
  knowledgeSummary: string;
  strengths: string[];
  growthAreas: string[];
  recommendedSkills: RecommendedSkillSuggestion[];
  learningSequence: string[];
  suitableCareers: Array<{
    careerId: string;
    careerTitle: string;
    reason: string;
  }>;
  nextSteps: string[];
  adoptedSkillIds: string[];
  rejectedSkillIds: string[];
  aiExplanation: string | null;
  disclaimer: string;
}

export interface SkillComparisonRow {
  skillDocId: string;
  skillId: string;
  skillName: string;
  category: SkillCategory;
  isCustom: boolean;
  selfDeclaredLevel: ProficiencyLevel;
  assessedLevel: ProficiencyLevel | null;
  evidenceLevel: ProficiencyLevel | null;
  effectiveLevel: ProficiencyLevel;
  status: 'Assessed' | 'Self-Declared Only' | 'Not Sure / Unassessed';
  latestPercentage: number | null;
  attemptsCount: number;
  lastAssessedAt: string | null;
  latestReportId: string | null;
}

export interface ConsolidatedSkillOverview {
  totalSkills: number;
  assessedCount: number;
  selfDeclaredOnlyCount: number;
  unassessedCount: number;
  customSkillsCount: number;
  avgSelfDeclared: number;
  avgAssessed: number;
  avgEvidence: number;
  comparisons: SkillComparisonRow[];
  topStrengths: string[];
  priorityActions: string[];
  disclaimer: string;
}

// -----------------------------------------------------------------------------
// Optional & Custom Profile Sections Types
// -----------------------------------------------------------------------------

export type SectionVisibility = 'private' | 'visible';

export type OptionalProfileTemplateKey =
  | 'internships'
  | 'achievements'
  | 'hackathons'
  | 'research'
  | 'links'
  | 'interests'
  | 'languages'
  | 'extracurriculars'
  | 'career-goals'
  | 'learning-methods'
  | 'resume-portfolio'
  | 'custom';

export interface OptionalSectionEntry {
  id: string;
  title: string;
  subtitle: string;
  period: string;
  url: string;
  description: string;
  tags: string[];
  attachmentId: string | null;
  attachmentName: string | null;
  attachmentMime: string | null;
  attachmentSizeBytes: number | null;
}

export interface OptionalProfileSection {
  id: string;
  userId: string;
  templateKey: OptionalProfileTemplateKey;
  title: string;
  description: string;
  visibility: SectionVisibility;
  isCustom: boolean;
  entries: OptionalSectionEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface OptionalSectionTemplateMeta {
  key: Exclude<OptionalProfileTemplateKey, 'custom'>;
  title: string;
  shortLabel: string;
  helperDescription: string;
  entryTitleLabel: string;
  entryTitlePlaceholder: string;
  subtitleLabel: string;
  subtitlePlaceholder: string;
  periodLabel: string;
  periodPlaceholder: string;
  tagsLabel: string;
  tagsPlaceholder: string;
  supportsAttachment?: boolean;
  supportsMultiple?: boolean;
}

