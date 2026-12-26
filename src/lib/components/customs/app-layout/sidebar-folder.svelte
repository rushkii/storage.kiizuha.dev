<script lang="ts">
  import { page } from '$app/state';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { createSortable } from '@dnd-kit/svelte/sortable';
  import * as DropdownMenu from '#ui/dropdown-menu';
  import * as Sidebar from '#ui/sidebar';
  import { cn } from '#lib/utils.ts';
  import { itemActions } from '#lib/hooks/item-actions.svelte.ts';

  import FolderIcon from '@lucide/svelte/icons/folder';
  import EllipsisIcon from '@lucide/svelte/icons/ellipsis';
  import PencilIcon from '@lucide/svelte/icons/pencil';
  import Trash2Icon from '@lucide/svelte/icons/trash-2';

  type Props = {
    folder: { id: string; name: string };
    /** Position within its category's list. */
    index: number;
    /** The category the folder currently sits in; folders can be dragged between categories. */
    categoryId: string;
  };

  let { folder, index, categoryId }: Props = $props();

  const sidebar = Sidebar.useSidebar();

  const sortable = createSortable({
    get id() {
      return folder.id;
    },
    get index() {
      return index;
    },
    get group() {
      return categoryId;
    },
    type: 'folder',
    accept: 'folder'
  });

  /** Leaves the folder page first when the folder being binned is the one on screen. */
  const binFolder = () =>
    itemActions.moveToBin([{ type: 'folder', id: folder.id }], () => {
      if (page.params.folderId === folder.id) void goto(resolve('/(app)'));
    });
</script>

<Sidebar.MenuItem
  {@attach sortable.attach}
  class={cn('rounded-md', sortable.isDragging && 'opacity-40')}
>
  <Sidebar.MenuButton
    isActive={page.params.folderId === folder.id}
    tooltipContent={folder.name}
    class="group-hover/menu-item:bg-sidebar-accent group-hover/menu-item:text-sidebar-accent-foreground group-has-data-[state=open]/menu-item:bg-sidebar-accent group-has-data-[state=open]/menu-item:text-sidebar-accent-foreground"
  >
    {#snippet child({ props })}
      <!-- The link is the drag handle: a short press still opens it, dragging past 5px reorders. -->
      <a
        href={resolve('/(app)/f/[folderId]', { folderId: folder.id })}
        {...props}
        {@attach sortable.attachHandle}
      >
        <FolderIcon />
        <span>{folder.name}</span>
      </a>
    {/snippet}
  </Sidebar.MenuButton>
  <DropdownMenu.Root>
    <DropdownMenu.Trigger>
      {#snippet child({ props })}
        <Sidebar.MenuAction
          showOnHover
          tooltipContent="Edit"
          class="data-[state=open]:bg-sidebar-accent"
          aria-label={`More actions for ${folder.name}`}
          {...props}
        >
          <EllipsisIcon />
        </Sidebar.MenuAction>
      {/snippet}
    </DropdownMenu.Trigger>
    <DropdownMenu.Content
      class="w-44"
      side={sidebar.isMobile ? 'bottom' : 'right'}
      align={sidebar.isMobile ? 'end' : 'start'}
    >
      <DropdownMenu.Item
        onclick={() =>
          (itemActions.rename = {
            type: 'folder',
            id: folder.id,
            name: folder.name
          })}
      >
        <PencilIcon /> Rename
      </DropdownMenu.Item>
      <DropdownMenu.Separator />
      <DropdownMenu.Item variant="destructive" disabled={itemActions.busy} onclick={binFolder}>
        <Trash2Icon /> Move to bin
      </DropdownMenu.Item>
    </DropdownMenu.Content>
  </DropdownMenu.Root>
</Sidebar.MenuItem>
