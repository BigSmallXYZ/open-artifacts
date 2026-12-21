/**
 * Making and sharing templates on the home page, the parts that run without a DOM: "Make a template"'s prompt in each
 * language, which types Export offers and what it asks the daemon, and the zip it downloads.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AUTHORING_GUIDE_URL, LIBRARY_ROUTES } from '@openartifactsai/protocol';
import { makeTemplatePrompt } from '../src/gallery/make-template.ts';
import { en, fill, ptBR, zh, type Key, type Translate } from '../src/i18n.ts';
import { SETTINGS_ROUTES } from '../src/library/settings-routes.ts';
import { canExport, packBody, zipBytes } from '../src/settings/type-export.ts';

const translate =
  (words: Record<Key, string>): Translate =>
  (key, params) =>
    fill(words[key], params);

describe('Make a template', () => {
  for (const [lang, words] of [['en', en], ['zh', zh], ['pt-BR', ptBR]] as const) {
    it(`asks the agent for the whole template, in ${lang}`, () => {
      const prompt = makeTemplatePrompt(translate(words as Record<Key, string>), '  A weekly report deck from my notes.  \n');
      assert.ok(prompt.includes('A weekly report deck from my notes.'), prompt);
      assert.ok(!prompt.includes('notes.  '), 'the sentence is trimmed');
      assert.ok(prompt.includes('/open-artifacts new-template'));
      assert.ok(prompt.includes('reference/new-template.md'));
      assert.ok(prompt.includes(AUTHORING_GUIDE_URL['new-template']));
      assert.ok(prompt.includes('open-artifacts types check <id> --for-share'));
      // Nothing left for the person to fill in.
      assert.doesNotMatch(prompt, /\{\w+\}/);
      assert.ok(prompt.includes('\n\n'), 'the sentence stands on its own line');
    });
  }

  it('links the guide in the page’s language', () => {
    assert.equal(en['makeTemplate.guideUrl'], 'https://open-artifacts.ai/docs/templates/');
    assert.equal(zh['makeTemplate.guideUrl'], 'https://open-artifacts.ai/zh/docs/templates/');
  });
});

describe('Export', () => {
  it('is offered for the person’s own types only', () => {
    assert.equal(canExport({ scope: 'user', source: 'local' }), true);
    assert.equal(canExport({ scope: 'project', source: 'local' }), true);
    assert.equal(canExport({ scope: 'user' }), true);
    assert.equal(canExport({ scope: 'installed', source: 'installed' }), false);
    assert.equal(canExport({ scope: 'builtin', source: 'builtin' }), false);
  });

  it('asks types.pack for JSON, naming a project’s folder for its type', () => {
    assert.equal(SETTINGS_ROUTES['types.pack'], 'POST');
    assert.equal(LIBRARY_ROUTES.typesPack, 'types.pack');
    assert.deepEqual(packBody({ id: 'weekly', title: 'Weekly', scope: 'user' }), { id: 'weekly', as: 'json', scope: 'user' });
    assert.deepEqual(packBody({ id: 'weekly', title: 'Weekly', scope: 'project', project: '/work/site' }), {
      id: 'weekly',
      as: 'json',
      scope: 'project',
      project: '/work/site',
    });
  });

  it('downloads the zip’s bytes as they were sent', () => {
    const bytes = Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 0, 255, 128, 7]);
    assert.deepEqual([...zipBytes(Buffer.from(bytes).toString('base64'))], [...bytes]);
  });
});
