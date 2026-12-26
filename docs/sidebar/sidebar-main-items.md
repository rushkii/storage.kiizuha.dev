# Sidebar Main Items

This document describes the sidebar.

## Structure (top to bottom)

1. **Recent**: links to `/recent`. Hidden until at least one item has been opened. See [recent-page.md](../recent/recent-page.md).
2. **What I shared**: links to `/shared`. Always visible. See [what-i-shared.md](../sharing/what-i-shared.md).
3. **Categories** with their folders (below).
4. **Bin**: links to `/bin`. Always visible, at the bottom. See [bin-page.md](../bin/bin-page.md).

## Categories and folders

- Categories group root folders, like Discord channel categories. Each category is collapsible; the collapsed state is remembered per browser.
- A `+` icon on the right of each category header opens the "New folder" dialog.
- Each folder shows a horizontal ⋯ button on hover (always visible on touch screens) with:
  - **Rename**: opens the rename dialog.
  - **Move to bin**: no confirmation, shows the "moved to bin" result dialog. When that folder is open, the app goes back home. Permanent delete happens only on the Bin page.
- Only root folders (no parent) appear in the sidebar. Subfolders are reached from the folder page.
- When no folder exists, the sidebar shows the default empty UI with a "New category" action.
- Categories can be created and renamed. Deleting a category is only allowed when it has no folders.

## Reordering

Categories and root folders are reordered by dragging (`@dnd-kit/svelte`). The order is saved per user.

- **Categories**: drag a category header up or down. Its folders move with it.
- **Folders**: drag a folder within its category, or into another category, including an empty one. Hovering a collapsed category while dragging a folder opens it. Moving a folder into a category that already has a folder with the same name fails with a toast, and the folder goes back to where it was.
- A drag starts after 5px of mouse movement, so a plain click still opens the folder or toggles the category. On touch, press and hold for 250ms.
- Keyboard: focus a folder or category header and press Space to pick it up, move it with the arrow keys, then press Space or Enter to drop it, or Escape to cancel. Enter on its own still opens the folder or toggles the category.
- New root folders go to the bottom of their category. Folders that were never reordered sort by name.

## New folder dialog

Inputs:

- Category target: select, pre-filled with the category whose `+` was clicked.
- Folder name: required, 1–100 characters, unique among the folders of the same category (or the same parent for subfolders). Cannot be `.` or `..` and cannot contain `/`.

## New category dialog

- Category name: required, 1–50 characters, unique.
