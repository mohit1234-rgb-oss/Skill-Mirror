import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildConsolidatedSkillOverview,
  buildDeterministicSkillQuestions,
  buildFresherDiscoveryQuestions,
  buildFresherDiscoveryReport,
  evaluateAssessmentResponses,
  mapPercentageToProficiency,
} from './assessmentEngine.ts';
import {
  hasDomainQuestionBank,
  stripQuestionKeys,
} from './assessmentBank.ts';
import { SEED_CAREERS, SEED_RESOURCES, SEED_SKILLS } from './seedData.ts';
import {
  computeEvidenceForSkill,
  findDuplicateSkill,
  inferSkillCategory,
  matchCatalogSkillExactOrAlias,
  resolveEffectiveSkillProficiency,
} from './skillHelpers.ts';
import type { StudentProfile, StudentSkill } from './types.ts';

const baseProfile: StudentProfile = {
  userId: 'stu-test',
  fullName: 'Riya Deshmukh',
  email: 'riya@mitaoe.ac.in',
  phone: '+91 9876543210',
  location: 'Pune, Maharashtra',
  bio: 'Second year engineering student exploring software and data systems.',
  photoUrl: '',
  graduationYear: '2028',
  college: 'MIT Academy of Engineering',
  department: 'Computer Engineering',
  degree: 'B.Tech',
  academicYear: 'Second Year (SY)',
  semester: 'Semester 4',
  cgpaOrPercentage: '8.7',
  relevantSubjects: ['Data Structures', 'DBMS'],
  technicalInterests: ['Backend APIs', 'Machine Learning'],
  preferredDomains: ['Software Engineering'],
  careerObjectives: 'Build strong software engineering fundamentals',
  learningPreferences: ['Official Documentation'],
  dailyStudyHours: 2,
  availableDays: ['Mon', 'Wed', 'Fri'],
  preferredDurationWeeks: 6,
  targetCompletionDate: '',
  onboardingCompleted: true,
  onboardingStep: 5,
  updatedAt: '2026-12-01T00:00:00Z',
};

test('skillHelpers: duplicate detection and conservative catalog mapping prevent collisions', () => {
  const existing: StudentSkill[] = [
    {
      id: 'python',
      skillId: 'python',
      skillName: 'Python',
      category: 'Programming Languages',
      proficiency: 3,
      assessed: true,
      notes: '',
      updatedAt: '2026-12-01T00:00:00Z',
    },
    {
      id: 'public-speaking',
      skillId: 'public-speaking',
      skillName: 'Public Speaking',
      category: 'Communication & Soft Skills',
      proficiency: 2,
      assessed: true,
      notes: '',
      isCustom: true,
      updatedAt: '2026-12-01T00:00:00Z',
    },
  ];

  assert.ok(findDuplicateSkill(existing, '  python  '));
  assert.ok(findDuplicateSkill(existing, 'PUBLIC SPEAKING'));
  assert.equal(findDuplicateSkill(existing, 'Python', 'python'), null);
  assert.equal(findDuplicateSkill(existing, 'Financial Modelling'), null);

  assert.equal(matchCatalogSkillExactOrAlias('PostgreSQL', SEED_SKILLS)?.id, 'sql');
  assert.equal(matchCatalogSkillExactOrAlias('C++', SEED_SKILLS)?.id, 'c-cpp');
  assert.equal(matchCatalogSkillExactOrAlias('Financial Modelling', SEED_SKILLS), null);

  assert.equal(inferSkillCategory('Public Speaking', SEED_SKILLS), 'Communication & Soft Skills');
  assert.equal(inferSkillCategory('Figma UI Prototyping', SEED_SKILLS), 'Design & Product');
});

