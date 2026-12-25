/**
 * Client half of dsh-workspace-files.
 *
 * Makes the sidebar file tree's rows draggable and turns a drop on a composer
 * into an atomic @path reference in that composer's draft — the same outcome
 * as dragging a Session row (application/x-dsh-session), with a file payload.
 *
 * Row enabling: the official tree (dsh-client-ui-sidebar-files) renders rows
 * as `li[data-files-entry]` with the absolute path in `data-files-path`; a
 * MutationObserver marks file and directory rows draggable as they mount, so
 * the official rendering stays untouched.
 *
 * Drop wiring mirrors the reference package's session drop: one hidden probe
 * per composer registers its card; at dragstart the tracker measures the
 * composers that can take the reference; a shell.overlay entry shows a quiet
 * target over each; the release focuses the draft and inserts the mention
 * through conversation.input.addReferences.
 */
window.__ModuleLoader__.load({
  id: 'dsh-workspace-filemanager',
  factory(require) {
    const React = require('react')
    const { useEffect, useRef, useState } = React
    const h = React.createElement
    const {
      IconChevronDownOutlineRegular,
      IconCheckOutlineRegular,
      IconCloseOutlineRegular,
      IconEditOutlineRegular,
      IconFolderCloseRegular,
      IconProjectAddOutlineRegular,
      IconRefreshOutlineRegular,
      IconTrashOutlineRegular,
      IconUploadOutlineRegular,
    } = require('@deepseek-ai/dsh-client-ui-primitives/client')

    /** Locale namespace of the two user-facing strings. */
    const NS = 'workspaceFileDrag'
    /** Drag data type this plugin sets on a dragged file row. */
    const FILE_DRAG_TYPE = 'application/x-dsh-workspace-file'
    /** The panel launcher the sidebar shell never folds into its More menu. */
    const FIXED_PANEL_ID = 'plugins'
    /** Tree rows that can carry a mention: the official tree's own attributes. */
    const ROW_SELECTOR = 'li[data-files-entry="file"], li[data-files-entry="directory"]'

    // The Host owns validation; the Client mounts the same wire signature so
    // the Gateway can expose the plugin's namespace.
    const wireCodec = typeSymbol => ({ mode: 'strict', typeSymbol, create: () => ({ parse: value => value }) })
    const wireScope = {
      name: 'scope', wire: 'workspaceFileScopeId', source: 'lookup', lookup: 'workspaceFileScope',
      codec: wireCodec('@deepseek-ai/dsh-session/types#SessionId'),
    }
    const wireField = (name, type) => ({
      name, wire: name, source: 'json', codec: wireCodec('dsh-workspace-files#' + type),
    })
    const WRITE_REMOTE = {
      package: 'dsh-workspace-files',
      descriptors: [
        ['uploadLimits', []],
        ['writeFile', [wireScope, wireField('path', 'String'), wireField('data', 'Base64')]],
        ['makeDirectory', [wireScope, wireField('path', 'String')]],
        ['move', [wireScope, wireField('from', 'String'), wireField('to', 'String')]],
        ['deleteEntry', [wireScope, wireField('path', 'String'), wireField('recursive', 'Boolean')]],
      ].map(([method, parameters]) => ({
        id: 'dsh-workspace-files#workspaceFilesWrite/' + method,
        service: 'workspaceFilesWrite', namespace: 'workspaceFilesWrite', method,
        invocation: { kind: 'direct' }, parameters, result: { mode: 'src-json' },
      })),
    }

    const DICTS = {
      en: {
        'drop.reference': 'Reference this file',
        'drop.referenceFolder': 'Reference this folder',
        'drop.referenceFailed': 'Could not add the file reference',
        'row.dragHint': 'Drag onto the composer to reference',
        'row.reference': 'Insert @ reference',
        'footer.label': 'Workspace files',
        'list.loading': 'Loading…',
        'list.empty': 'Empty directory',
        'list.noSession': 'No session on screen',
        'list.truncated': 'More entries not shown',
        'list.collapse': 'Collapse',
        'list.expand': 'Expand',
        'panels.fold': 'Fold panel launchers',
        'panels.unfold': 'Show panel launchers',
        'list.reload': 'Reload',
        'manage.upload': 'Upload files',
        'manage.uploadFolder': 'Upload folder',
        'manage.mkdir': 'New folder',
        'manage.actions': 'File actions',
        'manage.folderName': 'Folder name',
        'manage.rename': 'Rename',
        'manage.renamePrompt': 'New name',
        'manage.confirm': 'Confirm',
        'manage.cancel': 'Cancel',
        'manage.invalidName': 'Enter a single file or folder name',
        'manage.delete': 'Delete',
        'manage.confirmDelete': 'Delete this item? Folders and all their contents will be permanently deleted.',
        'manage.busy': 'Working…',
        'manage.tooLarge': 'File exceeds the {limit} MiB limit',
        'manage.readFailed': 'Could not read the selected file',
        'manage.exists': 'A folder with this name already exists',
        'manage.changed': 'The session or directory changed; upload stopped',
        'manage.failed': 'Some files could not be uploaded',
      },
      zh: {
        'drop.reference': '引用此文件',
        'drop.referenceFolder': '引用此文件夹',
        'drop.referenceFailed': '无法添加文件引用',
        'row.dragHint': '拖到输入框即可引用',
        'row.reference': '插入 @ 引用',
        'footer.label': '工作区文件',
        'list.loading': '加载中…',
        'list.empty': '空目录',
        'list.noSession': '当前没有在屏会话',
        'list.truncated': '还有更多未显示',
        'list.collapse': '收起',
        'list.expand': '展开',
        'panels.fold': '折叠全部面板入口',
        'panels.unfold': '恢复全部面板入口',
        'list.reload': '刷新',
        'manage.upload': '上传文件',
        'manage.uploadFolder': '上传文件夹',
        'manage.mkdir': '新建文件夹',
        'manage.actions': '文件操作',
        'manage.folderName': '文件夹名称',
        'manage.rename': '重命名',
        'manage.renamePrompt': '新名称',
        'manage.confirm': '确认',
        'manage.cancel': '取消',
        'manage.invalidName': '请输入单个文件或文件夹名称',
        'manage.delete': '删除',
        'manage.confirmDelete': '确定删除此项？文件夹及其全部内容将被永久删除。',
        'manage.busy': '正在处理…',
        'manage.tooLarge': '文件超过 {limit} MiB 限制',
        'manage.readFailed': '无法读取所选文件',
        'manage.exists': '同名文件夹已存在',
        'manage.changed': '会话或目录已切换，上传已停止',
        'manage.failed': '部分文件上传失败',
      },
    }

    /** Drop-target styles, copied from the DropZone primitive under a wfd- prefix. */
    const ZONE_STYLES = [
      '.wfd-zone{position:fixed;z-index:73;box-sizing:border-box;display:flex;padding:8px;pointer-events:auto}',
      '.wfd-card{display:flex;flex:1 1 auto;flex-direction:column;gap:8px;align-items:center;justify-content:center;',
      'min-width:0;padding:12px;overflow:hidden;color:var(--dsw-alias-label-tertiary);',
      'border:1.5px dashed var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-lg);',
      'background:color-mix(in srgb,var(--dsw-alias-bg-base) 72%,transparent);backdrop-filter:blur(6px);',
      'transition:color 120ms ease-out,background-color 120ms ease-out,border-color 120ms ease-out;',
      'animation:wfdZoneIn 140ms ease-out}',
      '.wfd-zone[data-quiet]:not([data-active]) .wfd-card{visibility:hidden}',
      '.wfd-zone[data-active] .wfd-card{color:var(--dsw-alias-label-secondary);',
      'background:linear-gradient(color-mix(in srgb,var(--dsw-alias-brand-primary-new-colorprimary-new-color) 8%,transparent)),',
      'color-mix(in srgb,var(--dsw-alias-bg-base) 72%,transparent);',
      'border-color:var(--dsw-alias-brand-primary-new-colorprimary-new-color)}',
      '.wfd-card svg{flex:none;width:20px;height:20px}',
      '.wfd-label{max-width:100%;overflow:hidden;font-size:var(--dsh-content-font-size-secondary,13px);',
      'font-weight:500;line-height:1.4;text-overflow:ellipsis;white-space:nowrap}',
      '@keyframes wfdZoneIn{from{opacity:0}to{opacity:1}}',
      '@media (prefers-reduced-motion:reduce){.wfd-card{transition:none;animation:none}}',
    ].join('')

    /** A document glyph for the drop target. */
    const FILE_GLYPH = h('svg', { viewBox: '0 0 20 20', 'aria-hidden': true, fill: 'none', stroke: 'currentColor', strokeWidth: 1.5 },
      h('path', { d: 'M5.5 2.5h6l3.5 3.5v11.5h-9.5z', strokeLinejoin: 'round' }),
      h('path', { d: 'M11.5 2.5v3.5h3.5' }),
    )

    /** An @ mention glyph for the row's hover-insert button. */
    const AT_GLYPH = h('svg', { viewBox: '0 0 24 24', 'aria-hidden': true, fill: 'none', stroke: 'currentColor', strokeWidth: 1.8 },
      h('circle', { cx: 12, cy: 12, r: 4 }),
      h('path', { d: 'M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-3.92 7.94', strokeLinecap: 'round' }),
    )

    /** A folder glyph from the Harness product icon sprite. */
    const FOLDER_GLYPH = h(IconFolderCloseRegular, { size: 14 })

    // Match the native Add Workspace icon's Regular weight and 16px frame.
    const TOOLBAR_ICON_SIZE = 16
    const UPLOAD_GLYPH = h(IconUploadOutlineRegular, { size: TOOLBAR_ICON_SIZE })
    const NEW_FOLDER_GLYPH = h(IconProjectAddOutlineRegular, { size: TOOLBAR_ICON_SIZE })
    // The supported host exports the upload symbol, but not a standalone upload arrow.
    const FOLDER_UPLOAD_GLYPH = h('span', { className: 'wfd-folder-upload-icon', 'aria-hidden': true },
      h(IconFolderCloseRegular, { size: TOOLBAR_ICON_SIZE, className: 'wfd-folder-upload-folder' }),
      h(IconUploadOutlineRegular, { size: 11, className: 'wfd-folder-upload-arrow' }),
    )
    const RENAME_GLYPH = h(IconEditOutlineRegular, { size: 16 })
    const DELETE_GLYPH = h(IconTrashOutlineRegular, { size: 16 })
    const RELOAD_GLYPH = h(IconRefreshOutlineRegular, { size: TOOLBAR_ICON_SIZE })
    const RENAME_SAVE_GLYPH = h(IconCheckOutlineRegular, { size: 14 })
    const RENAME_CANCEL_GLYPH = h(IconCloseOutlineRegular, { size: 14 })

    /** Foot list styles: header row, scrollable entry list, note lines. */
    const FOOT_STYLES = [
      '.wfd-foot{position:relative;flex:none;display:flex;flex-direction:column;width:100%;min-height:0;margin:8px 0 0;padding:0 10px 8px}',
      '.wfd-head{display:flex;flex:none;gap:6px;align-items:center;height:36px;min-width:0;padding-right:12px}',
      '.wfd-head>svg{flex:none;width:16px;height:16px;color:var(--dsw-alias-label-tertiary)}',
      '.wfd-title{flex:1;overflow:hidden;font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary);white-space:nowrap;text-overflow:ellipsis}',
      '.wfd-head-actions{display:flex;flex:none;gap:4px;align-items:center;margin-left:auto}',
      '.wfd-manage-actions{display:flex;flex:none;gap:4px;align-items:center}',
      '.wfd-icon-action{flex:none;display:flex;align-items:center;justify-content:center;width:24px;height:24px;padding:0;',
      'color:var(--dsw-alias-label-tertiary);background:transparent;border:0;border-radius:var(--dsw-radius-md);cursor:pointer}',
      '.wfd-icon-action:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}',
      '.wfd-icon-action:focus-visible{outline:2px solid var(--dsw-alias-brand-primary-new-colorprimary-new-color);outline-offset:1px}',
      '.wfd-icon-action:disabled{opacity:.5;cursor:default}',
      '.wfd-head-actions .wfd-icon-action{width:28px;height:28px;color:var(--dsw-alias-label-secondary);border-radius:var(--dsw-radius-sm)}',
      '.wfd-head-actions .wfd-icon-action:focus-visible{outline:var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));outline-offset:-2px}',
      `.wfd-folder-upload-icon{position:relative;display:inline-flex;width:${TOOLBAR_ICON_SIZE}px;height:${TOOLBAR_ICON_SIZE}px}`,
      // Clear the bottom-right corner for the arrow and hide its upload tray.
      '.wfd-folder-upload-folder{clip-path:polygon(0 0,100% 0,100% 7px,7px 7px,7px 100%,0 100%)}',
      '.wfd-folder-upload-arrow{position:absolute;right:0;top:7px;clip-path:inset(0 0 40%)}',
      '.wfd-list{margin:2px 0 0;padding:0;list-style:none;overflow-y:auto;max-height:40vh;min-height:0;overscroll-behavior:contain}',
      '.wfd-row{display:flex;gap:8px;align-items:center;min-width:0;height:28px;padding:0 30px 0 8px;',
      'border-radius:var(--dsw-radius-md);cursor:pointer;color:inherit;font:inherit;text-align:left;background:transparent;border:0;width:100%}',
      '.wfd-row:hover{background:var(--dsw-alias-interactive-bg-hover)}',
      '.wfd-row>svg,.wfd-row-rename>svg{flex:none;width:14px;height:14px;color:var(--dsw-alias-label-tertiary)}',
      '.wfd-name{min-width:0;overflow:hidden;font-size:12px;line-height:18px;white-space:nowrap;text-overflow:ellipsis}',
      '.wfd-row[data-files-entry="other"]{color:var(--dsw-alias-label-tertiary);cursor:default}',
      '.wfd-row-rename{display:flex;gap:6px;align-items:center;min-width:0;height:28px;padding:0 8px;',
      'width:100%;box-sizing:border-box;border:0;border-radius:var(--dsw-radius-md);background:transparent;color:inherit}',
      '.wfd-row-rename:focus-within{background:var(--dsw-alias-interactive-bg-hover)}',
      '.wfd-row-rename-input{flex:1;min-width:0;height:22px;padding:0 5px;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l2);',
      'border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-base);color:inherit;font:inherit;font-size:12px}',
      '.wfd-row-rename-actions{display:flex;flex:none;gap:2px}',
      '.wfd-up{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}',
      '.wfd-note{margin:0;padding:3px 6px;font-size:11px;color:var(--dsw-alias-label-tertiary)}',
      '.wfd-fold{flex:1;display:flex;gap:4px;align-items:center;height:28px;min-width:0;padding:0 2px;',
      'border:0;border-radius:var(--dsw-radius-md);background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}',
      '.wfd-fold:hover{background:var(--dsw-alias-interactive-bg-hover)}',
      '.wfd-fold>svg{flex:none;width:12px;height:12px;color:var(--dsw-alias-label-tertiary);transition:transform 120ms ease-out}',
      '.wfd-fold[data-collapsed]>svg{transform:rotate(-90deg)}',
      '.wfd-path{flex:none;overflow:hidden;margin:2px 0 0;padding:4px 8px;font-size:11px;',
      'color:var(--dsw-alias-label-tertiary);white-space:nowrap;text-overflow:ellipsis;user-select:none}',
      '.wfd-entry{position:relative}',
      '.wfd-actions{display:flex;gap:4px;padding:2px 6px}',
      '.wfd-action{padding:4px 7px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md);',
      'background:var(--dsw-alias-bg-base);',
      'display:inline-flex;align-items:center;justify-content:center;gap:4px;',
      'color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;font-weight:500;cursor:pointer}',
      '.wfd-action>svg{flex:none;width:13px;height:13px}',
      '.wfd-action:hover{background:var(--dsw-alias-interactive-bg-hover)}',
      '.wfd-action:disabled{opacity:.5;cursor:default}',
      '.wfd-rename{align-items:center}',
      '.wfd-rename input{flex:1;min-width:0;padding:4px 6px;border:1px solid var(--dsw-alias-border-l2);',
      'border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-base);color:inherit;font:inherit;font-size:12px}',
      '.wfd-row-actions{position:absolute;right:30px;top:50%;transform:translateY(-50%);display:flex;',
      'gap:2px;background:var(--dsw-alias-bg-base);opacity:0;pointer-events:none}',
      '.wfd-entry:hover>.wfd-row,.wfd-entry:has(> .wfd-row:focus-visible)>.wfd-row,',
      '.wfd-entry:has(> .wfd-row-actions :focus-visible)>.wfd-row{padding-right:84px}',
      '.wfd-entry:hover .wfd-row-actions,.wfd-entry:has(> .wfd-row:focus-visible) .wfd-row-actions,',
      '.wfd-entry:has(> .wfd-row-actions :focus-visible) .wfd-row-actions{opacity:1;pointer-events:auto}',
      '.wfd-error{white-space:pre-wrap;overflow-wrap:anywhere;color:var(--dsw-alias-label-secondary)}',
      '.wfd-at{position:absolute;top:50%;right:4px;transform:translate(4px,-50%);display:flex;align-items:center;justify-content:center;',
      'width:24px;height:24px;padding:0;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md);',
      'background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-tertiary);cursor:pointer;opacity:0;pointer-events:none;',
      'transition:opacity 120ms ease-out,transform 120ms ease-out,background-color 120ms ease-out,color 120ms ease-out}',
      '.wfd-entry:hover .wfd-at,.wfd-at:focus-visible{opacity:1;transform:translate(0,-50%);pointer-events:auto}',
      '.wfd-entry:hover .wfd-at:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}',
      '.wfd-at svg{width:14px;height:14px}',
      '@media (hover:none){.wfd-entry>.wfd-row{padding-right:84px}.wfd-entry>.wfd-row-actions{opacity:1;pointer-events:auto}',
      '.wfd-entry>.wfd-at{opacity:1;transform:translate(0,-50%);pointer-events:auto}}',
      '@media (prefers-reduced-motion:reduce){.wfd-at{transition:none}}',
    ].join('')

    /** The More-menu fold rows: plain items matching the shell's menu list. */
    const MENUROW_STYLES = [
      '.wfd-menurow{display:flex;width:100%;align-items:center;gap:8px;padding:6px 10px;margin:0;border:0;border-radius:var(--dsw-radius-md);',
      'background:transparent;color:inherit;font:inherit;font-size:13px;text-align:left;cursor:pointer;white-space:nowrap}',
      '.wfd-menurow:hover{background:var(--dsw-alias-interactive-bg-hover)}',
    ].join('')

    /**
     * One-rule overlay for the official workspace section header: its label
     * gets the same prominence as this plugin's footer title (13px semibold
     * label-primary). Pure CSS — no official node is re-rendered; unload
     * removes the element. The selector keys on the official stable data
     * attribute plus the sectionLabel class substring, so a bundler rename
     * degrades to a silent no-op rather than mis-styling a stranger.
     */
    const HEADER_OVERRIDE_CSS = [
      '[data-sidebar-workspace-header] > span[class*="sectionLabel"]'
        + '{font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary)}',
      // Row titles of the workspace browser (session:* and workspace:* rows):
      // the same two-steps-down scale the footer list's own rows use.
      '[data-row-key] [class*="itle"]{font-size:12px}',
    ].join('')
    function installWorkspaceHeaderStyle(doc) {
      if (doc.getElementById('wfd-workspace-header-override') !== null) return
      const style = doc.createElement('style')
      style.id = 'wfd-workspace-header-override'
      style.textContent = HEADER_OVERRIDE_CSS
      doc.head.appendChild(style)
      return () => style.remove()
    }

    /** The last path segment, whichever separator wins; a trailing slash is dropped. */
    function baseName(path) {
      const cut = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
      const name = cut < 0 ? path : path.slice(cut + 1)
      const trimmed = name.replace(/[/\\]+$/, '')
      return trimmed === '' ? path : trimmed
    }

    /**
     * The @mention of a dragged row, per the shared file-reference grammar
     * with one deliberate deviation: a whitespace directory closes the quote
     * (`@"dir/"`), where the completion grammar keeps it open for descent —
     * a dropped reference is settled text, and the sent-text prompt documents
     * the closed form. A directory keeps one trailing slash, whitespace
     * quotes the path, and control characters or quotes cannot ride at all.
     */
    function formatFileMention(path, kind) {
      const spelled = kind === 'directory' ? path.replace(/[/\\]+$/, '') + '/' : path
      if (/[\u0000-\u001f\u007f-\u009f"]/u.test(spelled)) return undefined
      if (!/\s/u.test(spelled)) return '@' + spelled
      return '@"' + spelled + '"'
    }

    /** Whether the composer card shows its draft editor in an editable state. */
    function showsEditableDraft(card) {
      return card.querySelector('[data-composer-input][contenteditable="true"]') !== null
    }

    /** Component-encode one address segment, keeping ':' literal for drive letters. */
    function encodeSegment(segment) {
      return encodeURIComponent(segment).replace(/%3A/gi, ':')
    }

    /**
     * The dsh-resource file address of a path read through one Session — the
     * official grammar inlined: backslashes normalize to '/', leading './'
     * drops, and each segment encodes with ':' kept literal. The path may be
     * workspace-relative; the Host resolves it against the root it holds.
     */
    function sessionFileAddressOf(sessionId, path) {
      const normalized = path.replace(/\\/g, '/').replace(/^(?:\.\/)+/, '')
      return 'dsh-resource://file/session/' + encodeSegment(sessionId) + '/' + normalized.split('/').map(encodeSegment).join('/')
    }

    /**
     * A Session's working directory: the live binding's projection face first,
     * else the list snapshot's projected workingDirectory, else the row's cwd.
     * The official helper module states client plugins inline it.
     */
    function sessionDirectoryOf(sessions, sessionId) {
      const binding = sessions.binding(sessionId)
      const projections = binding === undefined ? undefined : binding.session && binding.session.projections
      const face = projections && typeof projections.faceOf === 'function' ? projections.faceOf('workingDirectory') : undefined
      const live = face === undefined ? undefined : face.getSnapshot()
      if (typeof live === 'string' && live !== '') return live
      const state = sessions.list.getSnapshot()
      const projection = state.projectionsBySession === undefined ? undefined : state.projectionsBySession[sessionId]
      const fromProjection = projection === undefined ? undefined : projection.values && projection.values.workingDirectory
      if (typeof fromProjection === 'string' && fromProjection !== '') return fromProjection
      const row = state.byId === undefined ? undefined : state.byId[sessionId]
      const fromRow = row === undefined || row.projectionValues === undefined ? undefined : row.projectionValues.workingDirectory
      if (typeof fromRow === 'string' && fromRow !== '') return fromRow
      return typeof (row && row.cwd) === 'string' && row.cwd !== '' ? row.cwd : undefined
    }

    /** The absolute path of a workspace-relative one, spelled like the official tree keys. */
    function absolutePathOf(cwd, relative) {
      if (cwd === undefined || cwd === '') return undefined
      return cwd.replace(/[/\\]+$/, '') + '/' + relative
    }

    function readBase64(file, t) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => {
          const value = reader.result
          const comma = typeof value === 'string' ? value.indexOf(',') : -1
          if (comma < 0) reject(new Error(t('manage.readFailed')))
          else resolve(value.slice(comma + 1))
        }
        reader.onerror = reader.onabort = () => reject(new Error(t('manage.readFailed')))
        reader.readAsDataURL(file)
      })
    }

    /** A minimal observable store; listeners receive each new value. */
    function createStore(initial) {
      let value = initial
      const listeners = new Set()
      return {
        getSnapshot: () => value,
        subscribe: (listener) => {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
        set: (next) => {
          if (next === value) return
          value = next
          for (const listener of listeners) listener(value)
        },
      }
    }

    /**
     * A quiet drop target over one viewport rectangle, copied from the
     * DropZone primitive: the card shows only while the pointer is over the
     * zone, drag events over it are cancelled and stop propagating, and the
     * element carries data-drop-zone so target measurement looks past it.
     */
    function DropTarget({ rect, icon, label, onDrop }) {
      const [over, setOver] = useState(false)
      const accept = (event) => {
        event.preventDefault()
        event.stopPropagation()
        event.dataTransfer.dropEffect = 'copy'
        setOver(true)
      }
      return h('div', {
        className: 'wfd-zone',
        style: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
        'data-drop-zone': '',
        'data-quiet': '',
        'data-active': over || undefined,
        onDragEnter: accept,
        onDragOver: accept,
        onDragLeave: (event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setOver(false)
        },
        onDrop: (event) => {
          event.preventDefault()
          event.stopPropagation()
          setOver(false)
          onDrop()
        },
      }, h('div', { className: 'wfd-card' }, icon, h('span', { className: 'wfd-label' }, label)))
    }

    /** The shell.overlay entry: one quiet target per composer while a file drag is in flight. */
    function ZoneLayer({ store, reference, t, useDocumentPortal }) {
      const Portal = useDocumentPortal()
      const [drag, setDrag] = useState(store.getSnapshot())
      useEffect(() => store.subscribe(setDrag), [store])
      if (drag === undefined || drag.targets.length === 0) return null
      return h(Portal, null,
        h('style', null, ZONE_STYLES),
        drag.targets.map((target) => h(DropTarget, {
          key: target.sessionId,
          rect: target,
          icon: FILE_GLYPH,
          label: t(drag.info.kind === 'directory' ? 'drop.referenceFolder' : 'drop.reference'),
          onDrop: () => reference(target.sessionId, drag.info),
        })),
      )
    }

    /** The conversation.input.overlay entry: a hidden probe that registers the composer card. */
    function ComposerProbe({ sessionId, registerComposer }) {
      const probe = useRef(null)
      useEffect(() => {
        const card = probe.current == null ? null : probe.current.closest('[data-composer-card]')
        return card == null ? undefined : registerComposer(card, sessionId)
      }, [registerComposer, sessionId])
      return h('span', { ref: probe, hidden: true })
    }

    /** Directories first, then case-insensitive name order — the official tree's order. */
    const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
    function orderedEntries(entries) {
      return entries.slice().sort((left, right) => {
        const group = Number(right.type === 'directory') - Number(left.type === 'directory')
        return group !== 0 ? group : byName.compare(left.name, right.name)
      })
    }

    /**
     * The sidebar.footer.action entry: the workspace file list itself, living
     * in the left sidebar's lower half. One directory at a time — descend by
     * clicking a folder, `..` returns — with click-to-preview for files and
     * draggable rows feeding the same drag-to-reference chain as the official
     * tree. The `changes` stream of the current directory relists it on disk
     * edits; without a stream, the reload button still works.
     */
    function WorkspaceFileList({ wide, getMounted, subscribeMounted, cwdOf, list, watch, openFile, reference, manage, t }) {
      const impl = useRef({ getMounted, subscribeMounted, cwdOf, list, watch, openFile, reference })
      impl.current = { getMounted, subscribeMounted, cwdOf, list, watch, openFile, reference }
      const [mountedId, setMountedId] = useState(() => getMounted())
      const [dir, setDir] = useState('')
      const [tick, setTick] = useState(0)
      const [snap, setSnap] = useState(() => ({ kind: 'loading' }))
      const [collapsed, setCollapsed] = useState(false)
      const [busy, setBusy] = useState(false)
      const [message, setMessage] = useState('')
      const [editDraft, setEditDraft] = useState(undefined)
      const pendingRowFocus = useRef(undefined)
      const listingScope = useRef(undefined)
      const uploadFiles = useRef(null)
      const uploadFolder = useRef(null)
      const current = useRef({ mountedId, dir })
      current.current = { mountedId, dir }
      // The fixed cap, in px: this section takes the bottom third of the
      // sidebar column, whatever the session list above does. The column's
      // height is frame-set, so the measure never feeds back into itself.
      const [browseCap, setBrowseCap] = useState(undefined)
      const rootRef = useRef(null)
      const listRef = useRef(null)

      // Start-of-session default: fold the panel launcher block once, shortly
      // after the column first renders wide, retrying briefly while the shell
      // mounts its rows. Runs at most once per plugin lifetime — the user's
      // own pin choices afterwards stay until the app or this plugin reloads.
      useEffect(() => {
        if (wide === false || autoFoldDone) return undefined
        let tries = 0
        const timer = setInterval(() => {
          tries += 1
          const folded = autoFoldPanels()
          if (folded > 0 || tries >= 5) {
            clearInterval(timer)
            if (folded > 0) autoFoldDone = true
          }
        }, 300)
        return () => clearInterval(timer)
      }, [wide])

      useEffect(() => subscribeMounted(setMountedId), [subscribeMounted])
      useEffect(() => {
        pendingRowFocus.current = undefined
        setEditDraft(undefined)
      }, [mountedId, dir, wide, collapsed])

      const run = async (operation) => {
        setBusy(true)
        setMessage('')
        try {
          await operation()
        } catch (error) {
          setMessage(String((error && error.message) || error))
        } finally {
          setBusy(false)
          setTick(value => value + 1)
        }
      }

      const childPath = (parent, name) => parent === '' ? name : parent + '/' + name
      const activeRename = editDraft?.kind === 'rename' && editDraft?.sessionId === mountedId && editDraft?.dir === dir ? editDraft : undefined
      const activeMkdir = editDraft?.kind === 'mkdir' && editDraft?.sessionId === mountedId && editDraft?.dir === dir ? editDraft : undefined
      const submitRename = (event) => {
        event.preventDefault()
        if (busy || activeRename === undefined) return
        const { sessionId, dir: originalDir, listingPath, path, originalName, name } = activeRename
        if (name === originalName) return
        if (!name.trim() || name === '.' || name === '..' || /[/\\:\0]/u.test(name)) {
          setMessage(t('manage.invalidName'))
          return
        }
        void run(async () => {
          const destination = childPath(listingPath, name)
          await manage.move(sessionId, path, destination)
          if (current.current.mountedId !== sessionId || current.current.dir !== originalDir) return
          pendingRowFocus.current = { sessionId, path: destination }
          setSnap(previous => {
            if (previous.kind !== 'ready' || previous.listing.path !== listingPath) return previous
            const { listing } = previous
            // A watch refresh may already have picked up the new name.
            if (listing.entries.some(entry => entry.name === name)) return previous
            const entries = listing.entries.map(entry => entry.name === originalName ? { ...entry, name } : entry)
            return { kind: 'ready', listing: { ...listing, entries } }
          })
          setEditDraft(undefined)
        })
      }
      const submitMkdir = (event) => {
        event.preventDefault()
        if (busy || activeMkdir === undefined) return
        const { sessionId, name } = activeMkdir
        if (!name.trim() || name === '.' || name === '..' || /[/\\:\0]/u.test(name)) {
          setMessage(t('manage.invalidName'))
          return
        }
        void run(async () => {
          const result = await manage.mkdir(sessionId, childPath(dir, name))
          if (!result.created) throw new Error(t('manage.exists'))
          setEditDraft(undefined)
        })
      }

      const upload = (files, directory) => {
        const session = mountedId
        const parent = dir
        if (session === undefined || files.length === 0) return
        void run(async () => {
          const { maxUploadBytes } = await manage.uploadLimits()
          const created = new Set()
          const failures = []
          for (const file of files) {
            if (current.current.mountedId !== session || current.current.dir !== parent) {
              failures.push(t('manage.changed'))
              break
            }
            const relative = directory ? file.webkitRelativePath : file.name
            try {
              if (!relative) throw new Error('Invalid upload path')
              if (file.size > maxUploadBytes) throw new Error(t('manage.tooLarge', { limit: maxUploadBytes / (1024 * 1024) }))
              const names = relative.split('/')
              const name = names.pop()
              let destination = parent
              for (const segment of names) {
                destination = childPath(destination, segment)
                if (!created.has(destination)) {
                  await manage.mkdir(session, destination)
                  created.add(destination)
                }
              }
              const data = await readBase64(file, t)
              if (current.current.mountedId !== session || current.current.dir !== parent) throw new Error(t('manage.changed'))
              await manage.write(session, childPath(destination, name), data)
            } catch (error) {
              failures.push(relative + ': ' + String((error && error.message) || error))
            }
          }
          if (failures.length > 0) throw new Error(t('manage.failed') + '\n' + failures.join('\n'))
        })
      }

      useEffect(() => {
        if (wide === false || mountedId === undefined) {
          listingScope.current = undefined
          setSnap({ kind: 'idle' })
          return undefined
        }
        const sameDirectory = listingScope.current?.mountedId === mountedId && listingScope.current.dir === dir
        listingScope.current = { mountedId, dir }
        const controller = new AbortController()
        // Keep the current rows mounted during manual and watch-driven refreshes.
        setSnap(previous => sameDirectory && previous.kind === 'ready' ? previous : { kind: 'loading' })
        let pending
        try {
          pending = impl.current.list(mountedId, dir, controller.signal)
        } catch (error) {
          // A synchronous refusal (the Remote briefly absent during teardown,
          // say) reads as a failed listing, not a crashed slot.
          if (!controller.signal.aborted) {
            setSnap({ kind: 'failed', message: String((error && error.message) || error) })
          }
          return undefined
        }
        pending.then(
          (listing) => {
            if (!controller.signal.aborted) setSnap({ kind: 'ready', listing })
          },
          (error) => {
            if (!controller.signal.aborted) {
              setSnap({ kind: 'failed', message: String((error && error.message) || error) })
            }
          },
        )
        return () => controller.abort()
      }, [wide, mountedId, dir, tick])

      useEffect(() => {
        if (wide === false || mountedId === undefined) return undefined
        const controller = new AbortController()
        let timer = null
        ;(async () => {
          try {
            const raw = await impl.current.watch(mountedId, dir, controller.signal)
            const stream = raw !== null && raw !== undefined && typeof raw[Symbol.asyncIterator] === 'function'
              ? raw
              : (raw !== null && raw !== undefined && raw.stream !== undefined && typeof raw.stream[Symbol.asyncIterator] === 'function' ? raw.stream : null)
            if (stream === null) return
            for await (const frame of stream) {
              if (controller.signal.aborted) break
              // Directory consumers relist on every frame; coalesce bursts.
              if (frame !== null && frame.kind === 'change' && timer === null) {
                timer = setTimeout(() => {
                  timer = null
                  setTick(value => value + 1)
                }, 150)
              }
            }
          } catch {
            // The stream refused (unsupported target, unknown lifetime shape,
            // or abort): auto-refresh is off, the reload button still works.
          }
        })()
        return () => {
          controller.abort()
          if (timer !== null) clearTimeout(timer)
        }
      }, [wide, mountedId, dir])

      useEffect(() => {
        if (wide === false) return undefined
        const scrollport = document.querySelector('[data-sidebar-scrollport]')
        if (scrollport === null) return undefined
        // Structural climb over the official layout: scrollport → scroll
        // region → the sidebar column. Read-only traversal; markup order is
        // SidebarRoot's own.
        const region = scrollport.parentElement
        const column = region === null ? null : region.parentElement
        if (column === null || column === undefined) return undefined
        const measure = () => {
          const footEl = rootRef.current
          const listEl = listRef.current
          const columnHeight = column.clientHeight
          if (columnHeight === 0 || footEl === null || listEl === null) return
          const footTotal = footEl.clientHeight
          const listNow = listEl.clientHeight
          if (footTotal === 0) return
          // The section's share is the column's bottom third; the list takes
          // it minus this pane's own chrome (header + path line + paddings,
          // read live rather than estimated).
          const chrome = footTotal - listNow
          setBrowseCap(Math.max(180, Math.round(columnHeight / 3 - chrome)))
        }
        measure()
        const observer = new ResizeObserver(measure)
        observer.observe(column)
        observer.observe(region)
        return () => observer.disconnect()
      }, [wide])

      if (wide === false) return null
      // A cwd that cannot be read (a Session mid-teardown, say) only hides the
      // dragging: the list stays, its rows just stop being draggable.
      let cwd
      if (mountedId !== undefined) {
        try {
          cwd = cwdOf(mountedId)
        } catch (error) {
          console.warn('workspace-file-drag: could not read the Session directory', error)
        }
      }
      const upDir = dir === '' ? undefined : dir.includes('/') ? dir.slice(0, dir.lastIndexOf('/')) : ''
      const rows = []
      if (upDir !== undefined) {
        rows.push(h('li', { key: '..' },
          h('button', { type: 'button', className: 'wfd-row', onClick: () => { setDir(upDir) } },
            h('span', { className: 'wfd-up' }, '..')),
        ))
      }
      if (snap.kind === 'ready') {
        for (const entry of orderedEntries(snap.listing.entries)) {
          const relative = snap.listing.path === '' ? entry.name : snap.listing.path + '/' + entry.name
          const absolute = absolutePathOf(cwd, relative)
          const draggable = absolute !== undefined && (entry.type === 'file' || entry.type === 'directory')
          const mention = draggable ? formatFileMention(absolute, entry.type) : undefined
          const renaming = activeRename !== undefined && activeRename.path === relative
          rows.push(h('li', {
            key: relative,
            className: draggable ? 'wfd-entry' : undefined,
            'data-files-entry': entry.type,
            'data-files-path': draggable ? absolute : undefined,
            draggable: draggable && !renaming || undefined,
            title: draggable && !renaming ? t('row.dragHint') : undefined,
          }, renaming ? h('form', {
            className: 'wfd-row-rename',
            onSubmit: submitRename,
            onKeyDown: (event) => {
              if (event.key === 'Enter' && event.nativeEvent.isComposing) {
                event.preventDefault()
                event.stopPropagation()
                return
              }
              if (event.key === 'Escape' && !event.nativeEvent.isComposing && !busy) {
                event.preventDefault()
                event.stopPropagation()
                pendingRowFocus.current = { sessionId: mountedId, path: relative }
                setEditDraft(undefined)
                setMessage('')
              }
            },
          },
          entry.type === 'directory' ? FOLDER_GLYPH : entry.type === 'file' ? FILE_GLYPH : null,
          h('input', {
            type: 'text', className: 'wfd-row-rename-input', 'aria-label': t('manage.renamePrompt'),
            autoFocus: true, disabled: busy, value: activeRename.name,
            onFocus: (event) => event.target.select(),
            onChange: (event) => {
              setEditDraft({ ...activeRename, name: event.target.value })
              setMessage('')
            },
          }),
          h('span', { className: 'wfd-row-rename-actions' },
            h('button', {
              type: 'submit', className: 'wfd-icon-action',
              disabled: busy || activeRename.name === activeRename.originalName || !activeRename.name.trim(),
              title: t('manage.confirm'), 'aria-label': t('manage.confirm') + ': ' + entry.name,
            }, RENAME_SAVE_GLYPH),
            h('button', {
              type: 'button', className: 'wfd-icon-action', disabled: busy,
              title: t('manage.cancel'), 'aria-label': t('manage.cancel'),
              onClick: () => {
                pendingRowFocus.current = { sessionId: mountedId, path: relative }
                setEditDraft(undefined)
                setMessage('')
              },
            }, RENAME_CANCEL_GLYPH),
          ),
          ) : h('button', {
            type: 'button',
            className: 'wfd-row',
            ref: (node) => {
              const target = pendingRowFocus.current
              if (node !== null && target?.sessionId === mountedId && target?.path === relative) {
                node.focus()
                pendingRowFocus.current = undefined
              }
            },
            onClick: () => {
              if (entry.type === 'directory') setDir(relative)
              else if (entry.type === 'file') openFile(mountedId, relative)
            },
          },
          entry.type === 'directory' ? FOLDER_GLYPH : entry.type === 'file' ? FILE_GLYPH : null,
          h('span', { className: 'wfd-name' }, entry.name)),
          !renaming && draggable && mountedId !== undefined && h('span', { className: 'wfd-row-actions' },
            h('button', {
              type: 'button', className: 'wfd-icon-action', disabled: busy,
              title: t('manage.rename'), 'aria-label': t('manage.rename') + ': ' + entry.name,
              onClick: () => {
                setMessage('')
                setEditDraft({
                  kind: 'rename', sessionId: mountedId, dir, listingPath: snap.listing.path, path: relative,
                  originalName: entry.name, name: entry.name,
                })
              },
            }, RENAME_GLYPH),
            h('button', {
              type: 'button', className: 'wfd-icon-action', disabled: busy,
              title: t('manage.delete'), 'aria-label': t('manage.delete') + ': ' + entry.name,
              onClick: () => {
                if (window.confirm(t('manage.confirmDelete') + '\n' + entry.name)) {
                  void run(() => manage.remove(mountedId, relative, entry.type === 'directory'))
                }
              },
            }, DELETE_GLYPH),
          ),
          !renaming && mention !== undefined && mountedId !== undefined && h('button', {
            type: 'button',
            className: 'wfd-at',
            'aria-label': t('row.reference'),
            title: t('row.reference'),
            onClick: (event) => {
              event.stopPropagation()
              reference(mountedId, { path: absolute, kind: entry.type, mention, label: baseName(absolute) })
            },
          }, AT_GLYPH),
          ))
        }
      }
      // The bold label stays constant; the path line below carries the location.
      const titleText = t('footer.label')
      // The section's path line, in the official tree's spelling: the Session's
      // working directory joined with the listed directory. It doubles as the
      // cwd diagnostic: absent while no working directory resolves.
      const rootPath = cwd === undefined ? undefined : cwd.replace(/[/\\]+$/, '')
      const fullPath = rootPath === undefined ? undefined : (dir === '' ? rootPath : rootPath + '/' + dir)
      return h('div', { className: 'wfd-foot', ref: rootRef },
        h('style', null, FOOT_STYLES),
        h('div', { className: 'wfd-head' },
          h('button', {
            type: 'button', className: 'wfd-fold', 'data-collapsed': collapsed || undefined,
            'aria-expanded': collapsed ? 'false' : 'true',
            title: collapsed ? t('list.expand') : t('list.collapse'),
            onClick: () => setCollapsed(value => !value),
          },
          h(IconChevronDownOutlineRegular, { size: 16 }),
          h('span', { className: 'wfd-title' }, titleText)),
          h('div', { className: 'wfd-head-actions' },
            collapsed === false && h('div', { className: 'wfd-manage-actions', role: 'group', 'aria-label': t('manage.actions') },
              h('input', { ref: uploadFiles, type: 'file', multiple: true, hidden: true, onChange: event => {
                upload(Array.from(event.target.files || []), false)
                event.target.value = ''
              } }),
              h('input', { ref: uploadFolder, type: 'file', multiple: true, webkitdirectory: '', hidden: true, onChange: event => {
                upload(Array.from(event.target.files || []), true)
                event.target.value = ''
              } }),
              h('button', { type: 'button', className: 'wfd-icon-action', disabled: busy || mountedId === undefined,
                'aria-label': t('manage.upload'), title: t('manage.upload'),
                onClick: () => uploadFiles.current.click() },
                UPLOAD_GLYPH),
              h('button', { type: 'button', className: 'wfd-icon-action', disabled: busy || mountedId === undefined,
                'aria-label': t('manage.uploadFolder'), title: t('manage.uploadFolder'),
                onClick: () => uploadFolder.current.click() },
                FOLDER_UPLOAD_GLYPH),
              h('button', { type: 'button', className: 'wfd-icon-action', disabled: busy || mountedId === undefined,
                'aria-label': t('manage.mkdir'), title: t('manage.mkdir'),
                onClick: () => {
                  setMessage('')
                  setEditDraft({ kind: 'mkdir', sessionId: mountedId, dir, name: '' })
                } },
                NEW_FOLDER_GLYPH),
            ),
            h('button', {
              type: 'button', className: 'wfd-icon-action wfd-reload', 'aria-label': t('list.reload'), title: t('list.reload'),
              onClick: () => setTick(value => value + 1),
            }, RELOAD_GLYPH),
          ),
        ),
        collapsed === false && fullPath !== undefined && h('div', { className: 'wfd-path', title: fullPath }, fullPath),
        collapsed === false && activeMkdir !== undefined && h('form', {
          key: 'mkdir', className: 'wfd-actions wfd-rename', onSubmit: submitMkdir,
          onKeyDown: (event) => {
            if (event.key === 'Escape' && !event.nativeEvent.isComposing && !busy) {
              event.preventDefault()
              event.stopPropagation()
              setEditDraft(undefined)
              setMessage('')
            }
          },
        },
        h('input', {
          type: 'text', 'aria-label': t('manage.folderName'), autoFocus: true, disabled: busy,
          value: activeMkdir.name,
          onFocus: (event) => event.target.select(),
          onChange: (event) => {
            setEditDraft({ ...activeMkdir, name: event.target.value })
            setMessage('')
          },
        }),
        h('button', { type: 'submit', className: 'wfd-action',
          disabled: busy || !activeMkdir.name.trim() }, t('manage.confirm')),
        h('button', { type: 'button', className: 'wfd-action', disabled: busy,
          onClick: () => { setEditDraft(undefined); setMessage('') } }, t('manage.cancel')),
        ),
        collapsed === false && busy && h('p', { className: 'wfd-note', role: 'status', 'aria-live': 'polite' }, t('manage.busy')),
        collapsed === false && message !== '' && h('p', { className: 'wfd-note wfd-error', role: 'alert' }, message),
        collapsed === false && h('ul', { ref: listRef, className: 'wfd-list', style: browseCap === undefined ? undefined : { maxHeight: browseCap + 'px' } },
          snap.kind === 'idle' && h('li', null, h('p', { className: 'wfd-note' }, t('list.noSession'))),
          snap.kind === 'loading' && h('li', null, h('p', { className: 'wfd-note' }, t('list.loading'))),
          snap.kind === 'failed' && h('li', null, h('p', { className: 'wfd-note' }, snap.message)),
          snap.kind === 'ready' && snap.listing.entries.length === 0 && upDir === undefined
            && h('li', null, h('p', { className: 'wfd-note' }, t('list.empty'))),
          rows,
          snap.kind === 'ready' && snap.listing.truncated
            && h('li', null, h('p', { className: 'wfd-note' }, t('list.truncated'))),
        ),
      )
    }

    /**
     * Track file rows dragged from the sidebar tree while composers are
     * registered. Document listeners exist only while at least one composer
     * is registered.
     */
    function createFileDragTracker(accepts) {
      const store = createStore(undefined)
      const composers = new Map()
      let uninstall

      const start = (event) => {
        if (event.defaultPrevented) return
        // These controls sit inside draggable rows. Cancel their native drag
        // before it can suppress the button click or become a file reference.
        const target = event.target
        if (target !== null && typeof target.closest === 'function'
          && target.closest('.wfd-row-actions, .wfd-at') !== null) {
          event.preventDefault()
          return
        }
        const row = target && target.closest ? target.closest(ROW_SELECTOR) : null
        if (row === null) return
        const path = row.getAttribute('data-files-path')
        const kind = row.getAttribute('data-files-entry')
        const transfer = event.dataTransfer
        if (path === null || path === '' || transfer === null) return
        const mention = formatFileMention(path, kind)
        if (mention === undefined) return
        transfer.setData(FILE_DRAG_TYPE, JSON.stringify({ path, kind }))
        transfer.setData('text/plain', mention)
        transfer.effectAllowed = 'copy'
        // One target per Session: every composer of a Session edits the same draft.
        const targets = []
        const seen = new Set()
        for (const [card, sessionId] of composers) {
          const rect = card.getBoundingClientRect()
          // The card must be on top at its own center, not counting drop targets:
          // a target left by a drag whose end was missed stays until the next
          // mouse move, and a masked or off-screen card is not hit at all.
          const top = card.ownerDocument.elementsFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
            .find((element) => element.closest('[data-drop-zone]') === null)
          if (top === undefined || !card.contains(top) || seen.has(sessionId)) continue
          if (!showsEditableDraft(card) || !accepts(sessionId)) continue
          seen.add(sessionId)
          targets.push({ sessionId, left: rect.left, top: rect.top, width: rect.width, height: rect.height })
        }
        store.set(targets.length === 0 ? undefined : {
          info: { path, kind, mention, label: baseName(path) },
          targets,
        })
      }
      const end = () => { store.set(undefined) }
      // A source row removed mid-drag fires dragend on a detached node; the
      // first button-free mouse move after the drag clears the targets instead.
      const move = (event) => { if (event.buttons === 0) end() }

      const install = (doc) => {
        doc.addEventListener('dragstart', start)
        doc.addEventListener('dragend', end)
        doc.addEventListener('drop', end)
        doc.addEventListener('mousemove', move)
        return () => {
          doc.removeEventListener('dragstart', start)
          doc.removeEventListener('dragend', end)
          doc.removeEventListener('drop', end)
          doc.removeEventListener('mousemove', move)
        }
      }
      const stop = () => {
        if (uninstall !== undefined) {
          uninstall()
          uninstall = undefined
        }
        end()
      }

      return {
        store,
        register: (card, sessionId) => {
          composers.set(card, sessionId)
          if (uninstall === undefined) uninstall = install(card.ownerDocument)
          return () => {
            composers.delete(card)
            if (composers.size === 0) stop()
          }
        },
        editable: (composerId) => {
          for (const [card, sessionId] of composers) {
            if (sessionId === composerId && showsEditableDraft(card)) return true
          }
          return false
        },
        dispose: () => {
          composers.clear()
          stop()
        },
      }
    }

    /**
     * Mark official tree rows draggable as they mount, without re-rendering
     * them, and keep the mark in step with each row's kind. The hover title
     * is the discoverability hint: the official tree advertises no drag.
     */
    function installRowDragEnabler(doc, t) {
      const hint = t('row.dragHint')
      const applyRow = (row) => {
        const kind = row.getAttribute('data-files-entry')
        if (kind === 'file' || kind === 'directory') {
          if (row.getAttribute('draggable') !== 'true') {
            row.setAttribute('draggable', 'true')
            row.setAttribute('title', hint)
          }
        } else if (row.hasAttribute('draggable')) {
          row.removeAttribute('draggable')
          if (row.getAttribute('title') === hint) row.removeAttribute('title')
        }
      }
      const sync = (node) => {
        if (node === null || node.nodeType !== 1) return
        if (typeof node.matches === 'function' && node.matches('li[data-files-entry]')) applyRow(node)
        if (typeof node.querySelectorAll === 'function') {
          for (const row of node.querySelectorAll('li[data-files-entry]')) applyRow(row)
        }
      }
      sync(doc.body)
      const observer = new MutationObserver((records) => {
        for (const record of records) {
          // A row React reuses in place can change kind without remounting
          // (say a socket turning into a regular file), so attribute changes
          // re-run the mark too — including unmarking a row that stopped
          // being a file or directory.
          if (record.type === 'attributes') sync(record.target)
          for (const node of record.addedNodes) sync(node)
        }
      })
      observer.observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-files-entry'] })
      // The tree never owns these attributes, so unload must strip them or
      // rows stay natively draggable with an empty payload.
      return () => {
        observer.disconnect()
        for (const row of doc.querySelectorAll('li[data-files-entry]')) {
          row.removeAttribute('draggable')
          if (row.getAttribute('title') === hint) row.removeAttribute('title')
        }
      }
    }

    /**
     * The panel list's fold controls, contributed to the sidebar's More menu.
     * The shell hands every menu row the official pin mutation, so one row can
     * fold the launcher rows into the menu — or bring them back — without
     * touching the official rendering. The shell keeps pin choices in memory
     * only: they reset when the app restarts, and the fixed panel (插件) always
     * stays, both by the shell's own design.
     */
    function PanelFoldRow({ entries, onPinnedChange, onDismiss, t }) {
      if (!Array.isArray(entries) || typeof onPinnedChange !== 'function') return null
      const shown = entries.filter((entry) => entry !== null && entry !== undefined
        && entry.id !== FIXED_PANEL_ID && entry.pinned === true)
      const hidden = entries.filter((entry) => entry !== null && entry !== undefined
        && entry.id !== FIXED_PANEL_ID && entry.pinned !== true)
      const actions = []
      if (shown.length > 0) {
        actions.push({
          key: 'fold', label: t('panels.fold'),
          apply: () => { for (const entry of shown) onPinnedChange(entry.id, false) },
        })
      }
      if (hidden.length > 0) {
        actions.push({
          key: 'unfold', label: t('panels.unfold'),
          apply: () => { for (const entry of hidden) onPinnedChange(entry.id, true) },
        })
      }
      if (actions.length === 0) return null
      return h('div', null,
        h('style', null, MENUROW_STYLES),
        actions.map((action) => h('button', {
          key: action.key, type: 'button', role: 'menuitem', className: 'wfd-menurow',
          onClick: () => {
            action.apply()
            if (typeof onDismiss === 'function') onDismiss()
          },
        }, action.label)),
      )
    }

    /** True once this plugin lifetime has auto-folded the panel launchers; the
     * user's own pin choices afterwards are final until the app or this plugin
     * reloads. */
    let autoFoldDone = false

    /**
     * Fold every pinned panel launcher by clicking its official unpin button —
     * the exact code path a manual click runs. The button is identified by
     * structure, not by the shell's hashed classes: within one panel entry the
     * launcher row's label is the panel name and the unpin action's label is
     * the localized template ending with that name, so the entry's last
     * labeled button whose label ends with the row's label is the unpin.
     * Depends on the fold controls above being registered (they keep the
     * shell's unpin buttons mounted) and on the official row markup keeping
     * that shape and order; re-verify both after a shell upgrade.
     * @returns how many launchers were folded.
     */
    function autoFoldPanels() {
      const scrollport = document.querySelector('[data-sidebar-scrollport]')
      const nav = scrollport === null ? null : scrollport.querySelector('nav')
      if (nav === null) return 0
      let folded = 0
      // A snapshot: clicking unpin remounts the list, so live iteration would
      // skip entries.
      for (const entry of Array.from(nav.children)) {
        if (!(entry instanceof HTMLElement)) continue
        const buttons = entry.querySelectorAll('button[aria-label]')
        if (buttons.length < 2) continue
        const row = buttons[0]
        const unpin = buttons[buttons.length - 1]
        if (row === unpin) continue
        const rowLabel = row.getAttribute('aria-label')
        const unpinLabel = unpin.getAttribute('aria-label')
        if (rowLabel === null || unpinLabel === null || rowLabel === unpinLabel) continue
        if (!unpinLabel.endsWith(rowLabel)) continue
        unpin.click()
        folded += 1
      }
      return folded
    }

    /**
     * Let a file row dropped on a composer insert an @path reference to it
     * into the composer's draft.
     */
    function registerFileDrop(ctx, t) {
      const inputOf = (sessionId) => {
        const binding = ctx.sessions.binding(sessionId)
        return binding === undefined ? undefined : ctx.conversation.input.for(binding.ctx)
      }
      const accepts = (composerId) => {
        const input = inputOf(composerId)
        return input !== undefined && input.canInsertReferences() === true
      }
      const drops = createFileDragTracker(accepts)
      ctx.effect(() => drops.dispose, 'workspace-file-drag: drop tracking')

      const zone = {
        store: drops.store,
        reference: (composerId, info) => {
          const input = inputOf(composerId)
          // A row released after its Session closed has no draft left to report into.
          if (input === undefined) return
          // The draft can become uneditable between dragstart and drop.
          if (!drops.editable(composerId) || !input.canInsertReferences()) {
            input.notify('error', t('drop.referenceFailed'))
            return
          }
          // Focus first: it restores the draft's caret, which an edit made
          // inside a drop event otherwise reads from the page selection.
          input.focus()
          const inserted = input.addReferences([{
            source: 'reference', ref: info.mention, label: info.label,
            appearance: info.kind === 'directory' ? 'folder' : 'file',
            clipboardText: info.mention,
          }])
          if (!inserted) input.notify('error', t('drop.referenceFailed'))
        },
      }
      ctx.slots.inject('conversation.input.overlay', () => ctx.slots.register({
        name: 'conversation.input.overlay', id: 'workspace-file-drag',
        inject: () => ({ registerComposer: drops.register }),
      }, ComposerProbe))
      ctx.slots.inject('shell.overlay', () => ctx.slots.register({
        name: 'shell.overlay', id: 'workspace-file-drag', locale: NS,
        inject: () => zone,
      }, ZoneLayer))
      // The left sidebar's visible list: the workspace files in the foot, below
      // the workspace list. The face wires the component to the official
      // workspaceFiles Remote and the right Sidebar's preview route.
      const mountedId = () => {
        try {
          const value = ctx.sidebarRight.mounted.getSnapshot()
          return typeof value === 'string' ? value : undefined
        } catch {
          return undefined
        }
      }
      // list and changes both name their target by the absolute path of the
      // Session's workspace root (the official tree keys every level by the
      // absolute directory), while the listing ANSWER reports the directory as
      // a workspace-relative path — '' at the root — which the component reads.
      const absoluteOf = (sessionId, relative) => {
        const cwd = sessionDirectoryOf(ctx.sessions, sessionId)
        if (cwd === undefined || cwd === '') return undefined
        const root = cwd.replace(/[/\\]+$/, '')
        return relative === '' ? root : root + '/' + String(relative).replace(/^[/\\]+/, '')
      }
      const callWrite = async (method, ...args) => {
        const remote = ctx.remote.workspaceFilesWrite
        if (remote === undefined) throw new Error('File management service is unavailable')
        const result = await remote[method](...args)
        if (result.ok !== true) throw new Error(String((result.error && result.error.message) || 'File operation failed'))
        return result.value
      }
      const face = {
        getMounted: mountedId,
        subscribeMounted: (listener) => ctx.sidebarRight.mounted.subscribe(() => { listener(mountedId()) }),
        cwdOf: (sessionId) => sessionDirectoryOf(ctx.sessions, sessionId),
        // A Remote call never rejects — the result carries the failure — so the
        // envelope is unwrapped here: ok resolves to the listing (whose own
        // relative path stands in when the Host omits it), failure rejects
        // with its message.
        list: async (sessionId, path, signal) => {
          const absolute = absoluteOf(sessionId, path)
          if (absolute === undefined) throw new Error('no working directory for this session')
          const result = await ctx.remote.workspaceFiles.list(sessionId, absolute, signal)
          if (result.ok !== true) {
            const failure = result.error
            throw new Error(failure === undefined || failure === null ? 'listing failed' : String((failure && failure.message) || failure))
          }
          const value = result.value
          return { path: value.path !== undefined ? value.path : path, entries: value.entries, truncated: value.truncated === true }
        },
        // The stream supervisor owns the RPC lifetime (the official tree's
        // createWatch shape): ready frames settle the watch, change frames are
        // the relist cue, and dispose follows the caller's signal. Without a
        // working directory there is nothing to watch; the caller degrades to
        // its reload button.
        watch: async function* (sessionId, path, signal) {
          const absolute = absoluteOf(sessionId, path)
          if (absolute === undefined) return
          const stream = ctx.remote.$stream({
            name: 'workspace files ' + absolute,
            open: (lifetime) => ctx.remote.workspaceFiles.changes(sessionId, absolute, lifetime),
            ended: () => new Error('Directory watch ended: ' + absolute),
          })
          const abort = () => { void stream.dispose() }
          signal.addEventListener('abort', abort, { once: true })
          try {
            for await (const item of stream) {
              if (signal.aborted) return
              if (item.value.kind === 'ready') item.accept()
              yield item.value
            }
          } finally {
            signal.removeEventListener('abort', abort)
            await stream.dispose()
          }
        },
        openFile: (sessionId, relativePath) => {
          try {
            ctx.sidebarRight.openResource(sessionFileAddressOf(sessionId, relativePath))
          } catch (error) {
            console.warn('workspace-file-drag: could not preview the file', error)
          }
        },
        // The hover @ button feeds the same insert path as a composer drop.
        reference: (sessionId, info) => zone.reference(sessionId, info),
        manage: {
          uploadLimits: () => callWrite('uploadLimits'),
          write: (sessionId, path, data) => callWrite('writeFile', sessionId, path, data),
          mkdir: (sessionId, path) => callWrite('makeDirectory', sessionId, path),
          move: (sessionId, from, to) => callWrite('move', sessionId, from, to),
          remove: (sessionId, path, recursive) => callWrite('deleteEntry', sessionId, path, recursive),
        },
      }
      ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
        name: 'sidebar.footer.action', id: 'workspace-files', locale: NS,
        inject: () => face,
      }, WorkspaceFileList))
    }

    return {
      inject: ['locale', 'slots'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, DICTS), 'workspace-file-drag: dictionaries')
        const t = ctx.locale.bind(NS)
        ctx.effect(() => installRowDragEnabler(document, t), 'workspace-file-drag: row drag enabler')
        ctx.effect(() => installWorkspaceHeaderStyle(document), 'workspace-file-drag: workspace header style overlay')
        ctx.inject(['remote'], (scope) => {
          scope.effect(() => scope.remote.$mount(WRITE_REMOTE), 'workspace-file-drag: file management remote')
        })
        // The sidebar's More menu hands its rows the official pin mutation, so
        // this one row folds the panel launcher block into the menu (and back)
        // — the sanctioned way to shrink that block; the shell keeps the
        // choices in memory, so they reset on restart.
        ctx.effect(() => ctx.slots.inject('sidebar.panellist.actions', () => ctx.slots.register({
          name: 'sidebar.panellist.actions', id: 'workspace-file-fold', locale: NS,
        }, PanelFoldRow)), 'workspace-file-drag: panel fold controls')
        ctx.inject(
          ['conversation', 'sessions', 'sidebarRight', 'remote', 'remote.workspaceFiles', 'remote.workspaceFilesWrite'],
          (dropCtx) => { registerFileDrop(dropCtx, t) },
        )
      },
    }
  },
})
