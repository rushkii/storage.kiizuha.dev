<script lang="ts">
  import { CollisionPriority } from '@dnd-kit/abstract';
  import { createSortable } from '@dnd-kit/svelte/sortable';
  import * as ContextMenu from '#ui/context-menu';
  import * as Sidebar from '#ui/sidebar';
  import * as Collapsible from '#ui/collapsible';
  import { cn } from '#lib/utils.ts';
  import { itemActions } from '#lib/hooks/item-actions.svelte.ts';
  import SidebarFolder from './sidebar-folder.svelte';

  import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
  import PencilIcon from '@lucide/svelte/icons/pencil';
  import Trash2Icon from '@lucide/svelte/icons/trash-2';
  import PlusIcon from '@lucide/svelte/icons/plus';

  type Props = {
    category: { id: string; name: string };
    /** The category's folders in their current (possibly mid-drag) order. */
    folders: { id: string; name: string }[];
    /** Position among the categories. */
    index: number;
    open: boolean;
    onOpenChange: (open: boolean) => void;
  };

  let { category, folders, index, open, onOpenChange }: Props = $props();

  const sortable = createSortable({
    get id() {
      return category.id;
    },
    get index() {
      return index;
    },
    type: 'category',
    // A category also takes folders, so a folder can be dropped into an empty or collapsed one.
    // Low priority lets the folders inside it win when the pointer is over them.
    accept: ['category', 'folder'],
    collisionPriority: CollisionPriority.Low
  });
</script>

<div {@attach sortable.attach} class={cn('rounded-lg', sortable.isDragging && 'opacity-40')}>
  <Collapsible.Root {open} {onOpenChange} class="group/collapsible">
    <Sidebar.Group class="py-1">
      <ContextMenu.Root>
        <ContextMenu.Trigger class="group/category relative flex items-center">
          <Sidebar.GroupLabel class="flex-1 pe-8 hover:text-foreground">
            {#snippet child({ props })}
              <Collapsible.Trigger {...props}>
                {#snippet child({ props: triggerProps })}
                  <!-- The header is the drag handle: click toggles, dragging reorders. -->
                  <button {...triggerProps} {@attach sortable.attachHandle}>
                    <ChevronRightIcon
                      class="me-1 size-3.5! transition-transform group-data-[state=open]/collapsible:rotate-90 motion-reduce:transition-none"
                    />
                    <span class="truncate">{category.name}</span>
                  </button>
                {/snippet}
              </Collapsible.Trigger>
            {/snippet}
          </Sidebar.GroupLabel>
          <button
            type="button"
            class="absolute inset-e-1 top-1.5 flex size-5 items-center justify-center rounded-md text-sidebar-foreground/70 group-data-[collapsible=icon]:hidden hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
            aria-label={`New folder in ${category.name}`}
            title="New folder"
            onclick={() => (itemActions.newFolder = { categoryId: category.id })}
          >
            <PlusIcon class="size-3.5" />
          </button>
        </ContextMenu.Trigger>
        <ContextMenu.Content class="w-56">
          <ContextMenu.Item
            onclick={() =>
              (itemActions.rename = {
                type: 'category',
                id: category.id,
                name: category.name
              })}
          >
            <PencilIcon /> Rename category
          </ContextMenu.Item>
          <ContextMenu.Item
            variant="destructive"
            disabled={folders.length > 0}
            onclick={() => (itemActions.deleteCategory = { id: category.id, name: category.name })}
          >
            <Trash2Icon />
            {folders.length > 0 ? 'Delete (move its folders out first)' : 'Delete category'}
          </ContextMenu.Item>
        </ContextMenu.Content>
      </ContextMenu.Root>
      <Collapsible.Content>
        <Sidebar.GroupContent>
          <Sidebar.Menu>
            {#each folders as folder, folderIndex (folder.id)}
              <SidebarFolder {folder} index={folderIndex} categoryId={category.id} />
            {:else}
              <li
                class="px-2 py-1 text-xs text-sidebar-foreground/60 group-data-[collapsible=icon]:hidden"
              >
                No folders yet
              </li>
            {/each}
          </Sidebar.Menu>
        </Sidebar.GroupContent>
      </Collapsible.Content>
    </Sidebar.Group>
  </Collapsible.Root>
</div>
