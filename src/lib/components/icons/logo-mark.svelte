<script lang="ts">
  import type { SVGAttributes } from 'svelte/elements';

  /** The app mark: a cloud with an upload arrow on a blue tile. Keeps its own colours in both themes. */
  let { ...restProps }: SVGAttributes<SVGSVGElement> = $props();

  // Gradient ids must be unique per instance, or a second mark on the page reuses the first one's.
  const id = $props.id();
</script>

<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" aria-hidden="true" {...restProps}>
  <defs>
    <linearGradient id="{id}-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#2b6cff" />
      <stop offset="1" stop-color="#1238c4" />
    </linearGradient>
    <linearGradient id="{id}-cloud" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffffff" />
      <stop offset="1" stop-color="#dfe8ff" />
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="112" fill="url(#{id}-bg)" />
  <path
    d="M168 372a72 72 0 0 1-8-143.5A96 96 0 0 1 344 206a80 80 0 0 1 4 166z"
    fill="url(#{id}-cloud)"
  />
  <path
    d="M256 330V236M220 272l36 -36 36 36"
    fill="none"
    stroke="#1d4ee8"
    stroke-width="26"
    stroke-linecap="round"
    stroke-linejoin="round"
  />
</svg>
