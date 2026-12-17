import type {
  Career,
  CareerMatchResult,
  ProfileCompletionResult,
  SkillAlignmentDetail,
  SkillCatalogItem,
  StudentCertification,
  StudentProfile,
  StudentProject,
  StudentSkill,
} from './types.ts';
import { resolveEffectiveSkillProficiency } from './skillHelpers.ts';

export const ALIGNMENT_DISCLAIMER =
  'Estimated profile-to-career alignment calculated deterministically from your current skills, interests, and academic background. Not a guarantee of placement or employment.';

function normalizeToken(value: string): string {
  return value.trim().toLowerCase();
}

function buildEffectiveSkillLookup(studentSkills: StudentSkill[]): Map<string, StudentSkill> {
  const skillMap = new Map<string, StudentSkill>();
  const register = (key: string, candidate: StudentSkill) => {
    const resolvedCand = resolveEffectiveSkillProficiency(candidate);
    const normalized: StudentSkill = {
      ...candidate,
      proficiency: resolvedCand.effectiveLevel,
      assessed: resolvedCand.assessed,
    };
    const existing = skillMap.get(key);
    if (!existing) {
      skillMap.set(key, normalized);
      return;
    }
    if (
      Number(normalized.assessed) > Number(existing.assessed) ||
      normalized.proficiency > existing.proficiency
    ) {
      skillMap.set(key, normalized);
    }
  };

  for (const skill of studentSkills) {
    register(skill.skillId, skill);
    if (skill.mappedCatalogSkillId) {
      register(skill.mappedCatalogSkillId, skill);
    }
  }
  return skillMap;
}

export function calculateProfileCompletion(
  profile: StudentProfile | null,
  skills: StudentSkill[],
  projects: StudentProject[],
  certifications: StudentCertification[],
): ProfileCompletionResult {
  if (!profile) {
    return {
      percentage: 0,
      completedSections: [],
      missingSections: [
        'Personal & academic details',
        'Technical skills (at least 3 assessed)',
        'Technical interests & career objectives',
        'Weekly study availability',
        'Projects or certifications',
      ],
    };
  }

  const completedSections: string[] = [];
  const missingSections: string[] = [];

  const hasAcademic =
    Boolean(profile.fullName.trim()) &&
    Boolean(profile.college.trim()) &&
    Boolean(profile.department.trim()) &&
    Boolean(profile.degree.trim()) &&
    Boolean(profile.academicYear.trim());

  if (hasAcademic) {
    completedSections.push('Personal & academic details');
  } else {
    missingSections.push('Personal & academic details');
  }

  const assessedSkills = skills.filter((s) => resolveEffectiveSkillProficiency(s).assessed);
  if (assessedSkills.length >= 3) {
    completedSections.push('Skills inventory (3+ evaluated)');
  } else {
    missingSections.push('Skills inventory (evaluate at least 3 skills)');
  }

  const hasInterests =
    profile.technicalInterests.length > 0 &&
    profile.preferredDomains.length > 0 &&
    profile.careerObjectives.trim().length >= 10;
  if (hasInterests) {
    completedSections.push('Interests & career objectives');
  } else {
    missingSections.push('Interests & career objectives');
  }

  const hasAvailability =
    profile.dailyStudyHours > 0 && profile.availableDays.length > 0;
  if (hasAvailability) {
    completedSections.push('Study availability');
  } else {
    missingSections.push('Study availability');
  }

  if (projects.length > 0 || certifications.length > 0 || profile.relevantSubjects.length > 0) {
    completedSections.push('Projects, subjects & certifications');
  } else {
    missingSections.push('Projects, relevant subjects, or certifications');
  }

  const total = 5;
  const percentage = Math.round((completedSections.length / total) * 100);

  return { percentage, completedSections, missingSections };
}

