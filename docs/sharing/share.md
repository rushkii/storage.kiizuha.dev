# Sharing

This document describes sharing files and folders publicly.

## Share dialog

Opened from the selection toolbar or the row ⋮ menu (see [folder-page.md](../folder/folder-page.md#selection-and-toolbar)).

- **One file selected**: no item picker. The link serves the raw file.
- **A folder, or several items**: the dialog shows an accordion tree of the selection. The owner MUST tick the files to share; nothing is pre-selected and at least one file is required.
  - A subfolder is an accordion section listing its files. Ticking the subfolder header selects all its files; the subfolder is shared only through the files ticked inside it.
  - Files added to a folder later are NOT shared automatically.
- **A share is a snapshot.** File names and subfolders are copied into the share when it is created (`share_item.name` and `path`). Renaming, moving or binning the files or folders later does not change the public page. Only a permanent delete (by hand or by the 30-day cleanup) removes a file from its shares.
- Subfolders are named relative to the selection. Folders above it never appear on the public page.
- **Expiry** (select): 1 day, 3 days, **7 days (default)**, Until I unshare. Counted from creation.
- After creating, the dialog shows the link with a Copy button.

All shares are 100% public: anyone with the link can download, no login.

## Public page

Route `/s/[token]`. No sidebar, no app chrome, `noindex`.

- **File share**: the server load validates the share and redirects (302) to a fresh presigned URL with `Content-Disposition: attachment`. Share URLs are stable app URLs; presigned URLs are never handed out as share links.
- **Listing share**: a simple data table (Name, Size, Download). Files in subfolders are grouped under accordion sections per subfolder. Each Download goes through `/s/[token]/f/[fileId]`, which checks the file belongs to the share, then redirects like a file share. No preview or video streaming.
- Files in the bin are still shared; permanently deleted files are gone. If nothing remains, the page shows the unavailable state.
- Disclaimer in the listing share's page footer (a file share redirects straight to the download and has no page): "Files are shared by their uploader and are not checked by this service. Download and open them at your own risk." See [security.md](../security/security.md#principle-stored-files-are-untrusted-content).
- Expired, revoked or unknown token: an "This link has expired or was removed" page (same response for all three).

## Acceptance criteria

- A file not ticked in the dialog cannot be downloaded through the share, even by guessing its id.
- After expiry or unshare, the page and every `/s/...` link stop working at once.
- A presigned storage URL that was already issued cannot be revoked: S3 and R2 only let it expire, at most 15 minutes after it was issued (`PRESIGNED_URL_EXPIRES_IN_SEC`). Someone who opened a file just before the unshare can use that URL until then.
- Renaming, moving or binning a shared file or its folders leaves the public page unchanged.
