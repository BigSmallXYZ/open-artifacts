/**
 * Some hosts cannot frame local HTTP pages. This MCP App uses only the host bridge.
 * Its pictures and chart values arrive on demand, separately from the agent's ShowArtifact result.
 */
import { APP_PROTOCOL, MCP_APP_MIME, SHOW_TOOL } from './mcp-app.ts';

export const PREVIEW_NOTE = 'Call ShowArtifact {url} after creating or updating an artifact to show a read-only preview in chat. Also open view_url in the built-in browser if available. Include view_url in your reply so the person can edit and comment in their browser.';

/** Cards in existing Copilot conversations can still request the original address. */
export const LEGACY_COPILOT_URI = 'ui://open-artifacts/copilot.html';

export const PREVIEW_VIEW = {
  uri: 'ui://open-artifacts/preview.html',
  name: 'open-artifacts-preview',
  title: 'Open Artifacts',
  mimeType: MCP_APP_MIME,
  _meta: { ui: { prefersBorder: false, csp: { connectDomains: [], resourceDomains: [], frameDomains: [] } } },
};

export const PREVIEW_SHOW = {
  ...SHOW_TOOL,
  description: 'Preview an artifact in chat, with slide navigation and charts for saved Data tables. Omit url to offer the library. Editing and comments open in the browser. Include view_url in your reply.',
  _meta: { ui: { resourceUri: PREVIEW_VIEW.uri } },
};

export const PREVIEW_TOOL = {
  name: 'ArtifactPreview',
  description: 'Load a read-only preview or one slide for the Open Artifacts card.',
  inputSchema: {
    type: 'object',
    properties: { url: { type: 'string' }, page: { type: 'integer', minimum: 1 } },
    required: ['url'],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: true, openWorldHint: false },
  _meta: { ui: { visibility: ['app'] } },
};

export function previewContents(version: string): Record<string, unknown> {
  const { uri, mimeType, _meta } = PREVIEW_VIEW;
  return { uri, mimeType, _meta, text: HTML.replace('__VERSION__', () => JSON.stringify(version).replaceAll('<', '\\u003c')) };
}

