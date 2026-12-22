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
node scripts/build-skill.mjs
node scripts/build-npm.mjs        # stages dist/npm/…, the @openartifactsai/cli package among them
(cd dist/npm/<the cli folder> && npm pack)
```

Then update "Base now" above, and remove from the table (and the branch) any change upstream has taken.

A change that conflicts is rewritten against the new upstream code, with its test still passing; a change upstream has
made in another way is dropped in favour of upstream's.

## What a build of this fork must not do

The daemon runs the newest runtime it finds on the computer, and its own update installs the stock
`@openartifactsai/cli`. A build of this fork that is older than a stock runtime on the same computer is replaced by it
without a word. So Conducti reads the running daemon's version and checks for each change above before it relies on it,
and works without them when a stock daemon is running.
