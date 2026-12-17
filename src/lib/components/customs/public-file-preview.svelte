<script lang="ts">
  import { untrack } from 'svelte';
  import { Button } from '#ui/button';
  import { formatBytes, previewKindOf } from '#lib/file-kind.ts';
  import { formatLongDate } from '#lib/dates.ts';
  import { PublicPreview } from '#lib/hooks/public-preview.svelte.ts';
  import FilePreview from './file-preview.svelte';

  import DownloadIcon from '@lucide/svelte/icons/download';
  import ShieldAlertIcon from '@lucide/svelte/icons/shield-alert';

  // Public share of one image, PDF or video: shown on the page, with a download link. Other file
  // types never get here; their share link downloads straight away.

  let {
    token,
    title,
    expiresAt,
    file
  }: {
    token: string;
    title: string;
    expiresAt: Date | null;
    file: { id: string; name: string; size: number };
  } = $props();

  const preview = new PublicPreview(() => token);
  const downloadHref = $derived(`/s/${encodeURIComponent(token)}/f/${encodeURIComponent(file.id)}`);

  // The server only sends previewable files here, so this is never `null` in practice.
  const kind = $derived(previewKindOf(file.name));

  // Fetches the inline link once the page is in the browser, and again if the file changes.
  // `untrack` keeps the preview's own state, which `open` writes, from re-running this.
  $effect(() => {
    const target = { id: file.id, name: file.name };
    untrack(() => void preview.open(target));
  });
</script>

<main class="mx-auto flex min-h-svh w-full max-w-5xl flex-col gap-6 px-4 py-10">
  <header class="flex flex-wrap items-end gap-4">
    <div class="flex min-w-0 flex-1 flex-col gap-1">
      <p class="text-xs font-medium tracking-wide text-muted-foreground uppercase">
        Shared with you
      </p>
      <h1 class="text-2xl font-semibold text-balance">{title}</h1>
      <p class="truncate text-sm text-muted-foreground" title={file.name}>
        {file.name} · {formatBytes(file.size)}
        {#if expiresAt}
          · Link expires {formatLongDate(expiresAt)}{/if}
      </p>
    </div>
    <Button href={downloadHref} data-sveltekit-reload>
      <DownloadIcon data-icon="inline-start" /> Download
    </Button>
  </header>

  {#if kind && preview.failedId !== file.id}
    <!-- Spins (also in the server render) until the inline link arrives. -->
    <FilePreview
      name={file.name}
      {kind}
      url={preview.file?.id === file.id ? preview.file.url : undefined}
      class="h-[min(75svh,48rem)] overflow-hidden rounded-lg border"
    />
  {:else}
    <div
      class="flex h-40 items-center justify-center rounded-lg border text-sm text-muted-foreground"
    >
      The preview is not available. You can still download the file.
    </div>
  {/if}

  <footer class="mt-auto flex items-start gap-2 border-t pt-4 text-xs text-muted-foreground">
    <ShieldAlertIcon class="mt-px size-3.5 shrink-0" />
    Files are shared by their uploader and are not checked by this service. Download and open them at
    your own risk.
  </footer>
</main>
