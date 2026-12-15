/**
 * A canvas preview of a whole artboard. Keep the rendered DOM and its own
 * CSS together so a dense table costs one copy, instead of hundreds of
 * computed style reads for every cell. The copy only ever becomes an image.
 * When it cannot stand alone, the caller uses the computed page drawing.
 */
import { cssUrls, documentFonts, foreignObjectSvg, imageDataUrl, rasterize } from '@openartifactsai/export-kit';

/** Resolve media queries in the board's viewport. The SVG image may have a different one. */
function styleRules(rules: CSSRuleList, view: Window): string | null {
  const styles: string[] = [];
  for (const rule of rules) {
    // documentFonts carries the loaded faces, subject to the preview font budget.
    if (rule.type === CSSRule.FONT_FACE_RULE) continue;
    if (rule.type === CSSRule.MEDIA_RULE) {
      const media = rule as CSSMediaRule;
      if (!view.matchMedia(media.conditionText).matches) continue;
      const nested = styleRules(media.cssRules, view);
      if (nested === null) return null;
      styles.push(nested);
    } else if (rule.type === CSSRule.STYLE_RULE) {
      const style = rule as CSSStyleRule;
      if (style.cssRules?.length) return null; // Nested selectors and queries need the original document.
      // The artboard's html is the scope root. The document root is now the outer SVG.
      const selector = style.selectorText;
      styles.push(selector.replace(/:root\b/g, ':scope') + style.cssText.slice(selector.length));
    } else return null;
  }
  return styles.join('\n');
}

/** Pictures are shared within a preview. Only inline local resources into the copy. */
function pictures() {
  const files = new Map<string, Promise<string | null>>();
  const read = async (value: string, base: string): Promise<string> => {
    if (value.startsWith('data:image/') || value.startsWith('#')) return value;
    const address = new URL(value, base);
    if (address.origin !== location.origin) throw new Error('External image');
    let file = files.get(address.href);
    if (!file) {
      file = imageDataUrl(address.href);
      files.set(address.href, file);
    }
    const data = await file;
    if (!data) throw new Error('Unreadable image');
    return data;
  };
  const inline = async (css: string, base: string): Promise<string> => {
    for (const { match, url } of cssUrls(css)) {
      if (url.startsWith('#') || url.startsWith('data:')) continue;
      const data = await read(url, base);
      css = css.replace(match, () => `url("${data}")`);
    }
    return css;
  };
  return { read, inline };
}

/** null asks for the full page renderer, including for browsers without scoped CSS or readable foreignObject. */
export async function previewImage(doc: Document, width: number, height: number, scale: number, fontBytes: number): Promise<Blob | null> {
  const view = doc.defaultView;
  if (!view || typeof CSSScopeRule === 'undefined' || doc.querySelector('canvas, video, iframe, object, embed, input, textarea, select')) return null;
  try {
    const images = pictures();
    const css: string[] = [];
    for (const sheet of [...doc.styleSheets, ...doc.adoptedStyleSheets]) {
      if (sheet.disabled || (sheet.media.mediaText && !view.matchMedia(sheet.media.mediaText).matches)) continue;
      const styles = styleRules(sheet.cssRules, view);
      if (styles === null) return null;
      css.push(await images.inline(styles, sheet.href ?? doc.baseURI));
    }
    // Import into an inert document. The editor must never mount artboard markup or run its scripts.
    const copy = document.implementation.createHTMLDocument('').importNode(doc.documentElement, true);
    const originals = doc.querySelectorAll('img');
    const work: Promise<void>[] = [];
    copy.querySelectorAll('img').forEach((image, i) => {
      const original = originals[i]!;
      image.removeAttribute('loading');
      image.removeAttribute('srcset');
      const src = original.currentSrc || original.src;
      if (src) work.push(images.read(src, doc.baseURI).then(data => { image.src = data; }));
    });
    for (const element of copy.querySelectorAll('head, script, style, link, meta, base, template, noscript, source')) element.remove();
    for (const image of copy.querySelectorAll('svg image')) {
      const src = image.getAttribute('href') ?? image.getAttribute('xlink:href');
      image.removeAttribute('xlink:href');
      if (src) work.push(images.read(src, doc.baseURI).then(data => image.setAttribute('href', data)));
    }
    for (const element of copy.querySelectorAll('[style*="url(" i]')) {
      work.push(images.inline(element.getAttribute('style')!, doc.baseURI).then(css => element.setAttribute('style', css)));
    }
    await Promise.all(work);
    const fonts = await documentFonts(doc, fontBytes);
    const rem = view.getComputedStyle(doc.documentElement).fontSize;
    const markup = new XMLSerializer().serializeToString(copy);
    const svg = foreignObjectSvg(markup, `${fonts.css}\n:root{font-size:${rem}}\n@scope (html){${css.join('\n')}}`, {
      width, height, zoom: view.devicePixelRatio,
    });
    return await rasterize(svg, width, height, { scale, type: 'image/jpeg', background: '#ffffff' });
  } catch {
    // Cross-origin stylesheets may be unreadable, or the browser can refuse to paint the copy.
    return null;
  }
}
