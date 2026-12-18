# From an existing web page

Read this before you make a page from one that already exists: the person gives a URL (or a saved page) and asks you
to translate it, rebuild it, keep a copy of it, or change one part of it.

## Lift it, never redraw it

The original's markup, stylesheets, pictures, SVGs, fonts, video and scripts are the page. Do the one change the
person asked for (the words, for a translation) and bring everything else over as it is. A redraw is a defect, not a
style choice:

- a photo or screenshot replaced by a drawing in CSS or SVG, or by a placeholder;
- an icon, logo, chart or diagram retyped by hand instead of copied from the original's SVG or file;
- a new palette, font, type scale or layout in place of the original's stylesheets;
- a widget simulated from its screenshot, with other numbers, other steps or other timing;
- an animation re-timed or left out.

`design.md` does not apply here: the original's design is the design. Use it only for what you add yourself (the
source line, a fix for translated text that no longer fits).

## 1. Capture the page as it renders

Many pages are built by their own scripts (a framework, lazy pictures, a canvas), so the HTML the server sends is not
what people see. Use a real browser when you have one (your app's browser, a browser skill, Chrome DevTools):

1. Open the URL at a desktop width, decline any cookie banner, and wait until the network is quiet.
2. Scroll to the bottom in steps, then back to the top: lazy pictures and on-scroll widgets load only when seen.
3. Run the collector below in the page and save what it returns. Save `document.documentElement.outerHTML` as
   `source.html`. Keep both in your scratch folder, not in `<root>`: they are your material, not the page.
4. Take screenshots of the original, section by section, at one width: you compare against them at the end.

With no browser, fetch the HTML and each file it names, and tell the person that what the page's scripts draw may be
missing.

```js
(() => {
  const here = location.href.split('#')[0];
  const abs = (value, base = document.baseURI) => {
    if (!value || /^(data|blob|javascript|about):/i.test(value) || value.startsWith('#')) return null;
    try {
      const url = new URL(value, base).href;
      return url.split('#')[0] === here ? null : url;
    } catch {
      return null;
    }
  };
  const inPage = new Set();
  const cssOnly = new Set();
  const add = (set, value, base) => {
    const url = abs(value, base);
    if (url) set.add(url);
  };
  const largest = (srcset) => {
    let best = null;
    let size = -1;
    for (const part of srcset.split(',')) {
      const [url, descriptor = '1x'] = part.trim().split(/\s+/);
      const n = parseFloat(descriptor) || 1;
      if (url && n > size) [best, size] = [url, n];
    }
    return best;
  };
  const query = 'img, picture source, video, audio, track, svg image, svg use, script[src], object, embed, iframe[src], '
    + 'link[rel~="stylesheet"], link[rel~="icon"], link[rel~="apple-touch-icon"]';
  for (const el of document.querySelectorAll(query)) {
    for (const name of ['src', 'href', 'xlink:href', 'poster', 'data', 'data-src']) add(inPage, el.getAttribute(name));
    for (const name of ['srcset', 'data-srcset']) add(inPage, largest(el.getAttribute(name) || ''));
    if (el.currentSrc) add(inPage, el.currentSrc);
  }
  const urls = (text) => [...text.matchAll(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g)].map((m) => m[2]);
  for (const el of document.querySelectorAll('[style]')) for (const url of urls(el.getAttribute('style'))) add(inPage, url);
  // A rule counts as shown when its selector, without states and pseudo-elements, matches an element of the page.
  const shown = (selector) => {
    try {
      const bare = selector.split(',').map((part) => part.replace(/::?[a-z-]+(\([^)]*\))?/gi, '').trim() || '*');
      return document.querySelector(bare.join(',')) !== null;
    } catch {
      return true;
    }
  };
  const families = new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/["']/g, '')));
  const sheets = [];
  const walk = (rules, base) => {
    for (const rule of rules) {
      if (rule instanceof CSSImportRule) {
        add(inPage, rule.href, base);
        if (rule.styleSheet) read(rule.styleSheet);
      } else if (rule instanceof CSSFontFaceRule) {
        const family = rule.style.getPropertyValue('font-family').replace(/["']/g, '').trim();
        add(families.has(family) ? inPage : cssOnly, urls(rule.style.getPropertyValue('src'))[0], base);
      } else if (rule.selectorText !== undefined) {
        const set = shown(rule.selectorText) ? inPage : cssOnly;
        for (const url of urls(rule.style.cssText)) add(set, url, base);
        if (rule.cssRules) walk(rule.cssRules, base);
      } else if (rule.cssRules) {
        walk(rule.cssRules, base);
      }
    }
  };
  const read = (sheet) => {
    try {
      walk(sheet.cssRules, sheet.href || document.baseURI);
      sheets.push({ href: sheet.href, rules: sheet.cssRules.length });
    } catch {
      sheets.push({ href: sheet.href, unreadable: true });
    }
  };
  for (const sheet of document.styleSheets) read(sheet);
  const fetched = new Set();
  for (const entry of performance.getEntriesByType('resource')) add(fetched, entry.name);
  const sorted = (set, ...not) => [...set].filter((url) => !not.some((other) => other.has(url))).sort();
  return JSON.stringify({
    url: here,
    title: document.title,
    lang: document.documentElement.lang,
    svgs: document.querySelectorAll('svg').length,
    canvases: document.querySelectorAll('canvas').length,
    sheets,
    inPage: sorted(inPage),
    cssOnly: sorted(cssOnly, inPage),
    fetched: sorted(fetched, inPage, cssOnly),
  }, null, 1);
})();
```

- `inPage`: every file the page shows or runs: what its elements name (the largest picture of each `srcset`, a
  video's poster, a `<use>` sprite), the stylesheets and scripts it loads, what its matching CSS rules name, and the
  fonts of the families it uses. Bring all of it; section 3 decides which of its scripts the copy runs.
- `cssOnly`: files named only by rules that match nothing on this page, mostly rules of the site's other pages.
  Bring one only when this page can show it (a hover, the dark scheme, a narrow width).
- `fetched`: other requests the browser still lists (data the scripts load, the site's API and tracking calls). Some
  sites clear that list, so it may be short.
- A stylesheet marked `unreadable` comes from another origin: download it and look for `url(…)` in it yourself,
  resolved against the stylesheet's own address.

## 2. Bring the files into the folder

- Download every picture, icon, SVG file, font, stylesheet, video, audio and data file the page shows into
  `<root>/assets/`, under its original file name (with a short folder for its host when two names clash). Download
  into a new, empty folder, and check that each file is what its name says: an HTML error page saved as `.png` is a
  broken picture.
- A `srcset` keeps one or two of its candidates, the largest among them, and `src` points at one of them.
- Each stylesheet becomes a file (`assets/css/…`) with its own `url(…)` pointing at the local copies, relative to the
  stylesheet's new place. Keep `@keyframes`, transitions, `@font-face`, media queries and custom properties as they
  are: the animations come over with them.
- Inline `<svg>` stays inline, copied character for character from `source.html`, with its `<defs>`, gradients and
  `<use>` sprites. A sprite file a `<use>` names keeps its `#fragment` after the local path.
- Point every reference in the page (`src`, `srcset`, `href`, `poster`, `url(…)` in a `style` attribute) at its local
  copy. When you finish, nothing the page shows loads from the original site: search the folder for its host name.
  What may stay is the link in the source line and a `url(…)` in a stylesheet rule this page never uses.
- Fonts the page served come over with their `@font-face`. When the new language needs glyphs the font lacks
  (Chinese, Japanese, Korean, Arabic, …), add fallbacks after the original family in each stack
  (`"Original Sans", "PingFang SC", "Noto Sans CJK SC", sans-serif`); never replace the original family.
- A file over 16 MB (a long video) works here, but a Cloudflare site refuses it: keep it, and say so when you hand the
  page over.
- Leave out the framework's data blobs (`__NEXT_DATA__`, `self.__next_f.push(…)`, hydration JSON), tracking pixels
  and hidden templates. Move a `<style>` block of more than a few KB into a file beside the page, so that whoever
  changes the page next can read `index.html`.

## 3. Bring the scripts

What moves on the page comes from a few places. Carry each over as itself:

- **CSS animations and transitions** come with the stylesheets. Keep the classes and attributes that start them.
- **A script that runs on its own** (a plain script, or a bundle that needs nothing from the site's server): copy
  the file beside the page and load it the same way.
- **A framework app** (Next.js, Nuxt, React hydration chunks, scripts that call the site's API or check its domain)
  rarely starts from a folder. Do not try to make the whole app run. Keep the rendered markup from `source.html` as
  the static page, then wire each interactive part with a small script of your own that drives that same markup and
  its classes. Take its behaviour from the original's scripts, not from screenshots: download them, search them for
  the widget's labels, class names and `aria-label`s, and copy its constants and code (ranges, steps, durations,
  easing, data arrays, formulas, canvas drawing). It then looks the same because its markup and CSS are the
  original's, and behaves the same because its numbers are.
- **On-scroll and on-load animations**: scrolling played them, so `source.html` holds their end state. For each one,
  find the class, attribute or style that starts it (compare with the HTML the server sent, or with a fresh load
  before scrolling), put the part back in its starting state, and have your script start it when the part comes into
  view, as the original does.
- **Leave out** what only the site needs: analytics and tracking, ads, cookie banners, sign-in, chat widgets, A/B
  tests, service workers, the site's own search.

A canvas or WebGL scene keeps its drawing code. Put a picture in its place only when that code cannot run, and say
so.

## 4. Change only what was asked

For a translation:

- Translate the words in place: headings, paragraphs, lists, table cells, captions, buttons and labels, `alt`,
  `title`, `aria-label` and `placeholder`, SVG `<text>`, strings the scripts write into the page or draw on a
  canvas, the `<title>` and the description. Set `<html lang>` to the new language.
- Keep the elements, their classes and their order. Leave code, commands, product names and numbers as they are,
  unless the person's style says otherwise.
- Words inside pictures stay as they are. Say which pictures carry untranslated text; put a translated caption
  beside one only when the person asks.
- Translated text runs longer or shorter: fix only where it breaks (a clipped button, an overflowing label), with the
  smallest rule.

For a rebuild or a copy, the same without the translation. For any other change, change that and nothing else.

Keep the original's content, from its title to its end. The site's own navigation, footer, newsletter forms and
share buttons stay out unless the person asks for the whole page.

## 5. Name the source

Put one line at the top or bottom of the page: what it is (a translation, a copy), the original's title as a link to
its URL, and its author and date when the original shows them. The words, pictures, fonts and code still belong to
their owners: the copy stays marked as one, and never passes for the original site (no claim to be it, no sign-in,
no form of the site's own).

## 6. Compare it with the original

Open the copy (its `view_url`) in your browser at the width of your screenshots and scroll through it section by
section against them. `snapshot` shows the first screen and names every picture, font or script of the copy that
did not load; with `clicks` it also shows what a tab, a step or a carousel's next slide shows. Use it for those:

- every picture of the original is here and loads, none redrawn and none missing;
- every SVG, chart and diagram is the original's own;
- every interactive part and animation is here and does what the original's does;
- nothing loads from the original site.

Then tell the person in a line or two what came over and what did not (words inside pictures, a part that needed
the site's server, a file too big for a Cloudflare site).
