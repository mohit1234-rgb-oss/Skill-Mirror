import type {
  OptionalProfileSection,
  OptionalProfileTemplateKey,
  OptionalSectionEntry,
  OptionalSectionTemplateMeta,
  SectionVisibility,
} from './types.ts';

export const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024; // 2 MB strict cap

export const ALLOWED_ATTACHMENT_MIME_BY_EXT: Record<string, string[]> = {
  '.pdf': ['application/pdf'],
  '.png': ['image/png'],
  '.jpg': ['image/jpeg'],
  '.jpeg': ['image/jpeg'],
  '.webp': ['image/webp'],
  '.txt': ['text/plain'],
  '.md': ['text/markdown', 'text/plain'],
};

export const ALLOWED_ATTACHMENT_EXTENSIONS = Object.keys(ALLOWED_ATTACHMENT_MIME_BY_EXT);

export const OPTIONAL_SECTION_TEMPLATES: OptionalSectionTemplateMeta[] = [
  {
    key: 'internships',
    title: 'Internships & Work Experience',
    shortLabel: 'Internships & Work',
    helperDescription: 'Add summer internships, industry training, teaching assistantships, or freelance projects.',
    entryTitleLabel: 'Role / Position',
    entryTitlePlaceholder: 'e.g. Software Engineering Intern',
    subtitleLabel: 'Organization / Company',
    subtitlePlaceholder: 'e.g. Pune Tech Labs',
    periodLabel: 'Duration / Dates',
    periodPlaceholder: 'e.g. May 2025 – Jul 2025',
    tagsLabel: 'Tools / Skills Used (comma-separated)',
    tagsPlaceholder: 'e.g. TypeScript, PostgreSQL, REST APIs',
    supportsMultiple: true,
  },
  {
    key: 'achievements',
    title: 'Academic Achievements & Awards',
    shortLabel: 'Achievements & Awards',
    helperDescription: 'Scholarships, Dean’s List, university rank, paper awards, or merit recognitions.',
    entryTitleLabel: 'Achievement / Award Title',
    entryTitlePlaceholder: 'e.g. First Rank in DBMS & OS Lab',
    subtitleLabel: 'Awarded By / Institution',
    subtitlePlaceholder: 'e.g. MITAOE Department of Computer Engineering',
    periodLabel: 'Year / Semester',
    periodPlaceholder: 'e.g. 2025 · Semester 5',
    tagsLabel: 'Highlights (comma-separated)',
    tagsPlaceholder: 'e.g. Merit Scholarship, Top 5%',
    supportsMultiple: true,
  },
  {
    key: 'hackathons',
    title: 'Hackathons & Competitions',
    shortLabel: 'Hackathons & Contests',
    helperDescription: 'Smart India Hackathon, coding contests, robotics challenges, or design sprints.',
    entryTitleLabel: 'Event / Competition Name',
    entryTitlePlaceholder: 'e.g. Smart India Hackathon Regional Finalist',
    subtitleLabel: 'Team Role / Outcome',
    subtitlePlaceholder: 'e.g. Backend Lead · Top 10 Finalist',
    periodLabel: 'Date / Year',
    periodPlaceholder: 'e.g. Nov 2025',
    tagsLabel: 'Tech / Domain Tags (comma-separated)',
    tagsPlaceholder: 'e.g. FastAPI, IoT, Pitching',
    supportsMultiple: true,
  },
  {
    key: 'research',
    title: 'Research Work & Publications',
    shortLabel: 'Research & Papers',
    helperDescription: 'Conference papers, journal articles, capstone research, or patent filings.',
    entryTitleLabel: 'Paper / Research Title',
    entryTitlePlaceholder: 'e.g. Energy-Aware Scheduling in Edge Clusters',
    subtitleLabel: 'Venue / Journal / Mentor',
    subtitlePlaceholder: 'e.g. IEEE Student Symposium',
    periodLabel: 'Publication Date / Status',
    periodPlaceholder: 'e.g. Published Jan 2026',
    tagsLabel: 'Keywords (comma-separated)',
    tagsPlaceholder: 'e.g. Distributed Systems, Simulation',
    supportsMultiple: true,
  },
  {
    key: 'links',
    title: 'GitHub, LinkedIn, Portfolio & Website Links',
    shortLabel: 'Developer & Social Links',
    helperDescription: 'Share verified https:// links to GitHub, LinkedIn, CodeChef, portfolio, or personal blog.',
    entryTitleLabel: 'Platform / Link Label',
    entryTitlePlaceholder: 'e.g. GitHub, LinkedIn, Portfolio',
    subtitleLabel: 'Username / Handle (Optional)',
    subtitlePlaceholder: 'e.g. @aarav-dev',
    periodLabel: 'Category (Optional)',
    periodPlaceholder: 'e.g. Code Repository',
    tagsLabel: 'Focus Areas (comma-separated)',
    tagsPlaceholder: 'e.g. Open Source, Backend',
    supportsMultiple: true,
  },
  {
    key: 'interests',
    title: 'Technical & Non-Technical Interests',
    shortLabel: 'Interests & Hobbies',
    helperDescription: 'Share areas you enjoy exploring outside coursework—robotics, photography, debate, music, or open-source.',
    entryTitleLabel: 'Interest / Focus Area',
    entryTitlePlaceholder: 'e.g. Embedded Systems & Photography',
    subtitleLabel: 'Type (Technical / Non-Technical)',
    subtitlePlaceholder: 'e.g. Non-Technical / Creative',
    periodLabel: 'Since / Cadence (Optional)',
    periodPlaceholder: 'e.g. Weekend Club',
    tagsLabel: 'Related Topics (comma-separated)',
    tagsPlaceholder: 'e.g. Arduino, UI Sketching, Chess',
    supportsMultiple: true,
  },
  {
    key: 'languages',
    title: 'Languages Known',
    shortLabel: 'Languages Known',
    helperDescription: 'Spoken or written languages and your comfort level (e.g., English, Marathi, Hindi, Japanese).',
    entryTitleLabel: 'Language',
    entryTitlePlaceholder: 'e.g. English',
    subtitleLabel: 'Proficiency Level',
    subtitlePlaceholder: 'e.g. Fluent / Professional Working',
    periodLabel: 'Context (Optional)',
    periodPlaceholder: 'e.g. Technical Writing & Presentations',
    tagsLabel: 'Certifications / Notes (comma-separated)',
    tagsPlaceholder: 'e.g. IELTS, Native',
    supportsMultiple: true,
  },
  {
    key: 'extracurriculars',
    title: 'Extracurricular Activities & Volunteering',
    shortLabel: 'Clubs & Volunteering',
    helperDescription: 'Student chapters (ACM/IEEE), NSS volunteering, event organization, sports, or mentoring.',
    entryTitleLabel: 'Activity / Club Role',
    entryTitlePlaceholder: 'e.g. ACM Student Chapter Coordinator',
    subtitleLabel: 'Club / Organization',
    subtitlePlaceholder: 'e.g. MITAOE ACM Chapter',
    periodLabel: 'Duration',
    periodPlaceholder: 'e.g. Aug 2024 – Present',
    tagsLabel: 'Contributions (comma-separated)',
    tagsPlaceholder: 'e.g. Peer Workshops, Community Outreach',
    supportsMultiple: true,
  },
  {
    key: 'career-goals',
    title: 'Career Goals & Preferred Job Roles',
    shortLabel: 'Career Goals & Roles',
    helperDescription: 'Optional role preferences, target industries, work environments, or higher-study aspirations.',
    entryTitleLabel: 'Target Role / Path',
    entryTitlePlaceholder: 'e.g. Backend Engineer or MS in Computer Science',
    subtitleLabel: 'Preferred Industry / Setting',
    subtitlePlaceholder: 'e.g. Product Engineering Teams, Pune / Bengaluru',
    periodLabel: 'Target Timeline',
    periodPlaceholder: 'e.g. 2027 Campus Placements',
    tagsLabel: 'Preferred Role Tags (comma-separated)',
    tagsPlaceholder: 'e.g. Backend, Distributed Systems, R&D',
    supportsMultiple: true,
  },
  {
    key: 'learning-methods',
    title: 'Preferred Learning Methods & Learning Interests',
    shortLabel: 'Learning Style & Topics',
    helperDescription: 'How you learn best (hands-on labs, peer study, books, visual diagrams) and upcoming topics to explore.',
    entryTitleLabel: 'Learning Approach / Topic',
    entryTitlePlaceholder: 'e.g. Building Mini Projects + Reading Docs',
    subtitleLabel: 'Format Preference',
    subtitlePlaceholder: 'e.g. Interactive Coding + Weekend Reviews',
    periodLabel: 'Weekly Rhythm (Optional)',
    periodPlaceholder: 'e.g. 30 min daily',
    tagsLabel: 'Topics to Explore (comma-separated)',
    tagsPlaceholder: 'e.g. System Design, Rust, Accessibility',
    supportsMultiple: true,
  },
  {
    key: 'resume-portfolio',
    title: 'Resume & Portfolio Attachments',
    shortLabel: 'Resume / Portfolio',
    helperDescription: 'Upload a PDF/image/Markdown resume (max 2 MB) or attach an https:// portfolio link. Private to your account by default.',
    entryTitleLabel: 'Document / Portfolio Label',
    entryTitlePlaceholder: 'e.g. Software Engineering Resume (Spring 2026)',
    subtitleLabel: 'Version / Target Role',
    subtitlePlaceholder: 'e.g. Campus Internship Version',
    periodLabel: 'Last Updated',
    periodPlaceholder: 'e.g. Mar 2026',
    tagsLabel: 'Included Highlights (comma-separated)',
    tagsPlaceholder: 'e.g. Projects, Internships',
    supportsAttachment: true,
    supportsMultiple: true,
  },
];

