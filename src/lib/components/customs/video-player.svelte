<script lang="ts">
  import '@videojs/html/video/player';
  import '@videojs/html/video/neutral-skin';

  // Video.js player with the Neutral skin. Its accent follows the shadcn theme tokens, so the
  // slider fills and highlighted controls match the app's primary color in light and dark mode.

  let {
    src,
    autoplay = false,
    class: className,
    onerror
  }: {
    src: string;
    autoplay?: boolean;
    class?: string;
    onerror?: (event: Event) => void;
  } = $props();
</script>

<video-player class={className}>
  <video-neutral-skin class="player-skin">
    <!-- svelte-ignore a11y_media_has_caption -->
    <video {src} {autoplay} playsinline {onerror}></video>
  </video-neutral-skin>
</video-player>

<style>
  video-player {
    display: block;
  }

  .player-skin {
    display: block;
    width: 100%;
    height: 100%;
    --media-accent-color: var(--primary);
    --media-accent-text-color: var(--primary-foreground);
    --media-focus-ring-color: var(--ring);
    --media-border-radius: 0;
    --media-border-color: transparent;
    /* Same stack as Tailwind's `--font-sans`, which `@theme inline` does not emit at runtime. */
    --media-font-family: 'Inter Variable', sans-serif;
    --media-object-fit: contain;
  }
</style>
