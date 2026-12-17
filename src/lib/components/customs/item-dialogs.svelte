<script lang="ts">
  import NewCategoryDialog from './dialogs/new-category-dialog.svelte';
  import NewFolderDialog from './dialogs/new-folder-dialog.svelte';
  import RenameDialog from './dialogs/rename-dialog.svelte';
  import DeleteCategoryDialog from './dialogs/delete-category-dialog.svelte';
  import MoveDialog from './dialogs/move-dialog.svelte';
  import DownloadDialog from './dialogs/download-dialog.svelte';
  import BinResultDialog from './dialogs/bin-result-dialog.svelte';
  import ShareDialog from './dialogs/share-dialog.svelte';
  import PreviewDialog from './dialogs/preview-dialog.svelte';
  import { itemActions } from '#lib/hooks/item-actions.svelte.ts';

  // Mounted once in the (app) shell; pages open these through `itemActions`.
</script>

<NewCategoryDialog />
<NewFolderDialog />
<RenameDialog />
<DeleteCategoryDialog />
<MoveDialog />
<DownloadDialog />
<BinResultDialog />
<ShareDialog />
<PreviewDialog
  file={itemActions.preview}
  onclose={() => (itemActions.preview = null)}
  ondownload={() => {
    const file = itemActions.preview;
    if (file) void itemActions.startDownload([{ type: 'file', id: file.id }]);
  }}
/>
