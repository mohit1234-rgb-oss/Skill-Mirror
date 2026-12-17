import type {
  ProficiencyLevel,
  SelfDeclaredTag,
  SkillCatalogItem,
  SkillCategory,
  StudentCertification,
  StudentProject,
  StudentSkill,
} from './types.ts';

export function normalizeSkillToken(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function normalizeSkillSlug(name: string): string {
  const cleaned = name
    .trim()
    .toLowerCase()
    .replace(/\+\+/g, 'pp')
    .replace(/#/g, 'sharp')
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
  return cleaned || `custom-skill-${Date.now().toString(36)}`;
}

export function findDuplicateSkill(
  existingSkills: StudentSkill[],
  candidateName: string,
  excludeDocId?: string,
): StudentSkill | null {
  const normCandidate = normalizeSkillToken(candidateName);
  const slugCandidate = normalizeSkillSlug(candidateName);
  if (!normCandidate) return null;

  for (const sk of existingSkills) {
    if (excludeDocId && sk.id === excludeDocId) continue;
    if (normalizeSkillToken(sk.skillName) === normCandidate) return sk;
    if (sk.skillId === slugCandidate) return sk;
  }
  return null;
}

const CATALOG_ALIASES: Record<string, string> = {
  c: 'c-cpp',
  'c++': 'c-cpp',
  'c/c++': 'c-cpp',
  'c / c++': 'c-cpp',
  'c and c++': 'c-cpp',
  cpp: 'c-cpp',
  oop: 'c-cpp',
  'object oriented programming': 'c-cpp',
  python: 'python',
  python3: 'python',
  java: 'java',
  js: 'javascript',
  javascript: 'javascript',
  ecmascript: 'javascript',
  ts: 'typescript',
  typescript: 'typescript',
  go: 'go',
  golang: 'go',
  rust: 'rust',
  kotlin: 'kotlin-swift',
  swift: 'kotlin-swift',
  dsa: 'dsa',
  'data structures': 'dsa',
  'data structures and algorithms': 'dsa',
  algorithms: 'dsa',
  os: 'os-fundamentals',
  'operating systems': 'os-fundamentals',
  cn: 'computer-networks',
  networking: 'computer-networks',
  'computer networks': 'computer-networks',
  'system design': 'system-design',
  'discrete math': 'discrete-math',
  probability: 'discrete-math',
  'linear algebra': 'linear-algebra',
  calculus: 'linear-algebra',
  sql: 'sql',
  postgresql: 'sql',
  postgres: 'sql',
  mysql: 'sql',
  sqlite: 'sql',
  dbms: 'sql',
  rdbms: 'sql',
  nosql: 'nosql',
  mongodb: 'nosql',
  redis: 'nosql',
  html: 'html-css',
  css: 'html-css',
  'html/css': 'html-css',
  react: 'react',
  'react.js': 'react',
  reactjs: 'react',
  rest: 'rest-api',
  'rest api': 'rest-api',
  'rest apis': 'rest-api',
  node: 'node-express',
  'node.js': 'node-express',
  nodejs: 'node-express',
  express: 'node-express',
  'express.js': 'node-express',
  django: 'spring-django',
  fastapi: 'spring-django',
  'spring boot': 'spring-django',
  flutter: 'mobile-ui',
  'react native': 'mobile-ui',
  git: 'git',
  github: 'git',
  testing: 'testing-qa',
  qa: 'testing-qa',
  linux: 'linux-cli',
  bash: 'linux-cli',
  docker: 'docker',
  kubernetes: 'kubernetes',
  k8s: 'kubernetes',
  aws: 'cloud-platforms',
  gcp: 'cloud-platforms',
  azure: 'cloud-platforms',
  cloud: 'cloud-platforms',
  cicd: 'cicd',
  'ci/cd': 'cicd',
  terraform: 'iac-terraform',
  pandas: 'data-analysis',
  'data analysis': 'data-analysis',
  statistics: 'statistics',
  ml: 'machine-learning',
  'machine learning': 'machine-learning',
  'deep learning': 'deep-learning',
  pytorch: 'deep-learning',
  llm: 'llm-genai',
  genai: 'llm-genai',
  'generative ai': 'llm-genai',
  etl: 'data-pipelines',
  spark: 'data-pipelines',
  owasp: 'app-security',
  cybersecurity: 'app-security',
  'web security': 'app-security',
  cryptography: 'network-security',
};

export function matchCatalogSkillExactOrAlias(
  skillName: string,
  catalog: SkillCatalogItem[],
): SkillCatalogItem | null {
  const norm = normalizeSkillToken(skillName);
  if (!norm) return null;

  const exactByName = catalog.find((item) => normalizeSkillToken(item.name) === norm);
  if (exactByName) return exactByName;

  const exactById = catalog.find((item) => item.id === normalizeSkillSlug(skillName));
  if (exactById) return exactById;

  const aliasId = CATALOG_ALIASES[norm];
  if (aliasId) {
    return catalog.find((item) => item.id === aliasId) ?? null;
  }
  return null;
}

export function tagToDefaultLevel(tag: SelfDeclaredTag): ProficiencyLevel {
  switch (tag) {
    case 'Beginner':
      return 1;
    case 'Intermediate':
      return 3;
    case 'Advanced':
      return 4;
    case 'Not Sure':
    default:
      return 0;
  }
}

export function levelToSelfDeclaredTag(level: ProficiencyLevel): SelfDeclaredTag {
  if (level <= 0) return 'Not Sure';
  if (level <= 2) return 'Beginner';
  if (level === 3) return 'Intermediate';
  return 'Advanced';
}

export function computeEvidenceForSkill(
  skillName: string,
  mappedCatalogSkillId: string | null,
  projects: StudentProject[],
  certifications: StudentCertification[],
): { evidenceLevel: ProficiencyLevel | null; evidenceCount: number } {
  const targetTokens = new Set<string>();
  const cleanName = normalizeSkillToken(skillName);
  if (cleanName) targetTokens.add(cleanName);
  for (const part of cleanName.split(/[\s/,&-]+/)) {
    if (part.length >= 3 || part === 'c' || part === 'go' || part === 'ml' || part === 'js') {
      targetTokens.add(part);
    }
  }
  if (mappedCatalogSkillId) {
    targetTokens.add(mappedCatalogSkillId.toLowerCase());
    for (const [alias, id] of Object.entries(CATALOG_ALIASES)) {
      if (id === mappedCatalogSkillId) {
        targetTokens.add(alias);
      }
    }
  }

  let matchCount = 0;

  for (const proj of projects) {
    const stackTokens = proj.techStack.map((t) => normalizeSkillToken(t));
    const textBlob = `${proj.title} ${proj.description} ${proj.role}`.toLowerCase();
    const hit =
      stackTokens.some((st) => targetTokens.has(st)) ||
      Array.from(targetTokens).some(
        (tok) => tok.length >= 3 && new RegExp(`\\b${escapeRegExp(tok)}\\b`, 'i').test(textBlob),
      );
    if (hit) matchCount += 1;
  }

  for (const cert of certifications) {
    const certText = `${cert.title} ${cert.issuer}`.toLowerCase();
    const hit = Array.from(targetTokens).some(
      (tok) => tok.length >= 3 && new RegExp(`\\b${escapeRegExp(tok)}\\b`, 'i').test(certText),
    );
    if (hit) matchCount += 1;
  }

  if (matchCount === 0) {
    return { evidenceLevel: null, evidenceCount: 0 };
  }

  const evidenceLevel: ProficiencyLevel =
    matchCount >= 3 ? 4 : matchCount === 2 ? 3 : 2;
  return { evidenceLevel, evidenceCount: matchCount };
}

function escapeRegExp(val: string): string {
  return val.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function resolveEffectiveSkillProficiency(skill: StudentSkill): {
  effectiveLevel: ProficiencyLevel;
  assessed: boolean;
  selfDeclaredLevel: ProficiencyLevel;
  assessedLevel: ProficiencyLevel | null;
} {
  const selfDeclared =
    skill.selfDeclaredLevel !== undefined
      ? skill.selfDeclaredLevel
      : skill.assessed
        ? skill.proficiency
        : 0;
  const assessedLevel =
    skill.assessedLevel !== undefined && skill.assessedLevel !== null
      ? skill.assessedLevel
      : null;

  if (assessedLevel !== null && assessedLevel > 0) {
    return {
      effectiveLevel: assessedLevel,
      assessed: true,
      selfDeclaredLevel: selfDeclared,
      assessedLevel,
    };
  }

  if (selfDeclared > 0) {
    return {
      effectiveLevel: selfDeclared,
      assessed: true,
      selfDeclaredLevel: selfDeclared,
      assessedLevel,
    };
  }

  return {
    effectiveLevel: skill.assessed && skill.proficiency > 0 ? skill.proficiency : 0,
    assessed: Boolean(skill.assessed && skill.proficiency > 0),
    selfDeclaredLevel: selfDeclared,
    assessedLevel,
  };
}

export function inferSkillCategory(skillName: string, catalog: SkillCatalogItem[]): SkillCategory {
  const matched = matchCatalogSkillExactOrAlias(skillName, catalog);
  if (matched) return matched.category;

  const lower = skillName.toLowerCase();
  if (/comm|speak|leader|team|present|writing|english|interview|time manage/.test(lower)) {
    return 'Communication & Soft Skills';
  }
  if (/design|figma|ui|ux|photoshop|illustrator|canva|product|wirefram/.test(lower)) {
    return 'Design & Product';
  }
  if (/financ|account|excel|marketing|sales|business|strategy|economics/.test(lower)) {
    return 'Business & Finance';
  }
  if (/research|analytics|tableau|power bi|statistics|academic|writing|paper/.test(lower)) {
    return 'Research & Analytical';
  }
  if (/sql|mongo|postgres|mysql|redis|database|oracle/.test(lower)) {
    return 'Databases';
  }
  if (/react|angular|vue|next|django|flask|spring|express|tailwind|bootstrap/.test(lower)) {
    return 'Frameworks & Libraries';
  }
  if (/aws|gcp|azure|docker|kubernetes|terraform|devops|ci\/cd|jenkins/.test(lower)) {
    return 'Cloud & DevOps';
  }
  if (/ml|ai|tensor|pytorch|nlp|pandas|scikit|vision|llm/.test(lower)) {
    return 'Data & AI';
  }
  if (/security|owasp|pentest|crypto|cyber|soc|siem/.test(lower)) {
    return 'Security & Systems';
  }
  if (/python|java|c\+\+|typescript|javascript|rust|golang|ruby|php|swift|kotlin|c#/.test(lower)) {
    return 'Programming Languages';
  }
  return 'Domain & Other';
}
