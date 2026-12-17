import { toast } from 'svelte-sonner';
import { previewKindOf, type PreviewKind } from '#lib/file-kind.ts';
import { getPublicPreviewUrl } from '#lib/remotes/share.remote.ts';

// The file a public share page is previewing. One instance per page, since the page has no
// login and no app shell to share state with.

// Not imported from `item-actions`, which would pull the app's library remotes into this page.
const errorMessage = (cause: unknown, fallback: string) =>
  (cause as { body?: { message?: string } })?.body?.message ?? fallback;

export type PublicPreviewFile = { id: string; name: string; kind: PreviewKind; url?: string };

export class PublicPreview {
  file = $state<PublicPreviewFile | null>(null);
  /** Id of the file whose last open failed, so a page can say so instead of spinning. */
  failedId = $state<string | null>(null);
  readonly #token: () => string;

  constructor(token: () => string) {
    this.#token = token;
  }

  /** Shows the file right away and fills in its inline link once it arrives. */
  async open(file: { id: string; name: string }) {
    const kind = previewKindOf(file.name);
    if (!kind) return;
    this.file = { id: file.id, name: file.name, kind };
    this.failedId = null;
    try {
      const { url } = await getPublicPreviewUrl({ token: this.#token(), fileId: file.id });
      // Ignore a late answer for a preview that was closed or replaced meanwhile.
      if (this.file?.id === file.id) this.file = { ...this.file, url };
    } catch (cause) {
      if (this.file?.id === file.id) {
        this.file = null;
        this.failedId = file.id;
      }
      toast.error(errorMessage(cause, 'Could not open the preview.'));
    }
  }

  close() {
    this.file = null;
  }
}
