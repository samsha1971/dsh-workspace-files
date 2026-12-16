# dsh-workspace-files · 工作区文件

A [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) plugin that puts the current Session's workspace files in the sidebar and makes them draggable as `@path` references.

一个 DeepSeek Harness 插件：把在屏会话的工作区文件放进侧栏，并可拖拽为 `@路径` 引用。

## What it does · 功能

- **Workspace files list · 工作区文件列表** — the left sidebar's foot carries the current Session's working directory, one level at a time: click a folder to descend, `..` to return, and the list follows the Session on screen. It refreshes by itself through the official `workspaceFiles.changes` watch; clicking a file previews it in the right Sidebar's document preview. 左侧栏底部显示在屏会话的工作目录（逐级浏览、自动跟随会话），目录变更自动刷新，点击文件在右栏预览。
- **Drag to reference · 拖拽引用** — every file and folder row (in this list and in the official files page's tree alike) drags onto a composer and inserts an atomic `@path` mention at the caret; hovering a row also slides out an **@** button that inserts the same reference on click. Folders keep a trailing slash, paths with spaces are quoted. 任意文件/文件夹行拖到输入框即生成原子 `@路径` 引用（与官方会话行拖拽同一链路）；行尾悬停滑出 @ 按钮，点击同样插入引用。
- **Panel fold controls · 面板折叠** — two rows in the sidebar's More menu fold every panel launcher into the menu, or bring them back, through the shell's own pin mutation. 侧栏「更多」菜单中一键折叠/恢复全部面板入口（走官方 unpin 链路）。
- **Startup auto-fold · 启动自动折叠** — panel launchers fold once per plugin lifetime, shortly after the sidebar first renders; your own pin choices afterwards stay until the app or the plugin reloads. 每次插件加载后自动折叠一次面板入口，此后尊重手动选择。

## Requirements · 要求

- DeepSeek Harness `0.3.0-rc.2` or compatible (`engines.dsh: ^0.3.0-rc.2` — see the note below).
- `engines.dsh: ^0.3.0-rc.2` 放行 0.3.0 元组的 rc 版本与 0.3.x 正式版；更新的预发布元组（如 0.3.1-rc.1）不在范围内。

## Install · 安装

Install as a DSH bundle: from the plugin manager (**Plugins → Add plugin**) pointing at this repository, or with `dsh plugin add` from a clone of it.

通过 DSH 插件管理器（**插件 → 添加插件**）指向本仓库安装，或克隆后用 `dsh plugin add` 安装。

## How it works · 实现方式

The official tree renders rows as `li[data-files-entry]`; a MutationObserver marks them draggable without re-rendering anything. One hidden probe per composer registers the drop target; a shell-overlay layer shows the quiet target while a file drag is in flight, and the release inserts the mention through the official `conversation.input.addReferences`. The fold controls and the startup fold go through the shell's own unpin code path — nothing re-renders the official sidebar.

官方树行本就是 `li[data-files-entry]`，插件用 MutationObserver 原位标记 draggable，不重渲染任何官方节点；每个输入框一枚隐藏探针注册落点，拖拽期间由 shell overlay 显示安静落点，松手经官方 `conversation.input.addReferences` 插入引用；折叠功能全部走 shell 自身的 unpin 链路。

## Scope and limits · 范围与边界

The list shows one directory level at a time — it is a list, not the official tree: no expansion state, no search, no hidden-entry toggle. Dot-entries are hidden; a directory cut by the listing cap says so. See [`docs/DETAIL.md`](docs/DETAIL.md) for the full behavior description the plugin page shows.

列表一次只显示一级目录，是列表而非官方树：无展开态、无搜索、无隐藏项开关；点开头条目隐藏，超限截断有提示。完整行为说明见插件详情页文档 [`docs/DETAIL.md`](docs/DETAIL.md)。
