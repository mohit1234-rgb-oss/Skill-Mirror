import { extractKeywordsFromJobDescription } from './industryRadar.ts';
import { resolveEffectiveSkillProficiency } from './skillHelpers.ts';
import type {
  AtsResumeAudit,
  Career,
  OptionalProfileSection,
  ResumeExperienceEntry,
  SkillCatalogItem,
  StudentCertification,
  StudentProfile,
  StudentProject,
  StudentResume,
  StudentSkill,
} from './types.ts';

export function buildGroundedResumeDraft(params: {
  resumeId: string;
  userId: string;
  profile: StudentProfile | null;
  career: Career | null;
  skills: StudentSkill[];
  projects: StudentProject[];
  certifications: StudentCertification[];
  optionalSections: OptionalProfileSection[];
}): StudentResume {
  const { resumeId, userId, profile, career, skills, projects, certifications, optionalSections } = params;
  const nowIso = new Date().toISOString();

  // Only include visible optional sections so private sections remain private
  const visibleOptional = optionalSections.filter((s) => s.visibility === 'visible');

  // Prioritize assessed skills, followed by listed skills (no invented skills)
  const sortedSkills = [...skills]
    .sort((a, b) => {
      const ra = resolveEffectiveSkillProficiency(a);
      const rb = resolveEffectiveSkillProficiency(b);
      if (ra.assessed !== rb.assessed) return ra.assessed ? -1 : 1;
      return rb.effectiveLevel - ra.effectiveLevel;
    })
    .map((s) => {
      const res = resolveEffectiveSkillProficiency(s);
      return res.assessed ? `${s.skillName} (Assessed L${res.effectiveLevel}/5)` : s.skillName;
    })
    .slice(0, 24);

  const experienceEntries: ResumeExperienceEntry[] = [];
  for (const sec of visibleOptional) {
    if (sec.templateKey === 'internships' || sec.templateKey === 'research' || sec.templateKey === 'hackathons') {
      for (const entry of sec.entries) {
        experienceEntries.push({
          id: entry.id,
          title: entry.title,
          organization: entry.subtitle || sec.title,
          period: entry.period || '',
          bullets: entry.description ? [entry.description] : [],
        });
      }
    }
  }

  const educationSummary = profile
    ? [profile.degree, profile.department, profile.college, profile.graduationYear ? `Class of ${profile.graduationYear}` : profile.academicYear]
        .filter(Boolean)
        .join(' · ')
    : '';

  const headline = career
    ? `${profile?.fullName || 'Candidate'} — ${career.title} Candidate`
    : `${profile?.fullName || 'Candidate'} — ${profile?.department || 'Engineering'} Student`;

  const topSkillsInline = skills
    .filter((s) => resolveEffectiveSkillProficiency(s).assessed)
    .slice(0, 4)
    .map((s) => s.skillName)
    .join(', ');

  const summaryParts: string[] = [];
  if (profile?.careerObjectives?.trim()) {
    summaryParts.push(profile.careerObjectives.trim());
  } else if (profile?.bio?.trim()) {
    summaryParts.push(profile.bio.trim());
  } else {
    summaryParts.push(
      `${profile?.academicYear || 'Engineering'} ${profile?.degree || ''} ${profile?.department || ''} student${career ? ` targeting ${career.title} roles` : ''}.`.replace(/\s+/g, ' ').trim(),
    );
  }
  if (topSkillsInline) {
    summaryParts.push(`Verified strengths in ${topSkillsInline}.`);
  }
  if (projects.length > 0) {
    summaryParts.push(`Built ${projects.length} documented project${projects.length === 1 ? '' : 's'}.`);
  }

  return {
    id: resumeId,
    userId,
    title: career ? `${career.title} ATS Resume` : 'Student ATS Resume',
    targetCareerId: career?.id ?? '',
    headline: headline.slice(0, 180),
    summary: summaryParts.join(' ').slice(0, 1200),
    skillsList: sortedSkills,
    projectIds: projects.slice(0, 6).map((p) => p.id),
    certIds: certifications.slice(0, 6).map((c) => c.id),
    includedOptionalSectionIds: visibleOptional.map((s) => s.id),
    experienceEntries: experienceEntries.slice(0, 12),
    educationSummary: educationSummary.slice(0, 400),
    customNotes: '',
    coverLetterDraft: '',
    lastTargetJd: '',
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export function analyzeResumeAgainstJd(
  resume: StudentResume,
  jdText: string,
  skillsCatalog: SkillCatalogItem[],
  selectedProjects: StudentProject[] = [],
  selectedCerts: StudentCertification[] = [],
): AtsResumeAudit {
  const cleanJd = jdText.trim();
  const jdKeywords = extractKeywordsFromJobDescription(cleanJd, skillsCatalog);
  const resumeCorpus = [
    resume.headline,
    resume.summary,
    ...resume.skillsList,
    resume.educationSummary,
    resume.customNotes,
    ...resume.experienceEntries.flatMap((e) => [e.title, e.organization, ...e.bullets]),
    ...selectedProjects.flatMap((p) => [p.title, p.description, ...p.techStack]),
    ...selectedCerts.map((c) => `${c.title} ${c.issuer}`),
  ]
    .join(' ')
    .toLowerCase();

  const matchedKeywords: string[] = [];
  const missingKeywords: string[] = [];

  for (const kw of jdKeywords) {
    const kwLower = kw.toLowerCase();
    const primaryParts = kwLower.split(/[&,/()]+/).map((p) => p.trim()).filter((p) => p.length >= 2);
    const isMatched =
      resumeCorpus.includes(kwLower) ||
      primaryParts.some((part) => resumeCorpus.includes(part));
    if (isMatched) {
      matchedKeywords.push(kw);
    } else {
      missingKeywords.push(kw);
    }
  }

  const keywordMatchScore =
    jdKeywords.length > 0 ? Math.round((matchedKeywords.length / jdKeywords.length) * 100) : 0;

  const strengths: string[] = [];
  const suggestions: string[] = [];

  if (resume.summary.trim().length >= 80) {
    strengths.push('Concise professional summary present for quick recruiter scanning.');
  } else {
    suggestions.push('Expand your summary to 2–3 focused sentences highlighting target role, verified skills, and project impact.');
  }
  if (resume.skillsList.length >= 4) {
    strengths.push(`${resume.skillsList.length} structured skills included for ATS keyword parsing.`);
  } else {
    suggestions.push('Add verified skills from your SkillMirror inventory so ATS filters detect core competencies.');
  }
  if (selectedProjects.length > 0 || resume.experienceEntries.length > 0) {
    strengths.push('Includes concrete project/experience evidence rather than generic claims.');
  } else {
    suggestions.push('Include at least 1 real project or visible internship entry with measurable deliverables.');
  }
  if (missingKeywords.length > 0) {
    suggestions.push(
      `Target JD mentions ${missingKeywords.slice(0, 5).join(', ')} — only add the ones you genuinely practice or build a project/assessment for them first.`,
    );
  }
  if (cleanJd.length === 0) {
    suggestions.push('Paste a real job description to calculate ATS keyword match and tailoring gaps.');
  }

  return {
    keywordMatchScore,
    matchedKeywords,
    missingKeywords,
    suggestions,
    strengths,
  };
}

export function generateGroundedCoverLetter(params: {
  resume: StudentResume;
  profile: StudentProfile | null;
  career: Career | null;
  projects: StudentProject[];
  employerName?: string;
  roleTitle?: string;
}): string {
  const { resume, profile, career, projects, employerName, roleTitle } = params;
  const studentName = profile?.fullName || 'Student';
  const targetRole = roleTitle?.trim() || career?.title || 'Software Engineering Intern';
  const targetOrg = employerName?.trim() || 'your engineering team';
  const topSkills = resume.skillsList.slice(0, 5).map((s) => s.replace(/\s*\(Assessed[^)]+\)/, '')).join(', ');
  const featuredProject = projects.find((p) => resume.projectIds.includes(p.id)) ?? projects[0] ?? null;

  const lines: string[] = [
    `Dear Hiring Team at ${targetOrg},`,
    '',
    `I am writing to express my interest in the ${targetRole} opportunity. As a ${profile?.academicYear || ''} ${profile?.degree || ''} ${profile?.department || 'Engineering'} student${profile?.college ? ` at ${profile.college}` : ''}, I have focused on building verifiable technical depth and practical engineering habits.`.replace(/\s+/g, ' ').trim(),
    '',
  ];

  if (topSkills) {
    lines.push(
      `Across my coursework and assessments, I have built hands-on capability in ${topSkills}.`,
    );
  }
  if (featuredProject) {
    lines.push(
      `For example, in "${featuredProject.title}", I worked as ${featuredProject.role || 'a builder'} using ${featuredProject.techStack.slice(0, 4).join(', ') || 'modern tools'} to deliver: ${featuredProject.description}`,
    );
  } else if (resume.experienceEntries[0]) {
    const exp = resume.experienceEntries[0];
    lines.push(
      `During my work as ${exp.title} at ${exp.organization}, I contributed directly to ${exp.bullets[0] || 'applied team deliverables'}.`,
    );
  }

  lines.push(
    '',
    `I would welcome the chance to contribute to ${targetOrg}, learn from your engineers, and bring disciplined execution to the team.`,
    '',
    `Sincerely,`,
    studentName,
    profile?.email || '',
  );

  return lines.filter((line, idx, arr) => !(line === '' && arr[idx - 1] === '')).join('\n').trim();
}
