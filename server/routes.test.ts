import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import express, { type NextFunction, type Request, type Response } from 'express';
import { SEED_CAREERS, SEED_RESOURCES, SEED_SKILLS } from '../src/shared/seedData.ts';
import {
  deleteAllUserProfileAttachments,
  deleteUserProfileAttachment,
  readUserProfileAttachment,
  saveUserProfileAttachment,
} from './attachmentService.ts';
import {
  classifyGeminiError,
  FALLBACK_GEMINI_MODEL,
  getGeminiClient,
  PRIMARY_GEMINI_MODEL,
  runGeminiInteractionWithFallback,
} from './geminiClient.ts';
import { createApiRouter } from './routes.ts';
import { requireFirebaseAuth, type FirebaseAuthRequest } from './middleware/auth.ts';

async function withServer(
  router: express.Router,
  fn: (baseUrl: string) => Promise<void>,
): Promise<void> {
  const app = express();
  app.use('/api/profile/attachments', express.json({ limit: '4mb' }));
  app.use(express.json({ limit: '1mb' }));
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'Invalid JSON request payload.' });
      return;
    }
    next(err);
  });
  app.use('/api', router);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') {
    server.close();
    throw new Error('Failed to bind ephemeral test server');
  }
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  }
}

test('GET /api/catalog/summary returns authoritative catalog counts and unknown /api routes return JSON 404', async () => {
  const router = createApiRouter();
  await withServer(router, async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/catalog/summary`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as {
      skillsCount: number;
      careersCount: number;
      resourcesCount: number;
    };
    assert.equal(body.skillsCount, SEED_SKILLS.length);
    assert.equal(body.careersCount, SEED_CAREERS.length);
    assert.equal(body.resourcesCount, SEED_RESOURCES.length);

    const notFoundRes = await fetch(`${baseUrl}/api/non-existent-route`);
    assert.equal(notFoundRes.status, 404);
    const notFoundJson = (await notFoundRes.json()) as { error: string };
    assert.match(notFoundJson.error, /not found/i);

    const malformedJsonRes = await fetch(`${baseUrl}/api/users/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"fullName":',
    });
    assert.equal(malformedJsonRes.status, 400);
    const malformedBody = (await malformedJsonRes.json()) as { error: string };
    assert.match(malformedBody.error, /invalid json/i);
  });
});

test('requireFirebaseAuth rejects missing or empty bearer tokens with HTTP 401', async () => {
  const router = createApiRouter({
    authMiddleware: requireFirebaseAuth,
  });
  await withServer(router, async (baseUrl) => {
    const noHeader = await fetch(`${baseUrl}/api/ai/history`);
    assert.equal(noHeader.status, 401);

    const badPrefix = await fetch(`${baseUrl}/api/ai/assist`, {
      method: 'POST',
      headers: {
        Authorization: 'Basic abc123',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ prompt: 'Hello' }),
    });
    assert.equal(badPrefix.status, 401);

    const emptyBearer = await fetch(`${baseUrl}/api/matches/snapshot`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer   ',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    assert.equal(emptyBearer.status, 401);
  });
});

