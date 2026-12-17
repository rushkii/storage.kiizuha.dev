<script lang="ts">
  import * as Dialog from '#ui/dialog';
  import { Button } from '#ui/button';
  import type { PreviewKind } from '#lib/file-kind.ts';
  import FilePreview from '../file-preview.svelte';

  import DownloadIcon from '@lucide/svelte/icons/download';
  import XIcon from '@lucide/svelte/icons/x';

  // Opens one image, PDF or video in place. Used by the app (through `itemActions`) and by the
  // public share page. Download is either a link (`downloadHref`) or an action (`ondownload`).

  let {
    file,
    onclose,
    ondownload,
    downloadHref
  }: {
    file: { name: string; kind: PreviewKind; url?: string } | null;
    onclose: () => void;
    ondownload?: () => void;
    downloadHref?: string;
  } = $props();
</script>

<Dialog.Root open={file !== null} onOpenChange={(open) => !open && onclose()}>
  <Dialog.Content
    showCloseButton={false}
    class="flex h-[min(90dvh,56rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[min(90vw,72rem)]"
  >
    <div class="flex items-center gap-2 border-b py-2 pr-2 pl-4">
      <Dialog.Title class="min-w-0 flex-1 truncate text-sm font-medium">
        {file?.name}
      </Dialog.Title>
      <Dialog.Description class="sr-only">Preview of {file?.name}</Dialog.Description>
      {#if downloadHref}
        <Button variant="ghost" size="sm" href={downloadHref} data-sveltekit-reload>
          <DownloadIcon data-icon="inline-start" /> Download
        </Button>
      {:else if ondownload}
        <Button variant="ghost" size="sm" onclick={ondownload}>
          <DownloadIcon data-icon="inline-start" /> Download
        </Button>
      {/if}
      <Dialog.Close>
        {#snippet child({ props })}
          <Button variant="ghost" size="icon-sm" {...props}>
            <XIcon />
            <span class="sr-only">Close</span>
          </Button>
        {/snippet}
      </Dialog.Close>
    </div>

    {#if file}
      <FilePreview name={file.name} kind={file.kind} url={file.url} class="flex-1" />
    {/if}
  </Dialog.Content>
</Dialog.Root>
