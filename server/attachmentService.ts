import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  MAX_ATTACHMENT_BYTES,
  validateAttachmentUploadInput,
  verifyAttachmentMagicBytes,
} from '../src/shared/profileValidation.ts';

const DEFAULT_ATTACHMENT_ROOT = path.resolve(process.cwd(), 'data', 'profile_attachments');

export interface StoredAttachmentMeta {
  attachmentId: string;
  userId: string;
  filename: string;
  mimeType: string;
  ext: string;
  sizeBytes: number;
  storedFileName: string;
  createdAt: string;
}

function getSafeUserDir(uid: string, rootDir = DEFAULT_ATTACHMENT_ROOT): string {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) {
    throw Object.assign(new Error('Invalid user identifier.'), { status: 400 });
  }
  const baseRoot = path.resolve(rootDir);
  const userDir = path.resolve(baseRoot, uid);
  if (!userDir.startsWith(baseRoot + path.sep)) {
    throw Object.assign(new Error('Unsafe attachment storage path.'), { status: 400 });
  }
  return userDir;
}

function getSafeFilePath(userDir: string, fileName: string): string {
  const resolved = path.resolve(userDir, fileName);
  if (!resolved.startsWith(userDir + path.sep)) {
    throw Object.assign(new Error('Path traversal rejected.'), { status: 400 });
  }
  return resolved;
}

export async function saveUserProfileAttachment(
  input: {
    uid: string;
    filename: string;
    mimeType: string;
    dataBase64: string;
  },
  rootDir = DEFAULT_ATTACHMENT_ROOT,
): Promise<StoredAttachmentMeta> {
  const rawBase64 = input.dataBase64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
  if (!rawBase64 || !/^[A-Za-z0-9+/=]+$/.test(rawBase64)) {
    throw Object.assign(new Error('Invalid base64 file encoding.'), { status: 400 });
  }

  const bytes = Buffer.from(rawBase64, 'base64');
  const check = validateAttachmentUploadInput({
    filename: input.filename,
    mimeType: input.mimeType,
    sizeBytes: bytes.length,
  });
  if (!check.valid) {
    throw Object.assign(new Error(check.error || 'Invalid attachment file.'), { status: 400 });
  }

  if (bytes.length > MAX_ATTACHMENT_BYTES) {
    throw Object.assign(new Error('File exceeds the 2 MB upload limit.'), { status: 400 });
  }

  if (!verifyAttachmentMagicBytes(check.ext, new Uint8Array(bytes))) {
    throw Object.assign(
      new Error(`File contents do not match a valid ${check.ext} document or image.`),
      { status: 400 },
    );
  }

  const userDir = getSafeUserDir(input.uid, rootDir);
  await fs.mkdir(userDir, { recursive: true });

  const attachmentId = `att-${crypto.randomUUID().slice(0, 16)}`;
  const storedFileName = `${attachmentId}${check.ext}`;
  const filePath = getSafeFilePath(userDir, storedFileName);
  const metaPath = getSafeFilePath(userDir, `${attachmentId}.meta.json`);

  const meta: StoredAttachmentMeta = {
    attachmentId,
    userId: input.uid,
    filename: check.safeName,
    mimeType: check.normalizedMime,
    ext: check.ext,
    sizeBytes: bytes.length,
    storedFileName,
    createdAt: new Date().toISOString(),
  };

  await fs.writeFile(filePath, bytes);
  await fs.writeFile(metaPath, JSON.stringify(meta), 'utf8');
  return meta;
}

export async function readUserProfileAttachment(
  uid: string,
  attachmentId: string,
  rootDir = DEFAULT_ATTACHMENT_ROOT,
): Promise<{ meta: StoredAttachmentMeta; buffer: Buffer } | null> {
  if (!/^att-[a-zA-Z0-9_-]{4,64}$/.test(attachmentId)) {
    throw Object.assign(new Error('Invalid attachment identifier.'), { status: 400 });
  }
  const userDir = getSafeUserDir(uid, rootDir);
  const metaPath = getSafeFilePath(userDir, `${attachmentId}.meta.json`);

  let rawMeta: string;
  try {
    rawMeta = await fs.readFile(metaPath, 'utf8');
  } catch {
    return null;
  }

  const meta = JSON.parse(rawMeta) as StoredAttachmentMeta;
  if (meta.userId !== uid) {
    throw Object.assign(new Error('Access denied for attachment.'), { status: 403 });
  }

  const filePath = getSafeFilePath(userDir, meta.storedFileName);
  try {
    const buffer = await fs.readFile(filePath);
    return { meta, buffer };
  } catch {
    return null;
  }
}

export async function deleteUserProfileAttachment(
  uid: string,
  attachmentId: string,
  rootDir = DEFAULT_ATTACHMENT_ROOT,
): Promise<boolean> {
  if (!/^att-[a-zA-Z0-9_-]{4,64}$/.test(attachmentId)) {
    throw Object.assign(new Error('Invalid attachment identifier.'), { status: 400 });
  }
  const userDir = getSafeUserDir(uid, rootDir);
  const metaPath = getSafeFilePath(userDir, `${attachmentId}.meta.json`);

  let meta: StoredAttachmentMeta | null = null;
  try {
    const rawMeta = await fs.readFile(metaPath, 'utf8');
    meta = JSON.parse(rawMeta) as StoredAttachmentMeta;
  } catch {
    return false;
  }

  if (meta && meta.userId !== uid) {
    throw Object.assign(new Error('Access denied for attachment.'), { status: 403 });
  }

  if (meta?.storedFileName) {
    await fs.rm(getSafeFilePath(userDir, meta.storedFileName), { force: true });
  }
  await fs.rm(metaPath, { force: true });
  return true;
}

export async function deleteAllUserProfileAttachments(
  uid: string,
  rootDir = DEFAULT_ATTACHMENT_ROOT,
): Promise<void> {
  const userDir = getSafeUserDir(uid, rootDir);
  await fs.rm(userDir, { recursive: true, force: true });
}
