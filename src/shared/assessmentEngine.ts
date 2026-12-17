import {
  buildDeterministicSkillQuestions,
  buildFresherDiscoveryQuestions,
  type AssessmentQuestionWithKey,
} from './assessmentBank.ts';
import { computeCareerMatch } from './matching.ts';
import { matchCatalogSkillExactOrAlias, normalizeSkillSlug, resolveEffectiveSkillProficiency } from './skillHelpers.ts';
import type {
  AssessmentDraftAnswer,
  Career,
  ConsolidatedSkillOverview,
  FresherAssessmentReport,
  IndividualAssessmentReport,
  LearningResource,
  ProficiencyLevel,
  RecommendedSkillSuggestion,
  SkillCatalogItem,
  SkillCategory,
  SkillComparisonRow,
  StudentCertification,
  StudentProfile,
  StudentProject,
  StudentSkill,
  TopicScoreBreakdown,
} from './types.ts';

export const ASSESSMENT_ESTIMATE_DISCLAIMER =
  'This SkillMirror assessment provides an educational proficiency estimate based on timed questions and structured responses. It does not replace proctored exams, live practical labs, or verified industry certifications.';

export function mapPercentageToProficiency(
  percentage: number,
  selfDeclaredLevel: ProficiencyLevel = 0,
): ProficiencyLevel {
  if (percentage >= 85) return selfDeclaredLevel >= 5 ? 5 : 4;
  if (percentage >= 70) return 3;
  if (percentage >= 45) return 2;
  return 1;
}

function scoreWrittenRubricAnswer(
  question: AssessmentQuestionWithKey,
  writtenResponse: string,
): number {
  const clean = writtenResponse.trim();
  if (!clean) return 0;

  const minChars = question.minChars ?? 30;
  const lower = clean.toLowerCase();
  const keywords = question.expectedKeywords ?? [];
  const hits = keywords.filter((kw) => lower.includes(kw.toLowerCase())).length;

  let ratio = 0.25;
  if (clean.length >= minChars) ratio += 0.35;
  if (clean.length >= minChars * 2) ratio += 0.15;
  if (hits >= 2) ratio += 0.25;
  else if (hits === 1) ratio += 0.15;

  return Math.min(question.maxPoints, Math.round(question.maxPoints * Math.min(1, ratio)));
}

