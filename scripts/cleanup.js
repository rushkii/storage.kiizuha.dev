// Daily cleanup, started by the host's cron (see "Scheduled cleanup" in README.md):
//
// - deletes items that have been in the bin for more than 30 days: R2 objects first, then rows
// - aborts uploads with no activity for 7 days and deletes their sessions
//
// Runs inside the production image, which has no access to `src/`, so it uses plain SQL.
// `--dry-run` only prints what would be removed. Exits with 1 when any item failed; failed items
// keep their rows, so the next run tries them again.

import { AbortMultipartUploadCommand, DeleteObjectsCommand, S3Client } from '@aws-sdk/client-s3';
import postgres from 'postgres';

/** Keep in sync with `BIN_RETENTION_DAYS` in `src/lib/schemas/storage.ts`. */
const BIN_RETENTION_DAYS = 30;
const STALE_UPLOAD_DAYS = 7;
/** S3 accepts at most 1000 keys per DeleteObjects request. */
const DELETE_BATCH_SIZE = 1000;

const dryRun = process.argv.includes('--dry-run');

const env = (name) => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
};

const bucket = env('S3_BUCKET');
// Same options as `src/lib/server/s3/client.ts`.
const s3 = new S3Client({
  region: process.env.S3_REGION || 'us-east-1',
  endpoint: process.env.S3_ENDPOINT || undefined,
  credentials: {
    accessKeyId: env('S3_ACCESS_KEY_ID'),
    secretAccessKey: env('S3_SECRET_ACCESS_KEY')
  },
  requestChecksumCalculation: 'WHEN_REQUIRED',
  responseChecksumValidation: 'WHEN_REQUIRED'
});
const sql = postgres(env('DATABASE_URL'), { max: 1, onnotice: () => {} });

/** Refuses a key outside its owner's space, like `assertUserKey` in the app. */
const assertUserKey = ({ user_id: userId, key }) => {
  const prefix = `users/${userId}/`;
  const parts = key.split('/');
  if (
    !key.startsWith(prefix) ||
    key.length === prefix.length ||
    parts.some((part) => !part || part === '.' || part === '..')
  ) {
    throw new Error(`S3 key "${key}" is outside the space of user ${userId}`);
  }
};

const deleteObjects = async (rows) => {
  rows.forEach(assertUserKey);
  for (let i = 0; i < rows.length; i += DELETE_BATCH_SIZE) {
    const batch = rows.slice(i, i + DELETE_BATCH_SIZE);
    const result = await s3.send(
      new DeleteObjectsCommand({
        Bucket: bucket,
        Delete: { Objects: batch.map(({ key }) => ({ Key: key })), Quiet: true }
      })
    );
    if (result.Errors?.length) {
      throw new Error(
        `Failed to delete S3 objects: ${result.Errors.map((e) => `${e.Key} (${e.Code})`).join(', ')}`
      );
    }
  }
};

const abortUpload = async (row) => {
  assertUserKey(row);
  try {
    await s3.send(
      new AbortMultipartUploadCommand({ Bucket: bucket, Key: row.key, UploadId: row.upload_id })
    );
  } catch (error) {
    // Already aborted or completed: only the row is left to delete.
    if (error?.name !== 'NoSuchUpload') throw error;
  }
};

const binCutoff = new Date(Date.now() - BIN_RETENTION_DAYS * 86_400_000);
const uploadCutoff = new Date(Date.now() - STALE_UPLOAD_DAYS * 86_400_000);

let failures = 0;
const totals = { folders: 0, files: 0, uploads: 0 };

/**
 * Runs `work` for each id in its own transaction. `work` locks its rows and checks the age again,
 * so an item restored or resumed meanwhile is left alone, and a failure keeps the rows.
 */
const each = async (label, ids, work) => {
  for (const { id } of ids) {
    try {
      await sql.begin((tx) => work(tx, id));
    } catch (error) {
      failures++;
      console.error(`Could not clean up ${label} ${id}:`, error);
    }
  }
};

const purgeFolder = async (tx, id) => {
  const [expired] = await tx`
    select id from folder where id = ${id} and deleted_at < ${binCutoff} for update`;
  if (!expired) return;

  // Locking the folders also keeps files and uploads from being added to them until the end.
  const folders = await tx`
    select id from folder where id in (
      with recursive tree as (
        select id from folder where id = ${id}
        union
        select child.id from folder child join tree on child.parent_id = tree.id
      )
      select id from tree
    ) for update`;
  const folderIds = folders.map((row) => row.id);
  const files = await tx`
    select user_id, key from file where folder_id = any(${folderIds}) for update`;
  const uploads = await tx`
    select user_id, key, upload_id from upload_session
    where folder_id = any(${folderIds}) for update`;

  if (!dryRun) {
    await deleteObjects(files);
    for (const upload of uploads) await abortUpload(upload);
    // Cascades to subfolders, files, upload sessions and share items.
    await tx`delete from folder where id = ${id}`;
  }
  totals.folders += folders.length;
  totals.files += files.length;
  totals.uploads += uploads.length;
};

const purgeFile = async (tx, id) => {
  const files = await tx`
    select user_id, key from file where id = ${id} and deleted_at < ${binCutoff} for update`;
  if (!files.length) return;
  if (!dryRun) {
    await deleteObjects(files);
    await tx`delete from file where id = ${id}`;
  }
  totals.files++;
};

const abortStaleUpload = async (tx, id) => {
  const [upload] = await tx`
    select user_id, key, upload_id from upload_session
    where id = ${id} and last_activity_at < ${uploadCutoff} for update`;
  if (!upload) return;
  if (!dryRun) {
    await abortUpload(upload);
    await tx`delete from upload_session where id = ${id}`;
  }
  totals.uploads++;
};

try {
  // Only one run at a time. The lock is released when the connection closes.
  const [{ locked }] =
    await sql`select pg_try_advisory_lock(hashtext('storage-cleanup')) as locked`;
  if (!locked) {
    console.log('Another cleanup is still running; nothing done.');
  } else {
    await each(
      'folder',
      await sql`select id from folder where deleted_at < ${binCutoff}`,
      purgeFolder
    );
    await each('file', await sql`select id from file where deleted_at < ${binCutoff}`, purgeFile);
    await each(
      'upload',
      await sql`select id from upload_session where last_activity_at < ${uploadCutoff}`,
      abortStaleUpload
    );
    console.log(
      `${new Date().toISOString()} ${dryRun ? 'Would remove' : 'Removed'} ${totals.folders} folders, ` +
        `${totals.files} files and ${totals.uploads} unfinished uploads. ${failures} failed.`
    );
  }
} finally {
  await sql.end();
  s3.destroy();
}

if (failures) process.exitCode = 1;
