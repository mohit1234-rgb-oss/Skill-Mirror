import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import express, { type NextFunction, type Request, type Response } from 'express';
import { SEED_CAREERS, SEED_RESOURCES, SEED_SKILLS } from '../src/shared/seedData.ts';
import { createApiRouter } from './routes.ts';
import { requireFirebaseAuth, type FirebaseAuthRequest } from './middleware/auth.ts';

async function withServer(
  router: express.Router,
  fn: (baseUrl: string) => Promise<void>,
): Promise<void> {
  const app = express();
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
