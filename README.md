# <img src="public/mark.svg" width="32" height="32" alt=""> Sailpad

一款面向 Windows 的本地优先中文笔记应用。支持区块编辑、LaTeX、代码高亮、无限画布、Base 数据库、本地 MCP 和命令行工具。

[![CI](https://github.com/skweo/sailpad/actions/workflows/ci.yml/badge.svg)](https://github.com/skweo/sailpad/actions/workflows/ci.yml) [![License](https://img.shields.io/badge/license-MIT-256249)](LICENSE)

## 功能

- 区块笔记、标题折叠、分割线、Emoji、标签页和全局搜索
- 双栏编辑，按 `Ctrl + Alt + S` 切换右栏，按住 `Alt` 点击侧栏页面在右侧打开。支持跨栏拖动标签、目录与反向链接
- 行内公式、段落公式和 LaTeX 渲染
- C/C++、Python、MATLAB、HTML、Bash、Go、CSS、JSON、Markdown、R、Rust、PHP、PowerShell 等代码高亮
- 标签栏「＋」→「打开 HTML」，或拖入本地文件。支持 UTF-8 单文件静态网页（≤16 MB）、目录、正文搜索和原文件导出。普通网页禁用脚本和外部资源。
- 自动识别 [Archify](https://github.com/tt-a1i/archify) 架构图，支持搜索节点。主图与子图请一起导入同一项目。
- 无限画布，支持文字、图片、笔记引用、实体关系图谱、脑图和电路图
- 画布支持框选、对齐、网格吸附、空白背景和 Emoji
- 关系图谱支持人物、项目、笔记和自定义实体
- 电路元件支持旋转、标注、改色、LED 发光和开关通断互动
- Base 表格、看板、列表、画廊、日历、时间轴、图表和关联记录
- JSON 备份、CSV 导入、本地文件夹跳转和自动备份
- 本地 MCP Server，可让 Codex 搜索和修改笔记

桌面版项目笔记保存为项目文件夹根目录下的 Markdown 文件。文件内包含隐藏的 Sailpad 元数据，用来还原区块、画布和数据库内容。设置了工作区的笔记以该文件夹为主存储，未设置工作区的笔记保存在本机应用数据中。首次迁移会先写入并核对 Markdown 文件，再清理对应的旧应用数据副本。

## 启动网页端

需要 Node.js 24 或更高版本。

```sh
git clone https://github.com/skweo/sailpad.git
cd sailpad
npm ci
npm run build
npm start
```

打开 <http://127.0.0.1:5186>。

开发模式：

```sh
npm run dev
```

## Windows 桌面端

需要 Rust stable 和 Windows 桌面 C++ 构建工具。

```sh
npm ci
npm run desktop:build
```

安装包位于 `src-tauri/target/release/bundle/`，包括 NSIS 和 MSI。当前只构建 Windows x64。

## 命令行

CLI 直接读写项目工作区中的 Sailpad Markdown 笔记。需要 Node.js 24 或更高版本。

```sh
npm link
sailpad list --workspace "D:\\Notes\\Embedded"
sailpad search "二极管" --workspace "D:\\Notes\\Embedded"
sailpad read "GPIO 输入与输出" --workspace "D:\\Notes\\Embedded"
sailpad new --workspace "D:\\Notes\\Embedded" --title "待整理" --text "记录内容"
sailpad append "待整理" --workspace "D:\\Notes\\Embedded" --text "补充内容"
sailpad export --workspace "D:\\Notes\\Embedded" --format json --output backup.json
```

可以设置 `SAILPAD_WORKSPACE`，省去每次传入工作区路径。带 `--json` 的查询命令输出 JSON，便于脚本处理。
`new` 和 `append` 会直接写入工作区文件，请先关闭正在运行的 Sailpad，避免与编辑中的笔记冲突。

## MCP 接入 Codex

先启动 Sailpad，再在 Codex 的 `~/.codex/config.toml` 中加入：

```toml
[mcp_servers.note_one]
command = "node"
args = ["<项目目录>/mcp/server.mjs"]
cwd = "<项目目录>"
startup_timeout_sec = 10
default_tools_approval_mode = "prompt"
```

支持的工具包括：

`search_notes`、`read_note`、`create_note`、`update_note`、`append_block`、`move_block`、`link_notes`、`list_backlinks`、`delete_note`、`restore_note`

在「设置 → 备份与导入」查看 MCP 监听状态。桌面版使用本机端口 5186，开发版使用 5187。绑定失败后每 3 秒重试。

写入工具返回 `saved: true` 表示应用已保存。仅排队或超时时请先回读核对，避免重复追加。

## 项目结构

```text
src/main.tsx       应用入口和编辑器
src/Canvas.tsx     无限画布
src/graph.ts       画布数据和关系图谱
src/Circuit.tsx    电路元件
src/editor/        区块编辑、代码和表情
src/math/          公式渲染
src/base/          Base 数据库
mcp/               MCP Server
server/            本地文件夹和备份服务
src-tauri/         Windows 桌面端
```

## 开发检查

安装 Playwright 和 Chromium 后，运行 `npm run test:mcp-sync` 验证编辑器与 MCP 同步。可用 `PW_MODULE` 和 `PW_BROWSER` 指定本机路径。

```sh
npm run build
npm run desktop:build
```

## 许可

MIT License。第三方依赖按各自许可证使用。
