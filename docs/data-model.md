# Data Model

This document lists the app tables. Better Auth tables live in `src/lib/server/db/auth.schema.ts`; app tables live in `src/lib/server/db/schema.ts`. Every schema change follows the migration steps in `CLAUDE.md` (never `db:push`).

All app tables have `userId` (FK → `user.id`, cascade delete) so every query is scoped to the signed-in user, and `createdAt` / `updatedAt` timestamps.

## Better Auth additions

Extra fields on Better Auth tables, declared through Better Auth's `additionalFields` and generated with `pnpm auth:schema`.

### user

| Column | Notes |
| ------ | ----- |
| `image` | Built-in. Holds the avatar's R2 object key (`userObjectKey(userId, ...)`), not a URL. Null when there is no avatar. See [profile-settings-page.md](account/settings/profile-settings-page.md#avatar). |
| `useGravatar` | boolean, default `false`. Show the Gravatar image when `image` is null. |

### session

| Column | Notes |
| ------ | ----- |
| `loginMode` | `idle_1h` \| `fixed_days` \| `until_logout`, chosen at login. See [login-page.md](authentication/login-page.md#session-length). |
| `loginDays` | 1–90, set only for `fixed_days` |
| `expiresAt` | Built-in. Slides forward for `idle_1h` and `until_logout`; fixed for `fixed_days`. |
| `lastActiveAt` | Updated on requests, at most once per minute, for every mode. "Last activity" on the Sessions tab. |
| `ipAddress`, `userAgent` | Built-in. Shown on the Sessions tab. |

## category

| Column | Notes |
| ------ | ----- |
| `id` | PK |
| `name` | unique per user |
| `position` | sidebar order |

## folder

| Column | Notes |
| ------ | ----- |
| `id` | PK |
| `parentId` | FK → `folder.id`, null for root folders |
| `categoryId` | FK → `category.id`, set only for root folders |
| `name` | unique among siblings (same category or same parent) |
| `position` | sidebar order of a root folder within its category; ties sort by name |
| `deletedAt` | null unless in the bin |

## file

| Column | Notes |
| ------ | ----- |
| `id` | PK |
| `folderId` | FK → `folder.id` |
| `name` | display name; duplicates allowed |
| `key` | R2 object key, `userObjectKey(userId, fileId)`. Built from the id, not the name, so rename and move only touch the DB. |
| `size` | bytes |
| `contentType` | |
| `deletedAt` | null unless in the bin |

## upload_session

One row per unfinished multipart upload. See [upload-flow.md](upload/upload-flow.md).

| Column | Notes |
| ------ | ----- |
| `id` | PK |
| `folderId` | target folder |
| `key`, `uploadId` | R2 multipart upload |
| `fileName`, `size`, `lastModified`, `contentType` | used to verify a re-selected file |
| `partSize` | fixed for the whole upload (R2 requires equal part sizes) |
| `completedParts` | jsonb `{ partNumber, etag }[]` |
| `status` | `uploading` \| `paused` |
| `lastActivityAt` | updated on every completed part; drives the 7-day cleanup |

## share

| Column | Notes |
| ------ | ----- |
| `id` | PK |
| `token` | unique, random, URL-safe (≥ 128 bits) |
| `kind` | `file` (single file, raw download) \| `listing` (folder or multi-item share) |
| `title` | shown on the public page and in What I shared |
| `rootFolderId` | set when a single folder was shared |
| `expiresAt` | null = until unshared |
| `revokedAt` | set on unshare |

## share_item

| Column | Notes |
| ------ | ----- |
| `shareId` | FK → `share.id`, cascade delete |
| `fileId` | FK → `file.id`, cascade delete |
| `name` | file name when the share was created |
| `path` | subfolder shown on the public page when the share was created, e.g. `Raw / Day 1`; empty for the top level |

Files are the only shared unit. `name` and `path` never change after creation, so the public page does not follow renames and moves.

## item_access

Tracks opens for Recent. See [recent-page.md](recent/recent-page.md).

| Column | Notes |
| ------ | ----- |
| `itemType` | `file` \| `folder` |
| `itemId` | |
| `openCount` | |
| `lastOpenedAt` | |

Unique on `(userId, itemType, itemId)`.

## Scheduled jobs

| Job | Rule |
| --- | ---- |
| Purge bin | Items with `deletedAt` older than 30 days: delete R2 objects, then rows. |
| Abort stale uploads | `upload_session` with `lastActivityAt` older than 7 days: `abortMultipartUpload`, then delete the row. |
| Expire shares | No job needed: expired shares are filtered at read time. |

The first two run from `scripts/cleanup.js`, started once a day by the server's system cron (see "Scheduled cleanup" in the [README](../README.md#scheduled-cleanup)). Each item is removed in its own transaction, so a failed one keeps its rows and is retried on the next run.
