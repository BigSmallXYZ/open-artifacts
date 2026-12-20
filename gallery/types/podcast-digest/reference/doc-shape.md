# The doc's shape

There is no starter: you make the doc with the docs type's create call, as its instructions say, skeleton first.

## The skeleton

```json
{
  "name": "How one on-call team cut its pages from 30 a week to 8",
  "doc": {
    "markdown": "# How one on-call team cut its pages from 30 a week to 8\n\n*The On-Call Hour*, episode 42, “Fewer pages, better sleep” · <?oa block date?> · Host Dana Brooks, guest Priya Raman · [Episode page](https://example.com/episodes/42)\n\n<?oa block opening?>\n\n<?oa block s1?>\n\n<?oa block s2?>\n\n<?oa block s3?>\n\n<?oa block rest?>",
    "blocks": {
      "date": { "type": "date", "value": "2026-12-15" },
      "opening": { "type": "pending", "intent": "Opening: what is worth keeping and why it matters" },
      "s1": { "type": "pending", "intent": "Highlight 1: a page must be urgent, actionable and noticed by customers" },
      "s2": { "type": "pending", "intent": "Highlight 2: the person woken up decides whether an alert stays" },
      "s3": { "type": "pending", "intent": "Highlight 3: alerts on what customers feel, not on causes" },
      "rest": { "type": "pending", "intent": "Also in the episode, then the source line" }
    }
  }
}
```

A pending block stands alone on its line, so a section's heading arrives with its text: replace each pending block
with `## <the conclusion>` and its paragraphs, one per update.

## The parts, in order

1. **Title** (`#`): the digest's own headline, stating its core point ("How one on-call team cut its pages from 30 a
   week to 8"), not "Podcast summary" or the episode's title. It is also the doc's `name`.
2. **Meta line**, one paragraph under the title: the show in italics, the episode's number and title in quotation
   marks, the date as a `date` chip, the host and guests, and a link to the episode (or the page you read) when you
   have one. Items separated by ` · `.
3. **The opening**: two or three paragraphs, no heading.
4. **One `##` section per highlight**, its heading stating the conclusion.
5. **Also in the episode** (`##`), three or four sentences, only when there is something worth it.
6. **A rule (`---`), then the source line** in italics: "*Source: The On-Call Hour, episode 42, host Dana Brooks,
   guest Priya Raman. Quotations are word for word; everything else is summarised, not quoted.*"
7. **Footnotes** for quotation times: the docs type numbers them and puts them after the rest of the tab.

No table of contents, toggles or tables in the digest itself: it is read top to bottom. A picture only when the
person gives you one they may use (the show's cover art from its own page, with credit, is fine when they ask).

## Deep: the People and terms tab

For `length` `deep`, add a second tab in the same doc (the docs type's `reference/tabs.md`, In the birth), named
"People and terms", and name the first tab "Digest". It holds two tables:

| Name | Who they are | Why they matter here |
| --- | --- | --- |
| Priya Raman | Runs site reliability at a freight-booking software company | The guest; her team made the changes |

| Term | In plain words |
| --- | --- |
| Error budget | The small share of failures a service is allowed over a period, set by its target |

Only people, companies and terms the digest mentions, each checked as `reference/speakers-and-sources.md` says. The
digest's first mention can link to the tab with a `mention` chip when a reader will want it.

`brief` and `standard` digests are one tab.

## Writing in Chinese

- Count characters: about two for each English word in this template's counts (standard: 1,200–3,000 characters).
- Chinese punctuation in Chinese text (，。：；“”), a space between Chinese and Latin letters or digits, and the
  names of people, companies and products in the form Chinese readers use, which is often the original spelling.
  Do not coin a Chinese name for a person or product that has none.
- The meta line and source line in Chinese too: "*来源：《The On-Call Hour》第 42 期，主持人 Dana Brooks，嘉宾
  Priya Raman。引文为原话（本文作者译），其余为转述。*"
- Quotations translated from another language say so in the footnote ("本文作者译").
