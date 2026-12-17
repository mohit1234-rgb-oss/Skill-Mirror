import { desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { aiGuidanceLogs, careerMatchSnapshots, users } from './schema.ts';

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
