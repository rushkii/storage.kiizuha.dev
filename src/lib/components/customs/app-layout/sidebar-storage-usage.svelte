<script lang="ts">
  import * as Sidebar from '#ui/sidebar';
  import { Progress } from '#ui/progress';
  import { Skeleton } from '#ui/skeleton';
  import { cn } from '#lib/utils.ts';
  import { formatBytes } from '#lib/file-kind.ts';
  import { formatDate } from '#lib/format.ts';
  import { getStorageUsage } from '#lib/remotes/library.remote.ts';
  import {
    R2_FREE_GB_MONTH,
    billableGb,
    currentR2Rate,
    estimateMonthlyCost,
    formatUsd,
    formatUsdRate,
    freeAllowancePercent,
    upcomingR2Rate
  } from '#lib/r2-pricing.ts';
  import HardDriveIcon from '@lucide/svelte/icons/hard-drive';

  const sidebar = Sidebar.useSidebar();
  const usage = getStorageUsage();

  const rate = currentR2Rate();
  const upcoming = upcomingR2Rate();

  const totalBytes = $derived(usage.current?.totalBytes ?? 0);
  const binnedBytes = $derived(usage.current?.binnedBytes ?? 0);
  const percent = $derived(freeAllowancePercent(totalBytes));
  const overBytes = $derived(billableGb(totalBytes) * 1e9);
  const isOver = $derived(overBytes > 0);
  const freeLeftBytes = $derived(Math.max(0, R2_FREE_GB_MONTH * 1e9 - totalBytes));
  // A sliver of usage still reads as "<1" rather than a misleading 0.
  const percentLabel = $derived(percent > 0 && percent < 1 ? '<1' : String(Math.round(percent)));

  // Ring geometry for the collapsed sidebar, in a 32×32 viewBox.
  const RING_RADIUS = 13;
  const RING_LENGTH = 2 * Math.PI * RING_RADIUS;
  const ringOffset = $derived(RING_LENGTH * (1 - percent / 100));
</script>

{#snippet summary()}
  <div class="flex items-center justify-between gap-2">
    <span class="flex items-center gap-1.5 font-medium">
      <HardDriveIcon class="size-3.5 opacity-70" aria-hidden="true" />
      Storage
    </span>
    {#if usage.ready}
      <span class="tabular-nums opacity-70">
        {formatBytes(totalBytes)} / {R2_FREE_GB_MONTH} GB
      </span>
    {:else}
      <Skeleton class="h-3 w-16" />
    {/if}
  </div>
{/snippet}

<!-- Shared by the expanded card and the collapsed ring's hover card. -->
{#snippet details()}
  {#if usage.error && !usage.ready}
    <p class="opacity-60">Couldn't load storage usage.</p>
  {:else if !usage.ready}
    <Skeleton class="h-1 w-full" />
    <Skeleton class="h-3 w-3/4" />
    <Skeleton class="h-3 w-1/2" />
  {:else}
    <Progress
      value={percent}
      aria-label="Free storage allowance used"
      class={isOver ? '**:data-[slot=progress-indicator]:bg-amber-500' : undefined}
    />
    <p class={isOver ? 'text-amber-600 dark:text-amber-400' : 'opacity-60'}>
      {#if isOver}
        {formatBytes(overBytes)} over the free {R2_FREE_GB_MONTH} GB
      {:else}
        {formatBytes(freeLeftBytes)} of free allowance left
      {/if}
    </p>
    {#if binnedBytes > 0}
      <p class="opacity-60">Includes {formatBytes(binnedBytes)} in the bin</p>
    {/if}

    <dl class="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 border-t border-current/15 pt-2">
      <dt class="opacity-60" title="If today's usage stays stored for the whole month">
        Est. monthly cost
      </dt>
      <dd class="text-end font-medium tabular-nums">
        {formatUsd(estimateMonthlyCost(totalBytes, rate))}
      </dd>
      <dt class="opacity-60">Rate over {R2_FREE_GB_MONTH} GB</dt>
      <dd class="text-end tabular-nums">{formatUsdRate(rate.usdPerGbMonth)}/GB</dd>
    </dl>

    {#if upcoming?.from}
      <p class="opacity-60">
        Rises to {formatUsdRate(upcoming.usdPerGbMonth)}/GB on
        {formatDate(upcoming.from, { month: 'short', timeZone: 'UTC' })}{#if isOver}
          &nbsp;(≈ {formatUsd(estimateMonthlyCost(totalBytes, upcoming))}/mo){/if}.
      </p>
    {/if}
  {/if}
{/snippet}

{#snippet hoverCard()}
  <div class="w-56 space-y-2 py-1.5">
    {@render summary()}
    {@render details()}
  </div>
{/snippet}

<!-- Expanded sidebar: the full card. -->
<Sidebar.Group class="pt-0 group-data-[collapsible=icon]:hidden">
  <section
    aria-label="Storage usage"
    class="space-y-2 rounded-lg border border-sidebar-border p-3 text-xs"
  >
    {@render summary()}
    {@render details()}
  </section>
</Sidebar.Group>

<!-- Collapsed sidebar: a ring with the share of the free allowance; details on hover. -->
<Sidebar.Group class="hidden pt-0 group-data-[collapsible=icon]:flex">
  <Sidebar.Menu>
    <Sidebar.MenuItem>
      <Sidebar.MenuButton
        class="justify-center group-data-[collapsible=icon]:p-0!"
        aria-label={usage.ready
          ? `Storage: ${formatBytes(totalBytes)} of ${R2_FREE_GB_MONTH} GB free allowance used. Expand the sidebar for details.`
          : 'Storage usage. Expand the sidebar for details.'}
        tooltipContent={hoverCard}
        tooltipContentProps={{
          class: 'block max-w-none border bg-popover text-popover-foreground shadow-md',
          // The arrow is drawn pointing down and rotated to the side, so its two outer edges are
          // always the square's bottom and right.
          arrowClasses: 'border-r border-b border-border bg-popover fill-popover'
        }}
        onclick={() => sidebar.setOpen(true)}
      >
        <span class="relative grid size-8 place-items-center">
          <svg viewBox="0 0 32 32" class="absolute inset-0 size-8! -rotate-90" aria-hidden="true">
            <circle
              cx="16"
              cy="16"
              r={RING_RADIUS}
              fill="none"
              stroke-width="2.5"
              class="stroke-sidebar-border"
            />
            {#if usage.ready}
              <circle
                cx="16"
                cy="16"
                r={RING_RADIUS}
                fill="none"
                stroke-width="2.5"
                stroke-linecap="round"
                stroke-dasharray={RING_LENGTH}
                stroke-dashoffset={ringOffset}
                class={cn(
                  'transition-[stroke-dashoffset] duration-500 motion-reduce:transition-none',
                  isOver ? 'stroke-amber-500' : 'stroke-primary'
                )}
              />
            {/if}
          </svg>
          <span
            class={cn(
              'relative text-[9px] leading-none font-semibold tabular-nums',
              isOver && 'text-amber-600 dark:text-amber-400'
            )}
          >
            {usage.ready ? `${percentLabel}%` : '…'}
          </span>
        </span>
      </Sidebar.MenuButton>
    </Sidebar.MenuItem>
  </Sidebar.Menu>
</Sidebar.Group>
