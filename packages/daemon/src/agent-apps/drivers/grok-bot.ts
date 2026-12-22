/**
 * Grok Bot (xAI's app whose Bots work on cloud computers; Grok Build, the `grok` command line, is `grok.ts`): the person
 * gives a Bot the ZIP `agents prepare` writes, `<home>/agent-plugins/grok-bot/open-artifacts-grok-bot.zip`, in a message
 * ({@link GROK_BOT_PROMPT}), and the Bot saves the skill in it as a private skill, which all their Bots then have. The
 * skill has the Bot run Open Artifacts on this computer, with npx (`grok-bot-package.ts`).
 *
 * Private skills are kept with the person's account, not in a file here, so whether a Bot has the skill is never known:
 * `detection-unknown` says so. The app is found by its `.app` (bundle id `com.anysphere.sand`) or its folder,
 * `~/.grokbot`; nothing in that folder is read. Seen in Grok Bot 1.10.0 on macOS.
 */

import { join } from 'node:path';
import { GROK_BOT_ZIP_NAME, writeGrokBotZip } from '../../grok-bot-package.ts';
import { GROK_BOT_PROMPT } from '../contract.ts';
import { nothingFound, type AgentDriver } from '../driver.ts';
import { prepareSteps, preparedFolder, readPreparedZip } from './shared.ts';

const TITLE = 'Grok Bot';

export const grokBot: AgentDriver = {
  id: 'grok-bot',
  title: TITLE,
  method: 'guide',
  bundles: ['Grok Bot.app'],
  configDir: (ctx) => join(ctx.userHome, '.grokbot'),
  wrapper: 'grok-bot',
  prepare: {
    manifest: 'plugin.json',
    read: (dir) => readPreparedZip(join(dir, GROK_BOT_ZIP_NAME)),
    zip: { name: GROK_BOT_ZIP_NAME, write: writeGrokBotZip },
  },
  detect: () => {
    const detection = nothingFound();
    detection.notes.push({ code: 'detection-unknown', args: { title: TITLE } });
    return detection;
  },
  guide: (ctx) => {
    const prepared = preparedFolder(ctx, grokBot)!;
    return [
      ...prepareSteps(grokBot.id, prepared),
      { code: 'guide-grok-bot-attach', args: { path: prepared.path }, path: prepared.path },
      { code: 'guide-grok-bot-prompt', command: GROK_BOT_PROMPT },
      { code: 'guide-grok-bot-computer' },
      { code: 'guide-grok-bot-use' },
      { code: 'guide-grok-bot-comments' },
      { code: 'guide-grok-bot-update', args: { path: prepared.path } },
    ];
  },
};
