# Open Artifacts for the Gemini app

[简体中文](README.zh-CN.md)

The Gemini app for macOS connects to MCP servers but has no plugins, hooks or file tools. Add Open Artifacts there as
a local MCP server. Gemini then makes decks, designs, boards, spreadsheets, dashboards, docs, pages and animations as
artifacts, and writes their files through the `Artifact` tool. (Antigravity is another app, with a
[plugin](../antigravity/README.md) of its own.)

## Set it up

1. Install the command line (Node.js 22.18+): `npm install -g @openartifactsai/cli`.
2. Print the command to give Gemini. The app starts the server with a short `PATH`, so both paths must be absolute:

   ```bash
   echo "$(which node) $(which open-artifacts) mcp --harness gemini"
   ```

   It prints a line like `/opt/homebrew/bin/node /opt/homebrew/bin/open-artifacts mcp --harness gemini`. With the
   [Antigravity plugin](../antigravity/README.md) installed, its copy works too, and `agents update` keeps it current:
   `<node> ~/.gemini/config/plugins/open-artifacts/skills/open-artifacts/scripts/open-artifacts.mjs mcp --harness gemini`,
   with `~` written out.
3. In Gemini, open **Customize → Connectors → Connect to an MCP server**, choose **Local MCP**, and fill in a name
   (`Open Artifacts`), a description (for example, `Make slide decks, docs, dashboards, whiteboards and pages as local
   live artifacts`) and the command from step 2.
4. Tick **Allow full file access**. Without it, Gemini runs the server in its sandbox: the server cannot read the
   command line's own files (the connector's log says `Cannot find module …`) or write artifacts. Accept the risk note,
   then connect.

## Use it

In a chat, @-mention **Open Artifacts** (the chat switches to Task mode) and ask for what you want: "make a 5-slide
deck on …", "a pomodoro timer page". Gemini asks before each tool call. **Allow once** asks again next time;
**Always allow** stops asking for that tool. The page opens in your browser once Gemini writes it, and its link is in
the reply.

New artifacts go to your Open Artifacts folder, `~/OpenArtifacts/artifacts/<slug>`. Gemini starts the server in the
temporary folder, which is not a project folder ([Settings](../../docs/settings.md)).

## Comments and "Send to agent"

Gemini has no hooks, and nothing from outside can start a Gemini turn. After you comment on the page and press
**Send**, go back to a Gemini chat and say **"check the comments"**. Open Artifacts counts all of the app's chats as
one session, so any chat finds the artifact (`Artifact {action: "list"}`) and reads what you sent. Pending messages
also come back in the result of Gemini's next Open Artifacts call. The `gemini` profile's rules tell Gemini to remind
you of this whenever it gives you a page.

## Upgrade

Run `npm install -g @openartifactsai/cli@latest` (or `open-artifacts agents update antigravity` for the Antigravity
copy). Then quit and reopen Gemini so it starts the new server.

## What was checked

Gemini 1.159.4 (macOS, 2026-12-20), with a 0.32.1 runtime and no `--harness`. The connector started with full file
access in `/private/tmp`, and listed the three tools. In Task mode, Gemini made a page artifact (a pomodoro timer)
by writing `index.html` through `Artifact {action: "publish", url, files}`, and the page worked. Without full file
access the server did not start. The `gemini` profile and the shared chat-app session came after this run. They were
replayed against the source the way Gemini starts the server (in `/private/tmp`, with the GUI's `PATH`, no session
variable, two chats as two processes): the rules arrive in `initialize`, the artifact goes to the Open Artifacts
folder owned by `gemini:app`, the second chat lists it as its own, and a request sent from the page arrives in the
result of the second chat's first call. That has not yet been run in the app itself.