test('POST /api/users/sync derives role strictly server-side and blocks student privilege escalation', async () => {
  const recordedRoles: Array<{ uid: string; email: string; role?: string }> = [];
  let mockUser = {
    uid: 'student-uid-1',
    email: 'student@mitaoe.ac.in',
    email_verified: true,
  };

  const router = createApiRouter({
    authMiddleware: (req: FirebaseAuthRequest, _res, next) => {
      req.firebaseUser = mockUser as FirebaseAuthRequest['firebaseUser'];
      next();
    },
    syncSqlUser: async (input) => {
      recordedRoles.push({ uid: input.uid, email: input.email, role: input.role });
      return {
        id: 1,
        uid: input.uid,
        email: input.email,
        fullName: input.fullName,
        role: input.role ?? 'student',
        college: input.college ?? '',
        department: input.department ?? '',
        createdAt: new Date(),
        updatedAt: new Date(),
      };
    },
  });

  await withServer(router, async (baseUrl) => {
    // Student attempts to inject role: 'admin' in JSON body -> must still be synced as 'student'
    const studentRes = await fetch(`${baseUrl}/api/users/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Aarav Kulkarni',
        role: 'admin',
        college: 'MITAOE',
        department: 'Computer Engineering',
      }),
    });
    assert.equal(studentRes.status, 200);
    const studentBody = (await studentRes.json()) as { user: { role: string } };
    assert.equal(studentBody.user.role, 'student');
    assert.equal(recordedRoles[0]?.role, 'student');

    // Unverified email matching bootstrapped admin must NOT get admin
    mockUser = {
      uid: 'unverified-admin-uid',
      email: 'anjalisinhabanka1@gmail.com',
      email_verified: false,
    };
    const unverifiedRes = await fetch(`${baseUrl}/api/users/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName: 'Unverified User' }),
    });
    assert.equal(unverifiedRes.status, 200);
    assert.equal(recordedRoles[1]?.role, 'student');

    // Verified bootstrapped admin email receives 'admin'
    mockUser = {
      uid: 'admin-uid-1',
      email: 'anjalisinhabanka1@gmail.com',
      email_verified: true,
    };
    const adminRes = await fetch(`${baseUrl}/api/users/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName: 'Platform Admin' }),
    });
    assert.equal(adminRes.status, 200);
    const adminBody = (await adminRes.json()) as { user: { role: string } };
    assert.equal(adminBody.user.role, 'admin');
    assert.equal(recordedRoles[2]?.role, 'admin');
  });
});

test('POST /api/ai/assist validates strict context schema, enforces rate limit, and POST /api/matches/snapshot validates input', async () => {
  let rateAllowed = true;
  const router = createApiRouter({
    authMiddleware: (req: FirebaseAuthRequest, _res, next) => {
      req.firebaseUser = {
        uid: 'student-uid-2',
        email: 'aarav@mitaoe.ac.in',
        email_verified: true,
      } as FirebaseAuthRequest['firebaseUser'];
      next();
    },
    checkAiRateLimit: () =>
      rateAllowed ? { allowed: true, retryAfterSeconds: 0 } : { allowed: false, retryAfterSeconds: 42 },
    recordAiGuidanceLog: async (input) => ({
      id: 1,
      userUid: input.userUid,
      assistantMode: input.assistantMode,
      careerId: input.careerId,
      prompt: input.prompt,
      responseMode: input.responseMode,
      modelUsed: input.modelUsed,
      summary: input.summary,
      createdAt: new Date(),
    }),
    recordSqlMatchSnapshot: async (input) => ({
      id: input.id,
      userUid: input.userUid,
      topCareerId: input.topCareerId,
      topScore: input.topScore,
      snapshotJson: input.snapshotJson,
      createdAt: new Date(),
    }),
  });

  await withServer(router, async (baseUrl) => {
    // Reject malformed careers/profile types with 400 instead of runtime TypeError 500
    const badContextRes = await fetch(`${baseUrl}/api/ai/assist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: 'Explain my backend match',
        assistantMode: 'career-explain',
        context: {
          profile: { preferredDomains: 'not-an-array' },
          careers: [{ id: 'broken-career' }],
        },
      }),
    });
    assert.equal(badContextRes.status, 400);

    // Valid prompt succeeds with grounded response
    const prevKey = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = '';
    try {
      const okRes = await fetch(`${baseUrl}/api/ai/assist`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: 'How should I sequence SQL and REST API learning?',
          assistantMode: 'gap-roadmap',
          careerId: 'backend-developer',
        }),
      });
      assert.equal(okRes.status, 200);
      const aiBody = (await okRes.json()) as { mode: string; summary: string; nextSteps: string[] };
      assert.equal(aiBody.mode, 'deterministic-fallback');
      assert.ok(aiBody.summary.length > 10);
      assert.ok(aiBody.nextSteps.length >= 1);
    } finally {
      process.env.GEMINI_API_KEY = prevKey;
    }

    // Rate-limited request returns HTTP 429
    rateAllowed = false;
    const rateRes = await fetch(`${baseUrl}/api/ai/assist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'Another question' }),
    });
    assert.equal(rateRes.status, 429);

    // Snapshot validation rejects invalid ID and accepts valid payload
    const badSnap = await fetch(`${baseUrl}/api/matches/snapshot`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: '../bad', topCareerId: 'backend-developer', topScore: 80, items: [] }),
    });
    assert.equal(badSnap.status, 400);

    const goodSnap = await fetch(`${baseUrl}/api/matches/snapshot`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: 'snap_123',
        topCareerId: 'backend-developer',
        topScore: 84,
        items: [{ careerId: 'backend-developer', careerTitle: 'Backend Developer', matchScore: 84 }],
      }),
    });
    assert.equal(goodSnap.status, 201);
  });
});

test('POST /api/assessments/start and /submit enforce HMAC integrity, UID ownership, expiry, and score deterministically', async () => {
  let currentUid = 'student-assess-1';
  const deletedUids: string[] = [];

  const router = createApiRouter({
    authMiddleware: (req: FirebaseAuthRequest, _res, next) => {
      req.firebaseUser = {
        uid: currentUid,
        email: `${currentUid}@mitaoe.ac.in`,
        email_verified: true,
      } as FirebaseAuthRequest['firebaseUser'];
      next();
    },
    deleteSqlUserAndData: async (uid) => {
      deletedUids.push(uid);
      return { deleted: true };
    },
  });

  await withServer(router, async (baseUrl) => {
    const prevKey = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = '';
    try {
      // 1. Start timed skill assessment
      const startRes = await fetch(`${baseUrl}/api/assessments/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'skill',
          skillDocId: 'sql',
          skillId: 'sql',
          skillName: 'SQL & Relational Databases',
          category: 'Databases',
          attemptNumber: 1,
          selfDeclaredLevel: 3,
        }),
      });
      assert.equal(startRes.status, 201);
      const started = (await startRes.json()) as {
        attemptId: string;
        serverToken: string;
        questions: Array<{ id: string; correctIndex?: number; expectedKeywords?: string[] }>;
      };
      assert.ok(started.attemptId.startsWith('att-'));
      assert.ok(started.serverToken.includes('.'));
      assert.equal(started.questions.length, 5);
      // Answer keys must NEVER leak to client
      assert.equal(started.questions[0].correctIndex, undefined);
      assert.equal(started.questions[4].expectedKeywords, undefined);

      // 2. Tampered token rejected
      const tamperedRes = await fetch(`${baseUrl}/api/assessments/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          serverToken: `${started.serverToken}tamper`,
          answers: [],
        }),
      });
      assert.equal(tamperedRes.status, 400);

      // 3. Cross-user token replay rejected with 403 Forbidden
      currentUid = 'attacker-uid';
      const crossUserRes = await fetch(`${baseUrl}/api/assessments/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          serverToken: started.serverToken,
          answers: [],
        }),
      });
      assert.equal(crossUserRes.status, 403);

      // 4. Legitimate owner submits & receives deterministic report; replay rejected with 409
      currentUid = 'student-assess-1';
      const submitRes = await fetch(`${baseUrl}/api/assessments/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          serverToken: started.serverToken,
          answers: started.questions.map((q) => ({ questionId: q.id, selectedIndex: 0 })),
        }),
      });
      assert.equal(submitRes.status, 200);
      const submitted = (await submitRes.json()) as {
        attemptStatus: string;
        individualReport: { percentage: number; assessedLevel: number };
      };
      assert.equal(submitted.attemptStatus, 'submitted');
      assert.ok(submitted.individualReport.percentage >= 0 && submitted.individualReport.percentage <= 100);
      assert.ok(submitted.individualReport.assessedLevel >= 1 && submitted.individualReport.assessedLevel <= 5);

      const replayRes = await fetch(`${baseUrl}/api/assessments/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          serverToken: started.serverToken,
          answers: [],
        }),
      });
      assert.equal(replayRes.status, 409);

      // 5. Fresher assessment flow generates fresherReport with skill suggestions
      const fresherStart = await fetch(`${baseUrl}/api/assessments/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'fresher',
          skillId: 'fresher-discovery',
          skillName: 'Fresher Baseline Discovery',
          category: 'Research & Analytical',
        }),
      });
      assert.equal(fresherStart.status, 201);
      const fresherData = (await fresherStart.json()) as {
        serverToken: string;
        questions: Array<{ id: string }>;
      };
      const fresherSubmit = await fetch(`${baseUrl}/api/assessments/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          serverToken: fresherData.serverToken,
          answers: fresherData.questions.map((q) => ({
            questionId: q.id,
            selectedIndex: 0,
            writtenResponse: 'I want to learn structured programming step by step.',
          })),
        }),
      });
      assert.equal(fresherSubmit.status, 200);
      const fresherResult = (await fresherSubmit.json()) as {
        fresherReport: { recommendedSkills: Array<{ skillName: string }> } | null;
      };
      assert.ok(fresherResult.fresherReport);
      assert.ok(fresherResult.fresherReport!.recommendedSkills.length >= 4);

      // 6. DELETE /api/account removes SQL data for authenticated user
      const delRes = await fetch(`${baseUrl}/api/account`, { method: 'DELETE' });
      assert.equal(delRes.status, 200);
      assert.deepEqual(deletedUids, ['student-assess-1']);
    } finally {
      process.env.GEMINI_API_KEY = prevKey;
    }
  });
});

