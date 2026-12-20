#!/usr/bin/env node
// The translate template's example doc (a bilingual translation and its Glossary tab), made with the docs type's own
// command line the way an agent following the template writes it. Run `npm run build` first; it rewrites ./docs.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const cli = resolve(import.meta.dirname, '../../../artifact-types/docs/scripts/cli.mjs');
const destination = join(import.meta.dirname, 'docs');
const scratch = mkdtempSync(join(tmpdir(), 'gallery-translate-'));
const root = join(scratch, 'translation');
const run = (verb, ...words) => execFileSync(process.execPath, [cli, verb, root, ...words], {
  encoding: 'utf8',
  env: { ...process.env, OPEN_ARTIFACTS_TYPE_SERVER_HOME: join(scratch, 'home'), OPEN_ARTIFACTS_USER: 'Open Artifacts' },
});

// Pairs of [original, translation]; a heading is ['## …', '## …'].
const pairs = [
  ['A sourdough starter looks like nothing much: a jar of flour and water that bubbles a little. But inside it, two kinds of living things are working together, and once you know what they want, most of the advice about feeding it starts to make sense.',
    '酵种（sourdough starter）看上去没什么特别：一罐面粉和水，冒着几个小气泡。但罐子里有两类微生物在合作。弄明白它们各自需要什么，关于怎么喂养酵种的那些建议，大多也就说得通了。'],
  ['## Two kinds of microbes, one jar', '## 两类微生物，一个罐子（Two kinds of microbes, one jar）'],
  ['The first are wild yeasts. They eat the sugars in flour and breathe out carbon dioxide, which is what makes the dough rise. The second are lactic acid bacteria. They eat the same sugars but make acids instead, and those acids give sourdough its tang.',
    '第一类是野生酵母（wild yeast）。它们吃面粉里的糖，呼出二氧化碳，面团就是这样发起来的。第二类是乳酸菌（lactic acid bacteria）。它们吃同样的糖，产生的却是酸，酸面包的那股酸味就来自这里。'],
  ['The two get along because the acid keeps other microbes out, while the yeasts tolerate it. A healthy starter is a small, sour ecosystem that defends itself.',
    '两者能相安无事，是因为酸把别的微生物挡在了外面，而酵母受得了这点酸。一罐健康的酵种，就是一个会自我保护的、小小的酸性生态系统。'],
  ['## Why you throw some away', '## 为什么要倒掉一部分（Why you throw some away）'],
  ['Every feeding adds fresh flour, and the microbes double in number within hours. If you never removed any, the jar would need to grow without end. Discarding part of the starter before each feeding keeps the population at a size the new flour can actually feed.',
    '每次喂养都会加进新的面粉，几个小时内微生物的数量就会翻倍。如果从不取出，罐子就得无止境地变大。每次喂养前先倒掉一部分（弃种，discard），菌群的规模才能保持在新面粉喂得饱的程度。'],
  ['## Three numbers worth watching', '## 值得盯住的三个数字（Three numbers worth watching）'],
  ['**Hydration:** the weight of water as a share of the weight of flour. At 100 percent the starter is a thick batter; lower makes it stiffer and slower.',
    '**含水量**（hydration）：水的重量占面粉重量的比例。100% 时，酵种像一团稠面糊；比例越低，酵种越硬，发得也越慢。'],
  ['**Temperature:** warmth speeds everything up. Around 24 °C, most starters peak four to eight hours after a feeding.',
    '**温度**：温度越高，一切越快。在 24 °C 左右，多数酵种会在喂养后四到八小时达到顶峰。'],
  ['**Rise:** a starter that doubles in volume after feeding is ready to raise bread.',
    '**涨发**：喂养后体积能涨到两倍的酵种，就可以拿来发面做面包了。'],
  ['None of this needs special equipment. A jar, a scale and a rubber band around the glass to mark the level are enough to learn what your own starter likes.',
    '这些都用不着专门的工具。一个罐子、一台秤，再在玻璃罐外箍一根橡皮筋标出液面的高度，就足以摸清你自己的酵种喜欢什么。'],
];
const body = pairs.map(([o, t]) => (o.startsWith('## ') ? t : `> ${o}\n\n${t}`));
const markdown = [
  '# 酵种到底在做什么',
  '原文：[What a sourdough starter is actually doing](https://github.com/openartifactsai/open-artifacts/tree/main/gallery/examples/translate)，Open Artifacts 示例文章，<?oa block date?>。由英文翻译（精翻，双语对照）。',
  ...body,
].join('\n\n');

const glossary = [
  '## 术语表',
  '| 原文 | 译文 | 说明 |',
  '| --- | --- | --- |',
  '| sourdough starter | 酵种 | 也叫老面、鲁邦种；本文统一用“酵种” |',
  '| feeding | 喂养 | 加入新面粉和水 |',
  '| wild yeast | 野生酵母 | |',
  '| lactic acid bacteria | 乳酸菌 | |',
  '| discard | 弃种 | 喂养前倒掉的那部分酵种 |',
  '| hydration | 含水量 | 烘焙百分比：水重 ÷ 面粉重 |',
  '| rise | 涨发 | |',
].join('\n');

const birth = {
  name: '酵种到底在做什么',
  doc: { markdown, blocks: { date: { type: 'date', value: '2026-12-19' } } },
  batch: [
    { $lid: 'g', verb: 'create', object: 'file', payload: { name: '术语表' } },
    { verb: 'create', object: 'node', payload: { parent: { object: 'file', id: '$lid:g' }, markdown: glossary } },
    { verb: 'update', ref: { object: 'project', id: '$lid:p' }, payload: { kind: 'patch', patch: [{ op: 'set', path: ['tabs', '$lid:f', 'name'], value: '译文' }] } },
  ],
};

try {
  run('create', JSON.stringify(birth));
  process.stdout.write(run('check'));
  rmSync(destination, { recursive: true, force: true });
  cpSync(join(root, 'doc'), join(destination, 'doc'), { recursive: true, filter: (name) => basename(name) !== 'history' });
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