test('skillHelpers: computeEvidenceForSkill calculates independent evidence track from projects & certs', () => {
  const projects = [
    {
      id: 'p1',
      title: 'Campus SQL Explorer',
      description: 'Built relational queries in PostgreSQL',
      techStack: ['PostgreSQL', 'Node.js'],
      role: 'Backend',
      url: '',
      createdAt: '2026-12-01T00:00:00Z',
    },
    {
      id: 'p2',
      title: 'Analytics Warehouse',
      description: 'Indexed SQL joins for student analytics',
      techStack: ['SQL', 'Python'],
      role: 'Data',
      url: '',
      createdAt: '2026-12-02T00:00:00Z',
    },
  ];
  const certs = [
    {
      id: 'c1',
      title: 'SQL Database Specialization',
      issuer: 'NPTEL',
      issuedDate: '2026',
      credentialUrl: '',
      createdAt: '2026-12-03T00:00:00Z',
    },
  ];

  const ev = computeEvidenceForSkill('SQL & Relational Databases', 'sql', projects, certs);
  assert.equal(ev.evidenceCount, 3);
  assert.equal(ev.evidenceLevel, 4);

  const noneEv = computeEvidenceForSkill('Kubernetes', 'kubernetes', projects, certs);
  assert.equal(noneEv.evidenceCount, 0);
  assert.equal(noneEv.evidenceLevel, null);
});

test('assessmentBank & Engine: strips secret answer keys from client questions and scores deterministically', () => {
  const withKeys = buildDeterministicSkillQuestions('sql', 'SQL & Relational Databases', 'Databases', 3, 'sql');
  assert.equal(withKeys.length, 5);

  const publicOnly = stripQuestionKeys(withKeys);
  assert.equal('correctIndex' in publicOnly[0], false);
  assert.equal('expectedKeywords' in publicOnly[4], false);

  // Full correct answers + strong written response
  const perfectAnswers = withKeys.map((q) =>
    q.type === 'written_rubric'
      ? {
          questionId: q.id,
          writtenResponse:
            'Create an enrollments junction table with student_id and course_id foreign keys, a composite primary key, and ON DELETE CASCADE integrity.',
        }
      : { questionId: q.id, selectedIndex: q.correctIndex ?? 0 },
  );

  const report = evaluateAssessmentResponses({
    attemptId: 'att-1',
    userId: 'stu-test',
    reportId: 'rep-1',
    mode: 'skill',
    skillDocId: 'sql',
    skillId: 'sql',
    skillName: 'SQL & Relational Databases',
    category: 'Databases',
    attemptNumber: 1,
    selfDeclaredLevel: 3,
    evidenceLevel: 2,
    questions: withKeys,
    answers: perfectAnswers,
    startedAt: '2026-12-10T10:00:00Z',
    submittedAt: '2026-12-10T10:05:30Z',
    expiredAutoSubmitted: false,
    resources: SEED_RESOURCES,
  });

  assert.equal(report.percentage, 100);
  assert.equal(report.assessedLevel, 4);
  assert.equal(report.selfDeclaredLevel, 3);
  assert.equal(report.evidenceLevel, 2);
  assert.equal(report.durationTakenSeconds, 330);
  assert.ok(report.recommendedResources.length >= 1);
  assert.equal(mapPercentageToProficiency(90, 5), 5);
  assert.equal(mapPercentageToProficiency(30, 3), 1);
});

test('assessmentEngine: custom non-programming skill & fresher discovery work honestly', () => {
  const commQuestions = buildDeterministicSkillQuestions(
    'public-speaking',
    'Public Speaking',
    'Communication & Soft Skills',
    2,
    null,
  );
  assert.equal(commQuestions.length, 5);
  assert.ok(commQuestions.some((q) => q.prompt.includes('Public Speaking')));

  const fresherQs = buildFresherDiscoveryQuestions(baseProfile);
  assert.equal(fresherQs.length, 5);
  const partialAnswers = fresherQs.map((q, idx) =>
    q.type === 'written_rubric'
      ? {
          questionId: q.id,
          writtenResponse: 'I want to learn how APIs work and practice by building a small project step by step.',
        }
      : { questionId: q.id, selectedIndex: idx < 3 ? q.correctIndex ?? 0 : ((q.correctIndex ?? 0) + 1) % 4 },
  );

  const ind = evaluateAssessmentResponses({
    attemptId: 'att-fr-1',
    userId: 'stu-test',
    reportId: 'fr-1',
    mode: 'fresher',
    skillDocId: null,
    skillId: 'fresher-discovery',
    skillName: 'Fresher Baseline Discovery',
    category: 'Research & Analytical',
    attemptNumber: 1,
    selfDeclaredLevel: 0,
    evidenceLevel: null,
    questions: fresherQs,
    answers: partialAnswers,
    startedAt: '2026-12-10T10:00:00Z',
    submittedAt: '2026-12-10T10:04:00Z',
    expiredAutoSubmitted: false,
    resources: SEED_RESOURCES,
  });

  const fresherReport = buildFresherDiscoveryReport({
    reportId: 'fr-1',
    attemptId: 'att-fr-1',
    userId: 'stu-test',
    profile: baseProfile,
    individualReport: ind,
    skillsCatalog: SEED_SKILLS,
    careers: SEED_CAREERS,
  });

  assert.ok(fresherReport.recommendedSkills.length >= 4);
  assert.ok(fresherReport.suitableCareers.length === 3);
  assert.ok(fresherReport.knowledgeSummary.includes('%'));
});