export function evaluateAssessmentResponses(params: {
  attemptId: string;
  userId: string;
  reportId: string;
  mode: 'skill' | 'fresher';
  skillDocId: string | null;
  skillId: string;
  skillName: string;
  category: string;
  attemptNumber: number;
  selfDeclaredLevel: ProficiencyLevel;
  evidenceLevel: ProficiencyLevel | null;
  questions: AssessmentQuestionWithKey[];
  answers: AssessmentDraftAnswer[];
  startedAt: string;
  submittedAt: string;
  expiredAutoSubmitted: boolean;
  resources: LearningResource[];
}): IndividualAssessmentReport {
  const answerMap = new Map<string, AssessmentDraftAnswer>();
  for (const ans of params.answers) {
    answerMap.set(ans.questionId, ans);
  }

  let rawScore = 0;
  let maxScore = 0;
  const topicBuckets = new Map<string, { earned: number; max: number }>();

  const strengths: string[] = [];
  const weaknesses: string[] = [];
  const knowledgeGaps: string[] = [];
  const areasForImprovement: string[] = [];

  for (const q of params.questions) {
    maxScore += q.maxPoints;
    const ans = answerMap.get(q.id);
    let earned = 0;

    if (q.type === 'written_rubric') {
      earned = scoreWrittenRubricAnswer(q, ans?.writtenResponse ?? '');
      if (earned < q.maxPoints * 0.6) {
        areasForImprovement.push(
          `Expand your applied explanation for "${q.topic}" by explicitly noting core mechanisms and verification checks.`,
        );
      }
    } else if (
      ans?.selectedIndex !== null &&
      ans?.selectedIndex !== undefined &&
      ans.selectedIndex === q.correctIndex
    ) {
      earned = q.maxPoints;
    } else {
      knowledgeGaps.push(`${q.topic}: ${q.explanation}`);
    }

    rawScore += earned;
    const bucket = topicBuckets.get(q.topic) ?? { earned: 0, max: 0 };
    bucket.earned += earned;
    bucket.max += q.maxPoints;
    topicBuckets.set(q.topic, bucket);
  }

  const topicBreakdown: TopicScoreBreakdown[] = [];
  for (const [topic, vals] of topicBuckets.entries()) {
    const pct = vals.max > 0 ? Math.round((vals.earned / vals.max) * 100) : 0;
    const status: TopicScoreBreakdown['status'] =
      pct >= 75 ? 'Strong' : pct >= 50 ? 'Developing' : 'Gap';
    topicBreakdown.push({
      topic,
      earnedPoints: vals.earned,
      maxPoints: vals.max,
      percentage: pct,
      status,
    });
    if (status === 'Strong') {
      strengths.push(`${topic} (${pct}%)`);
    } else if (status === 'Developing') {
      weaknesses.push(`${topic} (${pct}%) — partially demonstrated; practice edge cases`);
    } else {
      weaknesses.push(`${topic} (${pct}%) — foundational review needed`);
    }
  }

  const percentage = maxScore > 0 ? Math.round((rawScore / maxScore) * 100) : 0;
  const assessedLevel = mapPercentageToProficiency(percentage, params.selfDeclaredLevel);

  const startedMs = Date.parse(params.startedAt);
  const submittedMs = Date.parse(params.submittedAt);
  const durationTakenSeconds =
    Number.isFinite(startedMs) && Number.isFinite(submittedMs) && submittedMs >= startedMs
      ? Math.round((submittedMs - startedMs) / 1000)
      : 0;

  if (areasForImprovement.length === 0 && knowledgeGaps.length > 0) {
    areasForImprovement.push(
      `Review missed scenarios in ${topicBreakdown
        .filter((t) => t.status !== 'Strong')
        .map((t) => t.topic)
        .slice(0, 2)
        .join(' and ') || params.skillName} before retaking.`,
    );
  }
  if (strengths.length === 0) {
    strengths.push('Completed baseline attempt cleanly — you now have a measurable starting point.');
  }

  const matchedResources = params.resources
    .filter(
      (r) =>
        r.verified &&
        (r.skillIds.includes(params.skillId) ||
          r.title.toLowerCase().includes(params.skillName.toLowerCase())),
    )
    .slice(0, 3)
    .map((r) => ({
      id: r.id,
      title: r.title,
      provider: r.provider,
      url: r.url,
      difficulty: r.difficulty,
    }));

  const suggestedExercises = [
    `Build a 45-minute scoped mini-exercise focusing on ${
      topicBreakdown.find((t) => t.status !== 'Strong')?.topic ?? params.skillName
    } with written test cases or verification notes.`,
    `Document one mistake or edge case from this assessment in your study notes and re-verify it in a hands-on sample.`,
  ];

  const nextSteps = [
    percentage < 70
      ? `Review the identified ${params.skillName} topic gaps and complete one beginner/intermediate resource before retaking.`
      : `Solidify your ${params.skillName} fluency with a portfolio project so Evidence proficiency matches your Assessed level.`,
    'Inspect how this updated assessed proficiency shifts your Career Matching and Skill-Gap roadmap.',
  ];

  return {
    id: params.reportId,
    userId: params.userId,
    attemptId: params.attemptId,
    mode: params.mode,
    skillDocId: params.skillDocId,
    skillId: params.skillId,
    skillName: params.skillName,
    category: params.category,
    attemptNumber: params.attemptNumber,
    completedAt: params.submittedAt,
    durationTakenSeconds,
    expiredAutoSubmitted: params.expiredAutoSubmitted,
    rawScore,
    maxScore,
    percentage,
    assessedLevel,
    selfDeclaredLevel: params.selfDeclaredLevel,
    evidenceLevel: params.evidenceLevel,
    topicBreakdown,
    strengths,
    weaknesses,
    knowledgeGaps,
    areasForImprovement,
    suggestedExercises,
    recommendedResources: matchedResources,
    nextSteps,
    aiExplanation: null,
    generationSource: 'deterministic',
    disclaimer: ASSESSMENT_ESTIMATE_DISCLAIMER,
  };
}

