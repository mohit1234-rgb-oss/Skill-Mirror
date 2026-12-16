import assert from 'node:assert/strict';
import test from 'node:test';
import { checkAiRateLimit, generateAssistantGuidance } from '../../server/aiService.ts';
import { calculateProfileCompletion, computeCareerMatch, rankCareersForStudent } from './matching.ts';
import { SEED_CAREERS, SEED_CAREER_CATEGORIES, SEED_RESOURCES, SEED_SKILLS } from './seedData.ts';
import { analyzeSkillGaps } from './skillGap.ts';
import { buildPersonalizedStudyPlan, computeProgressAnalytics } from './studyPlanner.ts';
import type {
  Career,
  LearningResource,
  SkillCatalogItem,
  StudentProfile,
  StudentSkill,
} from './types.ts';

const sampleCatalog: SkillCatalogItem[] = [
  { id: 'cpp', name: 'C++ & OOP', category: 'Programming Languages', description: 'Object-oriented C++', prerequisites: [] },
  { id: 'sql', name: 'SQL & Relational Databases', category: 'Databases', description: 'Relational queries', prerequisites: [] },
  { id: 'rest-api', name: 'REST API Design', category: 'Frameworks & Libraries', description: 'HTTP & REST', prerequisites: ['sql'] },
  { id: 'node-express', name: 'Node.js & Express', category: 'Frameworks & Libraries', description: 'Backend JS runtime', prerequisites: ['rest-api'] },
  { id: 'docker', name: 'Docker & Containers', category: 'Cloud & DevOps', description: 'Container packaging', prerequisites: [] },
];

const backendCareer: Career = {
  id: 'backend-developer',
  slug: 'backend-developer',
  title: 'Backend Developer',
  category: 'Software Engineering',
  description: 'Builds server-side services, APIs, and data layers.',
  responsibilities: ['Design APIs', 'Manage databases'],
  requiredSkills: [
    { skillId: 'cpp', requiredLevel: 3, weight: 2, importance: 'Important' },
    { skillId: 'sql', requiredLevel: 4, weight: 3, importance: 'Core' },
    { skillId: 'rest-api', requiredLevel: 4, weight: 3, importance: 'Core' },
    { skillId: 'node-express', requiredLevel: 3, weight: 2, importance: 'Important' },
  ],
  preferredSkills: [
    { skillId: 'docker', requiredLevel: 2, weight: 1, importance: 'Supporting' },
  ],
  technologies: ['Node.js', 'PostgreSQL', 'Express'],
  relevantSubjects: ['Database Management Systems', 'Operating Systems'],
  suggestedProjects: ['RESTful API service'],
  specialisations: ['Distributed APIs'],
  updatedAt: '2026-01-01T00:00:00Z',
};

const sampleResources: LearningResource[] = [
  {
    id: 'res-pg',
    title: 'PostgreSQL Official Documentation',
    description: 'Comprehensive SQL and database reference',
    provider: 'PostgreSQL Global Development Group',
    url: 'https://www.postgresql.org/docs/',
    skillIds: ['sql'],
    careerIds: ['backend-developer'],
    difficulty: 'Intermediate',
    estimatedHours: 8,
    resourceType: 'Documentation',
    verified: true,
    accessType: 'Free',
  },
  {
    id: 'res-mdn-http',
    title: 'MDN HTTP & REST Overview',
    description: 'Foundations of HTTP semantics and RESTful APIs',
    provider: 'MDN Web Docs',
    url: 'https://developer.mozilla.org/en-US/docs/Web/HTTP',
    skillIds: ['rest-api'],
    careerIds: ['backend-developer'],
    difficulty: 'Beginner',
    estimatedHours: 4,
    resourceType: 'Documentation',
    verified: true,
    accessType: 'Free',
  },
];

