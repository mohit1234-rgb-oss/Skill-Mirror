import assert from 'node:assert/strict';
import test from 'node:test';
import { computeAdaptiveAssessmentContext } from './assessmentEngine.ts';
import { buildIndustrySkillRadar, extractKeywordsFromJobDescription } from './industryRadar.ts';
import { buildVerifiedPortfolioSummary, generateCareerProjectBlueprint } from './projectBuilder.ts';
import { analyzeResumeAgainstJd, buildGroundedResumeDraft, generateGroundedCoverLetter } from './resumeBuilder.ts';
import { SEED_CAREERS, SEED_RESOURCES, SEED_SKILLS } from './seedData.ts';
import { analyzeSkillGaps } from './skillGap.ts';
import { analyzeStudyPlanProgressForCoach, buildPersonalizedStudyPlan } from './studyPlanner.ts';
import type {
  IndividualAssessmentReport,
  OptionalProfileSection,
  StudentProfile,
  StudentProject,
  StudentSkill,
} from './types.ts';

const baseProfile: StudentProfile = {
  userId: 'u1',
  fullName: 'Aarav Kulkarni',
  email: 'aarav@example.edu',
  college: 'MIT Academy of Engineering',
  department: 'Computer Engineering',
  degree: 'B.Tech',
  academicYear: 'Third Year',
  semester: 'Semester 6',
  cgpaOrPercentage: '8.7',
  relevantSubjects: ['DBMS', 'Computer Networks'],
  technicalInterests: ['Backend APIs', 'Cloud'],
  preferredDomains: ['Software Engineering'],
  careerObjectives: 'Build reliable distributed backend systems.',
  learningPreferences: ['Hands-on Projects'],
  dailyStudyHours: 2,
  availableDays: ['Mon', 'Wed', 'Fri', 'Sat'],
  preferredDurationWeeks: 6,
  targetCompletionDate: '2026-12-30',
  onboardingCompleted: true,
  onboardingStep: 5,
  updatedAt: '2026-06-01T00:00:00Z',
};

const backendCareer = SEED_CAREERS.find((c) => c.id === 'backend-developer') ?? SEED_CAREERS[0];

test('Industry Skill Radar isolates assessed skills from unassessed skills and detects JD gaps', () => {
  const skills: StudentSkill[] = [
    {
      id: 'sql',
      skillId: 'sql',
      skillName: 'SQL & Relational Databases',
      category: 'Databases',
      proficiency: 4,
      assessed: true,
      assessedLevel: 4,
      selfDeclaredLevel: 4,
      notes: '',
      updatedAt: '2026-06-01T00:00:00Z',
    },
    {
      id: 'docker',
      skillId: 'docker',
      skillName: 'Docker & Containers',
      category: 'Cloud & DevOps',
      proficiency: 0,
      assessed: false,
      assessedLevel: null,
      selfDeclaredTag: 'Advanced',
      selfDeclaredLevel: 4,
      notes: 'Self-declared only — never counts as assessed strength',
      updatedAt: '2026-06-01T00:00:00Z',
    },
  ];

  const jd = 'Seeking Backend Engineer proficient in PostgreSQL, Docker, Kubernetes, and TypeScript REST APIs.';
  const kws = extractKeywordsFromJobDescription(jd, SEED_SKILLS);
  assert.ok(kws.includes('Docker') || kws.some((k) => k.toLowerCase().includes('docker')));
  assert.ok(kws.includes('Kubernetes'));

  const radar = buildIndustrySkillRadar({
    career: backendCareer,
    studentSkills: skills,
    skillsCatalog: SEED_SKILLS,
    targetJd: jd,
  });

  assert.ok(radar.strengths.some((s) => s.skillName.includes('SQL')));
  assert.ok(radar.missingOrUnassessed.some((s) => s.skillName.includes('Docker')));
  assert.equal(radar.strengths.some((s) => s.skillName.includes('Docker')), false);
  assert.ok(radar.jdCoverageScore !== null && radar.jdCoverageScore < 100);
  assert.ok(radar.learningPriorities.length > 0);
});

