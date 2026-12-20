#!/usr/bin/env node
// Writes the xhs-book-cards template's starter (its layouts, with slot text) and this example (cards on a public-domain
// book) as design artboards. From the repository's top folder:
//   node gallery/examples/xhs-book-cards/cards.gen.mjs starter gallery/types/xhs-book-cards/starter
//   node gallery/examples/xhs-book-cards/cards.gen.mjs example gallery/examples/xhs-book-cards [paper|mint|night]
// Then run the design type's check on both, and take the previews again if the cards changed.
import fs from 'node:fs';
import path from 'node:path';

const [, , which, out] = process.argv;

export const PALETTES = {
  paper: { name: 'Paper 纸本', ground: '#F5F0E6', surface: '#FFFDF8', ink: '#1E1B18', muted: '#5F574D', accent: '#B83A26', hl: '#F2CB57', line: '#DDD3C1', slot: '#E9E1D2', head: "'Noto Serif SC', 'Songti SC', serif" },
  mint: { name: 'Mint 清新', ground: '#E4F1EA', surface: '#FFFFFF', ink: '#0F2E22', muted: '#3D5C4F', accent: '#11704F', hl: '#FFDF6E', line: '#C3DCCF', slot: '#D3E7DC', head: "'Noto Sans SC', 'PingFang SC', sans-serif" },
  night: { name: 'Night 深夜', ground: '#161A2E', surface: '#222842', ink: '#F4EFE6', muted: '#B4B0C6', accent: '#F2B544', hl: '#5A4A1E', line: '#363C5E', slot: '#2B3152', head: "'Noto Serif SC', 'Songti SC', serif" },
};
const BODY = "'Noto Sans SC', 'PingFang SC', 'Hiragino Sans GB', sans-serif";
const FONTS = 'https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@400;500;700;900&amp;family=Noto+Serif+SC:wght@700;900&amp;display=swap';
const W = 1080, H = 1440;

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** `[[word]]` in copy marks the words the highlighter runs under. */
const rich = (s, p) => esc(s).replace(/\[\[(.+?)\]\]/g, `<span style="background: linear-gradient(transparent 58%, ${p.hl} 58%); padding: 0 4px">$1</span>`).replace(/\n/g, '<br>');