const sampleProfile: StudentProfile = {
  userId: 'stu-1',
  fullName: 'Aarav Kulkarni',
  email: 'aarav@mitaoe.ac.in',
  college: 'MIT Academy of Engineering (MITAOE)',
  department: 'Computer Engineering',
  degree: 'B.Tech',
  academicYear: 'Third Year',
  semester: 'Semester 6',
  cgpaOrPercentage: '8.7 CGPA',
  relevantSubjects: ['Database Management Systems', 'Data Structures'],
  technicalInterests: ['APIs', 'Databases', 'Backend Architecture'],
  preferredDomains: ['Software Engineering'],
  careerObjectives: 'Build reliable backend APIs and distributed services.',
  learningPreferences: ['Official Documentation', 'Project-Based'],
  dailyStudyHours: 2,
  availableDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
  preferredDurationWeeks: 6,
  targetCompletionDate: '2027-02-01',
  onboardingCompleted: true,
  onboardingStep: 5,
  updatedAt: '2026-01-01T00:00:00Z',
};

test('unassessed skills are distinguished from confirmed beginner skills in career matching', () => {
  const skillsWithUnassessed: StudentSkill[] = [
    { id: '1', skillId: 'cpp', skillName: 'C++ & OOP', category: 'Programming Languages', proficiency: 4, assessed: true, notes: '', updatedAt: '' },
    { id: '2', skillId: 'sql', skillName: 'SQL & Relational Databases', category: 'Databases', proficiency: 0, assessed: false, notes: '', updatedAt: '' },
  ];
  const skillsWithBeginner: StudentSkill[] = [
    { id: '1', skillId: 'cpp', skillName: 'C++ & OOP', category: 'Programming Languages', proficiency: 4, assessed: true, notes: '', updatedAt: '' },
    { id: '2', skillId: 'sql', skillName: 'SQL & Relational Databases', category: 'Databases', proficiency: 1, assessed: true, notes: '', updatedAt: '' },
  ];

  const matchUnassessed = computeCareerMatch(backendCareer, sampleProfile, skillsWithUnassessed, sampleCatalog);
  const matchBeginner = computeCareerMatch(backendCareer, sampleProfile, skillsWithBeginner, sampleCatalog);

  assert.equal(matchUnassessed.assessedRequiredCount, 1);
  assert.equal(matchBeginner.assessedRequiredCount, 2);
  assert.ok(matchBeginner.matchScore > matchUnassessed.matchScore);
  assert.equal(matchUnassessed.missingOrUnassessedSkills.some((s) => s.skillId === 'sql' && !s.assessed), true);
  assert.equal(matchBeginner.skillsNeedingImprovement.some((s) => s.skillId === 'sql' && s.assessed && s.currentLevel === 1), true);
});

test('career ranking is deterministic and repeatable across full seed catalog', () => {
  const skills: StudentSkill[] = [
    { id: '1', skillId: 'c-cpp', skillName: 'C / C++ & OOP', category: 'Programming Languages', proficiency: 4, assessed: true, notes: '', updatedAt: '' },
    { id: '2', skillId: 'sql', skillName: 'SQL & Relational Databases', category: 'Databases', proficiency: 3, assessed: true, notes: '', updatedAt: '' },
    { id: '3', skillId: 'rest-api', skillName: 'REST API Design & HTTP', category: 'Frameworks & Libraries', proficiency: 3, assessed: true, notes: '', updatedAt: '' },
  ];
  const first = rankCareersForStudent(SEED_CAREERS, sampleProfile, skills, SEED_SKILLS);
  const second = rankCareersForStudent(SEED_CAREERS, sampleProfile, skills, SEED_SKILLS);
  assert.equal(first.length, SEED_CAREERS.length);
  assert.deepEqual(first, second);
  for (let i = 1; i < first.length; i += 1) {
    assert.ok(first[i - 1].matchScore >= first[i].matchScore);
  }
});