test('Profile attachments validate magic bytes, enforce UID isolation, and purge on DELETE /api/account', async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'skillmirror-att-'));
  let activeUid = 'owner-student-1';

  const router = createApiRouter({
    authMiddleware: (req: FirebaseAuthRequest, _res, next) => {
      req.firebaseUser = {
        uid: activeUid,
        email: `${activeUid}@mitaoe.ac.in`,
        email_verified: true,
      } as FirebaseAuthRequest['firebaseUser'];
      next();
    },
    saveUserProfileAttachment: (input) => saveUserProfileAttachment(input, tempRoot),
    readUserProfileAttachment: (uid, id) => readUserProfileAttachment(uid, id, tempRoot),
    deleteUserProfileAttachment: (uid, id) => deleteUserProfileAttachment(uid, id, tempRoot),
    deleteAllUserProfileAttachments: (uid) => deleteAllUserProfileAttachments(uid, tempRoot),
    deleteSqlUserAndData: async () => ({ deleted: true }),
  });

  try {
    await withServer(router, async (baseUrl) => {
      // 1. Reject spoofed HTML payload disguised as .pdf
      const spoofRes = await fetch(`${baseUrl}/api/profile/attachments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: 'evil.pdf',
          mimeType: 'application/pdf',
          dataBase64: Buffer.from('<html><script>alert(1)</script></html>').toString('base64'),
        }),
      });
      assert.equal(spoofRes.status, 400);

      // 2. Accept valid PDF upload
      const validPdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF');
      const uploadRes = await fetch(`${baseUrl}/api/profile/attachments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: '../../My Resume.pdf',
          mimeType: 'application/pdf',
          dataBase64: validPdf.toString('base64'),
        }),
      });
      assert.equal(uploadRes.status, 201);
      const uploaded = (await uploadRes.json()) as {
        attachmentId: string;
        filename: string;
        sizeBytes: number;
      };
      assert.ok(uploaded.attachmentId.startsWith('att-'));
      assert.equal(uploaded.filename, 'My_Resume.pdf');
      assert.equal(uploaded.sizeBytes, validPdf.length);

      // 3. Another user cannot read or delete the owner's attachment
      activeUid = 'other-student-2';
      const otherReadRes = await fetch(`${baseUrl}/api/profile/attachments/${uploaded.attachmentId}`);
      assert.equal(otherReadRes.status, 404);

      const otherDelRes = await fetch(`${baseUrl}/api/profile/attachments/${uploaded.attachmentId}`, {
        method: 'DELETE',
      });
      assert.equal(otherDelRes.status, 200);
      assert.deepEqual(await otherDelRes.json(), { deleted: false });

      // 4. Owner can download with nosniff + attachment disposition
      activeUid = 'owner-student-1';
      const ownerReadRes = await fetch(`${baseUrl}/api/profile/attachments/${uploaded.attachmentId}`);
      assert.equal(ownerReadRes.status, 200);
      assert.equal(ownerReadRes.headers.get('x-content-type-options'), 'nosniff');
      assert.match(ownerReadRes.headers.get('content-disposition') ?? '', /^attachment; filename="My_Resume\.pdf"/);

      // 5. Account deletion wipes the owner's attachment directory completely
      const accountDelRes = await fetch(`${baseUrl}/api/account`, { method: 'DELETE' });
      assert.equal(accountDelRes.status, 200);

      const afterPurgeRes = await fetch(`${baseUrl}/api/profile/attachments/${uploaded.attachmentId}`);
      assert.equal(afterPurgeRes.status, 404);
    });
  } finally {
    await fs.rm(tempRoot, { recursive: true, force: true });
  }
});

