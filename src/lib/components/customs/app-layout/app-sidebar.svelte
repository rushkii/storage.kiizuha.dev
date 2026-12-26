<script lang="ts">
  import type { ComponentProps } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import { browser } from '$app/env';
  import { page } from '$app/state';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { APP_NAME } from '$app/env/public';
  import { toast } from 'svelte-sonner';
  import { DragDropProvider, DragOverlay, KeyboardSensor, PointerSensor } from '@dnd-kit/svelte';
  import { PointerActivationConstraints } from '@dnd-kit/dom';
  import { move } from '@dnd-kit/helpers';
  import { RestrictToVerticalAxis } from '@dnd-kit/abstract/modifiers';
  import * as DropdownMenu from '#ui/dropdown-menu';
  import * as Sidebar from '#ui/sidebar';
  import * as Avatar from '#ui/avatar';
  import { Spinner } from '#ui/spinner';
  import { cn, toastFormSubmission, getUserInitials } from '#lib/utils.ts';
  import { BIN_NAV, RECENT_NAV, SHARED_NAV, type Navigation } from '#lib/constants/index.ts';
  import { errorMessage, itemActions } from '#lib/hooks/item-actions.svelte.ts';
  import { signOut } from '#lib/remotes/auth.remote.ts';
  import {
    arrangeCategoryFolders,
    getFolderView,
    getSidebar,
    reorderCategories
  } from '#lib/remotes/library.remote.ts';
  import { getProfile } from '#lib/remotes/account.remote.ts';
  import { settingsDialog } from '#lib/hooks/settings-dialog.svelte.ts';
  import { setMode, userPrefersMode } from 'mode-watcher';
  import LogoMark from '#icons/logo-mark.svelte';
  import LogoWordmark from '#icons/logo-wordmark.svelte';
  import SidebarStorageUsage from './sidebar-storage-usage.svelte';
  import SidebarCategory from './sidebar-category.svelte';

  import ChevronsUpDownIcon from '@lucide/svelte/icons/chevrons-up-down';
  import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
  import FolderIcon from '@lucide/svelte/icons/folder';
  import FolderPlusIcon from '@lucide/svelte/icons/folder-plus';
  import PlusIcon from '@lucide/svelte/icons/plus';
  import LogOutIcon from '@lucide/svelte/icons/log-out';
  import SettingsIcon from '@lucide/svelte/icons/settings';
  import SunMoonIcon from '@lucide/svelte/icons/sun-moon';

  let { ...restProps }: ComponentProps<typeof Sidebar.Root> = $props();

  const sidebar = Sidebar.useSidebar();
  const sidebarData = getSidebar();

  const profileQuery = getProfile();
  // The profile query has the avatar and follows profile edits; layout data covers the first paint.
  const user = $derived(profileQuery.current ?? page.data.user);
  const avatarUrl = $derived(profileQuery.current?.avatarUrl ?? null);
  const userInitials = $derived(getUserInitials(user?.name));

  const THEMES = [
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' },
    { value: 'system', label: 'System' }
  ] as const;
  const categories = $derived(sidebarData.current?.categories ?? []);
  const hasFolders = $derived(categories.some((cat) => cat.folders.length > 0));

  // Collapsed categories are remembered per browser.
  const COLLAPSED_KEY = 'storage:collapsed-categories';
  const readCollapsed = (): string[] => {
    if (!browser) return [];
    try {
      const value = JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? '[]');
      return Array.isArray(value) ? value.filter((id) => typeof id === 'string') : [];
    } catch {
      return [];
    }
  };
  const collapsed = new SvelteSet<string>(readCollapsed());
  const setOpen = (categoryId: string, open: boolean) => {
    if (open) collapsed.delete(categoryId);
    else collapsed.add(categoryId);
    try {
      localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...collapsed]));
    } catch {
      // Storage can be unavailable (private mode); the state just isn't remembered.
    }
  };

  const isActive = (nav: Navigation) => page.route.id === nav.url;

  // -------------------------------------------------------------------------------------------
  // Drag to reorder: categories among themselves, folders within and between categories.
  // -------------------------------------------------------------------------------------------

  type Layout = { categories: string[]; folders: Record<string, string[]> };

  const categoryById = $derived(new Map(categories.map((cat) => [cat.id, cat])));
  const folderById = $derived(
    new Map(categories.flatMap((cat) => cat.folders.map((folder) => [folder.id, folder] as const)))
  );

  // Follows the server's order; a drag overrides it until the next sidebar refresh brings the
  // saved order back.
  let layout = $derived<Layout>({
    categories: categories.map((cat) => cat.id),
    folders: Object.fromEntries(
      categories.map((cat) => [cat.id, cat.folders.map((folder) => folder.id)])
    )
  });
  // The order when the drag started, to put back on cancel or when saving fails.
  let dragStartLayout: Layout | null = null;

  // The drag handles are the folder links and category headers, which dnd-kit would otherwise
  // pick up on mouse down, swallowing every click. A drag needs 5px of movement instead (a
  // 250ms press on touch, so the sidebar still scrolls). Space starts a keyboard drag; Enter is
  // left alone so it still opens a folder or toggles a category.
  const sensors = [
    PointerSensor.configure({
      activationConstraints: (event) =>
        event.pointerType === 'touch'
          ? [new PointerActivationConstraints.Delay({ value: 250, tolerance: 5 })]
          : [new PointerActivationConstraints.Distance({ value: 5 })]
    }),
    KeyboardSensor.configure({
      keyboardCodes: {
        start: ['Space'],
        cancel: ['Escape'],
        end: ['Space', 'Enter', 'Tab'],
        up: ['ArrowUp'],
        down: ['ArrowDown'],
        left: ['ArrowLeft'],
        right: ['ArrowRight']
      }
    })
  ];
  const modifiers = [RestrictToVerticalAxis];

  type DragProps = ComponentProps<typeof DragDropProvider>;
  type DragEvent<K extends 'onDragOver' | 'onDragEnd'> = Parameters<NonNullable<DragProps[K]>>[0];

  const sameOrder = (a: string[] = [], b: string[] = []) =>
    a.length === b.length && a.every((id, i) => id === b[i]);
  const categoryOf = (folders: Record<string, string[]>, folderId: string) =>
    Object.keys(folders).find((categoryId) => folders[categoryId].includes(folderId));

  const handleDragStart = () => {
    dragStartLayout = layout;
  };

  const handleDragOver = (event: DragEvent<'onDragOver'>) => {
    const { source, target } = event.operation;
    if (!source || !target) return;
    if (source.type === 'category') {
      layout = { ...layout, categories: move(layout.categories, event) };
    } else if (source.type === 'folder') {
      // Hovering a collapsed category opens it so the folder has somewhere to land.
      if (target.type === 'category' && collapsed.has(String(target.id))) {
        setOpen(String(target.id), true);
      }
      layout = { ...layout, folders: move(layout.folders, event) };
    }
  };

  const save = async (action: () => Promise<unknown>, fallback: string, before: Layout) => {
    try {
      await action();
    } catch (cause) {
      layout = before;
      toast.error(errorMessage(cause, fallback));
      void getSidebar().refresh();
    }
  };

  const handleDragEnd = (event: DragEvent<'onDragEnd'>) => {
    const before = dragStartLayout;
    dragStartLayout = null;
    if (!before) return;
    if (event.canceled) {
      layout = before;
      return;
    }

    const { source } = event.operation;
    if (source?.type === 'category') {
      if (sameOrder(before.categories, layout.categories)) return;
      const categoryIds = layout.categories;
      void save(() => reorderCategories(categoryIds), 'Could not save the category order.', before);
    } else if (source?.type === 'folder') {
      const folderId = String(source.id);
      const to = categoryOf(layout.folders, folderId);
      if (!to) return;
      const from = categoryOf(before.folders, folderId);
      if (from === to && sameOrder(before.folders[to], layout.folders[to])) return;
      const folderIds = layout.folders[to];
      void save(
        () => arrangeCategoryFolders({ categoryId: to, folderIds }).updates(getFolderView),
        'Could not move the folder.',
        before
      );
    }
  };

  const signOutWithToast = async () => {
    const ok = await toastFormSubmission(signOut, signOut.submit(), {
      loading: 'Signing out...',
      success: 'Signed out successfully.',
      error: 'Failed to sign out. Please try again.'
    });
    if (ok) await goto(resolve('/login'));
  };