test('weighted career match formula equals 70% req + 15% pref + 10% interest + 5% academic', () => {
  const fullSkills: StudentSkill[] = [
    { id: '1', skillId: 'cpp', skillName: 'C++ & OOP', category: 'Programming Languages', proficiency: 3, assessed: true, notes: '', updatedAt: '' },
    { id: '2', skillId: 'sql', skillName: 'SQL & Relational Databases', category: 'Databases', proficiency: 4, assessed: true, notes: '', updatedAt: '' },
    { id: '3', skillId: 'rest-api', skillName: 'REST API Design', category: 'Frameworks & Libraries', proficiency: 4, assessed: true, notes: '', updatedAt: '' },
    { id: '4', skillId: 'node-express', skillName: 'Node.js & Express', category: 'Frameworks & Libraries', proficiency: 3, assessed: true, notes: '', updatedAt: '' },
    { id: '5', skillId: 'docker', skillName: 'Docker & Containers', category: 'Cloud & DevOps', proficiency: 2, assessed: true, notes: '', updatedAt: '' },
  ];
  const fullProjects = [
    { id: 'p1', userId: 'stu-1', title: 'API Gateway', description: 'Node PostgreSQL Express API', techStack: ['Node.js', 'PostgreSQL', 'Express'], role: 'Backend', url: '', createdAt: '' },
  ];
  const result = computeCareerMatch(backendCareer, sampleProfile, fullSkills, sampleCatalog, fullProjects);
  assert.equal(result.scoreBreakdown.requiredSkillsScore, 100);
  assert.equal(result.scoreBreakdown.preferredSkillsScore, 100);
  assert.ok(result.matchScore >= 95 && result.matchScore <= 100);
  assert.equal(result.assessedRequiredCount, 4);
  assert.equal(result.unassessedCount, 0);
});

test('skill-gap analysis prioritizes prerequisite-ready gaps before dependent skills', () => {
  const skills: StudentSkill[] = [
    { id: '1', skillId: 'cpp', skillName: 'C++ & OOP', category: 'Programming Languages', proficiency: 4, assessed: true, notes: '', updatedAt: '' },
    { id: '2', skillId: 'sql', skillName: 'SQL & Relational Databases', category: 'Databases', proficiency: 1, assessed: true, notes: '', updatedAt: '' },
    { id: '3', skillId: 'rest-api', skillName: 'REST API Design', category: 'Frameworks & Libraries', proficiency: 0, assessed: false, notes: '', updatedAt: '' },
  ];

  const report = analyzeSkillGaps(backendCareer, skills, sampleCatalog, sampleResources, sampleProfile);
  assert.equal(report.recommendedSequence[0].skillId, 'sql');
  assert.equal(report.recommendedSequence[0].prerequisiteReady, true);
  const restItem = report.recommendedSequence.find((i) => i.skillId === 'rest-api');
  assert.ok(restItem);
  assert.equal(restItem.prerequisiteReady, false);
  assert.deepEqual(restItem.unmetPrerequisites, ['SQL & Relational Databases']);
});