export const CUSTOM_SECTION_TEMPLATE_META: Omit<OptionalSectionTemplateMeta, 'key'> = {
  title: 'Custom Section',
  shortLabel: 'Custom Section',
  helperDescription: 'Create any profile section of your choice with multiple structured entries.',
  entryTitleLabel: 'Entry Title',
  entryTitlePlaceholder: 'e.g. Open Source Pull Request or Patent Draft',
  subtitleLabel: 'Subtitle / Organization (Optional)',
  subtitlePlaceholder: 'e.g. Maintainer / Club / Institution',
  periodLabel: 'Date / Period (Optional)',
  periodPlaceholder: 'e.g. 2025 – 2026',
  tagsLabel: 'Tags / Keywords (Optional, comma-separated)',
  tagsPlaceholder: 'e.g. TypeScript, Documentation',
  supportsMultiple: true,
};

export function getTemplateMeta(templateKey: OptionalProfileTemplateKey): Omit<OptionalSectionTemplateMeta, 'key'> {
  if (templateKey === 'custom') return CUSTOM_SECTION_TEMPLATE_META;
  return (
    OPTIONAL_SECTION_TEMPLATES.find((t) => t.key === templateKey) ?? CUSTOM_SECTION_TEMPLATE_META
  );
}

/**
 * Strictly validates optional external links to prevent XSS schemes (javascript:, data:, vbscript:, file:).
 * Allows empty strings (for optional fields) or well-formed http:// / https:// URLs only.
 */