const HTML = String.raw`<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
:root{color-scheme:light dark;--ink:light-dark(#1f2328,#f0f6fc);--muted:light-dark(#59636e,#9198a1);--bg:light-dark(#fff,#151b23);--sub:light-dark(#f6f8fa,#0d1117);--edge:light-dark(#d1d9e0,#3d444d);--accent:light-dark(#0969da,#58a6ff);--negative:light-dark(#bc4c00,#ffa657)}
*{box-sizing:border-box}
[hidden]{display:none!important}
body{margin:0;color:var(--ink);font:13px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif}
article{overflow:hidden;border:1px solid var(--edge);border-radius:12px;background:var(--bg)}
header,nav,#filters,#tabs,button{display:flex;align-items:center;gap:8px}
header,nav{padding:10px 12px}
h1,#caption{flex:1;min-width:0;margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
h1{font-size:14px;font-weight:600}
#caption,#status,#total,#copy{color:var(--muted)}
button,select,input{font:inherit;color:inherit;background:var(--bg);border:1px solid var(--edge);border-radius:7px;height:30px;padding:0 9px;min-width:0}
button,select{cursor:pointer}
button{justify-content:center;font-weight:500;white-space:nowrap;gap:5px}
svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-linecap:round;stroke-linejoin:round;stroke-width:1.65}
.icon{width:30px;padding:0;flex:none}
#refresh{border-color:transparent}
@media(prefers-reduced-motion:no-preference){
  #refresh:disabled svg{animation:turn 1s linear infinite}
  @keyframes turn{to{transform:rotate(1turn)}}
}
button:hover:enabled,select:hover{background:var(--sub);border-color:var(--muted)}
button:disabled{opacity:.38;cursor:default}
:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
#open{color:var(--accent)}
#status,#copy{padding:14px;text-align:center;overflow-wrap:anywhere}
#status,#image,#plot,nav,#copy{border-top:1px solid var(--edge)}
#status,#image{background:var(--sub)}
#image{display:block;width:100%;max-height:430px;object-fit:contain}
#position{font-variant-numeric:tabular-nums;min-width:46px;text-align:center}
#tabs{padding:0 12px 9px;gap:4px}
#tabs button{border-color:transparent}
#tabs button[aria-pressed=true]{background:color-mix(in srgb,var(--accent) 11%,transparent);color:var(--accent)}
#plot{padding:12px}
#filters select{flex:1;text-overflow:ellipsis}
#detail{display:block;min-height:20px;margin:12px 4px 6px;font-weight:600;overflow-wrap:anywhere}
#bars{max-height:285px;overflow:auto;padding:3px}
#bars button{display:grid;grid-template-columns:27% 1fr 20%;gap:10px;text-align:left;width:100%;font-weight:400;border:0;height:29px;padding:0 5px}
#bars button[aria-pressed=true]{background:var(--sub)}
#bars span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#bars span:last-child{text-align:right;font-variant-numeric:tabular-nums}
.track{position:relative;height:20px}
.track:before{content:'';position:absolute;left:var(--zero);width:1px;height:100%;background:var(--edge)}
.track i{position:absolute;top:4px;height:12px;border-radius:2px;background:var(--accent)}
#total{margin:8px 4px 0;font-size:12px}
#address{display:block;width:100%;margin-top:8px}
@media(max-width:380px){header,nav{padding:8px;gap:5px}#open{font-size:12px}#open svg{display:none}}
</style></head>
<body><article>
<header>
<h1 id="title">Open Artifacts</h1>
<button class="icon" id="refresh" hidden><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M17 8a7.2 7.2 0 1 0-.4 5M17 3v5h-5"/></svg></button>
<button id="open" hidden><span id="openText"></span><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M11 3h6v6M17 3l-9 9M7 4H4a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-3"/></svg></button>
</header>
<div id="tabs" hidden><button id="preview"></button><button id="charts"></button></div>
<div id="copy" hidden><label><span id="copyText"></span><input id="address" readonly></label></div>
<div id="status" role="status" hidden></div>
<img id="image" hidden alt="">
<section id="plot" hidden>
  <div id="filters"><select id="dataset"></select><select id="metric"></select></div>
  <output id="detail"></output><div id="bars"></div><div id="total"></div>
</section>
<nav id="pager" hidden>
<span id="caption"></span>
<button class="icon" id="prev"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m12 4-6 6 6 6"/></svg></button>
<span id="position" aria-live="polite"></span>
<button class="icon" id="next"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m8 4 6 6-6 6"/></svg></button>
</nav>
</article>
<script>
'use strict';
const $ = id => document.getElementById(id);
const send = message => parent.postMessage({jsonrpc:'2.0', ...message}, '*');
let serial = 0, current = 0, artifact, browserUrl, slideId, page = 1, count = 1, loading = false;
const pending = new Map(), pages = new Map();
function rpc(method, params, ms) {
  return new Promise((resolve, reject) => {
    const id = ++serial;
    const timer = setTimeout(() => { pending.delete(id); reject(); }, ms);
    pending.set(id, reply => {
      clearTimeout(timer);
      pending.delete(id);
      if (reply.error || reply.result?.isError) reject();
      else resolve(reply.result);
    });
    send({id, method, params});
  });
}

let zh = false;
const tr = (en, cn) => zh ? cn : en;
function context(ctx) {
  if (ctx?.theme === 'dark' || ctx?.theme === 'light') document.documentElement.style.colorScheme = ctx.theme;
  if (ctx?.locale || !ctx) zh = /^zh/i.test(ctx?.locale || navigator.language);
  document.documentElement.lang = zh ? 'zh-CN' : 'en';
  for (const [id, label] of Object.entries({
    refresh:tr('Refresh','刷新'), prev:tr('Previous slide','上一页'), next:tr('Next slide','下一页'),
    dataset:tr('Dataset','数据集'), metric:tr('Metric','指标')
  })) {
    $(id).title = label;
    $(id).setAttribute('aria-label',label);
  }
  $('openText').textContent = tr('Open in browser','在浏览器打开');
  $('preview').textContent = tr('Preview','预览');
  $('charts').textContent = tr('Charts','图表');
  $('copyText').textContent = tr('Copy this address into your browser','请复制此地址到浏览器打开');
}
function status(text) {
  $('status').textContent = text;
  $('status').hidden = !text;
}
function unavailable() {
  status(tr('Preview unavailable. Refresh or open in your browser.','暂时无法预览，请刷新或在浏览器打开。'));
}

function tab(plot) {
  $('image').hidden = plot || !$('image').hasAttribute('src');
  $('plot').hidden = !plot;
  $('preview').setAttribute('aria-pressed',String(!plot));
  $('charts').setAttribute('aria-pressed',String(plot));
}
$('preview').onclick = () => tab(false);
$('charts').onclick = () => tab(true);
function choices(select, items) {
  const previous = select.selectedOptions[0]?.text;
  select.replaceChildren(...items.map((item,i) => new Option(item.name,String(i))));
  select.selectedIndex = Math.max(0,items.findIndex(item => item.name === previous));
}
function chart(datasets) {
  const dataset = $('dataset'), metric = $('metric');
  choices(dataset, datasets);
  dataset.onchange = () => {
    const table = datasets[dataset.selectedIndex];
    choices(metric, table.series);
    metric.onchange = () => draw(table,table.series[metric.selectedIndex]);
    metric.onchange();
  };
  dataset.onchange();
}
function draw(table, series) {
  const bars = $('bars');
  const previous = bars.querySelector('[aria-pressed=true] span')?.textContent;
  bars.replaceChildren();
  const numbers = series.values.filter(Number.isFinite);
  const low = Math.min(0,...numbers), high = Math.max(0,...numbers);
  const percent = v => (v-low) / (high-low || 1) * 100;
  bars.style.setProperty('--zero',percent(0)+'%');
  const fmt = new Intl.NumberFormat(document.documentElement.lang,{maximumSignificantDigits:8});
  let selected;
  series.values.forEach((value, i) => {
    const row = document.createElement('button');
    const label = document.createElement('span'), track = document.createElement('span'), number = document.createElement('span');
    label.textContent = table.labels[i];
    number.textContent = value == null ? '—' : fmt.format(value);
    row.title = label.textContent + ' · ' + series.name + '  ' + (value ?? '—');
    row.setAttribute('aria-pressed','false');
    track.className = 'track';
    if (value) {
      const bar = document.createElement('i');
      bar.style.left = percent(Math.min(value,0))+'%';
      bar.style.width = Math.abs(percent(value)-percent(0))+'%';
      if (value < 0) bar.style.background = 'var(--negative)';
      track.append(bar);
    }
    row.append(label,track,number);
    row.onfocus = row.onclick = row.onpointerenter = () => {
      selected?.setAttribute('aria-pressed','false');
      row.setAttribute('aria-pressed','true');
      selected = row;
      $('detail').textContent = row.title;
    };
    bars.append(row);
  });
  bars.scrollTop = 0;
  const index = Math.max(0,table.labels.indexOf(previous));
  bars.children[index]?.onclick();
  const n = series.values.length;
  $('total').textContent = n < table.total ? tr('First '+n+' of '+table.total+' rows','共 '+table.total+' 行，展示前 '+n+' 行') : tr(n+' rows',n+' 行');
}

function controls() {
  $('prev').disabled = loading || page <= 1;
  $('next').disabled = loading || page >= count;
  $('refresh').disabled = loading;
  $('position').textContent = page+' / '+count;
}
function display(result) {
  const picture = /^data:image\/(?:jpeg|png);base64,/.test(result?.image);
  const tables = result?.charts?.length > 0;
  if (!picture && !tables) throw new Error();
  const showChart = tables && (!$('plot').hidden || !picture);
  $('image').removeAttribute('src');
  if (picture) {
    $('image').alt = result.title || $('title').textContent;
    $('image').src = result.image;
  }
  $('tabs').hidden = !(tables && picture);
  if (tables) chart(result.charts);
  tab(showChart);
  page = result.page || 1;
  count = result.count || 1;
  slideId = result.slideId;
  $('pager').hidden = !result.count;
  $('caption').textContent = result.title || '';
  $('copy').hidden = true;
  status('');
}
async function load(number) {
  const request = ++current;
  loading = true;
  controls();
  // Keep the pager in place while the next image loads.
  status($('image').hidden && $('plot').hidden ? tr('Loading preview…','正在加载预览…') : '');
  try {
    let result = pages.get(number);
    if (!result) {
      const reply = await rpc('tools/call',{name:'ArtifactPreview',arguments:{url:artifact,page:number}},40000);
      if (current !== request) return;
      result = reply.structuredContent;
    }
    display(result);
    if (result.count) {
      pages.set(number,result);
      if (pages.size > 5) pages.delete(pages.keys().next().value);
    }
  } catch {
    if (current === request) unavailable();
  } finally {
    if (current === request) { loading = false; controls(); }
  }
}
function show(data) {
  if (!data?.view_url) return unavailable();
  if (browserUrl === data.view_url && artifact === data.url) return;
  current++;
  pages.clear();
  page = count = 1;
  slideId = null;
  artifact = data.url;
  browserUrl = data.view_url;
  $('title').textContent = data.title || 'Open Artifacts';
  $('title').title = $('title').textContent;
  $('open').hidden = !/^https?:\/\//i.test(browserUrl);
  $('refresh').hidden = !artifact;
  $('pager').hidden = $('copy').hidden = $('tabs').hidden = true;
  $('image').removeAttribute('src');
  $('bars').replaceChildren();
  tab(false);
  if (artifact) load(1);
  else status('');
}
$('prev').onclick = () => load(page-1);
$('next').onclick = () => load(page+1);
$('refresh').onclick = () => { pages.clear(); load(page); };
$('image').onerror = () => {
  $('image').hidden = true;
  if (!$('tabs').hidden) { tab(true); $('tabs').hidden = true; }
  else unavailable();
};
addEventListener('keydown',e => {
  if ($('pager').hidden || e.altKey || e.ctrlKey || e.metaKey || e.target === $('address')) return;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault();
    $(e.key === 'ArrowLeft' ? 'prev' : 'next').click();
  }
});
$('address').onclick = () => $('address').select();
$('open').onclick = async () => {
  const link = new URL(browserUrl);
  if (slideId) link.hash = 'slide-~'+encodeURIComponent(slideId);
  $('copy').hidden = true;
  try { await rpc('ui/open-link',{url:link.href},5000); }
  catch {
    $('copy').hidden = false;
    $('address').value = link.href;
    $('address').select();
  }
};

const size = new ResizeObserver(() => {
  send({method:'ui/notifications/size-changed',params:{height:Math.ceil(document.body.getBoundingClientRect().height)}});
});
addEventListener('message',event => {
  const m = event.data;
  if (event.source !== parent || m?.jsonrpc !== '2.0') return;
  if (!m.method) return pending.get(m.id)?.(m);
  if (m.method === 'ui/notifications/tool-result') show(m.params?.structuredContent);
  if (m.method === 'ui/notifications/host-context-changed') context(m.params);
  if (m.method === 'ui/resource-teardown') {
    current++;
    size.disconnect();
    pages.clear();
  }
  if (m.id !== undefined) send({id:m.id,result:{}});
});
context();
rpc('ui/initialize',{appInfo:{name:'open-artifacts',version:__VERSION__},appCapabilities:{},protocolVersion:'${APP_PROTOCOL}'},10000)
  .then(host => {
    context(host.hostContext);
    send({method:'ui/notifications/initialized',params:{}});
    size.observe(document.body);
  }).catch(unavailable);
</script></body></html>`;