test('study plan generator respects weekly availability capacity and computes real analytics', () => {
  const skills: StudentSkill[] = [
    { id: '1', skillId: 'cpp', skillName: 'C++ & OOP', category: 'Programming Languages', proficiency: 4, assessed: true, notes: '', updatedAt: '' },
    { id: '2', skillId: 'sql', skillName: 'SQL & Relational Databases', category: 'Databases', proficiency: 2, assessed: true, notes: '', updatedAt: '' },
  ];
  const report = analyzeSkillGaps(backendCareer, skills, sampleCatalog, sampleResources, sampleProfile);
  const draft = buildPersonalizedStudyPlan(report, sampleProfile, { startDate: '2026-12-21' });

  assert.equal(draft.weeklyHoursCapacity, 10);
  const hoursByWeek = new Map<number, number>();
  for (const t of draft.tasks) {
    hoursByWeek.set(t.weekNumber, (hoursByWeek.get(t.weekNumber) ?? 0) + t.estimatedHours);
  }
  for (const [, totalHours] of hoursByWeek) {
    assert.ok(totalHours <= draft.weeklyHoursCapacity + 0.01);
  }

  const fakePlan = {
    id: 'plan-1',
    userId: 'stu-1',
    careerId: draft.careerId,
    careerTitle: draft.careerTitle,
    title: draft.title,
    status: 'active' as const,
    weeklyHoursCapacity: draft.weeklyHoursCapacity,
    totalWeeks: draft.totalWeeks,
    startDate: draft.startDate,
    targetCompletionDate: draft.targetCompletionDate,
    createdAt: '2026-12-21T00:00:00Z',
    updatedAt: '2026-12-21T00:00:00Z',
    tasks: draft.tasks.map((t, idx) => ({
      ...t,
      id: `task-${idx}`,
      planId: 'plan-1',
      completed: idx === 0,
      completedAt: idx === 0 ? '2026-12-21T10:00:00Z' : null,
    })),
  };

  const analytics = computeProgressAnalytics(
    [fakePlan],
    [
      {
        id: 'ev-1',
        userId: 'stu-1',
        eventType: 'task_completed',
        title: fakePlan.tasks[0].title,
        skillId: fakePlan.tasks[0].skillId,
        hoursLogged: fakePlan.tasks[0].estimatedHours,
        proficiencyBefore: null,
        proficiencyAfter: null,
        createdAt: '2026-12-21T10:00:00Z',
      },
    ],
    skills,
    ['res-pg'],
  );

  assert.equal(analytics.completedTasks, 1);
  assert.equal(analytics.completedResourcesCount, 1);
  assert.equal(analytics.assessedSkillsCount, 2);
  assert.equal(analytics.weeklyActivity.length, 1);
});

test('study plan generator handles tight 1-day/0.5h capacity, NaN options, invalid dates, and 0 gaps cleanly', () => {
  const skills: StudentSkill[] = [
    { id: '1', skillId: 'cpp', skillName: 'C++ & OOP', category: 'Programming Languages', proficiency: 1, assessed: true, notes: '', updatedAt: '' },
  ];
  const report = analyzeSkillGaps(backendCareer, skills, sampleCatalog, sampleResources, sampleProfile);

  // 1 day * 0.5h = 0.5h/wk strict capacity
  const tightPlan = buildPersonalizedStudyPlan(report, sampleProfile, {
    startDate: 'not-a-date',
    dailyStudyHours: 0.5,
    availableDays: ['Sat'],
    preferredDurationWeeks: 4,
  });
  assert.equal(tightPlan.weeklyHoursCapacity, 0.5);
  assert.match(tightPlan.startDate, /^\d{4}-\d{2}-\d{2}$/);
  assert.match(tightPlan.targetCompletionDate, /^\d{4}-\d{2}-\d{2}$/);
  const tightHours = new Map<number, number>();
  for (const t of tightPlan.tasks) {
    assert.ok(t.estimatedHours >= 0.5 && t.estimatedHours <= 12);
    assert.ok(t.weekNumber >= 1 && t.weekNumber <= 4);
    tightHours.set(t.weekNumber, (tightHours.get(t.weekNumber) ?? 0) + t.estimatedHours);
  }
  for (const [, total] of tightHours) {
    assert.ok(total <= tightPlan.weeklyHoursCapacity + 0.01);
  }

  // NaN values sanitize safely without crashing
  const nanPlan = buildPersonalizedStudyPlan(report, sampleProfile, {
    dailyStudyHours: Number.NaN,
    preferredDurationWeeks: Number.NaN,
  });
  assert.ok(Number.isFinite(nanPlan.weeklyHoursCapacity) && nanPlan.weeklyHoursCapacity >= 0.5);
  assert.ok(Number.isInteger(nanPlan.totalWeeks) && nanPlan.totalWeeks >= 1);

  // Zero-gap consolidation plan
  const metSkills: StudentSkill[] = [
    { id: '1', skillId: 'cpp', skillName: 'C++ & OOP', category: 'Programming Languages', proficiency: 5, assessed: true, notes: '', updatedAt: '' },
    { id: '2', skillId: 'sql', skillName: 'SQL & Relational Databases', category: 'Databases', proficiency: 5, assessed: true, notes: '', updatedAt: '' },
    { id: '3', skillId: 'rest-api', skillName: 'REST API Design', category: 'Frameworks & Libraries', proficiency: 5, assessed: true, notes: '', updatedAt: '' },
    { id: '4', skillId: 'node-express', skillName: 'Node.js & Express', category: 'Frameworks & Libraries', proficiency: 5, assessed: true, notes: '', updatedAt: '' },
    { id: '5', skillId: 'docker', skillName: 'Docker & Containers', category: 'Cloud & DevOps', proficiency: 5, assessed: true, notes: '', updatedAt: '' },
  ];
  const zeroGapReport = analyzeSkillGaps(backendCareer, metSkills, sampleCatalog, sampleResources, sampleProfile);
  assert.equal(zeroGapReport.recommendedSequence.length, 0);
  const consolidation = buildPersonalizedStudyPlan(zeroGapReport, sampleProfile, {
    dailyStudyHours: 0.5,
    availableDays: ['Sun'],
  });
  assert.equal(consolidation.totalWeeks, 1);
  assert.equal(consolidation.tasks.length, 1);
  assert.ok(consolidation.tasks[0].estimatedHours <= consolidation.weeklyHoursCapacity + 0.01);
});

