import { desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  aiGuidanceLogs,
  careerMatchSnapshots,
  industryIntelCache,
  jobListingsCache,
  users,
} from './schema.ts';

export async function syncSqlUser(input: {
  uid: string;
  email: string;
  fullName: string;
  role?: 'student' | 'admin';
  college?: string;
  department?: string;
}) {
  try {
    const assignedRole = input.role === 'admin' ? 'admin' : 'student';
    const result = await db
      .insert(users)
      .values({
        uid: input.uid,
        email: input.email,
        fullName: input.fullName,
        role: assignedRole,
        college: input.college ?? '',
        department: input.department ?? '',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: input.email,
          fullName: input.fullName,
          ...(assignedRole === 'admin' ? { role: 'admin' } : {}),
          college: input.college ?? '',
          department: input.department ?? '',
          updatedAt: new Date(),
        },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database user sync failed:', error);
    throw new Error('Unable to synchronize user record. Please try again.', { cause: error });
  }
}

export async function recordAiGuidanceLog(input: {
  userUid: string;
  assistantMode: string;
  careerId: string;
  prompt: string;
  responseMode: string;
  modelUsed: string;
  summary: string;
}) {
  try {
    const result = await db
      .insert(aiGuidanceLogs)
      .values({
        userUid: input.userUid,
        assistantMode: input.assistantMode,
        careerId: input.careerId,
        prompt: input.prompt.slice(0, 1200),
        responseMode: input.responseMode,
        modelUsed: input.modelUsed,
        summary: input.summary.slice(0, 1200),
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Failed to record AI guidance log:', error);
    throw new Error('Unable to store AI guidance history.', { cause: error });
  }
}

export async function listAiGuidanceLogs(userUid: string) {
  try {
    return await db
      .select({
        id: aiGuidanceLogs.id,
        assistantMode: aiGuidanceLogs.assistantMode,
        careerId: aiGuidanceLogs.careerId,
        prompt: aiGuidanceLogs.prompt,
        responseMode: aiGuidanceLogs.responseMode,
        modelUsed: aiGuidanceLogs.modelUsed,
        summary: aiGuidanceLogs.summary,
        createdAt: aiGuidanceLogs.createdAt,
      })
      .from(aiGuidanceLogs)
      .where(eq(aiGuidanceLogs.userUid, userUid))
      .orderBy(desc(aiGuidanceLogs.createdAt))
      .limit(15);
  } catch (error) {
    console.error('Failed to read AI guidance logs:', error);
    throw new Error('Unable to load AI guidance history.', { cause: error });
  }
}

export async function recordSqlMatchSnapshot(input: {
  id: string;
  userUid: string;
  topCareerId: string;
  topScore: number;
  snapshotJson: string;
}) {
  try {
    const result = await db
      .insert(careerMatchSnapshots)
      .values(input)
      .onConflictDoNothing()
      .returning();
    return result[0] ?? null;
  } catch (error) {
    console.error('Failed to save match snapshot in SQL:', error);
    throw new Error('Unable to save match snapshot.', { cause: error });
  }
}

export async function getCachedIndustryIntel(careerId: string, maxAgeHours = 24) {
  try {
    const rows = await db
      .select()
      .from(industryIntelCache)
      .where(eq(industryIntelCache.careerId, careerId))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    const ageMs = Date.now() - new Date(row.fetchedAt).getTime();
    if (ageMs > maxAgeHours * 60 * 60 * 1000) {
      return { stale: true, row };
    }
    return { stale: false, row };
  } catch (error) {
    console.warn('Industry cache read skipped:', error);
    return null;
  }
}

export async function upsertIndustryIntelCache(input: {
  careerId: string;
  careerTitle: string;
  locationScope: string;
  reportJson: string;
  sourceMode: string;
}) {
  try {
    const now = new Date();
    const [saved] = await db
      .insert(industryIntelCache)
      .values({
        careerId: input.careerId,
        careerTitle: input.careerTitle,
        locationScope: input.locationScope,
        reportJson: input.reportJson,
        sourceMode: input.sourceMode,
        fetchedAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: industryIntelCache.careerId,
        set: {
          careerTitle: input.careerTitle,
          locationScope: input.locationScope,
          reportJson: input.reportJson,
          sourceMode: input.sourceMode,
          fetchedAt: now,
          updatedAt: now,
        },
      })
      .returning();
    return saved;
  } catch (error) {
    console.warn('Industry cache write skipped:', error);
    return null;
  }
}

export async function listCachedJobListings(limitCount = 40) {
  try {
    return await db
      .select()
      .from(jobListingsCache)
      .where(eq(jobListingsCache.isExpired, 0))
      .orderBy(desc(jobListingsCache.updatedAt))
      .limit(limitCount);
  } catch (error) {
    console.warn('Job listings cache read skipped:', error);
    return [];
  }
}

export async function upsertJobListingsCache(
  items: Array<{
    id: string;
    sourceName: string;
    employer: string;
    roleTitle: string;
    location: string;
    jobType: string;
    applyUrl: string;
    postedAt: string;
    expiresAt: string;
    isExpired: number;
    lastVerifiedAt: string;
    rawJson: string;
  }>,
) {
  try {
    const now = new Date();
    for (const item of items.slice(0, 60)) {
      await db
        .insert(jobListingsCache)
        .values({
          ...item,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: jobListingsCache.id,
          set: {
            sourceName: item.sourceName,
            employer: item.employer,
            roleTitle: item.roleTitle,
            location: item.location,
            jobType: item.jobType,
            applyUrl: item.applyUrl,
            postedAt: item.postedAt,
            expiresAt: item.expiresAt,
            isExpired: item.isExpired,
            lastVerifiedAt: item.lastVerifiedAt,
            rawJson: item.rawJson,
            updatedAt: now,
          },
        });
    }
  } catch (error) {
    console.warn('Job listings cache write skipped:', error);
  }
}

export async function deleteSqlUserAndData(userUid: string): Promise<{ deleted: boolean }> {
  try {
    await db.transaction(async (tx) => {
      await tx.delete(aiGuidanceLogs).where(eq(aiGuidanceLogs.userUid, userUid));
      await tx.delete(careerMatchSnapshots).where(eq(careerMatchSnapshots.userUid, userUid));
      await tx.delete(users).where(eq(users.uid, userUid));
    });
    return { deleted: true };
  } catch (error) {
    console.error('Failed to delete Cloud SQL user records:', error);
    throw new Error('Unable to delete Cloud SQL user data.', { cause: error });
  }
}