export function validateSafeExternalUrl(raw: string, label = 'URL'): { valid: boolean; normalized: string; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: true, normalized: '' };
  }
  if (trimmed.length > 400) {
    return { valid: false, normalized: '', error: `${label} must be 400 characters or fewer.` };
  }
  if (!/^https?:\/\/.+$/i.test(trimmed)) {
    return {
      valid: false,
      normalized: '',
      error: `${label} must start with http:// or https:// (unsafe link schemes are blocked).`,
    };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return {
        valid: false,
        normalized: '',
        error: `${label} must use http:// or https://.`,
      };
    }
    if (!parsed.hostname || parsed.hostname.length < 2) {
      return {
        valid: false,
        normalized: '',
        error: `${label} must include a valid domain name.`,
      };
    }
    return { valid: true, normalized: parsed.toString().slice(0, 400) };
  } catch {
    return {
      valid: false,
      normalized: '',
      error: `${label} is not a valid http:// or https:// link.`,
    };
  }
}

export function isSafeHttpHref(raw: string | null | undefined): boolean {
  if (!raw) return false;
  return validateSafeExternalUrl(raw).valid && validateSafeExternalUrl(raw).normalized.length > 0;
}

export function sanitizeOptionalId(raw: string, fallbackPrefix = 'sec'): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
  return cleaned || `${fallbackPrefix}-${Date.now().toString(36)}`;
}