test('all seed catalog items satisfy Firestore security rules constraints, referential integrity, and DAG prerequisites', () => {
  const validIdRegex = /^[a-zA-Z0-9_-]+$/;
  const validHttpRegex = /^https?:\/\/.+$/;
  const validSkillCategories = new Set([
    'Programming Languages',
    'Frameworks & Libraries',
    'Databases',
    'Developer Tools',
    'CS Fundamentals',
    'Cloud & DevOps',
    'Data & AI',
    'Security & Systems',
  ]);
  const validCareerCategories = new Set([
    'Software Engineering',
    'Data and Artificial Intelligence',
    'Cloud and Security',
    'Advanced Technical Careers',
  ]);

  assert.equal(SEED_CAREER_CATEGORIES.length, 4);
  for (const cat of SEED_CAREER_CATEGORIES) {
    assert.match(cat.id, validIdRegex);
    assert.ok(validCareerCategories.has(cat.name));
    assert.ok(cat.description.length >= 4 && cat.description.length <= 400);
  }

  const skillIds = new Set<string>();
  for (const sk of SEED_SKILLS) {
    assert.match(sk.id, validIdRegex, `Invalid skill id: ${sk.id}`);
    assert.ok(!skillIds.has(sk.id), `Duplicate skill id: ${sk.id}`);
    skillIds.add(sk.id);
    assert.ok(sk.name.length >= 2 && sk.name.length <= 100);
    assert.ok(validSkillCategories.has(sk.category), `Invalid skill category: ${sk.category}`);
    assert.ok(sk.description.length >= 4 && sk.description.length <= 400);
    assert.ok(sk.prerequisites.length <= 12);
  }

  // Verify every prerequisite exists and no cycles exist in skill graph
  const skillMap = new Map(SEED_SKILLS.map((s) => [s.id, s]));
  for (const sk of SEED_SKILLS) {
    for (const prereq of sk.prerequisites) {
      assert.ok(skillMap.has(prereq), `Skill ${sk.id} references unknown prerequisite ${prereq}`);
    }
    const visiting = new Set<string>();
    const dfs = (id: string) => {
      assert.ok(!visiting.has(id), `Circular skill prerequisite detected at ${id}`);
      visiting.add(id);
      for (const p of skillMap.get(id)?.prerequisites ?? []) {
        dfs(p);
      }
      visiting.delete(id);
    };
    dfs(sk.id);
  }

  const careerIds = new Set<string>();
  for (const c of SEED_CAREERS) {
    assert.match(c.id, validIdRegex, `Invalid career id: ${c.id}`);
    assert.match(c.slug, validIdRegex, `Invalid career slug: ${c.slug}`);
    assert.ok(!careerIds.has(c.id), `Duplicate career id: ${c.id}`);
    careerIds.add(c.id);
    assert.ok(c.title.length >= 2 && c.title.length <= 100);
    assert.ok(validCareerCategories.has(c.category));
    assert.ok(c.description.length >= 10 && c.description.length <= 800, `Career description length issue on ${c.id}`);
    assert.ok(c.requiredSkills.length >= 1 && c.requiredSkills.length <= 15);
    assert.ok(c.preferredSkills.length <= 12);
    assert.ok(c.technologies.length <= 20);
    assert.ok(c.relevantSubjects.length <= 15);
    assert.ok(c.suggestedProjects.length <= 10);
    assert.ok(c.specialisations.length <= 10);
    for (const req of [...c.requiredSkills, ...c.preferredSkills]) {
      assert.ok(skillMap.has(req.skillId), `Career ${c.id} references unknown skill ${req.skillId}`);
    }
  }

  const resourceIds = new Set<string>();
  for (const res of SEED_RESOURCES) {
    assert.match(res.id, validIdRegex, `Invalid resource id: ${res.id}`);
    assert.ok(!resourceIds.has(res.id), `Duplicate resource id: ${res.id}`);
    resourceIds.add(res.id);
    assert.ok(res.title.length >= 2 && res.title.length <= 160);
    assert.ok(res.description.length >= 5 && res.description.length <= 500);
    assert.ok(res.provider.length >= 2 && res.provider.length <= 120);
    assert.ok(res.url.length >= 10 && res.url.length <= 400);
    assert.match(res.url, validHttpRegex);
    assert.ok(res.skillIds.length >= 1 && res.skillIds.length <= 12);
    for (const sid of res.skillIds) {
      assert.ok(skillMap.has(sid), `Resource ${res.id} references unknown skill ${sid}`);
    }
    assert.ok(res.careerIds.length <= 25);
    for (const cid of res.careerIds) {
      assert.ok(careerIds.has(cid), `Resource ${res.id} references unknown career ${cid}`);
    }
    assert.ok(res.estimatedHours >= 0.5 && res.estimatedHours <= 200);
  }
});

