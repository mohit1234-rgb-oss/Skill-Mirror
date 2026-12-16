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
  0: 'Not yet evaluated — excluded from confirmed proficiency',
  1: 'Initial exposure to core syntax or concepts',
  2: 'Can follow examples and solve guided exercises',
  3: 'Builds working modules independently with documentation',
  4: 'Designs clean, optimized solutions and debugs edge cases',
  5: 'Deep mastery; mentors peers and architects production systems',
};

export type SkillCategory =
  | 'Programming Languages'
  | 'Frameworks & Libraries'
  | 'Databases'
  | 'Developer Tools'
  | 'CS Fundamentals'
  | 'Cloud & DevOps'
  | 'Data & AI'
  | 'Security & Systems';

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
    | 'plan_created';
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
