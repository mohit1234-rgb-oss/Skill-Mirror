import { resolveEffectiveSkillProficiency } from './skillHelpers.ts';
import type {
  Career,
  IndustryIntelligenceReport,
  IndustrySkillRadarItem,
  IndustrySkillRadarReport,
  ProficiencyLevel,
  SkillCatalogItem,
  StudentSkill,
} from './types.ts';

const COMMON_INDUSTRY_KEYWORDS = [
  'TypeScript',
  'JavaScript',
  'Python',
  'Java',
  'C++',
  'Go',
  'Rust',
  'React',
  'Next.js',
  'Node.js',
  'Express',
  'PostgreSQL',
  'SQL',
  'MongoDB',
  'Redis',
  'Docker',
  'Kubernetes',
  'AWS',
  'Azure',
  'GCP',
  'Terraform',
  'CI/CD',
  'Git',
  'Linux',
  'REST APIs',
  'GraphQL',
  'Microservices',
  'System Design',
  'Unit Testing',
  'Playwright',
  'PyTorch',
  'TensorFlow',
  'Scikit-learn',
  'Pandas',
  'LangChain',
  'OWASP',
  'OAuth',
  'IAM',
  'Kubernetes Security',
  'Power BI',
  'Tableau',
  'Apache Spark',
];