test('Adaptive Assessment Context adjusts difficulty and targets weak topics from prior reports', () => {
  const priorReports: IndividualAssessmentReport[] = [
    {
      id: 'rep-1',
      userId: 'u1',
      attemptId: 'att-1',
      mode: 'skill',
      skillDocId: 'sql',
      skillId: 'sql',
      skillName: 'SQL & Relational Databases',
      category: 'Databases',
      attemptNumber: 1,
      completedAt: '2026-06-01T10:00:00Z',
      durationTakenSeconds: 300,
      expiredAutoSubmitted: false,
      rawScore: 5,
      maxScore: 10,
      percentage: 50,
      assessedLevel: 2,
      selfDeclaredLevel: 3,
      evidenceLevel: null,
      topicBreakdown: [
        { topic: 'Joins & Aggregations', earnedPoints: 4, maxPoints: 4, percentage: 100, status: 'Strong' },
        { topic: 'Indexing & Transactions', earnedPoints: 1, maxPoints: 6, percentage: 17, status: 'Gap' },
      ],
      strengths: ['Joins & Aggregations (100%)'],
      weaknesses: ['Indexing & Transactions (17%)'],
      knowledgeGaps: [],
      areasForImprovement: [],
      suggestedExercises: [],
      recommendedResources: [],
      nextSteps: [],
      aiExplanation: null,
      generationSource: 'deterministic',
      disclaimer: '',
    },
  ];

  const ctx = computeAdaptiveAssessmentContext({
    skillId: 'sql',
    skillName: 'SQL & Relational Databases',
    profile: baseProfile,
    previousReports: priorReports,
    confirmedCareerTitle: 'Backend Developer',
  });

  assert.equal(ctx.attemptNumber, 2);
  assert.equal(ctx.recommendedDifficulty, 'Intermediate');
  assert.deepEqual(ctx.weakTopics, ['Indexing & Transactions']);
  assert.match(ctx.adaptiveSummary, /Indexing & Transactions/);
  assert.match(ctx.adaptiveSummary, /Backend Developer/);
});

test('7-Phase Roadmap and Personal Learning Coach propose non-destructive changes', () => {
  const skills: StudentSkill[] = [
    {
      id: 'sql',
      skillId: 'sql',
      skillName: 'SQL & Relational Databases',
      category: 'Databases',
      proficiency: 2,
      assessed: true,
      assessedLevel: 2,
      notes: '',
      updatedAt: '2026-06-01T00:00:00Z',
    },
  ];

  const gapReport = analyzeSkillGaps(backendCareer, skills, SEED_SKILLS, SEED_RESOURCES, baseProfile);
  const draft = buildPersonalizedStudyPlan(gapReport, baseProfile, { startDate: '2026-05-01' });

  const phases = new Set(draft.tasks.map((t) => t.phase));
  assert.ok(phases.has('Practical Projects'));
  assert.ok(phases.has('Portfolio'));
  assert.ok(phases.has('ATS Resume'));
  assert.ok(phases.has('Mock Interviews'));
  assert.ok(phases.has('Job Preparation'));

  const activePlan = {
    id: 'plan-1',
    userId: 'u1',
    careerId: draft.careerId,
    careerTitle: draft.careerTitle,
    title: draft.title,
    status: 'active' as const,
    weeklyHoursCapacity: draft.weeklyHoursCapacity,
    totalWeeks: draft.totalWeeks,
    startDate: draft.startDate,
    targetCompletionDate: draft.targetCompletionDate,
    createdAt: '2026-05-01T00:00:00Z',
    updatedAt: '2026-05-01T00:00:00Z',
    tasks: draft.tasks.map((t, idx) => ({ ...t, id: `task-${idx}`, planId: 'plan-1' })),
  };

  const originalFirstTargetDate = activePlan.tasks[0].targetDate;
  const suggestion = analyzeStudyPlanProgressForCoach({
    plan: activePlan,
    reports: [],
    profile: baseProfile,
    todayIso: '2026-06-15',
  });

  assert.equal(suggestion.pacingStatus, 'behind');
  assert.ok(suggestion.overdueCount > 0);
  assert.ok(suggestion.proposedChanges.length > 0);
  // Coach must NEVER mutate the plan in place
  assert.equal(activePlan.tasks[0].targetDate, originalFirstTargetDate);
});