export function extractFileExtension(filename: string): string {
  const base = filename.trim().split(/[/\\]/).pop() ?? '';
  const dot = base.lastIndexOf('.');
  if (dot <= 0) return '';
  return base.slice(dot).toLowerCase();
}

export function sanitizeAttachmentFilename(filename: string): string {
  const base = (filename.trim().split(/[/\\]/).pop() ?? 'attachment')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+/, '')
    .slice(0, 96);
  return base || 'attachment';
}

export function validateAttachmentUploadInput(input: {
  filename: string;
  mimeType: string;
  sizeBytes: number;
}): { valid: boolean; ext: string; safeName: string; normalizedMime: string; error?: string } {
  const safeName = sanitizeAttachmentFilename(input.filename);
  const ext = extractFileExtension(safeName);

  if (!ext || !ALLOWED_ATTACHMENT_EXTENSIONS.includes(ext)) {
    return {
      valid: false,
      ext,
      safeName,
      normalizedMime: '',
      error: `Unsupported file type "${ext || 'unknown'}". Allowed formats: PDF, PNG, JPG, WEBP, TXT, MD.`,
    };
  }

  if (!Number.isFinite(input.sizeBytes) || input.sizeBytes <= 0) {
    return {
      valid: false,
      ext,
      safeName,
      normalizedMime: '',
      error: 'Selected file appears empty. Please choose a valid non-empty file.',
    };
  }

  if (input.sizeBytes > MAX_ATTACHMENT_BYTES) {
    return {
      valid: false,
      ext,
      safeName,
      normalizedMime: '',
      error: `File exceeds the ${(MAX_ATTACHMENT_BYTES / (1024 * 1024)).toFixed(0)} MB maximum upload limit.`,
    };
  }

  const allowedMimes = ALLOWED_ATTACHMENT_MIME_BY_EXT[ext] ?? [];
  const rawMime = (input.mimeType || '').trim().toLowerCase().split(';')[0];
  const resolvedMime = rawMime || allowedMimes[0] || '';
  if (!allowedMimes.includes(resolvedMime)) {
    return {
      valid: false,
      ext,
      safeName,
      normalizedMime: '',
      error: `File content type "${resolvedMime || 'unknown'}" does not match the ${ext} extension.`,
    };
  }

  return {
    valid: true,
    ext,
    safeName,
    normalizedMime: resolvedMime,
  };
}

/**
 * Verifies raw file bytes match the declared extension so spoofed HTML/scripts renamed to .pdf/.png are rejected.
 */
export function verifyAttachmentMagicBytes(ext: string, bytes: Uint8Array): boolean {
  if (bytes.length === 0 || bytes.length > MAX_ATTACHMENT_BYTES) return false;
  switch (ext) {
    case '.pdf':
      return (
        bytes.length >= 5 &&
        bytes[0] === 0x25 && // %
        bytes[1] === 0x50 && // P
        bytes[2] === 0x44 && // D
        bytes[3] === 0x46 && // F
        bytes[4] === 0x2d // -
      );
    case '.png':
      return (
        bytes.length >= 8 &&
        bytes[0] === 0x89 &&
        bytes[1] === 0x50 &&
        bytes[2] === 0x4e &&
        bytes[3] === 0x47 &&
        bytes[4] === 0x0d &&
        bytes[5] === 0x0a &&
        bytes[6] === 0x1a &&
        bytes[7] === 0x0a
      );
    case '.jpg':
    case '.jpeg':
      return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    case '.webp':
      return (
        bytes.length >= 12 &&
        bytes[0] === 0x52 && // R
        bytes[1] === 0x49 && // I
        bytes[2] === 0x46 && // F
        bytes[3] === 0x46 && // F
        bytes[8] === 0x57 && // W
        bytes[9] === 0x45 && // E
        bytes[10] === 0x42 && // B
        bytes[11] === 0x50 // P
      );
    case '.txt':
    case '.md': {
      // Disallow NUL bytes to avoid binary executables masquerading as text
      const inspectLen = Math.min(bytes.length, 4096);
      for (let i = 0; i < inspectLen; i += 1) {
        if (bytes[i] === 0x00) return false;
      }
      return true;
    }
    default:
      return false;
  }
}