export function computeCareerMatch(
  career: Career,
  profile: StudentProfile | null,
  studentSkills: StudentSkill[],
  skillsCatalog: SkillCatalogItem[],
  projects: StudentProject[] = [],
  certifications: StudentCertification[] = [],
): CareerMatchResult {
  const skillMap = buildEffectiveSkillLookup(studentSkills);

  const catalogNameMap = new Map<string, string>();
  for (const item of skillsCatalog) {
    catalogNameMap.set(item.id, item.name);
  }

  let requiredWeightedSum = 0;
  let requiredTotalWeight = 0;
  let assessedRequiredCount = 0;
  let unassessedCount = 0;

  const matchingSkills: SkillAlignmentDetail[] = [];
  const skillsNeedingImprovement: SkillAlignmentDetail[] = [];
  const missingOrUnassessedSkills: SkillAlignmentDetail[] = [];

  for (const req of career.requiredSkills) {
    const studentEntry = skillMap.get(req.skillId);
    const isAssessed = Boolean(studentEntry && studentEntry.assessed && studentEntry.proficiency > 0);
    const currentLevel = isAssessed ? studentEntry!.proficiency : 0;
    const skillName = studentEntry?.skillName ?? catalogNameMap.get(req.skillId) ?? req.skillId;

    // Unassessed skills receive 0 proficiency credit and are tracked distinctly from Beginner (1)
    const creditRatio = isAssessed ? Math.min(1, currentLevel / req.requiredLevel) : 0;
    requiredWeightedSum += req.weight * creditRatio;
    requiredTotalWeight += req.weight;

    const detail: SkillAlignmentDetail = {
      skillId: req.skillId,
      skillName,
      requiredLevel: req.requiredLevel,
      currentLevel,
      assessed: isAssessed,
      importance: req.importance,
      weight: req.weight,
      creditRatio,
    };

    if (!isAssessed) {
      unassessedCount += 1;
      missingOrUnassessedSkills.push(detail);
    } else {
      assessedRequiredCount += 1;
      if (currentLevel >= req.requiredLevel) {
        matchingSkills.push(detail);
      } else {
        skillsNeedingImprovement.push(detail);
      }
    }
  }

  const requiredSkillsScore =
    requiredTotalWeight > 0 ? (requiredWeightedSum / requiredTotalWeight) * 100 : 0;

  // Preferred skills (15% weight)
  let preferredWeightedSum = 0;
  let preferredTotalWeight = 0;
  for (const pref of career.preferredSkills) {
    const studentEntry = skillMap.get(pref.skillId);
    const isAssessed = Boolean(studentEntry && studentEntry.assessed && studentEntry.proficiency > 0);
    const currentLevel = isAssessed ? studentEntry!.proficiency : 0;
    const creditRatio = isAssessed ? Math.min(1, currentLevel / pref.requiredLevel) : 0;
    preferredWeightedSum += pref.weight * creditRatio;
    preferredTotalWeight += pref.weight;
  }
  const preferredSkillsScore =
    preferredTotalWeight > 0 ? (preferredWeightedSum / preferredTotalWeight) * 100 : 50;

  // Interest & domain alignment (10% weight)
  let interestAlignmentScore = 0;
  if (profile) {
    const domainMatch = profile.preferredDomains.includes(career.category) ? 60 : 0;
    const interestTokens = [
      ...profile.technicalInterests,
      ...profile.careerObjectives.split(/[\s,;./]+/),
    ]
      .map(normalizeToken)
      .filter((t) => t.length > 2);

    const careerTokens = new Set(
      [
        career.title,
        career.category,
        ...career.technologies,
        ...career.specialisations,
      ]
        .join(' ')
        .toLowerCase()
        .split(/[\s,;./()]+/)
        .filter((t) => t.length > 2),
    );

    const hits = interestTokens.filter((token) => careerTokens.has(token)).length;
    const keywordScore = Math.min(40, hits * 12);
    interestAlignmentScore = Math.min(100, domainMatch + keywordScore);
  }

  // Academic & project alignment (5% weight)
  let academicProjectScore = 0;
  const studentTechTokens = new Set<string>();
  if (profile) {
    for (const subj of profile.relevantSubjects) {
      for (const word of subj.toLowerCase().split(/[\s,;./()]+/)) {
        if (word.length > 2) studentTechTokens.add(word);
      }
    }
  }
  for (const proj of projects) {
    for (const tech of proj.techStack) {
      studentTechTokens.add(normalizeToken(tech));
    }
  }
  for (const cert of certifications) {
    for (const word of cert.title.toLowerCase().split(/[\s,;./()]+/)) {
      if (word.length > 2) studentTechTokens.add(word);
    }
  }

  if (studentTechTokens.size > 0) {
    const careerContextTokens = [
      ...career.technologies.map(normalizeToken),
      ...career.relevantSubjects.flatMap((s) =>
        s
          .toLowerCase()
          .split(/[\s,;./()]+/)
          .filter((w) => w.length > 2),
      ),
    ];
    const uniqueCareerTokens = new Set(careerContextTokens);
    let overlap = 0;
    for (const tok of studentTechTokens) {
      if (uniqueCareerTokens.has(tok)) overlap += 1;
    }
    academicProjectScore = Math.min(100, overlap * 20);
  }

  // Deterministic Weighted Alignment Formula:
  // 70% Required Skills + 15% Preferred Skills + 10% Interests/Domains + 5% Academic & Projects
  const matchScore = Math.round(
    0.7 * requiredSkillsScore +
      0.15 * preferredSkillsScore +
      0.1 * interestAlignmentScore +
      0.05 * academicProjectScore,
  );

  const totalRequiredCount = career.requiredSkills.length;
  const assessedRatio =
    totalRequiredCount > 0 ? Math.round((assessedRequiredCount / totalRequiredCount) * 100) : 0;

  const explanationParts: string[] = [];
  if (matchingSkills.length > 0) {
    const topMatches = matchingSkills
      .slice(0, 3)
      .map((s) => s.skillName)
      .join(', ');
    explanationParts.push(`Meets target proficiency in ${topMatches}.`);
  } else {
    explanationParts.push('No required skills currently meet full target proficiency.');
  }

  if (skillsNeedingImprovement.length > 0) {
    explanationParts.push(
      `${skillsNeedingImprovement.length} assessed skill${skillsNeedingImprovement.length === 1 ? '' : 's'} need deeper practice (${skillsNeedingImprovement
        .slice(0, 2)
        .map((s) => s.skillName)
        .join(', ')}).`,
    );
  }

  if (unassessedCount > 0) {
    explanationParts.push(
      `${unassessedCount} required skill${unassessedCount === 1 ? ' is' : 's are'} unassessed (${assessedRequiredCount}/${totalRequiredCount} evaluated).`,
    );
  }

  if (profile?.preferredDomains.includes(career.category)) {
    explanationParts.push(`Matches your preferred domain (${career.category}).`);
  }

  return {
    careerId: career.id,
    slug: career.slug,
    careerTitle: career.title,
    category: career.category,
    matchScore,
    assessedRequiredCount,
    totalRequiredCount,
    assessedRatio,
    unassessedCount,
    scoreBreakdown: {
      requiredSkillsScore: Math.round(requiredSkillsScore),
      preferredSkillsScore: Math.round(preferredSkillsScore),
      interestAlignmentScore: Math.round(interestAlignmentScore),
      academicProjectScore: Math.round(academicProjectScore),
    },
    matchingSkills,
    skillsNeedingImprovement,
    missingOrUnassessedSkills,
    explanation: explanationParts.join(' '),
    disclaimer: ALIGNMENT_DISCLAIMER,
  };
}

export function rankCareersForStudent(
  careers: Career[],
  profile: StudentProfile | null,
  studentSkills: StudentSkill[],
  skillsCatalog: SkillCatalogItem[],
  projects: StudentProject[] = [],
  certifications: StudentCertification[] = [],
): CareerMatchResult[] {
  return careers
    .map((career) =>
      computeCareerMatch(career, profile, studentSkills, skillsCatalog, projects, certifications),
    )
    .sort((a, b) => {
      if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
      if (b.assessedRatio !== a.assessedRatio) return b.assessedRatio - a.assessedRatio;
      return a.careerTitle.localeCompare(b.careerTitle);
    });
}