test('Project Builder scales difficulty and Portfolio/ATS Resume respect visibility and real records only', () => {
  const gapReport = analyzeSkillGaps(backendCareer, [], SEED_SKILLS, SEED_RESOURCES, baseProfile);
  const fresherBlueprint = generateCareerProjectBlueprint({
    blueprintId: 'bp-1',
    userId: 'u1',
    career: backendCareer,
    profile: baseProfile,
    studentSkills: [],
    gapReport,
  });

  assert.equal(fresherBlueprint.difficulty, 'Foundational');
  assert.ok(fresherBlueprint.milestones.length >= 4);

  const realProjects: StudentProject[] = [
    {
      id: 'proj-1',
      title: 'Telemetry Ingestion Service',
      description: 'Built an Express API persisting events in PostgreSQL.',
      techStack: ['Node.js', 'PostgreSQL'],
      role: 'Solo Developer',
      url: 'https://github.com/example/telemetry',
      createdAt: '2026-06-01T00:00:00Z',
    },
  ];

  const optionalSections: OptionalProfileSection[] = [
    {
      id: 'sec-private',
      userId: 'u1',
      templateKey: 'internships',
      title: 'Private Internship Note',
      description: '',
      visibility: 'private',
      isCustom: false,
      entries: [
        {
          id: 'e1',
          title: 'Secret Startup Intern',
          subtitle: 'Stealth Co',
          period: '2025',
          url: '',
          description: 'Confidential',
          tags: [],
          attachmentId: null,
          attachmentName: null,
          attachmentMime: null,
          attachmentSizeBytes: null,
        },
      ],
      createdAt: '2026-06-01T00:00:00Z',
      updatedAt: '2026-06-01T00:00:00Z',
    },
    {
      id: 'sec-visible',
      userId: 'u1',
      templateKey: 'hackathons',
      title: 'Hackathons',
      description: '',
      visibility: 'visible',
      isCustom: false,
      entries: [
        {
          id: 'e2',
          title: 'Smart India Hackathon Finalist',
          subtitle: 'Team Lead',
          period: '2025',
          url: '',
          description: 'Led backend API team',
          tags: ['Node.js'],
          attachmentId: null,
          attachmentName: null,
          attachmentMime: null,
          attachmentSizeBytes: null,
        },
      ],
      createdAt: '2026-06-01T00:00:00Z',
      updatedAt: '2026-06-01T00:00:00Z',
    },
  ];

  const portfolio = buildVerifiedPortfolioSummary({
    profile: baseProfile,
    skills: [],
    projects: realProjects,
    blueprints: [],
    certifications: [],
    optionalSections,
    careerPreferences: null,
  });

  assert.equal(portfolio.visibleOptionalSections.length, 1);
  assert.equal(portfolio.visibleOptionalSections[0].id, 'sec-visible');

  const resume = buildGroundedResumeDraft({
    resumeId: 'res-1',
    userId: 'u1',
    profile: baseProfile,
    career: backendCareer,
    skills: [],
    projects: realProjects,
    certifications: [],
    optionalSections,
  });

  assert.equal(resume.experienceEntries.length, 1);
  assert.equal(resume.experienceEntries[0].title, 'Smart India Hackathon Finalist');

  const audit = analyzeResumeAgainstJd(
    resume,
    'Looking for Node.js, PostgreSQL, and Kubernetes experience.',
    SEED_SKILLS,
    realProjects,
    [],
  );
  assert.ok(audit.matchedKeywords.includes('Node.js'));
  assert.ok(audit.missingKeywords.includes('Kubernetes'));

  const coverLetter = generateGroundedCoverLetter({
    resume,
    profile: baseProfile,
    career: backendCareer,
    projects: realProjects,
    employerName: 'Acme Cloud',
    roleTitle: 'Backend Intern',
  });
  assert.match(coverLetter, /Acme Cloud/);
  assert.match(coverLetter, /Telemetry Ingestion Service/);
});