</script>

{#snippet navItem(nav: Navigation)}
  <Sidebar.MenuItem>
    <Sidebar.MenuButton isActive={isActive(nav)} tooltipContent={nav.title}>
      {#snippet child({ props })}
        <a href={resolve(nav.url)} {...props}>
          <nav.icon />
          <span>{nav.title}</span>
        </a>
      {/snippet}
    </Sidebar.MenuButton>
  </Sidebar.MenuItem>
{/snippet}

{#snippet folderRow(name: string)}
  <div
    class="flex size-full items-center gap-2 rounded-md bg-sidebar-accent px-2 text-sm text-sidebar-accent-foreground shadow-lg ring-1 ring-sidebar-border"
  >
    <FolderIcon class="size-4 shrink-0" />
    <span class="truncate">{name}</span>
  </div>
{/snippet}

{#snippet userIdentity()}
  <Avatar.Root class="size-8 rounded-lg">
    {#if avatarUrl}
      <Avatar.Image src={avatarUrl} alt={`${user?.username || user?.name}'s avatar`} />
    {/if}
    <Avatar.Fallback>{userInitials}</Avatar.Fallback>
  </Avatar.Root>
  <div class="grid flex-1 text-start text-sm leading-tight">
    <span class="truncate font-medium">{user?.name}</span>
    <span class="truncate text-xs">{user?.email}</span>
  </div>
{/snippet}

<Sidebar.Root collapsible="icon" {...restProps}>
  <Sidebar.Header>
    <Sidebar.Menu>
      <Sidebar.MenuItem>
        <Sidebar.MenuButton class="data-[slot=sidebar-menu-button]:p-1.5!">
          {#snippet child({ props })}
            <a
              href={resolve('/(app)')}
              {...props}
              class={cn(props.class as string, 'transition-colors')}
              aria-label={APP_NAME}
            >
              <LogoMark class="size-5!" />
              <LogoWordmark class="h-5! w-auto! shrink-0" />
            </a>
          {/snippet}
        </Sidebar.MenuButton>
      </Sidebar.MenuItem>
    </Sidebar.Menu>
  </Sidebar.Header>

  <Sidebar.Content>
    <Sidebar.Group>
      <Sidebar.GroupContent>
        <Sidebar.Menu>
          <!-- Same menu as the real item, so swapping skeleton for Recent shifts nothing. -->
          {#if !sidebarData.ready}
            <Sidebar.MenuItem>
              <Sidebar.MenuSkeleton showIcon />
            </Sidebar.MenuItem>
          {:else if sidebarData.current?.showRecent}
            {@render navItem(RECENT_NAV)}
          {/if}
          {@render navItem(SHARED_NAV)}
        </Sidebar.Menu>
      </Sidebar.GroupContent>
    </Sidebar.Group>

    <Sidebar.Separator class="my-2" />

    {#if !sidebarData.ready}
      <Sidebar.Group>
        <Sidebar.Menu>
          {#each { length: 10 }, i (i)}
            <Sidebar.MenuItem>
              <Sidebar.MenuSkeleton showIcon />
            </Sidebar.MenuItem>
          {/each}
        </Sidebar.Menu>
      </Sidebar.Group>
    {/if}

    <DragDropProvider
      {sensors}
      {modifiers}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
    >
      {#each layout.categories as categoryId, index (categoryId)}
        {@const category = categoryById.get(categoryId)}
        {#if category}
          <SidebarCategory
            {category}
            {index}
            folders={(layout.folders[categoryId] ?? []).flatMap((id) => folderById.get(id) ?? [])}
            open={!collapsed.has(categoryId)}
            onOpenChange={(open) => setOpen(categoryId, open)}
          />
        {/if}
      {/each}

      <!-- The floating copy under the pointer. Dragging the list item itself breaks as soon as
           Svelte moves or re-creates it mid-drag (a folder entering another category is a new
           item there), so the item stays in the list as the drop marker and this follows the
           pointer instead. -->
      <DragOverlay>
        {#snippet children(source)}
          {#if source.type === 'folder'}
            {@const folder = folderById.get(String(source.id))}
            {#if folder}
              {@render folderRow(folder.name)}
            {/if}
          {:else if source.type === 'category'}
            {@const category = categoryById.get(String(source.id))}
            {#if category}
              <div
                class="size-full overflow-hidden rounded-lg bg-sidebar px-2 py-1 text-sidebar-foreground shadow-lg ring-1 ring-sidebar-border"
              >
                <div
                  class="flex h-8 items-center px-2 text-xs font-medium text-sidebar-foreground/70"
                >
                  <ChevronRightIcon
                    class={cn('me-1 size-3.5', !collapsed.has(category.id) && 'rotate-90')}
                  />
                  <span class="truncate">{category.name}</span>
                </div>
                {#if !collapsed.has(category.id)}
                  {#each layout.folders[category.id] ?? [] as folderId (folderId)}
                    {@const folder = folderById.get(folderId)}
                    {#if folder}
                      <div class="flex h-8 items-center gap-2 px-2 text-sm">
                        <FolderIcon class="size-4 shrink-0" />
                        <span class="truncate">{folder.name}</span>
                      </div>
                    {/if}
                  {/each}
                {/if}
              </div>
            {/if}
          {/if}
        {/snippet}
      </DragOverlay>
    </DragDropProvider>

    {#if sidebarData.ready}
      <Sidebar.Group class="group-data-[collapsible=icon]:hidden">
        {#if !hasFolders}
          <div class="mb-2 rounded-lg border border-dashed border-sidebar-border p-3 text-center">
            <FolderPlusIcon class="mx-auto mb-1.5 size-5 text-sidebar-foreground/60" />
            <p class="text-xs font-medium">No folders yet</p>
            <p class="mt-0.5 text-xs text-sidebar-foreground/60">
              {categories.length
                ? 'Use + next to a category to add a folder.'
                : 'Start with a category, then add folders to it.'}
            </p>
          </div>
        {/if}
        <Sidebar.Menu>
          <Sidebar.MenuItem>
            <Sidebar.MenuButton
              class="text-sidebar-foreground/70"
              onclick={() => (itemActions.newCategory = true)}
            >
              <PlusIcon />
              <span>New category</span>
            </Sidebar.MenuButton>
          </Sidebar.MenuItem>
        </Sidebar.Menu>
      </Sidebar.Group>
    {/if}

    <div class="mt-auto">
      <Sidebar.Separator class="my-2" />

      <Sidebar.Group>
        <Sidebar.GroupContent>
          <Sidebar.Menu>
            {@render navItem(BIN_NAV)}
          </Sidebar.Menu>
        </Sidebar.GroupContent>
      </Sidebar.Group>

      <SidebarStorageUsage />
    </div>
  </Sidebar.Content>

  <Sidebar.Footer>
    <Sidebar.Menu>
      <Sidebar.MenuItem>
        <DropdownMenu.Root>
          <DropdownMenu.Trigger>
            {#snippet child({ props })}
              <Sidebar.MenuButton
                size="lg"
                class="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
                {...props}
              >
                {@render userIdentity()}
                <ChevronsUpDownIcon class="ms-auto size-4" />
              </Sidebar.MenuButton>
            {/snippet}
          </DropdownMenu.Trigger>
          <DropdownMenu.Content
            class="w-(--bits-dropdown-menu-anchor-width) min-w-56 rounded-lg"
            side={sidebar.isMobile ? 'bottom' : 'right'}
            align="end"
            sideOffset={4}
          >
            <DropdownMenu.Label class="p-0 font-normal">
              <div class="flex items-center gap-2 px-1 py-1.5 text-start text-sm">
                {@render userIdentity()}
              </div>
            </DropdownMenu.Label>
            <DropdownMenu.Separator />
            <DropdownMenu.Group>
              <DropdownMenu.Item onclick={() => settingsDialog.open('profile')}>
                <SettingsIcon />
                Settings
              </DropdownMenu.Item>
              <DropdownMenu.Sub>
                <DropdownMenu.SubTrigger>
                  <SunMoonIcon />
                  Theme
                </DropdownMenu.SubTrigger>
                <DropdownMenu.SubContent class="min-w-36">
                  <DropdownMenu.RadioGroup
                    value={userPrefersMode.current}
                    onValueChange={(value) => setMode(value as (typeof THEMES)[number]['value'])}
                  >
                    {#each THEMES as theme (theme.value)}
                      <DropdownMenu.RadioItem value={theme.value}
                        >{theme.label}</DropdownMenu.RadioItem
                      >
                    {/each}
                  </DropdownMenu.RadioGroup>
                </DropdownMenu.SubContent>
              </DropdownMenu.Sub>
            </DropdownMenu.Group>
            <DropdownMenu.Separator />
            <form {...signOut}>
              <DropdownMenu.Item onclick={signOutWithToast} disabled={signOut.pending > 0}>
                {#if signOut.pending > 0}
                  <Spinner />
                  Logging out...
                {:else}
                  <LogOutIcon />
                  Log out
                {/if}
              </DropdownMenu.Item>
            </form>
          </DropdownMenu.Content>
        </DropdownMenu.Root>
      </Sidebar.MenuItem>
    </Sidebar.Menu>
  </Sidebar.Footer>
</Sidebar.Root>
