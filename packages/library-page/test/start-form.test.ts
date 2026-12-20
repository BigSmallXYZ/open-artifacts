/**
 * A template's start form and an artifact's template features on its card: what the form shows (the type's words in
 * the page's language, cut to their limits), what it starts with, what keeps it from being sent, and the start it
 * sends (the files' paths as the daemon keeps them); how a host makes the artifact from it; and the card's rules for
 * Save as template and the restriction.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { START_FILE_LIMITS, TEMPLATE_LIMITS, startFileNames, type ManifestI18n } from '@openartifactsai/protocol';
import { canSaveAsTemplate, restrictionSites, templateBaseChoices, templateCheckCommand, templateIdFrom, templateIdProblem } from '../src/artifact-template.ts';
import { pageView, SETTINGS_ROUTES, startedCreateBody, startFileRoute, startFileUploads, type TypeTile } from '../src/library/index.ts';
import type { PageApi } from '../src/api.ts';
import { en, fill } from '../src/i18n.ts';
import { initialStartForm, needsStartForm, selectStartPrompt, startFilesOf, startFormProblems, startFormView, startRequestOf } from '../src/start-form.ts';
import { createPageStore, type PageHost } from '../src/store.ts';

const i18n: ManifestI18n = {
  'zh-CN': {
    name: '技术分享',
    summary: '给出材料，得到一份分享。',
    inputs: { material: { label: '分享的内容', placeholder: '笔记或网址' }, duration: { label: '时长', options: { '20': '20 分钟', '45': '45 分钟' } } },
    templates: { talk: { name: '用我的材料做一场分享' } },
  },
};

const tile: TypeTile = {
  id: 'talk-kit',
  title: 'Tech talk',
  description: 'A talk.',
  summary: 'Give material, get a talk.',
  base: ['slides', 'docs'],
  inputs: [
    { id: 'material', label: 'What the talk is about', type: 'source', required: true, placeholder: 'Notes or an address' },
    { id: 'duration', label: 'Time slot', type: 'select', options: ['5', '20', '45'], default: '20', help: 'Minutes on stage.' },
    { id: 'audience', label: 'Audience', type: 'select', options: ['experts', 'engineers'], required: true },
    { id: 'link', label: 'Repository', type: 'url' },
    { id: 'notes', label: 'More files', type: 'files' },
    { id: 'demo', label: 'Live demo', type: 'boolean', default: true },
  ],
  templates: [
    { id: 'talk', name: 'Make a talk', prompt: 'Make a {{duration}}-minute talk from {{material}}.' },
    { id: 'walk', name: 'Walk through code', prompt: 'Walk through {{material}}.' },
  ],
  i18n,
};

const file = (name: string, size = 3): File => new File([new Uint8Array(size)], name);

describe('the start form', () => {
  it('opens for a type with inputs or start prompts only', () => {
    assert.equal(needsStartForm(tile), true);
    assert.equal(needsStartForm({ templates: [{ id: 'a', name: 'A', prompt: 'x' }] }), true);
    assert.equal(needsStartForm({}), false);
    assert.equal(needsStartForm({ inputs: [], templates: [] }), false);
  });

  it("shows the type's words in the page's language, the start prompts' names translated and their prompts kept", () => {
    const zh = startFormView(tile, 'zh-CN');
    assert.equal(zh.name, '技术分享');
    assert.equal(zh.about, '给出材料，得到一份分享。');
    assert.equal(zh.fields[0]!.label, '分享的内容');
    assert.equal(zh.fields[0]!.placeholder, '笔记或网址');
    assert.deepEqual(zh.fields[1]!.optionNames, { '20': '20 分钟', '45': '45 分钟' });
    assert.deepEqual(zh.fields[1]!.options, ['5', '20', '45'], 'the values stay the type\'s own');
    assert.equal(zh.prompts[0]!.name, '用我的材料做一场分享');
    assert.equal(zh.prompts[0]!.prompt, 'Make a {{duration}}-minute talk from {{material}}.');
    // A region the type has no words for falls back to its language; another language to the type's own words.
    assert.equal(startFormView(tile, 'zh-TW').name, '技术分享');
    const en = startFormView(tile, 'en');
    assert.equal(en.name, 'Tech talk');
    assert.equal(en.fields[0]!.label, 'What the talk is about');
    assert.deepEqual(en.bases, ['slides', 'docs']);
  });

  it("cuts the publisher's words to their limits, drops an input with a bad id, and takes an unknown kind as text", () => {
    const long = 'x'.repeat(500);
    const view = startFormView(
      {
        id: 'loud',
        title: long,
        description: long,
        inputs: [
          { id: 'a', label: long, type: 'text', placeholder: long, help: long },
          { id: 'BAD ID', label: 'Bad', type: 'text' },
          { id: 'b', label: 'Kind', type: 'nope' as 'text' },
        ],
        templates: [{ id: 't', name: long, prompt: 'Do it.' }],
      },
      'en',
    );
    assert.equal(view.name.length, TEMPLATE_LIMITS.title);
    assert.equal(view.about.length, TEMPLATE_LIMITS.summary);
    assert.deepEqual(view.fields.map((f) => [f.id, f.type]), [['a', 'text'], ['b', 'text']]);
    assert.equal(view.fields[0]!.label.length, TEMPLATE_LIMITS.label);
    assert.equal(view.fields[0]!.placeholder!.length, TEMPLATE_LIMITS.placeholder);
    assert.equal(view.fields[0]!.help!.length, TEMPLATE_LIMITS.help);
    assert.equal(view.prompts[0]!.name.length, TEMPLATE_LIMITS.templateName);
  });

  it('starts with the defaults, the first start prompt and base, and a required choice picked', () => {
    const state = initialStartForm(startFormView(tile, 'en'));
    assert.deepEqual(state, {
      prompt: 'talk',
      base: 'slides',
      values: { material: '', duration: '20', audience: 'experts', link: '', notes: '', demo: true },
      files: {},
    });
    assert.equal(initialStartForm(startFormView({ ...tile, base: ['slides'] }, 'en')).base, null, 'one base: nothing to pick');
    // Picking a start prompt that names one of the template's bases switches base to match.
    const withBase = startFormView(
      {
        ...tile,
        templates: [
          { id: 'talk', name: 'Make a talk', prompt: 'Make a talk from {{material}}.' },
          { id: 'doc', name: 'Write it up', prompt: 'Write up {{material}}.', base: 'docs' },
        ],
      },
      'en',
    );
    const s0 = initialStartForm(withBase);
    assert.equal(s0.base, 'slides');
    const s1 = selectStartPrompt(withBase, s0, 'doc');
    assert.equal(s1.prompt, 'doc');
    assert.equal(s1.base, 'docs');
    // Switching back to a prompt with no base keeps the current base.
    assert.equal(selectStartPrompt(withBase, s1, 'talk').base, 'docs');
    // When the first prompt names a base, the form opens on it.
    const opensOnDocs = startFormView({ ...tile, templates: [{ id: 'doc', name: 'Write', prompt: 'x', base: 'docs' }] }, 'en');
    assert.equal(initialStartForm(opensOnDocs).base, 'docs');
  });

  it('keeps back a required field left empty, an address that is not one, too many files, a file too large', () => {
    const view = startFormView(tile, 'en');
    const state = initialStartForm(view);
    assert.deepEqual(startFormProblems(view, state), { material: 'start.needed' });
    // A source takes text or files.
    assert.deepEqual(startFormProblems(view, { ...state, files: { material: [file('notes.md')] } }), {});
    assert.deepEqual(startFormProblems(view, { ...state, values: { ...state.values, material: '  ' } }), { material: 'start.needed' });
    assert.deepEqual(startFormProblems(view, { ...state, values: { ...state.values, material: 'x', link: 'example.com' } }), { link: 'start.notUrl' });
    assert.deepEqual(startFormProblems(view, { ...state, values: { ...state.values, material: 'x', link: 'https://example.com/repo' } }), {});
    const many = Array.from({ length: START_FILE_LIMITS.files + 1 }, (_, i) => file(`${i}.txt`));
    assert.deepEqual(startFormProblems(view, { ...state, values: { ...state.values, material: 'x' }, files: { notes: many } }), { notes: 'start.tooManyFiles' });
    const big = { name: 'big.bin', size: START_FILE_LIMITS.bytes + 1 } as File;
    assert.deepEqual(startFormProblems(view, { ...state, values: { ...state.values, material: 'x' }, files: { notes: [big] } }), { notes: 'start.fileTooLarge' });
    assert.deepEqual(startFormProblems(view, { ...state, values: { ...state.values, material: 'x'.repeat(TEMPLATE_LIMITS.value + 1) } }), { material: 'start.tooLong' });
    // A required box to tick must be ticked.
    const consent = startFormView({ id: 'c', title: 'C', description: '', inputs: [{ id: 'ok', label: 'OK', type: 'boolean', required: true }] }, 'en');
    assert.deepEqual(startFormProblems(consent, initialStartForm(consent)), { ok: 'start.needed' });
  });

  it("sends the choices' own values and the files' paths as the daemon keeps them, in the order of the fields", () => {
    const view = startFormView(tile, 'zh-CN');
    const state = {
      ...initialStartForm(view),
      prompt: 'walk',
      base: 'docs',
      values: { material: '  My notes  ', duration: '45', audience: 'engineers', link: '', notes: '', demo: false },
      files: { material: [file('a.md'), file('../b.md')], notes: [file('a.md')] },
    };
    const start = startRequestOf(view, state);
    assert.equal(start.base, 'docs');
    assert.equal(start.prompt, 'walk');
    assert.deepEqual(start.values, { material: 'My notes\n\nsources/a.md, sources/b.md', duration: '45', audience: 'engineers', notes: 'sources/a (2).md', demo: false });
    assert.deepEqual(start.files!.map((f) => f.name), ['a.md', '../b.md', 'a.md']);
    assert.deepEqual(startFilesOf(view, state).map((f) => f.name), ['a.md', '../b.md', 'a.md']);
    assert.deepEqual(startFileNames(start.files!.map((f) => f.name)), ['a.md', 'b.md', 'a (2).md'], 'the names the daemon gives them');
  });
});

describe('a host makes the artifact from it', () => {
  it("a tile whose type asks for something opens its form; the form's start goes to the host, whose failure the page says", async () => {
    const made: unknown[][] = [];
    let fail: Error | null = null;
    const host = {
      canCreate: () => true,
      create: (...args: unknown[]) => {
        made.push(args);
        return fail ? Promise.reject(fail) : undefined;
      },
      away: () => false,
      pendingWindow: () => null,
      visible: () => true,
    } as unknown as PageHost;
    const api = { list: async () => ({ artifacts: [], types: [tile, { id: 'docs', title: 'Docs', description: '' }] }), events: () => null } as unknown as PageApi;
    const store = createPageStore({ api, host, t: (key, params) => fill(en[key], params), eventDelayMs: 0 });
    await store.getState().reload();
    store.getState().begin('docs');
    assert.deepEqual(made.at(-1), [{ id: 'docs', title: 'Docs' }]);
    store.getState().begin('talk-kit');
    assert.equal(store.getState().starting?.id, 'talk-kit', 'its form opens; nothing is made yet');
    assert.equal(made.length, 1);
    fail = new Error('Topic: fill this in.');
    store.getState().create('talk-kit', { values: { material: 'x' } });
    assert.deepEqual(made.at(-1), [{ id: 'talk-kit', title: 'Tech talk' }, null, { values: { material: 'x' } }]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(store.getState().toast?.message, fill(en['action.failed'], { message: 'Topic: fill this in.' }));
  });

  it("creates with the start (files by name), then writes each file under the name the daemon answered", () => {
    const files = [file('a.md'), file('a.md')];
    assert.deepEqual(startedCreateBody('talk-kit', 'Untitled Tech talk', 'f_1', { base: 'docs', prompt: 'walk', values: { material: 'x' }, files }), {
      type: 'talk-kit',
      title: 'Untitled Tech talk',
      folderId: 'f_1',
      base: 'docs',
      start: { prompt: 'walk', values: { material: 'x' }, files: ['a.md', 'a.md'] },
    });
    assert.deepEqual(startedCreateBody('t', 'T', null, {}), { type: 't', title: 'T', start: { values: {} } });
    assert.deepEqual(startFileUploads(files, ['sources/a.md', 'sources/a (2).md']).map((u) => u.name), ['a.md', 'a (2).md']);
    // An older daemon answers no names: the file's own, cleaned.
    assert.deepEqual(startFileUploads([file('../.x.md')], undefined).map((u) => u.name), ['x.md']);
    assert.equal(startFileRoute('art_1', 'a (2).md'), '/api/open-artifacts.artifacts.source?id=art_1&name=a+%282%29.md');
  });
});

describe("an artifact's template on its card", () => {
  it('Save as template: an artifact of a built-in type in this computer\'s library', () => {
    assert.equal(canSaveAsTemplate({ type: 'slides', openable: true }), true);
    assert.equal(canSaveAsTemplate({ type: 'page', openable: true }), true);
    assert.equal(canSaveAsTemplate({ type: 'talk-kit', openable: true }), false, 'not a built-in type');
    assert.equal(canSaveAsTemplate({ type: 'slides', openable: false }), false, 'its type is not here');
    assert.equal(canSaveAsTemplate({ type: 'slides', openable: true, role: 'owner' }), false, "a site's artifact");
    assert.deepEqual(templateBaseChoices({ type: 'docs' })[0], 'docs');
  });

  it('a template id from the title, and what keeps one back', () => {
    assert.equal(templateIdFrom('Q3 Board Review!'), 'q3-board-review');
    assert.equal(templateIdFrom('季度汇报'), 'my-template');
    assert.equal(templateIdFrom('Slides'), 'my-template', 'not a built-in id');
    assert.equal(templateIdFrom('x'.repeat(80)).length, 40);
    assert.equal(templateIdProblem('q3-review'), null);
    assert.equal(templateIdProblem('Q3'), 'saveTemplate.idInvalid');
    assert.equal(templateIdProblem('-x'), 'saveTemplate.idInvalid');
    assert.equal(templateIdProblem('slides'), 'saveTemplate.idTaken');
    assert.equal(templateIdProblem('new-type'), 'saveTemplate.idTaken');
    assert.equal(templateCheckCommand('q3-review'), 'open-artifacts types check q3-review --for-share');
  });

  it('the list carries the template and the restriction; the card lists the sites by host', () => {
    const view = pageView(
      {
        id: 'art_1',
        type: 'page',
        template: { slug: 'page-kit', uid: 'u', version: '1.0.0', source: 'installed', name: 'Page kit', installed: false },
        restricted: { by: 'template', network: ['https://api.example.com', 'not a url'], capabilities: ['db'] },
      },
      '',
    );
    assert.deepEqual(view.template, { slug: 'page-kit', uid: 'u', name: 'Page kit', installed: false });
    assert.deepEqual(view.restricted, { network: ['https://api.example.com', 'not a url'], capabilities: ['db'] });
    assert.deepEqual(restrictionSites(view.restricted!), ['api.example.com', 'not a url']);
    const plain = pageView({ id: 'art_2', type: 'page', template: null, restricted: null }, '');
    assert.equal('template' in plain, false);
    assert.equal('restricted' in plain, false);
  });

  it('the hosts forward Save as template and lifting the restriction, as POSTs', () => {
    assert.equal(SETTINGS_ROUTES['types.from'], 'POST');
    assert.equal(SETTINGS_ROUTES['artifacts.unrestrict'], 'POST');
  });
});
