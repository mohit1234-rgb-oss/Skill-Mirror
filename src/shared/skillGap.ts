import { computeCareerMatch } from './matching.ts';
import { resolveEffectiveSkillProficiency } from './skillHelpers.ts';
import type {
  Career,
  LearningResource,
  ProficiencyLevel,
  SkillCatalogItem,
  SkillGapItem,
  SkillGapReport,
  StudentCertification,
  StudentProfile,
  StudentProject,
  StudentSkill,
} from './types.ts';
import { PROFICIENCY_LABELS } from './types.ts';

export function analyzeSkillGaps(
  career: Career,
  studentSkills: StudentSkill[],
  skillsCatalog: SkillCatalogItem[],
  learningResources: LearningResource[],
  profile: StudentProfile | null = null,
  projects: StudentProject[] = [],
  certifications: StudentCertification[] = [],
): SkillGapReport {
  const skillMap = new Map<string, StudentSkill>();
  const register = (key: string, sk: StudentSkill) => {
    const resolved = resolveEffectiveSkillProficiency(sk);
    const normalized: StudentSkill = {
      ...sk,
      proficiency: resolved.effectiveLevel,
      assessed: resolved.assessed,
    };
    const existing = skillMap.get(key);
    if (
      !existing ||
      Number(normalized.assessed) > Number(existing.assessed) ||
      normalized.proficiency > existing.proficiency
    ) {
      skillMap.set(key, normalized);
    }
  };
  for (const sk of studentSkills) {
    register(sk.skillId, sk);
    if (sk.mappedCatalogSkillId) {
      register(sk.mappedCatalogSkillId, sk);
    }
  }

  const catalogMap = new Map<string, SkillCatalogItem>();
  for (const item of skillsCatalog) {
    catalogMap.set(item.id, item);
  }

  const allReqs = [
    ...career.requiredSkills.map((req) => ({ ...req, requirementType: 'Required' as const })),
    ...career.preferredSkills
      .filter((pref) => !career.requiredSkills.some((r) => r.skillId === pref.skillId))
      .map((pref) => ({ ...pref, requirementType: 'Preferred' as const })),
  ];

  const objectiveTokens = new Set(
    (profile?.careerObjectives ?? '')
      .toLowerCase()
      .split(/[\s,;./()]+/)
      .filter((t) => t.length > 2),
  );

  const rawItems: SkillGapItem[] = allReqs.map((req) => {
    const catalog = catalogMap.get(req.skillId);
    const studentEntry = skillMap.get(req.skillId);
    const assessed = Boolean(studentEntry && studentEntry.assessed && studentEntry.proficiency > 0);
    const currentLevel: ProficiencyLevel = assessed ? studentEntry!.proficiency : 0;
    const skillName = studentEntry?.skillName ?? catalog?.name ?? req.skillId;
    const category = studentEntry?.category ?? catalog?.category ?? 'CS Fundamentals';

    const gap = assessed ? Math.max(0, req.requiredLevel - currentLevel) : req.requiredLevel;

    // Check prerequisites
    const prereqIds = catalog?.prerequisites ?? [];
    const unmetPrerequisites: string[] = [];
    for (const prereqId of prereqIds) {
      const prereqStudent = skillMap.get(prereqId);
      const prereqAssessed = Boolean(
        prereqStudent && prereqStudent.assessed && prereqStudent.proficiency >= 2,
      );
      if (!prereqAssessed) {
        unmetPrerequisites.push(catalogMap.get(prereqId)?.name ?? prereqId);
      }
    }
    const prerequisiteReady = unmetPrerequisites.length === 0;

    let priorityScore = 0;
    if (gap > 0) {
      const gapComponent = (gap / 5) * 40;
      const weightComponent = (req.weight / 3) * 30;
      const relevanceComponent = req.requirementType === 'Required' ? 15 : 6;
      const prereqComponent = prerequisiteReady ? 10 : 2;
      const goalOverlap = skillName
        .toLowerCase()
        .split(/[\s/]+/)
        .some((tok) => objectiveTokens.has(tok))
        ? 5
        : 0;
      priorityScore = Math.round(
        gapComponent + weightComponent + relevanceComponent + prereqComponent + goalOverlap,
      );
    }

    let priorityTier: SkillGapItem['priorityTier'] = 'Met';
    if (gap > 0) {
      if (priorityScore >= 72) priorityTier = 'Critical';
      else if (priorityScore >= 52) priorityTier = 'High';
      else if (priorityScore >= 32) priorityTier = 'Moderate';
      else priorityTier = 'Low';
    }

    const matchingResources = learningResources.filter(
      (res) => res.skillIds.includes(req.skillId) && res.verified,
    );

    let recommendedNextStep = '';
    if (gap === 0) {
      recommendedNextStep = `Target proficiency (${PROFICIENCY_LABELS[req.requiredLevel]}) met. Reinforce through applied ${career.title} projects.`;
    } else if (!assessed) {
      recommendedNextStep =
        unmetPrerequisites.length > 0
          ? `Skill is unassessed. First strengthen ${unmetPrerequisites.join(', ')}, then evaluate your baseline in ${skillName}.`
          : `Unassessed skill. Complete a timed SkillMirror assessment or introductory module to establish your baseline toward ${PROFICIENCY_LABELS[req.requiredLevel]}.`;
    } else if (unmetPrerequisites.length > 0) {
      recommendedNextStep = `Build foundational readiness in ${unmetPrerequisites.join(', ')} before advancing ${skillName} from ${PROFICIENCY_LABELS[currentLevel]} to ${PROFICIENCY_LABELS[req.requiredLevel]}.`;
    } else {
      recommendedNextStep = `Advance from ${PROFICIENCY_LABELS[currentLevel]} (${currentLevel}/5) to ${PROFICIENCY_LABELS[req.requiredLevel]} (${req.requiredLevel}/5) using a focused practice project and verified resources.`;
    }

    return {
      skillId: req.skillId,
      skillName,
      category,
      requirementType: req.requirementType,
      importance: req.importance,
      currentLevel,
      assessed,
      requiredLevel: req.requiredLevel,
      gap,
      priorityScore,
      priorityTier,
      prerequisiteReady,
      unmetPrerequisites,
      recommendedOrder: 0,
      recommendedNextStep,
      resources: matchingResources,
    };
  });

  const sortedGaps = [...rawItems]
    .filter((item) => item.gap > 0)
    .sort((a, b) => {
      if (a.prerequisiteReady !== b.prerequisiteReady) {
        return a.prerequisiteReady ? -1 : 1;
      }
      if (b.priorityScore !== a.priorityScore) return b.priorityScore - a.priorityScore;
      return a.skillName.localeCompare(b.skillName);
    });

  sortedGaps.forEach((item, index) => {
    item.recommendedOrder = index + 1;
  });

  const orderLookup = new Map<string, number>();
  for (const item of sortedGaps) {
    orderLookup.set(item.skillId, item.recommendedOrder);
  }

  const items = rawItems
    .map((item) => ({
      ...item,
      recommendedOrder: orderLookup.get(item.skillId) ?? 0,
    }))
    .sort((a, b) => {
      if (a.gap === 0 && b.gap > 0) return 1;
      if (b.gap === 0 && a.gap > 0) return -1;
      if (a.gap > 0 && b.gap > 0) return a.recommendedOrder - b.recommendedOrder;
      return a.skillName.localeCompare(b.skillName);
    });

  const match = computeCareerMatch(
    career,
    profile,
    studentSkills,
    skillsCatalog,
    projects,
    certifications,
  );

  const requiredItems = items.filter((i) => i.requirementType === 'Required');
  const assessedRequired = requiredItems.filter((i) => i.assessed);
  const averageCurrentAssessedLevel =
    assessedRequired.length > 0
      ? Number(
          (
            assessedRequired.reduce((sum, i) => sum + i.currentLevel, 0) /
            assessedRequired.length
          ).toFixed(2),
        )
      : 0;
  const averageRequiredLevel =
    requiredItems.length > 0
      ? Number(
          (
            requiredItems.reduce((sum, i) => sum + i.requiredLevel, 0) /
            requiredItems.length
          ).toFixed(2),
        )
      : 0;

  const topImmediate = sortedGaps.slice(0, 3).map((g) => g.skillName);
  const summary =
    sortedGaps.length === 0
      ? `All tracked skills meet or exceed ${career.title} requirements.`
      : `${sortedGaps.length} skill gap${sortedGaps.length === 1 ? '' : 's'} identified for ${career.title}. Start with ${topImmediate.join(', ')}.`;

  return {
    careerId: career.id,
    careerTitle: career.title,
    category: career.category,
    overallMatchScore: match.matchScore,
    assessedRequiredCount: match.assessedRequiredCount,
    totalRequiredCount: match.totalRequiredCount,
    averageCurrentAssessedLevel,
    averageRequiredLevel,
    items,
    recommendedSequence: sortedGaps,
    summary,
  };
}