function file({ title, lang, body, p, w = W, h = H, depth = 0 }) {
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<title>${esc(title)}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link rel="stylesheet" href="${FONTS}">
<style>
body{margin:0}
a{color:${p.accent}}a:hover{color:${p.ink}}
</style>
</helmet>
${body}
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":${w},"height":${h}}}'>
class Component extends DCLogic {}
</script>
</body>
</html>
`;
}

const root = (p, inner, extra = '') => `<div style="width: ${W}px; height: ${H}px; box-sizing: border-box; padding: 88px 88px 72px; display: flex; flex-direction: column; background: ${p.ground}; color: ${p.ink}; font-family: ${BODY}; overflow: hidden${extra}">
${inner}
</div>`;

const header = (p, c) => `<div style="display: flex; justify-content: space-between; align-items: center; padding-bottom: 28px; border-bottom: 2px solid ${p.line}; font-size: 28px; line-height: 40px; color: ${p.muted}">
<span>${esc(c.book)}</span>
<span style="font-weight: 700; color: ${p.accent}; font-variant-numeric: tabular-nums">${esc(c.page)}</span>
</div>`;

const footer = (p, c, after = false) => `<div style="margin-top: ${after ? '56px' : 'auto'}; display: flex; justify-content: space-between; align-items: center; font-size: 28px; line-height: 40px; color: ${p.muted}">
<span>${esc(c.handle)}</span>
<span>${esc(c.next ?? '')}</span>
</div>`;

const chip = (p, text) => `<div style="align-self: flex-start; padding: 8px 24px; border: 3px solid ${p.accent}; border-radius: 999px; font-size: 30px; line-height: 40px; font-weight: 700; color: ${p.accent}">${esc(text)}</div>`;

const LAYOUTS = {
  cover: (p, c) => root(p, `<div style="display: flex; justify-content: space-between; align-items: center">
<div style="padding: 10px 28px; border-radius: 999px; background: ${p.accent}; color: ${p.ground}; font-size: 30px; line-height: 40px; font-weight: 700">${esc(c.kicker)}</div>
<span style="font-size: 28px; line-height: 40px; font-weight: 700; color: ${p.muted}; font-variant-numeric: tabular-nums">${esc(c.page)}</span>
</div>
<div style="margin-top: 150px; font-family: ${p.head}; font-size: 44px; line-height: 60px; font-weight: 700; color: ${p.muted}">${esc(c.title)}</div>
<h1 style="margin: 28px 0 0; font-family: ${p.head}; font-size: 116px; line-height: 1.18; font-weight: 900; letter-spacing: 0.01em">${rich(c.headline, p)}</h1>
<p style="margin: 40px 0 0; font-size: 40px; line-height: 1.5; color: ${p.muted}">${rich(c.subtitle, p)}</p>
<div style="margin-top: auto; display: flex; justify-content: space-between; align-items: flex-end; gap: 48px">
<div style="display: flex; flex-direction: column; gap: 8px">
<span style="font-family: ${p.head}; font-size: 200px; line-height: 1; font-weight: 900; color: ${p.accent}">${esc(c.count)}</span>
<span style="font-size: 36px; line-height: 48px; font-weight: 700">${esc(c.countLabel)}</span>
<span style="margin-top: 24px; font-size: 28px; line-height: 40px; color: ${p.muted}">${esc(c.author)}</span>
</div>
${c.art ?? `<div data-picture-slot style="width: 300px; height: 400px; flex-shrink: 0; display: flex; align-items: center; justify-content: center; border-radius: 16px; background: ${p.slot}; color: ${p.muted}; font-size: 28px">${esc(c.slot)}</div>`}
</div>
<div style="margin-top: 48px; font-size: 28px; line-height: 40px; color: ${p.muted}">${esc(c.handle)}</div>`),

  idea: (p, c) => root(p, `${header(p, c)}
<div style="margin-top: 80px; display: flex; flex-direction: column; gap: 44px">
${chip(p, c.label)}
<h2 style="margin: 0; font-family: ${p.head}; font-size: 68px; line-height: 1.42; font-weight: 900">${rich(c.statement, p)}</h2>
<div style="width: 96px; height: 6px; border-radius: 3px; background: ${p.accent}"></div>
<p style="margin: 0; font-size: 38px; line-height: 1.75">${rich(c.body, p)}</p>
</div>
<div style="margin-top: auto; padding: 40px 48px; border-radius: 24px; background: ${p.surface}; display: flex; flex-direction: column; gap: 12px">
<span style="font-size: 28px; line-height: 40px; font-weight: 700; color: ${p.accent}">${esc(c.rememberLabel)}</span>
<span style="font-size: 46px; line-height: 1.4; font-weight: 900">${rich(c.remember, p)}</span>
</div>
${footer(p, c, true)}`),

  compare: (p, c) => {
    const col = (head, points, dark, icon) => `<div style="display: flex; flex-direction: column; gap: 36px; padding: 52px 44px; border-radius: 24px; background: ${dark ? p.ink : p.surface}; color: ${dark ? p.ground : p.ink}">
<div style="display: flex; align-items: center; gap: 16px; font-size: 42px; line-height: 56px; font-weight: 900">${icon}<span>${esc(head)}</span></div>
${points.map((t) => `<p style="margin: 0; font-size: 38px; line-height: 1.55">${rich(t, p)}</p>`).join('\n')}
</div>`;
    const cross = `<svg aria-hidden="true" width="40" height="40" viewBox="0 0 24 24" style="flex-shrink: 0; fill: none; stroke: ${p.muted}; stroke-width: 2.5; stroke-linecap: round"><path d="M6 6 L18 18 M18 6 L6 18"></path></svg>`;
    const check = `<svg aria-hidden="true" width="40" height="40" viewBox="0 0 24 24" style="flex-shrink: 0; fill: none; stroke: ${p.hl}; stroke-width: 2.5; stroke-linecap: round; stroke-linejoin: round"><path d="M4 12.5 L9.5 18 L20 6.5"></path></svg>`;
    return root(p, `${header(p, c)}
<h2 style="margin: 80px 0 0; font-family: ${p.head}; font-size: 76px; line-height: 1.3; font-weight: 900">${rich(c.title, p)}</h2>
<div style="margin-top: 64px; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 32px">
${col(c.leftHead, c.left, false, cross)}
${col(c.rightHead, c.right, true, check)}
</div>
<p style="margin: auto 0 0; padding-top: 44px; border-top: 2px solid ${p.line}; font-size: 44px; line-height: 1.55; font-weight: 700">${rich(c.takeaway, p)}</p>
${footer(p, c, true)}`);
  },

  quote: (p, c) => root(p, `${header(p, c)}
<div aria-hidden="true" style="margin-top: 56px; height: 150px; font-family: ${p.head}; font-size: 260px; line-height: 1; font-weight: 900; color: ${p.accent}">“</div>
<blockquote style="margin: 24px 0 0; font-family: ${p.head}; font-size: 60px; line-height: 1.55; font-weight: 700">${rich(c.quote, p)}</blockquote>
<p style="margin: 40px 0 0; font-size: 32px; line-height: 1.5; color: ${p.muted}">${esc(c.source)}</p>
<div style="margin-top: auto; padding-top: 48px; border-top: 2px solid ${p.line}; display: flex; flex-direction: column; gap: 16px">
<span style="font-size: 30px; line-height: 40px; font-weight: 700; color: ${p.accent}">${esc(c.mineLabel)}</span>
<p style="margin: 0; font-size: 38px; line-height: 1.7">${rich(c.mine, p)}</p>
</div>
${footer(p, c, true)}`),

  checklist: (p, c) => root(p, `${header(p, c)}
<h2 style="margin: 72px 0 0; font-family: ${p.head}; font-size: 76px; line-height: 1.3; font-weight: 900">${rich(c.title, p)}</h2>
<p style="margin: 20px 0 0; font-size: 34px; line-height: 1.5; color: ${p.muted}">${esc(c.subtitle)}</p>
<div style="margin-top: 48px; display: flex; flex-direction: column">
${c.items.map(([term, text], i) => `<div style="display: flex; align-items: center; gap: 32px; padding: 26px 0; border-top: 2px solid ${p.line}">
<span style="width: 72px; height: 72px; flex-shrink: 0; box-sizing: border-box; display: flex; align-items: center; justify-content: center; border: 3px solid ${p.accent}; border-radius: 50%; font-size: 32px; font-weight: 900; color: ${p.accent}; font-variant-numeric: tabular-nums">${String(i + 1).padStart(2, '0')}</span>
<span style="font-size: 40px; line-height: 1.4; font-weight: 900; flex-shrink: 0; width: ${c.termWidth ?? 176}px">${esc(term)}</span>
<span style="font-size: 34px; line-height: 1.5; color: ${p.muted}">${esc(text)}</span>
</div>`).join('\n')}
</div>
${footer(p, c)}`),

  diagram: (p, c) => {
    // The loop: four cards on a 2×2 grid inside one placed host, an arrow on each side (reference/diagrams).
    const cw = 380, ch = 236, gx = 112, gy = 128, ox = 16, oy = 16;
    const L = [ox, ox + cw + gx], T = [oy, oy + ch + gy];
    const hostW = ox * 2 + cw * 2 + gx, hostH = oy * 2 + ch * 2 + gy;
    const sw = 4, h = sw * 2;
    const arrow = (id, label, left, top, w, hh, d) => `<svg role="img" aria-label="${esc(label)}" width="${w}" height="${hh}" viewBox="0 0 ${w} ${hh}" preserveAspectRatio="none" style="position: absolute; left: ${left}px; top: ${top}px; width: ${w}px; height: ${hh}px; overflow: visible; fill: none; stroke: ${p.accent}; stroke-width: ${sw}; stroke-linecap: round; stroke-linejoin: round"><defs><marker id="dc-arrow-head-filled-${id}" orient="auto" markerWidth="5" markerHeight="5" refX="2" refY="2" overflow="visible"><path d="M0 0 L4 2 L0 4 Z" fill="${p.accent}" stroke="none" style="stroke: none; fill: ${p.accent}; fill: context-stroke"/></marker></defs><path d="${d}" marker-end="url(#dc-arrow-head-filled-${id})"></path></svg>`;
    const s = c.steps;
    const midY0 = T[0] + ch / 2, midY1 = T[1] + ch / 2, midX0 = L[0] + cw / 2, midX1 = L[1] + cw / 2;
    const nH = gx - 1, nV = gy - 1;
    const arrows = [
      arrow(1, `From ${s[0][1]} to ${s[1][1]}`, L[0] + cw, midY0 - 4, nH, 8, `M 0 4 L ${nH - h} 4`),
      arrow(2, `From ${s[1][1]} to ${s[2][1]}`, midX1 - 4, T[0] + ch, 8, nV, `M 4 0 L 4 ${nV - h}`),
      arrow(3, `From ${s[2][1]} to ${s[3][1]}`, L[0] + cw + 1, midY1 - 4, nH, 8, `M ${nH} 4 L ${h} 4`),
      arrow(4, `From ${s[3][1]} back to ${s[0][1]}`, midX0 - 4, T[0] + ch + 1, 8, nV, `M 4 ${nV} L 4 ${h}`),
    ];
    const pos = [[L[0], T[0]], [L[1], T[0]], [L[1], T[1]], [L[0], T[1]]];
    const cards = s.map(([n, name, text], i) => `<div style="position: absolute; left: ${pos[i][0]}px; top: ${pos[i][1]}px; width: ${cw}px; height: ${ch}px; box-sizing: border-box; padding: 32px 36px; display: flex; align-items: center; border-radius: 24px; background: ${i === 0 ? p.ink : p.surface}; color: ${i === 0 ? p.ground : p.ink}"><span style="font-size: 32px; line-height: 1.45"><b style="font-size: 28px; color: ${i === 0 ? p.hl : p.accent}">${esc(n)}</b><br><b style="font-size: 44px; line-height: 1.5">${esc(name)}</b><br>${esc(text)}</span></div>`);
    return root(p, `${header(p, c)}
<h2 style="margin: 72px 0 0; font-family: ${p.head}; font-size: 76px; line-height: 1.3; font-weight: 900">${rich(c.title, p)}</h2>
<p style="margin: 20px 0 0; font-size: 34px; line-height: 1.5; color: ${p.muted}">${esc(c.subtitle)}</p>
<div style="margin-top: 56px; align-self: center; position: relative; width: ${hostW}px; height: ${hostH}px">
${arrows.join('\n')}
${cards.join('\n')}
</div>
<p style="margin: 48px 0 0; font-size: 36px; line-height: 1.6">${rich(c.caption, p)}</p>
${footer(p, c)}`);
  },

  ending: (p, c) => root(p, `${header(p, c)}
<h2 style="margin: 80px 0 0; font-family: ${p.head}; font-size: 88px; line-height: 1.25; font-weight: 900">${rich(c.title, p)}</h2>
<div style="margin-top: 56px; display: flex; flex-direction: column; gap: 36px">
${c.points.map((t, i) => `<div style="display: flex; align-items: baseline; gap: 32px">
<span style="font-family: ${p.head}; font-size: 88px; line-height: 1; font-weight: 900; color: ${p.accent}; width: 72px; flex-shrink: 0">${i + 1}</span>
<span style="font-size: 46px; line-height: 1.4; font-weight: 700">${rich(t, p)}</span>
</div>`).join('\n')}
</div>
<div style="margin-top: auto; padding: 44px 48px; border-radius: 24px; background: ${p.surface}; display: flex; flex-direction: column; gap: 12px">
<span style="font-size: 28px; line-height: 40px; font-weight: 700; color: ${p.accent}">${esc(c.askLabel)}</span>
<span style="font-size: 42px; line-height: 1.5; font-weight: 700">${rich(c.ask, p)}</span>
</div>
<p style="margin: 40px 0 0; font-size: 36px; line-height: 1.5; color: ${p.muted}">${esc(c.signoff)}</p>
${footer(p, c, true)}`),
};

function stylesBoard(lang) {
  const p = PALETTES.paper;
  const roles = [['ground', 'Ground 底色'], ['surface', 'Surface 卡片'], ['ink', 'Ink 正文'], ['muted', 'Muted 次要'], ['accent', 'Accent 强调'], ['hl', 'Highlight 划线'], ['line', 'Line 分隔']];
  const column = (key) => {
    const q = PALETTES[key];
    return `<div style="display: flex; flex-direction: column; gap: 28px">
<div style="font-size: 30px; line-height: 40px; font-weight: 700">${esc(q.name)} <span style="font-weight: 400; color: ${p.muted}">· ${key}</span></div>
<div style="height: 330px; box-sizing: border-box; padding: 32px 36px; border-radius: 20px; background: ${q.ground}; color: ${q.ink}; display: flex; flex-direction: column; gap: 18px; border: 2px solid ${p.line}">
<span style="align-self: flex-start; padding: 4px 16px; border: 2px solid ${q.accent}; border-radius: 999px; font-size: 20px; line-height: 28px; font-weight: 700; color: ${q.accent}">核心观点</span>
<span style="font-family: ${q.head}; font-size: 44px; line-height: 1.3; font-weight: 900">一次只练<span style="background: linear-gradient(transparent 58%, ${q.hl} 58%); padding: 0 4px">一件事</span></span>
<span style="font-size: 24px; line-height: 1.6; color: ${q.muted}">次要文字用 Muted 色</span>
<div style="margin-top: auto; padding: 14px 18px; border-radius: 12px; background: ${q.surface}; font-size: 22px; line-height: 30px; font-weight: 700">Surface 上的一句话</div>
</div>
<div style="display: flex; flex-direction: column; gap: 12px">
${roles.map(([r, label]) => `<div style="display: flex; align-items: center; gap: 16px; font-size: 22px; line-height: 32px"><span style="width: 40px; height: 40px; flex-shrink: 0; border-radius: 8px; background: ${q[r]}; border: 1px solid ${p.line}"></span><span style="width: 220px">${esc(label)}</span><span style="font-family: ui-monospace, Menlo, monospace; color: ${p.muted}">${q[r]}</span></div>`).join('\n')}
</div>
<div style="font-size: 22px; line-height: 32px; color: ${p.muted}">标题字体：${esc(q.head.split(',')[0].replace(/'/g, ''))}</div>
</div>`;
  };
  const scale = [['封面标题 Cover headline', 116, 900, true], ['卡片标题 Card title', 76, 900, true], ['观点句 Statement', 68, 900, true], ['正文 Body', 38, 400, false], ['注释 Caption', 28, 400, false]];
  const body = `<div style="width: 1600px; height: 1880px; box-sizing: border-box; padding: 80px; display: flex; flex-direction: column; gap: 56px; background: #FFFFFF; color: ${p.ink}; font-family: ${BODY}">
<div style="display: flex; flex-direction: column; gap: 12px">
<h1 style="margin: 0; font-size: 56px; line-height: 1.2; font-weight: 900">Styles 配色与字体</h1>
<p style="margin: 0; font-size: 26px; line-height: 1.6; color: ${p.muted}">Pick one palette for the whole set and write its values into every card. 整套卡片只用一套配色，把它的色值写进每张卡。</p>
</div>
<div style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 48px">
${['paper', 'mint', 'night'].map(column).join('\n')}
</div>
<div style="display: flex; flex-direction: column; gap: 20px; padding-top: 40px; border-top: 2px solid ${p.line}">
<div style="font-size: 30px; line-height: 40px; font-weight: 700">Type scale 字号 <span style="font-weight: 400; color: ${p.muted}">· 1080 × 1440 px</span></div>
${scale.map(([label, size, weight, head]) => `<div style="display: flex; align-items: baseline; gap: 32px"><span style="width: 420px; flex-shrink: 0; font-size: 22px; line-height: 32px; color: ${p.muted}; white-space: nowrap">${esc(label)} · ${size}px</span><span style="font-family: ${head ? p.head : BODY}; font-size: ${size}px; line-height: 1.2; font-weight: ${weight}; white-space: nowrap">一页只讲一件事</span></div>`).join('\n')}
</div>
</div>`;
  return file({ title: 'Styles 配色与字体', lang, body, p, w: 1600, h: 1880 });
}

const SLOT = {
  book: '《书名》· 作者',
  handle: '@你的账号',
};

const STARTER = [
  ['Main.dc.html', 'cover', '01 Cover 封面', {
    kicker: '读书笔记', page: '01 / 10', title: '《书名》', headline: '用一句话\n说出[[它的价值]]', subtitle: '副标题：读完这组卡片，你能带走什么', count: '10', countLabel: '张卡片读懂这本书', author: '作者 著 · 出版社 · 年份', slot: '书封或实拍', handle: SLOT.handle,
  }],
  ['02-idea.dc.html', 'idea', '02 Core idea 核心观点', {
    book: SLOT.book, page: '02 / 10', handle: SLOT.handle, next: '下一页：一组对比 →', label: '核心观点', statement: '用自己的话写出书里最重要的[[一个观点]]，不超过三十六个字。', body: '展开解释这个观点：作者为什么这么说，书里用了什么例子或证据。写成两三句短句，九十字以内，不照抄原文。', rememberLabel: '一句话记住', remember: '把观点压成一句能转述的话',
  }],
  ['03-compare.dc.html', 'compare', '03 Comparison 对比', {
    book: SLOT.book, page: '03 / 10', handle: SLOT.handle, next: '', title: '以前以为 vs [[书里说]]', leftHead: '以前以为', left: ['常见的看法，一句话说完', '第二条常见看法', '第三条，十六字以内'], rightHead: '书里说', right: ['作者的看法，和左边对应', '第二条，对应左边第二条', '第三条，同样简短'], takeaway: '对比之后的一句结论，不超过二十八个字。',
  }],
  ['04-quote.dc.html', 'quote', '04 Quote 金句', {
    book: SLOT.book, page: '04 / 10', handle: SLOT.handle, next: '', quote: '这里放书里的一句原话，照原文一字不改，不超过六十个字；外文书写你自己的译文。', source: '—— 作者《书名》第几章（译文注明译者）', mineLabel: '我的理解', mine: '用自己的话说这句话为什么打动你，和你的生活有什么关系，七十字以内。',
  }],
  ['05-checklist.dc.html', 'checklist', '05 Checklist 清单', {
    book: SLOT.book, page: '05 / 10', handle: SLOT.handle, next: '', title: '清单标题，十四字以内', subtitle: '一句说明：这份清单从书里哪一部分来', items: [['要点一', '一句解释，十八个字以内'], ['要点二', '每行一个要点，不要换行'], ['要点三', '名词短，解释具体'], ['要点四', '能做的动作好过空话'], ['要点五', '五到七条最合适'], ['要点六', '多了就拆成两张卡']],
  }],
  ['06-diagram.dc.html', 'diagram', '06 Diagram 图解', {
    book: SLOT.book, page: '06 / 10', handle: SLOT.handle, next: '', title: '图解：书里的[[方法]]', subtitle: '一句说明：四步循环，一步一个动作', steps: [['01', '第一步', '一句话说清做什么'], ['02', '第二步', '每步十四字以内'], ['03', '第三步', '动词开头更好懂'], ['04', '第四步', '最后回到第一步']], caption: '图下一句说明：这个方法为什么有效，四十字以内。',
  }],
  ['07-ending.dc.html', 'ending', '07 Ending 结尾', {
    book: SLOT.book, page: '10 / 10', handle: SLOT.handle, next: '', title: '读完记住这三点', points: ['第一点，二十字以内', '第二点，和前面的卡片呼应', '第三点，最好能马上去做'], askLabel: '聊聊', ask: '抛给读者一个问题，引他们在评论区回答', signoff: '一句收尾：收藏、转发给需要的人',
  }],
];

const FRANKLIN_BOOK = '《富兰克林自传》· 本杰明·富兰克林';
const HANDLE = '@一周一本书';
const EXAMPLE = [
  ['Main.dc.html', 'cover', '01 Cover', {
    kicker: '读书笔记', page: '01 / 08', title: '《富兰克林自传》', headline: '他用一个小本子\n[[管住了自己]]', subtitle: '13 条美德，每周只练一条', count: '13', countLabel: '条美德 · 13 周一轮', author: '本杰明·富兰克林 著 · 写于 1771–1790 年', handle: HANDLE,
    art: `<div aria-hidden="true" style="width: 300px; height: 400px; flex-shrink: 0; box-sizing: border-box; padding: 36px 32px; display: flex; flex-direction: column; gap: 16px; border-radius: 8px 20px 20px 8px; background: #FFFDF8; border: 3px solid #1E1B18; box-shadow: 14px 14px 0 #1E1B18">
<span style="font-size: 22px; line-height: 30px; letter-spacing: 0.3em; color: #5F574D">一二三四五六日</span>
<span style="height: 3px; background: #B83A26"></span>
<span style="font-family: 'Noto Serif SC', 'Songti SC', serif; font-size: 34px; line-height: 44px; font-weight: 900">节制 ●</span>
<span style="font-family: 'Noto Serif SC', 'Songti SC', serif; font-size: 34px; line-height: 44px; font-weight: 900">缄默 ● ●</span>
<span style="font-family: 'Noto Serif SC', 'Songti SC', serif; font-size: 34px; line-height: 44px; font-weight: 900">秩序 ● ● ●</span>
<span style="font-family: 'Noto Serif SC', 'Songti SC', serif; font-size: 34px; line-height: 44px; font-weight: 900">决心</span>
<span style="margin-top: auto; font-size: 22px; line-height: 30px; color: #5F574D">犯一次，记一个黑点</span>
</div>`,
  }],
  ['02-idea.dc.html', 'idea', '02 Core idea', {
    book: FRANKLIN_BOOK, page: '02 / 08', handle: HANDLE, next: '', label: '核心观点', statement: '别贪多：[[一周只练一条]]。', body: '二十多岁的富兰克林想做到“品行上毫无过失”，很快发现顾此失彼：盯住这一条，那一条就溜了。他的办法是把目标拆成 13 条美德，每周只严格练一条，其余照常就好。', rememberLabel: '一句话记住', remember: '一次只打[[一场仗]]',
  }],
  ['03-checklist.dc.html', 'checklist', '03 Checklist', {
    book: FRANKLIN_BOOK, page: '03 / 08', handle: HANDLE, next: '', title: '他给自己定的 13 条', subtitle: '节选 6 条；书里每条都附一句说明，这里是意译', items: [['节制', '食不过饱，饮不过量'], ['缄默', '只说对人对己有益的话，不闲扯'], ['秩序', '东西各有位置，事情各有时间'], ['决心', '该做的就下决心，决定了就做到'], ['节俭', '钱只花在有益处的地方'], ['勤勉', '不虚度时间，总在做有用的事']],
  }],
  ['04-diagram.dc.html', 'diagram', '04 Diagram', {
    book: FRANKLIN_BOOK, page: '04 / 08', handle: HANDLE, next: '', title: '每周一练：[[13 周一轮]]', subtitle: '一年能走完四轮', steps: [['01', '选一条', '这一周只盯这一条'], ['02', '每晚打点', '犯一次，记一个黑点'], ['03', '周末复盘', '看黑点有没有变少'], ['04', '换下一条', '13 周后从头再来']], caption: '先练节制：头脑清醒了，后面几条才好练。',
  }],
  ['05-quote.dc.html', 'quote', '05 Quote', {
    book: FRANKLIN_BOOK, page: '05 / 08', handle: HANDLE, next: '', quote: '我吃惊地发现，自己的毛病比想象的多得多；不过看着它们一点点减少，也很欣慰。', source: '—— 富兰克林《富兰克林自传》第二部分，本文作者译', mineLabel: '我的理解', mine: '小本子的用处不是证明自己有多好，而是让变化[[看得见]]。看见问题，本身就是进步的开始。',
  }],
  ['06-idea.dc.html', 'idea', '06 The hardest one', {
    book: FRANKLIN_BOOK, page: '06 / 08', handle: HANDLE, next: '', label: '最难的一条', statement: '最难的一条是“秩序”\n他说：[[带斑点的斧头]]也不错', body: '书里讲了个故事：有人想把整把斧头磨得和刃口一样亮，磨到一半累了，说“我看还是带斑点的好”。富兰克林承认自己对“秩序”也常这么想，但努力本身已经让他好了很多。', rememberLabel: '一句话记住', remember: '磨不到全亮，也比不磨强',
  }],
  ['07-compare.dc.html', 'compare', '07 Comparison', {
    book: FRANKLIN_BOOK, page: '07 / 08', handle: HANDLE, next: '', title: '完美，还是[[接受斑点]]？', leftHead: '以为要完美', left: ['十三条一起练', '犯一次错就算失败', '做不到完美干脆不做'], rightHead: '他的做法', right: ['一周只练一条', '犯错就记个黑点', '黑点变少就是进步'], takeaway: '他从没做到完美，却说自己因此成了[[更好、更快乐]]的人。',
  }],
  ['08-ending.dc.html', 'ending', '08 Ending', {
    book: FRANKLIN_BOOK, page: '08 / 08', handle: HANDLE, next: '', title: '读完记住这三点', points: ['一次只改[[一件事]]', '让进步看得见', '不完美，也值得做'], askLabel: '聊聊', ask: '如果一周只练一个习惯，你会先选哪一个？', signoff: '收藏起来，下周一开始你的第一周。',
  }],
];

function write(dir, boards, { title, styles, palette, lang }) {
  const p = PALETTES[palette];
  fs.rmSync(path.join(dir, 'project'), { recursive: true, force: true });
  const canvas = { v: 3, createdOnFiles: { v: 1, at: '2026-12-19T12:00:00Z' }, title, launch: { view: 'canvas', page: 'cards' }, pages: [{ id: 'cards', name: lang === 'zh-CN' ? '卡片 Cards' : 'Cards' }], boards: {}, order: [], notes: {}, designSystems: [] };
  boards.forEach(([rel, layout, name, content], i) => {
    const f = path.join(dir, 'project', rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    const html = file({ title: name, lang: 'zh-CN', body: LAYOUTS[layout](p, content), p, depth: rel.split('/').length - 1 });
    fs.writeFileSync(f, html);
    canvas.boards[rel] = { x: i * (W + 80), y: 0, w: W, h: H, title: name, page: 'cards' };
    canvas.order.push(rel);
  });
  if (styles) {
    canvas.pages.push({ id: 'styles', name: lang === 'zh-CN' ? '配色 Styles' : 'Styles' });
    fs.writeFileSync(path.join(dir, 'project', 'Styles.dc.html'), stylesBoard('zh-CN'));
    canvas.boards['Styles.dc.html'] = { x: 0, y: 0, w: 1600, h: 1880, title: 'Styles 配色与字体', page: 'styles' };
    canvas.order.push('Styles.dc.html');
  }
  fs.writeFileSync(path.join(dir, 'project', 'canvas.json'), JSON.stringify(canvas, null, 2) + '\n');
}

if (which === 'starter') write(out, STARTER, { title: 'Book cards', styles: true, palette: process.argv[4] ?? 'paper', lang: 'zh-CN' });
else if (which === 'example') write(out, EXAMPLE, { title: '富兰克林自传 · 读书卡片', styles: false, palette: process.argv[4] ?? 'paper', lang: 'zh-CN' });
else throw new Error('starter|example');
