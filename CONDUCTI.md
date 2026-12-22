# The Conducti fork of Open Artifacts

This is [Open Artifacts](https://github.com/openartifactsai/open-artifacts) with a few changes that
[Conducti](https://github.com/BigSmallXYZ) needs before upstream has them. Conducti is a Mac app that runs many agents
on canvases; it shows artifact pages in its own web views, and its agents reach Open Artifacts through an MCP entry in
OpenCode's config.

The rule of this fork: it stays small. Every change here is written so that it can be offered upstream as it is, in
upstream's style and with its tests, and it is dropped from this branch once upstream has it. Nothing here changes the
format of the store or the meaning of a call that exists, so a stock Open Artifacts and this fork can read the same
`~/.agents/open-artifacts` home.

## Branches

| Branch | What it is |
| --- | --- |
| `main` | upstream's `main`, untouched. Only ever fast-forwarded |
| `conducti` | an upstream release commit, plus the changes below, one commit each, then this file |

**Base now:** `v0.34.1`. Before: `8de12c435` (Release 0.34.0), released as `conducti-0.34.0-1`.

## What differs from upstream

| Change | Why Conducti needs it | Upstream |
| --- | --- | --- |
| **The session of an MCP call from OpenCode's `_meta["ai.opencode/sessionID"]`.** `packages/daemon/src/mcp.ts` (`namedSession`), `packages/protocol/src/mcp.ts` | OpenCode starts an MCP server once for all its sessions. Upstream read the session only from `sessionId`, `threadId` or `conversationId`, so artifacts made by Conducti's agents had `owner.session` and `createdBy.session` `null`, and Conducti had to guess which agent made an artifact by searching sessions for its id | not yet offered |
| **`Artifact list` takes `project`**, and every listed artifact says its `project`. `packages/daemon/src/tools.ts` (`list`), `packages/protocol/src/tools.ts` | Conducti lists artifacts from outside any project folder, for several projects. It read every page of `scope: "all"` and guessed each artifact's project from its folder path; a project's artifacts vanished when the total passed one page. A Git worktree of a project names the same project | not yet offered |
| **`artifacts/changed` carries `rev`**, the artifact's event number since the daemon started. `packages/daemon/src/daemon.ts` (`broadcast`), `packages/protocol/src/library.ts` | Conducti's cards are live web views that reload only when their artifact changes. `rev` lets it skip a change it has already shown and keep events in order | not yet offered |
| **No close button for an app that closes its own view: `?close=0`.** `packages/shell/src/shell/bar.ts` (`closeLeftToApp`), `components/TopBar.tsx`, `packages/protocol/src/shell.ts` | Conducti shows a page top-level in its own pane and window, which have their own close. With no embed channel it could not say `caps.toolbar`, so the bar's close button left the artifact for the library inside Conducti's view. Conducti used to hide controls by injecting scripts into the page; it now asks on the address | not yet offered |
| **A menu for a right-click in a page**: Comment, Attach to chat, Ask, Copy link. `packages/server-sdk/src/frame/client/runtime.ts` (`onContextMenu`, `contextElement`, `showPlace`), `client/shell.ts` (`context`), `packages/shell/src/shell/context-menu.ts`, `components/ContextMenu.tsx`, `packages/protocol/src/shell.ts` (`context_menu`, `context_do`, `SHELL_PARAMS.at`), daemon route `view.attach`, `AdapterCaps.attach`, event `view/attach` | The person wants to point at one card, row or paragraph of an artifact and comment on it, attach it to an agent's chat or ask about it. Conducti used to reach into pages with injected scripts; the page now names the thing and the Shell draws the menu. Attach goes only to adapters that said `caps.attach`. `?at=` opens a page at a thing, scrolled to and marked. A page's own `contextmenu` handler, text fields and Shift keep the browser's menu | not yet offered |
| **Discussion: where an artifact is discussed**. Adapter method `artifact.links`, route `artifacts.links`, events `artifacts/links` and `view/link-open`, `packages/daemon/src/harness.ts` (`setLinks`, `sendLinkOpen`), `packages/shell/src/shell/components/DiscussionButton.tsx` | Conducti keeps which chats and comment threads point at an artifact. The page lists them and tells Conducti which one was opened, so the link between an artifact and its chats works both ways | not yet offered |
| **The design canvas's own menu hands things to the app that holds the chat.** `packages/design-editor/src/components/CanvasMenu.tsx`, `services/attach.ts`, `services/comments.ts` (`selectionAnchor`), `packages/runtime/src/shell.ts` (`hostAttach`, `contextAttach`), `packages/protocol/src/shell.ts` (`context_attach`, `chrome_hello.attach`), `packages/shell/src/shell/actions.ts` (`attachFromPage`, `refreshHostAttach`) | Most of Conducti's artifacts are designs, and an editor keeps its own right-click menu, so the Shell's page menu never shows there. The menu gains Comment; with an app that holds the chat, Add to chat and Ask <agent> send it the element, artboard or note (`view/attach`) instead of opening the composer | not yet offered |
| **Switch artifact by project: `?switch=project`.** `packages/shell/src/shell/bar.ts` (`switchByProject`), `model.ts` (`projectPool`, `byUpdate`, `switchHref`), `components/TitleMenu.tsx`, `packages/protocol/src/shell.ts` (`SHELL_PARAMS.switch`) | One Claude Code session id owns 127 of this Mac's artifacts across four projects, so "In this session" listed Bundle and LibertaCAC pages together. In Conducti's views the list is the page's project, newest first, under "In <project>", with the count to match; "All artifacts" opens the whole list in the menu instead of leaving for the library page, which a pane has no way back from. A switch no longer carries `at`, `comment` or `panel` to the next artifact. A plain browser tab keeps upstream's list | not yet offered |
| **A version of its own for this fork's builds.** `scripts/conducti-pack.mjs`, `packages/daemon/src/media/package.ts` (`releaseOf`) | A build with upstream's version string does not replace a running daemon of that version, and a higher plain version would outrank upstream's next release. Builds are `<next patch>-conducti.<n>` | fork only |

Each is documented where upstream documents the thing (`docs/integrating.md`, `docs/integrating/tools.md`,
`docs/spec/harness-api.md`; the Chinese pages are not updated) and tested in `packages/daemon/test/daemon.test.ts`
and `packages/daemon/test/folders-api.test.ts`.

## Keeping up with upstream

Upstream releases often. This branch is rebased onto a release when Conducti takes it, not onto every one.

```sh
git fetch upstream --tags
git checkout main && git merge --ff-only upstream/main
git checkout conducti
git rebase --onto <new release commit or tag> <old base> conducti   # stop and report on a conflict; never drop a change to get through
npm ci
npm run build
npm run check                     # typecheck and every test
node scripts/conducti-pack.mjs <n> <out-dir>   # builds and packs @openartifactsai/cli as <next patch>-conducti.<n>
```

`<n>` starts at 1 for each upstream release this branch is rebased onto and goes up with each build of ours on it. The
script puts the version files back, so the branch keeps upstream's.

Then update "Base now" above, and remove from the table (and the branch) any change upstream has taken.

A change that conflicts is rewritten against the new upstream code, with its test still passing; a change upstream has
made in another way is dropped in favour of upstream's.

## Not done

- The page menu inside the other editors. Sheets has its own Comment and ask-the-agent rows (`sheets-editor/src/ui/cell-menu/cell-menu.tsx`): re-route the ask rows through `contextAttach` as the design menu does; a cell has no link address yet. Docs has no general right-click menu (only tables, images and chips): the selection toolbar (`provideSelectionAction`) is the place, with `commentOnSelection` and "Copy link to selection" already there. Data has a right-click menu in edit mode only, as a list of rows shared with its toolbar (`edit/EditMode.tsx`), with `commentHere` and `copyChartLink` to reuse; view mode would need a menu. Slides, whiteboard and motion were not looked at. What all of them can share is in place: `chrome_hello.attach` and `context_attach`.
- A link to one element or note of a design (`#artboard-`, `#page=` exist; an element needs a new place fragment and `openPlace` to select and reveal it). `?at=` is for pages.
- A link to a History version; the selected words carried into a comment; choosing an agent for an artifact no session keeps, from the menu; a dark style for the page menu inside an app's cards.
- The Chinese pages of the docs, and the design editor's 33 other languages for nothing new: the design menu reuses strings that are already translated ("Comment", "Add to chat", "Ask {1}").

## What a build of this fork must not do

The daemon runs the newest runtime it finds on the computer, and its own update installs the stock
`@openartifactsai/cli`. A build of this fork that is older than a stock runtime on the same computer is replaced by it
without a word. So Conducti reads the running daemon's version and checks for each change above before it relies on it,
and works without them when a stock daemon is running.
