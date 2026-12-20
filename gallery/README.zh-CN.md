# Open Artifacts 模板库

[English](README.md) | [简体中文](README.zh-CN.md)

模板库是 Open Artifacts 的官方市场：首页可以安装这里的模板，装好以后 agent 就能从它开始做作品。模板是建在某个内置类型
（它的 `base`）之上的类型：带着给 agent 的说明（`SKILL.md` 和 `reference/`）、一张开始表单（`inputs`）、几条开始提示，
有时还有新作品一开始就带着的起步文件。它没有自己的页面和代码，编辑、评论、导出都由内置类型完成。

| 模板 | 基于 | 做出来的是 |
| --- | --- | --- |
| [`translate`](types/translate/) | docs、page | 可以细读、逐段修改的译文，带术语表；快翻、普通、精翻三档 |
| [`xhs-book-cards`](types/xhs-book-cards/) | design | 8–12 张小红书拆书卡片，一张讲一个点 |
| [`tech-talk-deck`](types/tech-talk-deck/) | slides | 按时长和听众定制、带演讲者备注的技术分享幻灯片 |
| [`podcast-digest`](types/podcast-digest/) | docs | 先讲最值得记住的内容的播客、访谈导读 |

## 怎么用

模板库默认已经添加，名字是 `open-artifacts`。在首页打开模板库就能浏览和安装，也可以用命令行：

```bash
open-artifacts types search 翻译                  # 在已添加的所有市场里搜索
open-artifacts types install translate@open-artifacts
```

和所有安装一样，每次安装都会先列出要装的内容并请你确认。添加一个市场不等于信任它的内容。

如果你移除了它，可以这样加回来：

```bash
open-artifacts marketplace add openartifactsai/open-artifacts/gallery
open-artifacts marketplace update open-artifacts  # 重新读取最新的列表
```

## 目录结构

```text
gallery/
  marketplace.json          索引：模板库的名字，每个模板一条
  marketplace.lock.json     由 `open-artifacts marketplace build gallery` 生成，不要手改
  types/<slug>/             一个模板：artifact-type.json、SKILL.md、reference/、icon.svg、preview/、starter/
  examples/<slug>/          模板预览图截自的示例作品
```

示例旁边可能带着生成它的脚本（`*.gen.mjs`，在仓库根目录运行，开头几行写了用法），改动之后可以用它重新生成示例和
模板的起步文件。

`marketplace.lock.json` 里有每个条目的清单字段和文件校验和，列出模板库只需要读一次。它是生成的：`gallery/` 下有任何改动，
都运行 `open-artifacts marketplace build gallery`，把结果一起提交。

## 这里的模板都满足什么

模板库里的模板由项目维护者制作，目前不接受外部的 pull request。想推荐一个模板，请
[新建一个 issue](https://github.com/openartifactsai/open-artifacts/issues/new/choose)，说明它能做出什么、给谁用。这里的每个模板都满足下面几条：

1. **是模板。** 写明内置的 `base`，不带 `scripts/` 或 `bin/`；JavaScript 只能出现在 `starter/` 里。`intents` 用自己的话写，
   不能是内置类型的 id。
2. **分类在列表里**：`writing`、`social`、`presentations`、`video`、`design`、`data`、`learning`、`teams`、
   `engineering`、`professional`、`personal` 或 `other`。
3. **有预览图**：一到六张真实截图（`.webp` 或 `.png`，每张不超过 1 MiB），截的是示例作品在内置类型的编辑器或页面里
   画出来的样子，列在 `gallery.preview` 里；第一张是卡片封面。不收效果图，也不收手画的图。
4. **有示例作品。** `examples/<slug>/` 放着截预览图用的作品，并且能通过它所基于的内置类型的检查。带起步文件的模板，
   示例要从起步文件做出来。示例内容是你自己写的、公版的，或者是虚构的并注明虚构：不用受版权保护的书、文章、图片的摘录，
   不出现真实人物的私人信息。
5. **`SKILL.md` 写清楚怎么对待别人的材料**（只要模板会用到别人的材料）：哪些转述，哪些可以引用、引多少，出处和作者
   怎么注明。
6. **面向所有人。** 清单用英文写；简体中文放在 `i18n["zh-CN"]` 里，包括模板库里的标题、简介和标签，表单项的标签、说明和
   选项，以及开始提示的名字。也欢迎用同样的方式加其他语言。
7. **有允许我们再分发的许可证**：`license` 是 MIT（官方模板都用 MIT）或其他 OSI 认可的许可证，并填写 `author` 和
   `homepage`。文件夹里的所有内容都受它约束。
8. **通过下面的检查**，并且不申请用不到的能力和网络访问。

维护者还会逐个看模板的质量：它做出来的东西是不是人们愿意留着用的，它的说明能不能稳定地做出这样的东西。

## 添加模板

改动模板库时只改 `gallery/` 下的文件。

1. 做好模板，把它的文件夹移到 `gallery/types/<slug>/`。`open-artifacts types new <slug> --base <type>` 从零开始做一个；
   `open-artifacts types from <artifact> --as-template --id <slug>` 用你做过的作品生成一个，
   `open-artifacts types from-skill <folder> --base <type> --id <slug>` 用一个 agent skill 生成一个。这几条命令都会输出
   写到了哪个文件夹。模板的示例作品放在 `gallery/examples/<slug>/`。
2. 在 `marketplace.json` 的 `entries` 里加上 `{ "source": "./types/<slug>" }`。
3. 运行下面两条命令，修好它们报告的问题，把 `marketplace.lock.json` 和你的改动一起提交：

   ```bash
   open-artifacts types check gallery/types/<slug> --for-share
   open-artifacts marketplace build gallery
   ```

4. Gallery 检查（`.github/workflows/gallery.yml`）会对每个模板运行第一条命令，对每个示例运行内置类型的检查，再运行
   `open-artifacts marketplace build gallery --check`。

修改模板时，提高它的 `version`（修问题 `1.0.0` → `1.0.1`，加功能 `1.1.0`），重新生成 lock，同样走一遍上面的检查。
装过它的人会看到有新版本，不会自动更新。

## 下架

如果某个模板、示例或预览图未经允许用了你的作品、提到了你，或者有害、误导，请
[新建一个 issue](https://github.com/openartifactsai/open-artifacts/issues/new)，标题写 `Gallery takedown: <slug>`，
说明是什么、为什么应该下架。细节不便公开的话，issue 里先不写细节，请我们提供私下联系的方式。核实期间，我们可以立即把
这一条从 `marketplace.json` 里去掉：模板库不再提供它，已经装在别人电脑上的副本会保留，直到他们自己移除。

## 致谢

这里的四个模板（翻译、小红书拆书卡片、技术分享幻灯片、播客导读）改编自
[baoyu-skills](https://github.com/JimLiu/baoyu-skills)（MIT，© 2026 Jim Liu）。模板库里的模板以 MIT 许可发布；
本仓库其余部分使用 Apache-2.0。
