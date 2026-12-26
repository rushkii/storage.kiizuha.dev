import { and, eq, lt, sql } from 'drizzle-orm';
import { db } from '#server/db/index.ts';
import { file, folder, uploadSession, type CompletedPart } from '#server/db/schema.ts';
import {
  abortMultipartUpload,
  assertUserKey,
  completeMultipartUpload,
  createPartUploadUrl,
  deleteObject,
  headObject,
  getMultipartPartSize,
  startMultipartUpload,
  userObjectKey
} from '#server/s3/index.ts';
import { formatBytes } from '#lib/file-kind.ts';
import { STORAGE_QUOTA_BYTES, UPLOAD_FILE_MAX_BYTES } from '#lib/schemas/storage.ts';
import { UserFacingError } from './errors.ts';
import { loadFolderIndex } from './folder-index.ts';

// Resumable uploads. Each file is an S3 multipart upload tracked by an `upload_session` row:
// the browser asks for one presigned URL per part, reports each finished part, and the server
// completes the upload and creates the file row. The session survives reloads until it is
// completed, aborted, or abandoned for 7 days.

const STALE_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

const partCountOf = (size: number, partSize: number) => Math.max(1, Math.ceil(size / partSize));

/** The session row, only when it belongs to `userId`. Never trusts a key or uploadId from the client. */
const loadSession = async (userId: string, sessionId: string) => {
  const [row] = await db
    .select()
    .from(uploadSession)
    .where(and(eq(uploadSession.id, sessionId), eq(uploadSession.userId, userId)));
  if (!row) throw new UserFacingError('This upload no longer exists. Start it again.', 404);
  assertUserKey(userId, row.key);
  return row;
};

type Queryable = Pick<typeof db, 'select'>;

/** Bytes a user holds: stored files (bin included) plus open upload sessions at full size. */
const reservedBytes = async (q: Queryable, userId: string) => {
  const [stored] = await q
    .select({ bytes: sql<number>`coalesce(sum(${file.size}), 0)`.mapWith(Number) })
    .from(file)
    .where(eq(file.userId, userId));

  const [pending] = await q
    .select({ bytes: sql<number>`coalesce(sum(${uploadSession.size}), 0)`.mapWith(Number) })
    .from(uploadSession)
    .where(eq(uploadSession.userId, userId));

  return (stored?.bytes ?? 0) + (pending?.bytes ?? 0);
};

/** @throws {UserFacingError} 413 when `input` would take the user past `STORAGE_QUOTA_BYTES`. */
const assertQuota = async (
  q: Queryable,
  userId: string,
  input: { fileName: string; size: number }
) => {
  const free = Math.max(0, STORAGE_QUOTA_BYTES - (await reservedBytes(q, userId)));
  if (input.size > free) {
    throw new UserFacingError(
      `Not enough storage for “${input.fileName}”: ${formatBytes(free)} of ${formatBytes(STORAGE_QUOTA_BYTES)} left. Empty the bin or delete files to make room.`,
      413
    );
  }
};

/**
 * Opens a multipart upload for one file in a live folder and stores its session. The object key
 * is generated here from the user id and a new file id, never taken from the client.
 *
 * The file must fit `UPLOAD_FILE_MAX_BYTES`, and the user's stored files plus every open upload
 * session must stay within `STORAGE_QUOTA_BYTES`. Open sessions count at their full size, so
 * uploads running in parallel cannot overshoot the quota together.
 * @returns The session id plus the part size and part count the browser must slice the file into.
 * @throws {UserFacingError} 404 when the destination folder is gone or in the bin, 413 when the
 * file is too large or would go over the storage quota.
 */
export const startUpload = async (
  userId: string,
  input: {
    folderId: string;
    fileName: string;
    size: number;
    lastModified: number;
    contentType: string;
  }
) => {
  const index = await loadFolderIndex(userId);
  if (!index.get(input.folderId) || index.isBinned(input.folderId)) {
    throw new UserFacingError('The destination folder no longer exists.', 404);
  }

  if (input.size > UPLOAD_FILE_MAX_BYTES) {
    throw new UserFacingError(
      `“${input.fileName}” is larger than the ${formatBytes(UPLOAD_FILE_MAX_BYTES)} upload limit.`,
      413
    );
  }
  // Fails fast before an R2 upload is opened; checked again under the lock below.
  await assertQuota(db, userId, input);

  const fileId = crypto.randomUUID();
  const key = userObjectKey(userId, fileId);
  const partSize = getMultipartPartSize(input.size);
  const { uploadId } = await startMultipartUpload(key);

  let row: { id: string };
  try {
    row = await db.transaction(async (tx) => {
      // One user's uploads start one at a time, so each check sees the sessions opened before it.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${userId}, 0))`);
      await assertQuota(tx, userId, input);
      const [inserted] = await tx
        .insert(uploadSession)
        .values({
          userId,
          folderId: input.folderId,
          fileId,
          key,
          uploadId,
          fileName: input.fileName,
          size: input.size,
          lastModified: input.lastModified,
          contentType: input.contentType || 'application/octet-stream',
          partSize
        })
        .returning({ id: uploadSession.id });
      return inserted;
    });
  } catch (error) {
    await abortMultipartUpload(key, uploadId).catch(() => undefined);
    throw error;
  }

  return { sessionId: row.id, partSize, partCount: partCountOf(input.size, partSize) };
};

/** Requested right before each part is sent; URLs expire after 15 minutes. */
export const getPartUploadUrl = async (userId: string, sessionId: string, partNumber: number) => {
  const session = await loadSession(userId, sessionId);
  if (partNumber > partCountOf(session.size, session.partSize)) {
    throw new UserFacingError('This part is outside the file.');
  }
  return createPartUploadUrl(session.key, session.uploadId, partNumber);
};