test('Jobs service enforces SSRF allowlist, expired filtering, deduplication, and skill-match scoring', async () => {
  const {
    isAllowlistedJobHost,
    deduplicateAndFilterJobs,
    computeJobMatchForStudent,
  } = await import('./jobsService.ts');

  assert.equal(isAllowlistedJobHost('https://remotive.com/api/remote-jobs'), true);
  assert.equal(isAllowlistedJobHost('http://169.254.169.254/latest/meta-data'), false);
  assert.equal(isAllowlistedJobHost('https://evil.internal.local/jobs'), false);

  const now = Date.parse('2026-06-15T00:00:00Z');
  const { activeJobs, filteredExpiredCount, deduplicatedCount } = deduplicateAndFilterJobs(
    [
      {
        id: 'j1',
        employer: 'Acme Cloud',
        roleTitle: 'Backend Intern',
        location: 'Remote',
        jobType: 'Internship',
        applyUrl: 'https://acme.example.com/jobs/1',
        sourceName: 'Remotive',
        postedAt: '2026-06-10T00:00:00Z',
        expiresAt: '2026-07-15T00:00:00Z',
        isExpired: false,
        lastVerifiedAt: '2026-06-15T00:00:00Z',
        descriptionExcerpt: 'Node.js and PostgreSQL APIs',
        requiredSkills: ['Node.js', 'PostgreSQL', 'Docker'],
        isDirectEmployer: false,
      },
      {
        id: 'j2',
        employer: 'Acme Cloud',
        roleTitle: 'Backend Intern',
        location: 'Remote',
        jobType: 'Internship',
        applyUrl: 'https://acme.example.com/jobs/1?utm_source=mirror',
        sourceName: 'Arbeitnow',
        postedAt: '2026-06-11T00:00:00Z',
        expiresAt: '2026-07-15T00:00:00Z',
        isExpired: false,
        lastVerifiedAt: '2026-06-15T00:00:00Z',
        descriptionExcerpt: 'Duplicate posting',
        requiredSkills: ['Node.js'],
        isDirectEmployer: false,
      },
      {
        id: 'j3',
        employer: 'Old Corp',
        roleTitle: 'Legacy Role',
        location: 'Remote',
        jobType: 'Full-Time',
        applyUrl: 'https://old.example.com/jobs/2',
        sourceName: 'The Muse',
        postedAt: '2026-01-01T00:00:00Z',
        expiresAt: '2026-02-01T00:00:00Z',
        isExpired: false,
        lastVerifiedAt: '2026-06-15T00:00:00Z',
        descriptionExcerpt: 'Expired job',
        requiredSkills: ['SQL'],
        isDirectEmployer: false,
      },
    ],
    now,
  );

  assert.equal(activeJobs.length, 1);
  assert.equal(deduplicatedCount, 1);
  assert.equal(filteredExpiredCount, 1);

  const matched = computeJobMatchForStudent(
    activeJobs[0],
    [
      {
        id: 'sql',
        skillId: 'sql',
        skillName: 'PostgreSQL',
        category: 'Databases',
        proficiency: 4,
        assessed: true,
        assessedLevel: 4,
        notes: '',
        updatedAt: '',
      },
    ],
    'Backend Developer',
  );
  assert.ok(matched.matchedSkills.includes('PostgreSQL'));
  assert.ok(matched.missingSkills.includes('Docker'));
  assert.ok(matched.matchScore >= 33);
});

