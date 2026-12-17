# Workspace files

Adds drag-and-drop to the official sidebar file tree (`@deepseek-ai/dsh-client-ui-sidebar-files`).

## What it does

- The left sidebar's foot — below the workspace list, beside Settings — carries the **Workspace files** (工作区文件) list itself: one directory of the on-screen Session's workspace at a time, with the current directory in the header. Click a folder to descend, `..` to return; the list follows the Session on screen and reloads on demand.
- The listed directory refreshes by itself: the plugin subscribes to the official `workspaceFiles.changes` watch of the current directory and relists on every invalidation; a reload button is the fallback.
- Clicking a file previews it in the right Sidebar's document preview — the official route.
- The list toolbar uploads files or a folder and creates folders. Hover a file or folder to rename or permanently delete it. Rename opens an editor in the sidebar; deletion requires confirmation.
- Uploads keep the selected folder's relative paths and report failed files without undoing successful ones. An existing file is not overwritten.
- Every file and folder row is draggable, in this list and in the official files page's tree alike.
- Drag a row onto a composer: a **Reference this file** (or **Reference this folder**) target appears over the composer. Release to insert an atomic `@path` reference at the draft's caret. Folders serialize as `@dir/`; paths with spaces as `@"path with spaces"`.
- Hovering a row in this list slides an **@** button out after the name; clicking it inserts the same `@path` reference into the on-screen Session's composer — the drag, without the drag.
- The drag also carries the mention as plain text, so dropping it into any other text field inserts the raw `@path`.
- The reference lands as an atomic chip immediately — a file or folder glyph, matching a hand-typed pick. On send, the Session's filesystem confirms the path — the standard DSH mention behavior — and a path it cannot confirm stays plain text.

## What it reuses

The tree, preview, refresh, and search belong to the official files page; this plugin only adds the drag source and the composer drop target, mirroring how Session rows are dragged onto composers.

## Following workspace switches

Nothing in this plugin is pinned to a directory. The tree re-roots itself at each Session's working directory (official behavior); the drag payload reads the row's path at the moment the drag starts; and the drop target is the composer of the session you drop on. Switching workspaces or sessions needs no reload.

## Limits

- The list shows one directory level at a time (the workspace root by default); it is a list, not the official tree — no expansion state, no search, no hidden-entry toggle.
- Entries whose name starts with `.` are hidden; a directory cut by the listing cap says so.
- The list follows the Session on screen; with none (a global panel fills the main column) the list is empty, and in the collapsed 56px rail it is hidden.
- One drop target per Session (every composer of a Session edits the same draft); the draft must be editable when the drag starts and when it lands.
- Mentions carry absolute paths spelled as the tree spells them (on Windows, the drive root's separators mixed with `/`).
- Dragging a file from one workspace's tree onto another workspace's composer inserts the absolute path, but that Session's filesystem cannot confirm a path outside its own workspace, so the mention stays plain text instead of becoming a chip.
- Rows that are neither a regular file nor a folder cannot be dragged.
- Search-result rows are draggable too; the inserted mention is the same absolute path.
- File management requires an active Session and a writable filesystem on the Harness host; read-only sessions and remote filesystem backends are refused. Authorized web clients can upload to the host over HTTP(S). Mutations stay inside the Session workspace and do not follow symbolic links.
- Uploads default to 20 MiB per file and can be configured through `maxUploadMiB` in the host plugin settings. The browser folder picker cannot include empty directories. Hidden files may be uploaded but remain hidden in this list.
- Renaming a file requires hard-link support on its filesystem; an error is shown if the filesystem does not support it.
- Directory rename checks that the destination does not exist before renaming; a concurrent external filesystem change can race that check on platforms where rename replaces an empty directory.
