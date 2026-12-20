# Gemini 应用里的 Open Artifacts

[English](README.md)

macOS 上的 Gemini 应用能连 MCP 服务器，但没有插件、hooks，也没有文件工具。把 Open Artifacts 加成一个本地 MCP
服务器后，Gemini 就能把幻灯片、设计稿、白板、表格、数据看板、文档、网页和动画做成作品，作品的文件经 `Artifact`
工具写入。（Antigravity 是另一个应用，有自己的[插件](../antigravity/README.md)。）

## 接入

1. 安装命令行（需要 Node.js 22.18+）：`npm install -g @openartifactsai/cli`。
2. 打印要填给 Gemini 的命令。Gemini 启动服务器时的 `PATH` 很短，所以两个路径都要写绝对路径：

   ```bash
   echo "$(which node) $(which open-artifacts) mcp --harness gemini"
   ```

   输出类似 `/opt/homebrew/bin/node /opt/homebrew/bin/open-artifacts mcp --harness gemini`。装了
   [Antigravity 插件](../antigravity/README.md)的话，也可以用它那一份，`agents update` 会让它保持最新：
   `<node> ~/.gemini/config/plugins/open-artifacts/skills/open-artifacts/scripts/open-artifacts.mjs mcp --harness gemini`，
   其中 `~` 要写成完整路径。
3. 在 Gemini 里打开 **Customize → Connectors → Connect to an MCP server**，选 **Local MCP**，填上名字
   （`Open Artifacts`）、描述（比如 `Make slide decks, docs, dashboards, whiteboards and pages as local live
   artifacts`）和第 2 步的命令。
4. 勾选 **Allow full file access**。不勾的话，Gemini 会把服务器放进沙盒里运行，服务器既读不到命令行自己的文件
   （连接器日志里是 `Cannot find module …`），也写不了作品。确认风险提示后连接。

## 使用

在对话里 @ **Open Artifacts**（对话会切到 Task 模式），说要做什么，比如「做一份 5 页的……幻灯片」「一个番茄钟
页面」。每次调用工具前 Gemini 都会问一次。选 **Allow once**，下次还会问；选 **Always allow**，这个工具以后就不再问。
Gemini 写入内容后，页面会在浏览器里打开，回复里也有它的链接。

新作品放在你的 Open Artifacts 文件夹 `~/OpenArtifacts/artifacts/<slug>`。Gemini 在临时文件夹里启动服务器，
那里不算项目文件夹（[设置](../../docs/settings.zh-CN.md)）。

## 评论和「发给 agent」

Gemini 没有 hooks，外面也没有办法让 Gemini 开始一轮对话。在页面上评论并点 **Send** 之后，回到 Gemini 的对话里说
**「看评论」**。Open Artifacts 把 Gemini 应用的所有对话算作同一个会话，所以哪个对话都能找到这个作品
（`Artifact {action: "list"}`），并读到你发来的内容。还没处理的消息也会跟着 Gemini 下一次调用 Open Artifacts 的结果
一起回来。`gemini` profile 的规则会让 Gemini 每次给你页面时都提醒你这一点。

## 升级

运行 `npm install -g @openartifactsai/cli@latest`（用 Antigravity 那一份的话，运行
`open-artifacts agents update antigravity`），然后退出并重新打开 Gemini，让它启动新的服务器。

## 测过什么

Gemini 1.159.4（macOS，2026-12-20），用的是 0.32.1 的 runtime，没有带 `--harness`。勾选全盘访问后，连接器在
`/private/tmp` 里启动，列出了三个工具。在 Task 模式下，Gemini 用 `Artifact {action: "publish", url, files}` 写入
`index.html`，做出了一个网页作品（番茄钟），页面能正常使用。不勾全盘访问时服务器起不来。`gemini` profile 和
聊天应用共用一个会话这两项是这次测试之后加的。之后按 Gemini 启动服务器的方式，对源码重放了一遍（在 `/private/tmp`、用图形界面
的 `PATH`、没有会话变量、两个对话即两个进程）：`initialize` 里带上了规则，作品放进 Open Artifacts 文件夹、归 `gemini:app`，
第二个对话把它列为自己的，从页面发出的请求跟着第二个对话的第一次调用回来。还没有在应用里实际跑过。