test('Coach, Adaptive Interview, Industry Intel, and Adaptive Assessment routes respond cleanly with validation', async () => {
  const router = createApiRouter({
    authMiddleware: (req: FirebaseAuthRequest, _res, next) => {
      req.firebaseUser = {
        uid: 'student-stage3',
        email: 'stage3@mitaoe.ac.in',
        email_verified: true,
      } as FirebaseAuthRequest['firebaseUser'];
      next();
    },
    fetchLiveIndustryIntelligence: async (input) => ({
      careerId: input.careerId,
      careerTitle: input.careerTitle,
      locationScope: input.locationScope ?? 'Global',
      summary: 'Verified industry intelligence summary for backend roles.',
      coreIndustrySkills: ['SQL', 'REST APIs', 'Docker'],
      emergingSkills: ['OpenTelemetry'],
      employerExpectations: ['Write automated tests'],
      qualificationsAndPrereqs: ['CS degree or equivalent project portfolio'],
      careerStages: ['Intern -> Junior -> Mid -> Senior'],
      sources: [{ title: 'MDN', url: 'https://developer.mozilla.org/' }],
      sourceMode: 'live-search',
      lastVerifiedAt: '2026-06-15T00:00:00Z',
      disclaimer: 'Verified sources',
    }),
    fetchLiveJobsAndInternships: async () => ({
      listings: [],
      feedSourcesUsed: ['Remotive API'],
      filteredExpiredCount: 0,
      deduplicatedCount: 0,
      sourceMode: 'live',
      fetchedAt: '2026-06-15T00:00:00Z',
      notice: null,
    }),
  });

  await withServer(router, async (baseUrl) => {
    const prevKey = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = '';
    try {
      const intelRes = await fetch(`${baseUrl}/api/industry/intelligence`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          careerId: 'backend-developer',
          careerTitle: 'Backend Developer',
          technologies: ['Node.js', 'PostgreSQL'],
        }),
      });
      assert.equal(intelRes.status, 200);
      const intelJson = (await intelRes.json()) as { sourceMode: string; sources: Array<{ url: string }> };
      assert.equal(intelJson.sourceMode, 'live-search');
      assert.equal(intelJson.sources[0].url, 'https://developer.mozilla.org/');

      const jobsRes = await fetch(`${baseUrl}/api/jobs/live`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: 'Backend', jobTypeFilter: 'internship' }),
      });
      assert.equal(jobsRes.status, 200);

      const coachRes = await fetch(`${baseUrl}/api/coach/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ activePlan: null, reports: [] }),
      });
      assert.equal(coachRes.status, 200);
      const coachJson = (await coachRes.json()) as { pacingStatus: string };
      assert.equal(coachJson.pacingStatus, 'no_plan');

      const miStart = await fetch(`${baseUrl}/api/interviews/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          careerId: 'backend-developer',
          careerTitle: 'Backend Developer',
          focusSkills: ['SQL', 'REST APIs'],
          weakSkills: ['Docker'],
        }),
      });
      assert.equal(miStart.status, 201);
      const miData = (await miStart.json()) as {
        questions: Array<{
          id: string;
          type: 'technical' | 'behavioral' | 'scenario' | 'system_design';
          topic: string;
          skillFocus: string;
          difficulty: 'Foundational' | 'Intermediate' | 'Advanced';
          prompt: string;
          rubricCriteria: string[];
        }>;
      };
      assert.equal(miData.questions.length, 4);

      const miEval = await fetch(`${baseUrl}/api/interviews/evaluate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          careerTitle: 'Backend Developer',
          questions: miData.questions,
          responses: miData.questions.map((q) => ({
            questionId: q.id,
            answer:
              'I isolate failure modes using structured logging and automated integration tests because reproducible trade-offs prevent production regressions. For instance, we verify edge case transactions before rollout.',
          })),
        }),
      });
      assert.equal(miEval.status, 200);
      const evalJson = (await miEval.json()) as { overallScore: number; rubricBreakdown: unknown[] };
      assert.ok(evalJson.overallScore > 0);
      assert.equal(evalJson.rubricBreakdown.length, 4);

      // Adaptive assessment start passes previousReports & returns adaptiveContext
      const adaptiveStart = await fetch(`${baseUrl}/api/assessments/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'skill',
          skillId: 'sql',
          skillName: 'SQL & Relational Databases',
          category: 'Databases',
          confirmedCareerTitle: 'Backend Developer',
          previousReports: [
            {
              id: 'r1',
              mode: 'skill',
              skillId: 'sql',
              skillName: 'SQL & Relational Databases',
              completedAt: '2026-06-10T00:00:00Z',
              percentage: 55,
              topicBreakdown: [
                { topic: 'Indexing & Transactions', earnedPoints: 1, maxPoints: 5, percentage: 20, status: 'Gap' },
              ],
            },
          ],
        }),
      });
      assert.equal(adaptiveStart.status, 201);
      const adaptiveData = (await adaptiveStart.json()) as { attemptNumber: number; adaptiveContext: string };
      assert.equal(adaptiveData.attemptNumber, 2);
      assert.match(adaptiveData.adaptiveContext, /Indexing & Transactions/);

      // Unified AI assistant emits confirmation-gated proposedAction
      const aiRes = await fetch(`${baseUrl}/api/ai/assist`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: 'Should I switch career to Backend Developer or create a project blueprint?',
          assistantMode: 'career-explain',
        }),
      });
      assert.equal(aiRes.status, 200);
      const aiJson = (await aiRes.json()) as { proposedAction?: { type: string } };
      assert.ok(aiJson.proposedAction);
      assert.equal(aiJson.proposedAction?.type, 'switch_career');

      // Project blueprint request mentioning target career must propose create_project_blueprint
      const bpAiRes = await fetch(`${baseUrl}/api/ai/assist`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: 'Create a project blueprint for my target career.',
          assistantMode: 'career-explain',
        }),
      });
      assert.equal(bpAiRes.status, 200);
      const bpAiJson = (await bpAiRes.json()) as { proposedAction?: { type: string } };
      assert.ok(bpAiJson.proposedAction);
      assert.equal(bpAiJson.proposedAction?.type, 'create_project_blueprint');
    } finally {
      process.env.GEMINI_API_KEY = prevKey;
    }
  });
});