function normalizeToken(input: string): string {
  return input.trim().toLowerCase().replace(/[^a-z0-9+.#/\-\s]/g, '');
}

export function extractKeywordsFromJobDescription(
  jdText: string,
  skillsCatalog: SkillCatalogItem[],
): string[] {
  const clean = jdText.trim();
  if (!clean) return [];
  const lower = clean.toLowerCase();
  const found = new Map<string, string>();

  for (const kw of COMMON_INDUSTRY_KEYWORDS) {
    const escaped = kw.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i');
    if (regex.test(lower)) {
      found.set(kw.toLowerCase(), kw);
    }
  }

  for (const item of skillsCatalog) {
    const nameLower = item.name.toLowerCase();
    if (found.has(nameLower)) continue;
    const primaryParts = nameLower.split(/[&,/()]+/).map((p) => p.trim()).filter((p) => p.length >= 3);
    const alreadyCovered = primaryParts.some((part) => found.has(part));
    if (alreadyCovered) continue;

    if (lower.includes(nameLower)) {
      found.set(nameLower, item.name);
      continue;
    }
    const shortTokens = nameLower.split(/[\s,/()&]+/).filter((t) => t.length >= 3);
    if (
      shortTokens.some((tok) => {
        if (found.has(tok)) return true;
        return false;
      })
    ) {
      continue;
    }
    if (shortTokens.some((tok) => new RegExp(`\\b${tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(clean))) {
      found.set(nameLower, item.name);
    }
  }

  return Array.from(found.values()).slice(0, 18);
}

function findBestStudentMatch(
  label: string,
  skillIdHint: string | null,
  studentSkills: StudentSkill[],
): { level: ProficiencyLevel; assessed: boolean; matchedName: string | null } {
  const normLabel = normalizeToken(label);
  let bestLevel: ProficiencyLevel = 0;
  let bestAssessed = false;
  let matchedName: string | null = null;

  for (const sk of studentSkills) {
    const matchesId = Boolean(
      skillIdHint && (sk.skillId === skillIdHint || sk.mappedCatalogSkillId === skillIdHint),
    );
    const skNorm = normalizeToken(sk.skillName);
    const matchesName =
      skNorm === normLabel ||
      (skNorm.length >= 3 && normLabel.includes(skNorm)) ||
      (normLabel.length >= 3 && skNorm.includes(normLabel));

    if (!matchesId && !matchesName) continue;

    // Strictly count verified assessed proficiency, never unverified self-declared tags
    const strictAssessedLevel: ProficiencyLevel =
      sk.assessedLevel !== undefined && sk.assessedLevel !== null
        ? sk.assessedLevel
        : sk.assessed && sk.proficiency > 0
          ? sk.proficiency
          : 0;
    const isStrictAssessed = strictAssessedLevel > 0 && (sk.assessed || (sk.assessedLevel ?? 0) > 0);

    if (isStrictAssessed) {
      if (!bestAssessed || strictAssessedLevel > bestLevel) {
        bestAssessed = true;
        bestLevel = strictAssessedLevel;
        matchedName = sk.skillName;
      }
    } else if (!bestAssessed && !matchedName) {
      // Keep fallback reference to note it's currently self-declared/unassessed
      void resolveEffectiveSkillProficiency(sk);
      matchedName = sk.skillName;
    }
  }

  return { level: bestLevel, assessed: bestAssessed, matchedName };
}

export function buildIndustrySkillRadar(params: {
  career: Career;
  studentSkills: StudentSkill[];
  skillsCatalog: SkillCatalogItem[];
  industryIntel?: IndustryIntelligenceReport | null;
  targetJd?: string;
}): IndustrySkillRadarReport {
  const { career, studentSkills, skillsCatalog, industryIntel, targetJd } = params;
  const catalogById = new Map(skillsCatalog.map((c) => [c.id, c]));
  const items: IndustrySkillRadarItem[] = [];
  const seenKeys = new Set<string>();

  const registerItem = (entry: {
    key: string;
    skillName: string;
    category: string;
    skillIdHint: string | null;
    targetLevel: number;
    importance: IndustrySkillRadarItem['importance'];
    whyItMatters: string;
  }) => {
    const norm = normalizeToken(entry.skillName);
    if (!norm || seenKeys.has(norm)) return;
    seenKeys.add(norm);

    const match = findBestStudentMatch(entry.skillName, entry.skillIdHint, studentSkills);
    const gap = match.assessed ? Math.max(0, entry.targetLevel - match.level) : entry.targetLevel;

    let status: IndustrySkillRadarItem['status'];
    if (entry.importance === 'Emerging' && (!match.assessed || match.level < entry.targetLevel)) {
      status = 'Emerging';
    } else if (!match.assessed) {
      status = 'Missing / Unassessed';
    } else if (match.level >= entry.targetLevel) {
      status = 'Strength';
    } else {
      status = 'Needs Improvement';
    }

    const baseImportanceWeight =
      entry.importance === 'Core'
        ? 36
        : entry.importance === 'JD-Specific'
          ? 32
          : entry.importance === 'Important'
            ? 24
            : 18;
    const priorityScore =
      status === 'Strength'
        ? 0
        : Math.min(100, Math.round(baseImportanceWeight + gap * 14 + (match.assessed ? 0 : 8)));

    let recommendedAction = '';
    if (status === 'Strength') {
      recommendedAction = `Verified at L${match.level}/5. Showcase in a ${career.title} project and mock interview.`;
    } else if (status === 'Missing / Unassessed') {
      recommendedAction = match.matchedName
        ? `Listed as unassessed/self-declared (${match.matchedName}). Take a timed SkillMirror assessment or build verified project evidence.`
        : `Add ${entry.skillName} to your roadmap and verify foundational competence through assessment + practice.`;
    } else if (status === 'Emerging') {
      recommendedAction = `Adopt ${entry.skillName} in an applied project to differentiate your ${career.title} portfolio.`;
    } else {
      recommendedAction = `Currently assessed at L${match.level}/5 vs target L${entry.targetLevel}/5. Schedule targeted practice to close the ${gap}-level gap.`;
    }

    items.push({
      skillName: entry.skillName,
      category: entry.category,
      studentAssessedLevel: match.level,
      studentAssessed: match.assessed,
      targetRequirementLevel: entry.targetLevel,
      importance: entry.importance,
      status,
      priorityScore,
      whyItMatters: entry.whyItMatters,
      recommendedAction,
    });
  };

  for (const req of career.requiredSkills) {
    const cat = catalogById.get(req.skillId);
    registerItem({
      key: req.skillId,
      skillName: cat?.name ?? req.skillId,
      category: cat?.category ?? 'Technical',
      skillIdHint: req.skillId,
      targetLevel: req.requiredLevel,
      importance: req.importance === 'Core' ? 'Core' : 'Important',
      whyItMatters: `Core requirement for ${career.title} (weight ${req.weight}/3, target L${req.requiredLevel}/5).`,
    });
  }

  for (const pref of career.preferredSkills) {
    const cat = catalogById.get(pref.skillId);
    registerItem({
      key: pref.skillId,
      skillName: cat?.name ?? pref.skillId,
      category: cat?.category ?? 'Technical',
      skillIdHint: pref.skillId,
      targetLevel: pref.requiredLevel,
      importance: 'Important',
      whyItMatters: `Differentiating industry skill frequently screened in ${career.title} hiring.`,
    });
  }

  if (industryIntel) {
    for (const coreName of industryIntel.coreIndustrySkills) {
      registerItem({
        key: coreName,
        skillName: coreName,
        category: 'Live Industry Benchmark',
        skillIdHint: null,
        targetLevel: 3,
        importance: 'Important',
        whyItMatters: `Highlighted in live ${career.title} industry intelligence (${industryIntel.locationScope}).`,
      });
    }
    for (const emergingName of industryIntel.emergingSkills) {
      registerItem({
        key: emergingName,
        skillName: emergingName,
        category: 'Emerging Industry Trend',
        skillIdHint: null,
        targetLevel: 2,
        importance: 'Emerging',
        whyItMatters: `Emerging tool/expectation shaping modern ${career.title} workflows.`,
      });
    }
  }

  const jdKeywords = targetJd ? extractKeywordsFromJobDescription(targetJd, skillsCatalog) : [];
  for (const kw of jdKeywords) {
    registerItem({
      key: kw,
      skillName: kw,
      category: 'Target Job Description',
      skillIdHint: null,
      targetLevel: 3,
      importance: 'JD-Specific',
      whyItMatters: `Explicitly requested in your pasted target job description.`,
    });
  }

  const strengths = items.filter((i) => i.status === 'Strength');
  const needsImprovement = items.filter((i) => i.status === 'Needs Improvement');
  const missingOrUnassessed = items.filter((i) => i.status === 'Missing / Unassessed');
  const emergingSkills = items.filter((i) => i.status === 'Emerging');

  const learningPriorities = [...needsImprovement, ...missingOrUnassessed, ...emergingSkills]
    .sort((a, b) => b.priorityScore - a.priorityScore || a.skillName.localeCompare(b.skillName));

  const coreAndImportant = items.filter((i) => i.importance !== 'Emerging');
  const readinessAccumulator = coreAndImportant.reduce((acc, item) => {
    if (!item.studentAssessed) return acc;
    return acc + Math.min(1, item.studentAssessedLevel / Math.max(1, item.targetRequirementLevel));
  }, 0);
  const overallIndustryReadiness =
    coreAndImportant.length > 0 ? Math.round((readinessAccumulator / coreAndImportant.length) * 100) : 0;

  let jdCoverageScore: number | null = null;
  if (jdKeywords.length > 0) {
    const matchedJdCount = jdKeywords.filter((kw) => {
      const m = findBestStudentMatch(kw, null, studentSkills);
      return m.assessed && m.level >= 2;
    }).length;
    jdCoverageScore = Math.round((matchedJdCount / jdKeywords.length) * 100);
  }

  const summary =
    strengths.length > 0
      ? `${overallIndustryReadiness}% assessed industry readiness for ${career.title}: ${strengths.length} verified strengths, ${needsImprovement.length} to deepen, and ${missingOrUnassessed.length} missing or unassessed.`
      : `0% verified industry readiness for ${career.title} so far — complete timed assessments or build verified project evidence for core requirements (${missingOrUnassessed.slice(0, 3).map((s) => s.skillName).join(', ')}).`;

  return {
    careerId: career.id,
    careerTitle: career.title,
    overallIndustryReadiness,
    jdCoverageScore,
    strengths,
    needsImprovement,
    missingOrUnassessed,
    emergingSkills,
    learningPriorities,
    summary,
    lastVerifiedAt: industryIntel?.lastVerifiedAt ?? new Date().toISOString(),
  };
}