/**
 * Records one finished part. Parts of the same file finish in parallel, so the row is updated
 * in one statement instead of read-modify-write.
 */
export const recordPart = async (userId: string, sessionId: string, part: CompletedPart) => {
  const entry = JSON.stringify([{ partNumber: part.partNumber, etag: part.etag }]);
  const rows = await db
    .update(uploadSession)
    .set({
      completedParts: sql`coalesce((
        select jsonb_agg(e) from jsonb_array_elements(${uploadSession.completedParts}) e
        where (e->>'partNumber')::int <> ${part.partNumber}
      ), '[]'::jsonb) || ${entry}::jsonb`,
      status: 'uploading',
      lastActivityAt: new Date()
    })
    .where(and(eq(uploadSession.id, sessionId), eq(uploadSession.userId, userId)))
    .returning({ id: uploadSession.id });
  if (!rows.length) throw new UserFacingError('This upload no longer exists. Start it again.', 404);
};

/**
 * Marks a session as uploading or paused and refreshes its activity time, so a paused upload
 * is not treated as abandoned. Does nothing when the session is not the user's.
 */
export const setUploadStatus = async (
  userId: string,
  sessionId: string,
  status: 'uploading' | 'paused'
) => {
  await db
    .update(uploadSession)
    .set({ status, lastActivityAt: new Date() })
    .where(and(eq(uploadSession.id, sessionId), eq(uploadSession.userId, userId)));
};

/** Drops an upload that cannot become a file: its R2 parts or object, then its session. */
const discardUpload = async (session: { id: string; key: string; uploadId: string }) => {
  await abortMultipartUpload(session.key, session.uploadId).catch(() => undefined);
  await deleteObject(session.key).catch(() => undefined);
  await db.delete(uploadSession).where(eq(uploadSession.id, session.id));
};

/**
 * Completes the multipart upload, then creates the file row and drops the session in one
 * transaction. The destination folder is checked again (it may have been binned or deleted
 * since the upload started), and the stored object's real size must match the size declared at
 * start, since that size feeds storage usage and zip lengths.
 * @throws {UserFacingError} 404 when the folder is gone, 422 when the size does not match.
 */
export const completeUpload = async (userId: string, sessionId: string) => {
  const session = await loadSession(userId, sessionId);
  const expected = partCountOf(session.size, session.partSize);
  const parts = [...new Map(session.completedParts.map((p) => [p.partNumber, p])).values()];
  if (parts.length !== expected) {
    throw new UserFacingError(
      `Only ${parts.length} of ${expected} parts arrived. Resume the upload to send the rest.`
    );
  }

  const index = await loadFolderIndex(userId);
  if (!index.get(session.folderId) || index.isBinned(session.folderId)) {
    await discardUpload(session);
    throw new UserFacingError('The destination folder was removed. The upload was cancelled.', 404);
  }

  await completeMultipartUpload(session.key, session.uploadId, parts);

  const stored = await headObject(session.key);
  if (!stored || stored.size !== session.size) {
    await discardUpload(session);
    throw new UserFacingError(
      'The uploaded file does not match its expected size. Upload it again.',
      422
    );
  }

  const [{ name: folderName }] = await db
    .select({ name: folder.name })
    .from(folder)
    .where(eq(folder.id, session.folderId));

  const created = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(file)
      .values({
        id: session.fileId,
        userId,
        folderId: session.folderId,
        name: session.fileName,
        key: session.key,
        size: session.size,
        contentType: session.contentType
      })
      .returning({ id: file.id, name: file.name, folderId: file.folderId });
    await tx.delete(uploadSession).where(eq(uploadSession.id, session.id));
    return row;
  });

  return { ...created, folderName };
};

/** No undo: aborts the R2 upload (dropping stored parts) and deletes the session. */
export const abortUpload = async (userId: string, sessionId: string) => {
  const session = await loadSession(userId, sessionId);
  await abortMultipartUpload(session.key, session.uploadId);
  await db.delete(uploadSession).where(eq(uploadSession.id, session.id));
};

/** Unfinished uploads, shown after a reload as "paused (page reloaded)". */
export const listPendingUploads = async (userId: string) => {
  const rows = await db
    .select({
      id: uploadSession.id,
      folderId: uploadSession.folderId,
      folderName: folder.name,
      fileName: uploadSession.fileName,
      size: uploadSession.size,
      lastModified: uploadSession.lastModified,
      partSize: uploadSession.partSize,
      completedParts: uploadSession.completedParts,
      lastActivityAt: uploadSession.lastActivityAt
    })
    .from(uploadSession)
    .innerJoin(folder, eq(folder.id, uploadSession.folderId))
    .where(eq(uploadSession.userId, userId));

  return rows.map((row) => ({
    ...row,
    partCount: partCountOf(row.size, row.partSize),
    uploadedBytes: Math.min(row.size, row.completedParts.length * row.partSize)
  }));
};

/**
 * Scheduled job: aborts multipart uploads with no activity for 7 days and deletes their
 * sessions, so abandoned parts stop taking up storage.
 */
export const abortStaleUploads = async (now = new Date()) => {
  const stale = await db
    .select()
    .from(uploadSession)
    .where(lt(uploadSession.lastActivityAt, new Date(now.getTime() - STALE_AFTER_MS)));
  for (const session of stale) {
    assertUserKey(session.userId, session.key);
    await abortMultipartUpload(session.key, session.uploadId).catch(() => undefined);
    await db.delete(uploadSession).where(eq(uploadSession.id, session.id));
  }
  return stale.length;
};