test('geminiClient reads process.env.GEMINI_API_KEY dynamically, classifies errors, and falls back on 429 quota', async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  try {
    process.env.GEMINI_API_KEY = '';
    assert.equal(getGeminiClient(), null);
    process.env.GEMINI_API_KEY = 'MY_GEMINI_API_KEY';
    assert.equal(getGeminiClient(), null);
    process.env.GEMINI_API_KEY = 'AIzaSyTestExampleKeyValue1234567890';
    assert.ok(getGeminiClient() !== null);

    assert.equal(classifyGeminiError(Object.assign(new Error('rate limit'), { status: 429 })), 'quota');
    assert.equal(classifyGeminiError(new Error('API_KEY_INVALID')), 'invalid-key');
    assert.equal(classifyGeminiError(new Error('socket hang up')), 'other');

    const modelsTried: string[] = [];
    const fakeAi = {
      interactions: {
        create: async (req: { model: string }) => {
          modelsTried.push(req.model);
          if (req.model === PRIMARY_GEMINI_MODEL) {
            const err = new Error('429 Rate limit exceeded for model gemini-4-hydrogen');
            (err as { status?: number }).status = 429;
            throw err;
          }
          return { output_text: '{"ok":true}' };
        },
      },
    };

    const result = await runGeminiInteractionWithFallback({
      ai: fakeAi as unknown as NonNullable<ReturnType<typeof getGeminiClient>>,
      timeoutMs: 2000,
      buildRequest: (model) => ({ model, input: 'ping', store: false }),
    });
    assert.deepEqual(modelsTried, [PRIMARY_GEMINI_MODEL, FALLBACK_GEMINI_MODEL]);
    assert.equal(result.modelUsed, FALLBACK_GEMINI_MODEL);
    assert.equal(result.interaction.output_text, '{"ok":true}');
  } finally {
    process.env.GEMINI_API_KEY = prevKey;
  }
});