export function buildFresherDiscoveryReport(params: {
  reportId: string;
  attemptId: string;
  userId: string;
  profile: StudentProfile | null;
  individualReport: IndividualAssessmentReport;
  skillsCatalog: SkillCatalogItem[];
  careers: Career[];
}): FresherAssessmentReport {
  const { individualReport, profile, skillsCatalog, careers } = params;
  const dept = (profile?.department || 'Engineering').toLowerCase();
  const interests = (profile?.technicalInterests ?? []).join(' ').toLowerCase();

  const suggestions: RecommendedSkillSuggestion[] = [];
  const pushSuggestion = (
    name: string,
    category: SkillCategory,
    priority: RecommendedSkillSuggestion['priority'],
    reason: string,
    suggestedLevel: ProficiencyLevel = 0,
  ) => {
    const matched = matchCatalogSkillExactOrAlias(name, skillsCatalog);
    const skillId = matched?.id ?? normalizeSkillSlug(name);
    if (suggestions.some((s) => s.skillId === skillId)) return;
    suggestions.push({
      skillId,
      skillName: matched?.name ?? name,
      category: matched?.category ?? category,
      isCustom: !matched,
      mappedCatalogSkillId: matched?.id ?? null,
      suggestedLevel,
      reason,
      priority,
    });
  };

  // Universal engineering + problem-solving starter bundle
  pushSuggestion(
    'Problem Solving & Decomposition',
    'Research & Analytical',
    'Core Foundation',
    'Helps turn unfamiliar problems into step-by-step solvable milestones.',
    individualReport.percentage >= 70 ? 2 : 1,
  );
  pushSuggestion(
    'Git & Version Control',
    'Developer Tools',
    'Core Foundation',
    'Essential for backing up coursework, labs, and collaborating cleanly.',
    0,
  );
  pushSuggestion(
    'Technical Communication',
    'Communication & Soft Skills',
    'Core Foundation',
    'Supports clear project documentation, viva explanations, and teamwork.',
    1,
  );

  // Branch & interest tailoring
  if (/data|ai|ml|stat|math/.test(dept + ' ' + interests)) {
    pushSuggestion(
      'Python',
      'Programming Languages',
      'Recommended Next',
      'Beginner-friendly programming language widely used in data analysis and AI.',
      0,
    );
    pushSuggestion(
      'SQL & Relational Databases',
      'Databases',
      'Recommended Next',
      'Structured querying forms the backbone of data science and backend software.',
      0,
    );
  } else if (/web|frontend|ui|ux|design/.test(dept + ' ' + interests)) {
    pushSuggestion(
      'HTML5, CSS3 & Accessibility',
      'Frameworks & Libraries',
      'Recommended Next',
      'Visual building block for responsive web interfaces.',
      0,
    );
    pushSuggestion(
      'JavaScript (ES6+)',
      'Programming Languages',
      'Interest Aligned',
      'Core language for interactive web applications.',
      0,
    );
  } else {
    pushSuggestion(
      'Python',
      'Programming Languages',
      'Recommended Next',
      'Approachable first language for learning programming logic cleanly.',
      0,
    );
    pushSuggestion(
      'C / C++ & OOP',
      'Programming Languages',
      'Recommended Next',
      'Common foundational engineering coursework language for logic and memory.',
      0,
    );
    pushSuggestion(
      'SQL & Relational Databases',
      'Databases',
      'Interest Aligned',
      'Practical data-modeling skill relevant across nearly all engineering branches.',
      0,
    );
  }

  const suitableCareers = careers
    .map((c) => {
      const m = computeCareerMatch(c, profile, [], skillsCatalog, [], []);
      return {
        careerId: c.id,
        careerTitle: c.title,
        score: m.matchScore,
        reason: `${c.category}: aligns with your ${profile?.department || 'academic'} context and beginner exploration path.`,
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(({ careerId, careerTitle, reason }) => ({ careerId, careerTitle, reason }));

  const knowledgeSummary =
    individualReport.percentage >= 75
      ? `Great starting clarity! You scored ${individualReport.percentage}% on the fresher discovery check (${profile?.academicYear || 'Student'}, ${profile?.department || 'General'}), showing strong logical and analytical readiness to begin structured skill building.`
      : `Welcome! You scored ${individualReport.percentage}% on your starting discovery baseline (${profile?.academicYear || 'Student'}, ${profile?.department || 'General'}). Every engineer starts at the beginning—your responses show clear curiosity and a solid starting point for step-by-step growth.`;

  return {
    id: params.reportId,
    userId: params.userId,
    attemptId: params.attemptId,
    completedAt: individualReport.completedAt,
    expiredAutoSubmitted: individualReport.expiredAutoSubmitted,
    rawScore: individualReport.rawScore,
    maxScore: individualReport.maxScore,
    percentage: individualReport.percentage,
    topicBreakdown: individualReport.topicBreakdown,
    knowledgeSummary,
    strengths: individualReport.strengths,
    growthAreas: individualReport.weaknesses,
    recommendedSkills: suggestions,
    learningSequence: [
      'Week 1–2: Practice foundational logic, Problem Decomposition, and Git basics (30–45 mins/day).',
      `Week 3–4: Start one beginner programming or domain skill (${suggestions[3]?.skillName ?? 'Python'}) with small guided exercises.`,
      'Week 5+: Take a short individual skill assessment in SkillMirror to measure your progress.',
    ],
    suitableCareers,
    nextSteps: [
      'Review the suggested starter skills below: Accept the ones you want to explore, edit categories/levels, or add your own custom skills.',
      'Open Study Planner to turn your chosen beginner skills into a realistic weekly schedule.',
    ],
    adoptedSkillIds: [],
    rejectedSkillIds: [],
    aiExplanation: individualReport.aiExplanation,
    disclaimer: ASSESSMENT_ESTIMATE_DISCLAIMER,
  };
}

export function buildConsolidatedSkillOverview(
  skills: StudentSkill[],
  reports: IndividualAssessmentReport[],
  projects: StudentProject[],
  certifications: StudentCertification[],
): ConsolidatedSkillOverview {
  const latestReportBySkill = new Map<string, IndividualAssessmentReport>();
  for (const r of reports) {
    if (r.mode !== 'skill') continue;
    const prev = latestReportBySkill.get(r.skillId);
    if (!prev || r.completedAt > prev.completedAt) {
      latestReportBySkill.set(r.skillId, r);
    }
  }

  let assessedCount = 0;
  let selfDeclaredOnlyCount = 0;
  let unassessedCount = 0;
  let customSkillsCount = 0;

  let sumSelf = 0;
  let countSelf = 0;
  let sumAssessed = 0;
  let countAssessed = 0;
  let sumEvidence = 0;
  let countEvidence = 0;

  const comparisons: SkillComparisonRow[] = skills.map((sk) => {
    const resolved = resolveEffectiveSkillProficiency(sk);
    const report = latestReportBySkill.get(sk.skillId) ?? null;
    const assessedLevel =
      sk.assessedLevel !== undefined && sk.assessedLevel !== null
        ? sk.assessedLevel
        : report?.assessedLevel ?? null;
    const selfDeclaredLevel = resolved.selfDeclaredLevel;
    const evidenceLevel = sk.evidenceLevel ?? null;

    let status: SkillComparisonRow['status'] = 'Not Sure / Unassessed';
    if (assessedLevel !== null && assessedLevel > 0) {
      status = 'Assessed';
      assessedCount += 1;
      sumAssessed += assessedLevel;
      countAssessed += 1;
    } else if (selfDeclaredLevel > 0) {
      status = 'Self-Declared Only';
      selfDeclaredOnlyCount += 1;
    } else {
      unassessedCount += 1;
    }

    if (selfDeclaredLevel > 0) {
      sumSelf += selfDeclaredLevel;
      countSelf += 1;
    }
    if (evidenceLevel !== null && evidenceLevel > 0) {
      sumEvidence += evidenceLevel;
      countEvidence += 1;
    }
    if (sk.isCustom) customSkillsCount += 1;

    return {
      skillDocId: sk.id,
      skillId: sk.skillId,
      skillName: sk.skillName,
      category: sk.category,
      isCustom: Boolean(sk.isCustom),
      selfDeclaredLevel,
      assessedLevel,
      evidenceLevel,
      effectiveLevel: resolved.effectiveLevel,
      status,
      latestPercentage: report?.percentage ?? null,
      attemptsCount: sk.assessmentAttemptsCount ?? (report ? report.attemptNumber : 0),
      lastAssessedAt: sk.lastAssessedAt ?? report?.completedAt ?? null,
      latestReportId: sk.latestReportId ?? report?.id ?? null,
    };
  });

  const topStrengths = comparisons
    .filter((c) => c.effectiveLevel >= 3)
    .sort((a, b) => b.effectiveLevel - a.effectiveLevel)
    .slice(0, 4)
    .map((c) => `${c.skillName} (Effective L${c.effectiveLevel}/5)`);

  const priorityActions: string[] = [];
  const needAssessment = comparisons.filter((c) => c.status !== 'Assessed');
  if (needAssessment.length > 0) {
    priorityActions.push(
      `Complete timed skill assessments for ${needAssessment
        .slice(0, 3)
        .map((c) => c.skillName)
        .join(', ')} to verify self-declared or unassessed skills.`,
    );
  }
  if (projects.length === 0 && certifications.length === 0 && skills.length > 0) {
    priorityActions.push(
      'Add academic/personal projects or certifications in Profile to populate your Evidence proficiency track.',
    );
  }
  if (skills.length === 0) {
    priorityActions.push(
      'Add your existing skills in Profile & Skills, or take the Fresher Discovery Assessment if you are starting from scratch.',
    );
  }

  return {
    totalSkills: skills.length,
    assessedCount,
    selfDeclaredOnlyCount,
    unassessedCount,
    customSkillsCount,
    avgSelfDeclared: countSelf > 0 ? Number((sumSelf / countSelf).toFixed(2)) : 0,
    avgAssessed: countAssessed > 0 ? Number((sumAssessed / countAssessed).toFixed(2)) : 0,
    avgEvidence: countEvidence > 0 ? Number((sumEvidence / countEvidence).toFixed(2)) : 0,
    comparisons,
    topStrengths,
    priorityActions,
    disclaimer: ASSESSMENT_ESTIMATE_DISCLAIMER,
  };
}

export interface AdaptiveAssessmentContext {
  attemptNumber: number;
  priorAveragePercentage: number | null;
  lastPercentage: number | null;
  weakTopics: string[];
  strongTopics: string[];
  recommendedDifficulty: 'Foundational' | 'Intermediate' | 'Advanced';
  adaptiveSummary: string;
}

export function computeAdaptiveAssessmentContext(params: {
  skillId: string;
  skillName: string;
  profile: StudentProfile | null;
  previousReports: IndividualAssessmentReport[];
  confirmedCareerTitle?: string | null;
  selfDeclaredLevel?: ProficiencyLevel;
}): AdaptiveAssessmentContext {
  const { skillId, skillName, profile, previousReports, confirmedCareerTitle, selfDeclaredLevel = 0 } = params;
  const skillReports = previousReports
    .filter((r) => r.mode === 'skill' && r.skillId === skillId)
    .sort((a, b) => b.completedAt.localeCompare(a.completedAt));

  const attemptNumber = skillReports.length + 1;
  const latest = skillReports[0] ?? null;
  const priorAveragePercentage =
    skillReports.length > 0
      ? Math.round(skillReports.reduce((sum, r) => sum + r.percentage, 0) / skillReports.length)
      : null;

  const weakTopicSet = new Set<string>();
  const strongTopicSet = new Set<string>();
  for (const r of skillReports.slice(0, 3)) {
    for (const tb of r.topicBreakdown) {
      if (tb.status === 'Gap' || tb.status === 'Developing') {
        weakTopicSet.add(tb.topic);
      } else if (tb.status === 'Strong') {
        strongTopicSet.add(tb.topic);
      }
    }
  }
  const weakTopics = Array.from(weakTopicSet).slice(0, 4);
  const strongTopics = Array.from(strongTopicSet).slice(0, 4);

  let recommendedDifficulty: AdaptiveAssessmentContext['recommendedDifficulty'] = 'Foundational';
  if (latest) {
    if (latest.percentage >= 80) recommendedDifficulty = 'Advanced';
    else if (latest.percentage >= 50) recommendedDifficulty = 'Intermediate';
    else recommendedDifficulty = 'Foundational';
  } else if (selfDeclaredLevel >= 4) {
    recommendedDifficulty = 'Advanced';
  } else if (selfDeclaredLevel >= 2) {
    recommendedDifficulty = 'Intermediate';
  }

  const academicBadge = [profile?.department, profile?.academicYear].filter(Boolean).join(', ');
  const parts: string[] = [];
  if (latest) {
    parts.push(
      `Attempt #${attemptNumber} for ${skillName} (last score: ${latest.percentage}%, target difficulty: ${recommendedDifficulty}).`,
    );
    if (weakTopics.length > 0) {
      parts.push(`Prioritizing previously weak areas: ${weakTopics.slice(0, 3).join(', ')}.`);
    }
  } else {
    parts.push(
      `Baseline personalized check for ${skillName} calibrated to ${recommendedDifficulty} level${academicBadge ? ` (${academicBadge})` : ''}.`,
    );
  }
  if (confirmedCareerTitle) {
    parts.push(`Aligned with your target role: ${confirmedCareerTitle}.`);
  }

  return {
    attemptNumber,
    priorAveragePercentage,
    lastPercentage: latest?.percentage ?? null,
    weakTopics,
    strongTopics,
    recommendedDifficulty,
    adaptiveSummary: parts.join(' '),
  };
}

export { buildDeterministicSkillQuestions, buildFresherDiscoveryQuestions };

