# The page: a reader with three views

A translation made as a page starts from the template's reader: `index.html` and `glossary.json` in the artifact's
folder. The page type's own instructions cover everything about pages (how to write files, how to look at the
result, comments); this file covers only how the reader is put together, so you can fill it.

## The segments

The text is `<article id="text">`, a list of segments. A segment is one paragraph, heading, list, quotation, code
block or picture of the original, with its translation:

```html
<div class="seg" id="s7">
  <p class="o" id="s7-o" lang="en">The original paragraph.</p>
  <p class="t" id="s7-t">译文段落。</p>
</div>
```

- `class="o"` is the original, `class="t"` the translation, in that order, the same element on both sides (`h1`,
  `h2`, `p`, `ul`, `ol`, `blockquote`, `pre`, `figure`).
- Ids: the segment `s<n>`, its original `s<n>-o`, its translation `s<n>-t`, numbered in reading order from `s1` (the
  title). When you add a segment between two others later, give it a new number after the highest one; never renumber,
  because comments are anchored on these ids.
- `lang`: `<html lang>` is the translation's language; every `.o` carries the original's (`lang="en"`). A
  translation into a language written right to left also gets `dir="rtl"` on its `.t` elements.
- Code (`pre`) is not translated: give the segment one `pre class="o"` and one `pre class="t"` with the same code,
  comments translated in the second. A picture: the same `img` on both sides, its `alt` and caption translated.
- Keep the original's own emphasis and links inside each side (`<b>`, `<i>`, `<a href>`, `<code>`).

## The title and the credit

- Segment `s1` is the title: `h1` on both sides. Put the translated title in `<title>` too, and rewrite
  `<meta name="description">` to say what the article is about and that this is its translation.
- `<p class="credit" id="credit">` under the title, in the translation's language: the original's title (linked to
  its address), its author, its date, the language it was translated from, and the level when it was refined.
- `<p class="pair" id="pair">` in the bar: the two languages (`English → 简体中文`).

## The views

- The bar's three links (`#translation`, `#original`, `#side-by-side`) switch the view; the address keeps it, so a
  link can open a view. Label them in the translation's language (译文 / 原文 / 对照; Translation / Original / Side
  by side).
- `data-default-view` on `<body>` is the view a plain link opens: `side-by-side` when the person asked for a bilingual
  translation, else `translation`.
- On a narrow screen the side-by-side view stacks the original above its translation.
- The reader keeps the view across reloads by itself; leave its script as it is, apart from the labels.

## The glossary

`glossary.json`, beside `index.html`:

```json
{
  "from": "en",
  "to": "zh-CN",
  "terms": [
    { "source": "context window", "target": "上下文窗口", "note": "模型一次能读进来的文字量" }
  ]
}
```

- `from` and `to` are the two languages' tags; `terms` in the order the terms first appear; `note` may be empty.
- The page lists the terms under the text, headed by `#glossary-title` (rename it in the translation's language), and
  hides the section when there are none.
- Keep it in step with the text: a term the person corrects changes here and in every segment that uses it.

## Size

The whole translation is in `index.html`. A source over about 40,000 words is better as a doc; say so before you
start.

## A web page whose look is kept

That is not this reader: capture the page as the page type says and translate it in place. Keep `glossary.json`
beside it, and remove the reader's sample segments (or its `index.html`, replaced by the translated copy).