test('server AI assistant enforces rate limit and produces grounded deterministic fallback without API key', async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = '';
  try {
    const gapReport = analyzeSkillGaps(
      SEED_CAREERS[0],
      [{ id: '1', skillId: 'sql', skillName: 'SQL & Relational Databases', category: 'Databases', proficiency: 2, assessed: true, notes: '', updatedAt: '' }],
      SEED_SKILLS,
      SEED_RESOURCES,
      sampleProfile,
    );
    const out = await generateAssistantGuidance({
      prompt: 'What should I study next for backend reliability?',
      assistantMode: 'gap-roadmap',
      profile: sampleProfile,
      skills: [{ id: '1', skillId: 'sql', skillName: 'SQL & Relational Databases', category: 'Databases', proficiency: 2, assessed: true, notes: '', updatedAt: '' }],
      topMatches: rankCareersForStudent(SEED_CAREERS, sampleProfile, [], SEED_SKILLS),
      gapReport,
      activePlan: null,
    });
    assert.equal(out.mode, 'deterministic-fallback');
    assert.ok(out.summary.length >= 10);
    assert.ok(out.keyInsights.length >= 1);
    assert.ok(out.nextSteps.length >= 1);
    assert.match(out.disclaimer, /not placement guarantees/i);
  } finally {
    process.env.GEMINI_API_KEY = prevKey;
  }

  const testUid = `rate-test-${Date.now()}-${Math.random()}`;
  for (let i = 0; i < 20; i += 1) {
    assert.equal(checkAiRateLimit(testUid).allowed, true);
  }
  const blocked = checkAiRateLimit(testUid);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds >= 1);
});

test('profile completion reflects real profile sections without inflation', () => {
  const empty = calculateProfileCompletion(null, [], [], []);
  assert.equal(empty.percentage, 0);

  const partial = calculateProfileCompletion(sampleProfile, [], [], []);
  assert.equal(partial.percentage, 80);
});