test('assessmentEngine: consolidated skill overview separates 3 tracks and unassessed status cleanly', () => {
  const skills: StudentSkill[] = [
    {
      id: 'python',
      skillId: 'python',
      skillName: 'Python',
      category: 'Programming Languages',
      proficiency: 4,
      assessed: true,
      notes: '',
      selfDeclaredLevel: 3,
      selfDeclaredTag: 'Intermediate',
      assessedLevel: 4,
      evidenceLevel: 3,
      assessmentAttemptsCount: 1,
      updatedAt: '2026-12-10T10:05:00Z',
    },
    {
      id: 'public-speaking',
      skillId: 'public-speaking',
      skillName: 'Public Speaking',
      category: 'Communication & Soft Skills',
      proficiency: 2,
      assessed: true,
      notes: '',
      isCustom: true,
      selfDeclaredLevel: 2,
      selfDeclaredTag: 'Beginner',
      assessedLevel: null,
      evidenceLevel: null,
      updatedAt: '2026-12-10T10:05:00Z',
    },
    {
      id: 'docker',
      skillId: 'docker',
      skillName: 'Docker',
      category: 'Cloud & DevOps',
      proficiency: 0,
      assessed: false,
      notes: '',
      selfDeclaredLevel: 0,
      selfDeclaredTag: 'Not Sure',
      assessedLevel: null,
      evidenceLevel: null,
      updatedAt: '2026-12-10T10:05:00Z',
    },
  ];

  const overview = buildConsolidatedSkillOverview(skills, [], [], []);
  assert.equal(overview.totalSkills, 3);
  assert.equal(overview.assessedCount, 1);
  assert.equal(overview.selfDeclaredOnlyCount, 1);
  assert.equal(overview.unassessedCount, 1);
  assert.equal(overview.customSkillsCount, 1);
  assert.equal(overview.avgSelfDeclared, 2.5);
  assert.equal(overview.avgAssessed, 4);

  const dockerResolved = resolveEffectiveSkillProficiency(skills[2]);
  assert.equal(dockerResolved.assessed, false);
  assert.equal(dockerResolved.effectiveLevel, 0);
});

test('assessmentBank: covers all 21 core domain skills authentically and routes unbanked skills cleanly', () => {
  const expectedDomainSkills = [
    'c-cpp',
    'python',
    'java',
    'typescript',
    'javascript',
    'sql',
    'dsa',
    'react',
    'html-css',
    'rest-api',
    'node-express',
    'docker',
    'git',
    'linux-cli',
    'os-fundamentals',
    'computer-networks',
    'app-security',
    'machine-learning',
    'data-analysis',
    'system-design',
    'testing-qa',
  ];

  for (const id of expectedDomainSkills) {
    assert.equal(hasDomainQuestionBank(id, null), true, `Expected domain bank for ${id}`);
    const bank = buildDeterministicSkillQuestions(id, id, 'Programming Languages', 2, id);
    assert.equal(bank.length, 5, `Expected 5 questions in ${id}`);
    assert.equal(bank[4].type, 'written_rubric', `Expected written_rubric #5 in ${id}`);
    assert.ok(!bank[0].id.startsWith('gen-'), `Expected domain-specific bank (not generic fallback) for ${id}`);
  }

  // Distinct domain banks generate distinct prompts (Java vs Python vs SQL)
  const javaQs = buildDeterministicSkillQuestions('java', 'Java', 'Programming Languages', 2, 'java');
  const pythonQs = buildDeterministicSkillQuestions('python', 'Python', 'Programming Languages', 2, 'python');
  assert.notEqual(javaQs[0].prompt, pythonQs[0].prompt);

  // Unbanked catalog & custom skills correctly return false so Gemini adaptive generation activates
  assert.equal(hasDomainQuestionBank('rust', 'rust'), false);
  assert.equal(hasDomainQuestionBank('public-speaking', null), false);
});

