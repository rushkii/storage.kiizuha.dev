<script lang="ts">
  import { Spinner } from '#ui/spinner';
  import type { PreviewKind } from '#lib/file-kind.ts';
  import { cn } from '#lib/utils.ts';
  import VideoPlayer from './video-player.svelte';

  import ImageOffIcon from '@lucide/svelte/icons/image-off';

  // Shows one image, PDF or video from an `inline` presigned URL, which the server only grants for
  // these types, so nothing here can render as a page or run script. A spinner shows until `url`
  // arrives.

  let {
    name,
    kind,
    url,
    class: className
  }: { name: string; kind: PreviewKind; url?: string; class?: string } = $props();

  // Remembers which link failed, so a new file (or a fresh link) gets a fresh chance to load.
  let failedUrl = $state<string | null>(null);
  const failed = $derived(Boolean(url) && failedUrl === url);
  const fail = () => (failedUrl = url ?? null);
</script>

<div class={cn('relative flex min-h-0 items-center justify-center bg-muted/40', className)}>
  {#if !url}
    <Spinner class="size-6 text-muted-foreground" />
  {:else if failed}
    <div class="flex flex-col items-center gap-2 p-6 text-center text-muted-foreground">
      <ImageOffIcon class="size-8" />
      <p>This file could not be shown here. Try downloading it instead.</p>
    </div>
  {:else if kind === 'image'}
    <img src={url} alt={name} class="max-h-full max-w-full object-contain" onerror={fail} />
  {:else if kind === 'video'}
    <VideoPlayer src={url} autoplay class="size-full bg-black" onerror={fail} />
  {:else}
    <iframe src={url} title={name} class="size-full border-0 bg-background"></iframe>
  {/if}
</div>
