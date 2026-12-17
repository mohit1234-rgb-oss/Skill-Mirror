import { resolveEffectiveSkillProficiency } from './skillHelpers.ts';
import type {
  Career,
  CareerPreferences,
  IndustrySkillRadarReport,
  OptionalProfileSection,
  ProjectBlueprint,
  ProjectDifficulty,
  SkillGapReport,
  StudentCertification,
  StudentProfile,
  StudentProject,
  StudentSkill,
} from './types.ts';

export function determineRecommendedProjectDifficulty(
  studentSkills: StudentSkill[],
  gapReport: SkillGapReport,
): ProjectDifficulty {
  const assessedCount = studentSkills.filter(
    (s) => resolveEffectiveSkillProficiency(s).assessed && resolveEffectiveSkillProficiency(s).effectiveLevel > 0,
  ).length;
  if (assessedCount <= 1 || gapReport.overallMatchScore < 35) return 'Foundational';
  if (assessedCount >= 4 && gapReport.overallMatchScore >= 65) return 'Portfolio-Grade';
  return 'Intermediate';
}

export function generateCareerProjectBlueprint(params: {
  blueprintId: string;
  userId: string;
  career: Career;
  profile: StudentProfile | null;
  studentSkills: StudentSkill[];
  gapReport: SkillGapReport;
  radarReport?: IndustrySkillRadarReport | null;
  difficultyOverride?: ProjectDifficulty;
}): ProjectBlueprint {
  const { blueprintId, userId, career, profile, studentSkills, gapReport, radarReport, difficultyOverride } = params;
  const difficulty = difficultyOverride ?? determineRecommendedProjectDifficulty(studentSkills, gapReport);

  const missingOrWeak = gapReport.recommendedSequence
    .slice(0, 4)
    .map((g) => g.skillName);
  const radarEmerging = (radarReport?.emergingSkills ?? [])
    .slice(0, 2)
    .map((e) => e.skillName);
  const targetSkills = Array.from(
    new Set([
      ...missingOrWeak,
      ...radarEmerging,
      ...(missingOrWeak.length === 0 ? career.technologies.slice(0, 3) : []),
    ]),
  ).slice(0, 6);

  const recommendedStack = Array.from(
    new Set([
      ...career.technologies.slice(0, difficulty === 'Foundational' ? 3 : 5),
      ...targetSkills.slice(0, 3),
    ]),
  ).slice(0, 8);

  const suggestedBaseTitle =
    career.suggestedProjects[0] ??
    `${career.title} Capstone Application`;

  const domainTag = profile?.technicalInterests[0] || profile?.department || career.category;
  const title =
    difficulty === 'Foundational'
      ? `Guided Starter: ${suggestedBaseTitle}`
      : difficulty === 'Portfolio-Grade'
        ? `Production-Grade ${suggestedBaseTitle} (${domainTag})`
        : `${suggestedBaseTitle} — ${domainTag} Edition`;

  const problemStatement =
    difficulty === 'Foundational'
      ? `Design and implement a clean, scoped ${career.title} project focusing on ${targetSkills.slice(0, 3).join(', ') || career.title}. Prioritize correctness, clear README documentation, and unit verification over complex infrastructure.`
      : `Architect an end-to-end ${career.title} solution tailored to ${domainTag} that exercises ${targetSkills.join(', ')}, enforces input validation and automated tests, and demonstrates real-world problem solving for recruiter review.`;

  const nowIso = new Date().toISOString();

  return {
    id: blueprintId,
    userId,
    careerId: career.id,
    careerTitle: career.title,
    title: title.slice(0, 140),
    problemStatement: problemStatement.slice(0, 800),
    targetSkills: targetSkills.length > 0 ? targetSkills : [career.title],
    recommendedStack,
    milestones: [
      {
        id: 'm1',
        title: 'Architecture & Data Contract',
        deliverable: `Define problem scope, component boundaries, and schema for ${recommendedStack.slice(0, 3).join(', ')}.`,
        completed: false,
      },
      {
        id: 'm2',
        title: 'Core Functional Implementation',
        deliverable: `Build the primary working module exercising ${targetSkills[0] ?? career.title} with clean error handling.`,
        completed: false,
      },
      {
        id: 'm3',
        title: 'Validation, Tests & Edge Cases',
        deliverable: `Write automated checks and verify edge-case inputs and failure states.`,
        completed: false,
      },
      {
        id: 'm4',
        title: 'Deployment, README & Evidence Capture',
        deliverable: `Publish repository/demo link with architecture notes and add verified link to your SkillMirror Portfolio.`,
        completed: false,
      },
    ],
    expectedOutcomes: [
      `Demonstrates measurable applied fluency in ${targetSkills.slice(0, 3).join(', ') || career.title}.`,
      `Produces concrete portfolio evidence with verifiable code, test notes, and problem-solving rationale.`,
      difficulty === 'Portfolio-Grade'
        ? 'Interview-ready architecture walkthrough and system trade-off talking points.'
        : 'Strong foundation ready to expand into advanced capstone work.',
    ],
    difficulty,
    status: 'planned',
    linkedProjectId: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export interface PortfolioSummary {
  headline: string;
  tagline: string;
  assessedSkills: StudentSkill[];
  verifiedProjects: StudentProject[];
  completedBlueprints: ProjectBlueprint[];
  certifications: StudentCertification[];
  visibleOptionalSections: OptionalProfileSection[];
  readinessPercentage: number;
  missingElements: string[];
}

export function buildVerifiedPortfolioSummary(params: {
  profile: StudentProfile | null;
  skills: StudentSkill[];
  projects: StudentProject[];
  blueprints: ProjectBlueprint[];
  certifications: StudentCertification[];
  optionalSections: OptionalProfileSection[];
  careerPreferences: CareerPreferences | null;
}): PortfolioSummary {
  const {
    profile,
    skills,
    projects,
    blueprints,
    certifications,
    optionalSections,
    careerPreferences,
  } = params;

  const assessedSkills = skills.filter((s) => {
    const res = resolveEffectiveSkillProficiency(s);
    return res.assessed && res.effectiveLevel > 0;
  });

  const completedBlueprints = blueprints.filter((b) => b.status === 'completed');
  // Strictly respect per-section visibility ('visible' only, never leak 'private' sections)
  const visibleOptionalSections = optionalSections.filter((s) => s.visibility === 'visible');

  const headline =
    careerPreferences?.selectedCareerTitle
      ? `${profile?.fullName || 'Student'} · Aspiring ${careerPreferences.selectedCareerTitle}`
      : `${profile?.fullName || 'Student'} · ${profile?.department || 'Engineering'} Portfolio`;

  const tagline =
    careerPreferences?.portfolioTagline?.trim() ||
    profile?.bio?.trim() ||
    profile?.careerObjectives?.trim() ||
    '';

  const checks: Array<{ ok: boolean; missingLabel: string }> = [
    { ok: Boolean(tagline), missingLabel: 'Add a short introduction or portfolio tagline' },
    { ok: assessedSkills.length >= 2, missingLabel: 'Assess at least 2 skills via SkillMirror assessments' },
    { ok: projects.length >= 1 || completedBlueprints.length >= 1, missingLabel: 'Add or complete at least 1 real project' },
    {
      ok: certifications.length >= 1 || visibleOptionalSections.some((s) => s.templateKey === 'links' && s.entries.length > 0),
      missingLabel: 'Add GitHub/LinkedIn links or a verified certification',
    },
  ];

  const metCount = checks.filter((c) => c.ok).length;
  const readinessPercentage = Math.round((metCount / checks.length) * 100);
  const missingElements = checks.filter((c) => !c.ok).map((c) => c.missingLabel);

  return {
    headline,
    tagline,
    assessedSkills,
    verifiedProjects: projects,
    completedBlueprints,
    certifications,
    visibleOptionalSections,
    readinessPercentage,
    missingElements,
  };
}
