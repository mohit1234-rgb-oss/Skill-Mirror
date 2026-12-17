import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_ATTACHMENT_BYTES,
  OPTIONAL_SECTION_TEMPLATES,
  normalizeOptionalSectionInput,
  validateAttachmentUploadInput,
  validateSafeExternalUrl,
  verifyAttachmentMagicBytes,
} from './profileValidation.ts';

test('validateSafeExternalUrl allows empty and https/http URLs while blocking XSS schemes', () => {
  assert.deepEqual(validateSafeExternalUrl('   '), { valid: true, normalized: '' });

  const good = validateSafeExternalUrl('https://github.com/mitaoe-student');
  assert.equal(good.valid, true);
  assert.equal(good.normalized, 'https://github.com/mitaoe-student');

  for (const unsafe of [
    'javascript:alert(1)',
    'JAVASCRIPT:fetch("//evil.test")',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'ftp://example.com/file.pdf',
    'not-a-url',
  ]) {
    const res = validateSafeExternalUrl(unsafe, 'Portfolio Link');
    assert.equal(res.valid, false, `Expected ${unsafe} to be rejected`);
    assert.ok(res.error);
  }
});

test('validateAttachmentUploadInput and verifyAttachmentMagicBytes validate type, size, and binary signatures', () => {
  // Reject executable or HTML disguised uploads
  const htmlReject = validateAttachmentUploadInput({
    filename: 'resume.html',
    mimeType: 'text/html',
    sizeBytes: 1024,
  });
  assert.equal(htmlReject.valid, false);

  const oversizedReject = validateAttachmentUploadInput({
    filename: 'portfolio.pdf',
    mimeType: 'application/pdf',
    sizeBytes: MAX_ATTACHMENT_BYTES + 1,
  });
  assert.equal(oversizedReject.valid, false);

  const validPdf = validateAttachmentUploadInput({
    filename: '../../My Resume (2026).pdf',
    mimeType: 'application/pdf',
    sizeBytes: 24576,
  });
  assert.equal(validPdf.valid, true);
  assert.equal(validPdf.ext, '.pdf');
  assert.equal(validPdf.safeName, 'My_Resume_2026_.pdf');

  // Magic-byte checks reject fake PDFs containing HTML/scripts
  const fakePdfBytes = new TextEncoder().encode('<html><script>alert(1)</script></html>');
  assert.equal(verifyAttachmentMagicBytes('.pdf', fakePdfBytes), false);

  const realPdfBytes = new TextEncoder().encode('%PDF-1.7\n1 0 obj\n<<>>\nendobj');
  assert.equal(verifyAttachmentMagicBytes('.pdf', realPdfBytes), true);

  const validPngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
  assert.equal(verifyAttachmentMagicBytes('.png', validPngBytes), true);
  assert.equal(verifyAttachmentMagicBytes('.png', fakePdfBytes), false);

  const validMdBytes = new TextEncoder().encode('# Resume\n- Built SkillMirror');
  assert.equal(verifyAttachmentMagicBytes('.md', validMdBytes), true);
  assert.equal(verifyAttachmentMagicBytes('.txt', new Uint8Array([0x41, 0x00, 0x42])), false);
});

test('normalizeOptionalSectionInput defaults visibility to private and supports multi-entry custom sections', () => {
  assert.ok(OPTIONAL_SECTION_TEMPLATES.length >= 11);

  const result = normalizeOptionalSectionInput({
    templateKey: 'custom',
    title: 'Open Source Contributions',
    description: 'Community packages and documentation fixes',
    entries: [
      {
        title: 'Fixed accessibility focus ring in UI library',
        subtitle: 'React UI Kit',
        period: 'Jan 2026',
        url: 'https://github.com/org/repo/pull/42',
        description: 'Added keyboard navigation and ARIA labels.',
        tags: ['TypeScript', 'Accessibility'],
      },
      {
        title: 'Added unit tests for date formatter',
        subtitle: 'CLI Toolkit',
        period: 'Feb 2026',
        url: '',
        description: 'Increased edge-case coverage.',
        tags: ['Testing'],
      },
    ],
  });

  assert.equal(result.valid, true);
  assert.ok(result.section);
  assert.equal(result.section!.visibility, 'private');
  assert.equal(result.section!.isCustom, true);
  assert.equal(result.section!.entries.length, 2);
  assert.equal(result.section!.entries[0].url, 'https://github.com/org/repo/pull/42');

  // Unsafe entry URL must reject the section write cleanly
  const unsafeResult = normalizeOptionalSectionInput({
    templateKey: 'links',
    title: 'Links',
    entries: [
      {
        title: 'Portfolio',
        url: 'javascript:alert(document.cookie)',
      },
    ],
  });
  assert.equal(unsafeResult.valid, false);
  assert.match(unsafeResult.error ?? '', /http/i);
});

test('normalizeOptionalSectionInput generates unique IDs for colliding or non-ASCII custom section titles while preserving edits', () => {
  const first = normalizeOptionalSectionInput({
    templateKey: 'custom',
    title: 'Portfolio',
    entries: [{ title: 'Personal Site' }],
  });
  const second = normalizeOptionalSectionInput({
    templateKey: 'custom',
    title: 'Portfolio!!',
    entries: [{ title: 'Design Portfolio' }],
  });
  const hindi = normalizeOptionalSectionInput({
    templateKey: 'custom',
    title: 'हिंदी पोर्टफोलियो',
    entries: [{ title: 'Entry A' }],
  });
  const japanese = normalizeOptionalSectionInput({
    templateKey: 'custom',
    title: '日本語セクション',
    entries: [{ title: 'Entry B' }],
  });

  assert.equal(first.valid, true);
  assert.equal(second.valid, true);
  assert.equal(hindi.valid, true);
  assert.equal(japanese.valid, true);

  const ids = new Set([
    first.section!.id,
    second.section!.id,
    hindi.section!.id,
    japanese.section!.id,
  ]);
  assert.equal(ids.size, 4, 'All newly created custom sections must have distinct IDs');

  const edited = normalizeOptionalSectionInput({
    id: first.section!.id,
    templateKey: 'custom',
    title: 'Updated Portfolio',
    entries: [{ title: 'Updated Site' }],
  });
  assert.equal(edited.valid, true);
  assert.equal(edited.section!.id, first.section!.id);
});