export function normalizeOptionalSectionInput(input: {
  id?: string;
  templateKey: OptionalProfileTemplateKey;
  title: string;
  description?: string;
  visibility?: SectionVisibility;
  isCustom?: boolean;
  entries: Array<{
    id?: string;
    title: string;
    subtitle?: string;
    period?: string;
    url?: string;
    description?: string;
    tags?: string[];
    attachmentId?: string | null;
    attachmentName?: string | null;
    attachmentMime?: string | null;
    attachmentSizeBytes?: number | null;
  }>;
}): {
  valid: boolean;
  error?: string;
  section?: Omit<OptionalProfileSection, 'userId' | 'createdAt' | 'updatedAt'>;
} {
  const cleanTitle = input.title.trim().slice(0, 100);
  if (cleanTitle.length < 2) {
    return { valid: false, error: 'Section title must be at least 2 characters.' };
  }

  const cleanDesc = (input.description ?? '').trim().slice(0, 600);
  const visibility: SectionVisibility = input.visibility === 'visible' ? 'visible' : 'private';
  const templateKey: OptionalProfileTemplateKey = input.templateKey || 'custom';
  const isCustom = input.isCustom ?? templateKey === 'custom';

  if (input.entries.length > 20) {
    return { valid: false, error: 'Each section supports up to 20 entries.' };
  }

  const normalizedEntries: OptionalSectionEntry[] = [];
  for (let i = 0; i < input.entries.length; i += 1) {
    const raw = input.entries[i];
    const entryTitle = raw.title.trim().slice(0, 140);
    if (entryTitle.length < 1) {
      return { valid: false, error: `Entry #${i + 1} requires a title (or remove the blank entry).` };
    }

    const urlCheck = validateSafeExternalUrl(raw.url ?? '', `Entry "${entryTitle}" URL`);
    if (!urlCheck.valid) {
      return { valid: false, error: urlCheck.error };
    }

    const cleanTags = (raw.tags ?? [])
      .map((t) => t.trim().slice(0, 40))
      .filter(Boolean)
      .slice(0, 12);

    const attachmentId =
      raw.attachmentId && /^att-[a-zA-Z0-9_-]{4,64}$/.test(raw.attachmentId)
        ? raw.attachmentId
        : null;

    normalizedEntries.push({
      id: sanitizeOptionalId(raw.id || `entry-${i + 1}`, 'entry'),
      title: entryTitle,
      subtitle: (raw.subtitle ?? '').trim().slice(0, 140),
      period: (raw.period ?? '').trim().slice(0, 60),
      url: urlCheck.normalized,
      description: (raw.description ?? '').trim().slice(0, 600),
      tags: cleanTags,
      attachmentId,
      attachmentName: attachmentId ? sanitizeAttachmentFilename(raw.attachmentName || 'attachment') : null,
      attachmentMime: attachmentId ? (raw.attachmentMime ?? 'application/octet-stream').slice(0, 80) : null,
      attachmentSizeBytes:
        attachmentId && typeof raw.attachmentSizeBytes === 'number' && raw.attachmentSizeBytes > 0
          ? Math.min(MAX_ATTACHMENT_BYTES, Math.round(raw.attachmentSizeBytes))
          : null,
    });
  }

  const makeUniqueSuffix = () => {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID().slice(0, 6);
    }
    return `${Date.now().toString(36).slice(-4)}${Math.random().toString(36).slice(2, 5)}`;
  };

  const rawSectionId = input.id
    ? input.id
    : templateKey === 'custom'
      ? `custom-${cleanTitle.slice(0, 48)}-${makeUniqueSuffix()}`
      : templateKey;
  const sectionId = sanitizeOptionalId(rawSectionId, 'sec');

  return {
    valid: true,
    section: {
      id: sectionId,
      templateKey,
      title: cleanTitle,
      description: cleanDesc,
      visibility,
      isCustom,
      entries: normalizedEntries,
    },
  };
}
