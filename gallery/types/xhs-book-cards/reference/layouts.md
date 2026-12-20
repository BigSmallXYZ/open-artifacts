# Layouts and word budgets

Every card is 1080 × 1440 px with 88 px of padding at the sides, so text runs 904 px wide. The budgets below are in
Chinese characters (字), each about as wide as its font size; punctuation counts as a character. For Latin script,
count about 1.8 letters or spaces for each character of the budget (13 字 ≈ 24 letters). A budget is a ceiling: the
cards read best well under it.

## The type scale

| Role | Size | Font | Where |
| --- | --- | --- | --- |
| Cover headline | 116 px, 900 | heading | cover |
| Card title | 76 px, 900 | heading | comparison, checklist, diagram |
| Ending title | 88 px, 900 | heading | ending |
| Statement | 68 px, 900 | heading | core idea |
| Quotation | 60 px, 700 | heading | quotation |
| Body | 38 px | body | explanations, points, the reader's take |
| Caption | 28 px | body | header, footer, small labels |

Do not set text below 28 px: a phone shows the card at about a third of its size.

## Shared parts

| Slot | Budget | Notes |
| --- | --- | --- |
| Header, left | 24 字 | `《书名》· 作者`. Shorten a long subtitle away; keep the author. |
| Header, right | `NN / NN` | The page number, in the accent colour. |
| Footer, left | 16 字 | The person's handle, or `@你的账号` until they give one. |
| Footer, right | 12 字 | Optional: a hint to the next card ("下一页：一组对比 →"). Leave empty more often than not. |

## Cover — `Main.dc.html`

| Slot | Budget | Notes |
| --- | --- | --- |
| Series label (pill) | 6 字 | "读书笔记", "拆书", "Book notes". |
| Book title | 18 字 | In 《》 for a Chinese title; any other as the book prints it. |
| Headline | 2 lines × 7 字 | Break the line with `<br>` where the meaning breaks. One highlight. |
| Subtitle | 22 字 | One line: what the reader gets. |
| Big number | 1–3 characters | The book's own number (13 virtues, 4 steps) or the card count. |
| Number label | 12 字 | What the number counts. |
| Author line | 19 字 | Author, and the year or publisher when known. |
| Picture slot | — | 300 × 400. The person's own photo of the book, or replace it with a small drawing of shapes and type. |

## Core idea — `02-idea.dc.html`

| Slot | Budget | Notes |
| --- | --- | --- |
| Label (outlined pill) | 6 字 | "核心观点", "最难的一条", "Key idea". |
| Statement | 3 lines × 13 字 (36) | The idea in one sentence of your own. Two lines read best. One highlight. |
| Explanation | 5 lines × 23 字 (90) | Why the book says it and the example it gives: two or three short sentences. |
| Remember box | 17 字 | The idea shrunk to a phrase a reader could repeat. |

## Comparison — `03-compare.dc.html`

| Slot | Budget | Notes |
| --- | --- | --- |
| Title | 11 字 (one line), 20 at most | "A vs B" or a question. One highlight. |
| Column heads | 6 字 each | Left: the common view ("以前以为"); right, on the dark column: the book's ("书里说"). |
| Points | 3 per column, 9 字 each (18 at most, on two lines) | Point n on the left answers point n on the right. |
| Takeaway | 2 lines × 20 字 (36) | What the comparison shows. |

## Quotation — `04-quote.dc.html`

| Slot | Budget | Notes |
| --- | --- | --- |
| Quotation | 4 lines × 15 字 (60) | The book's exact words (`writing.md`, Quotations). No highlight unless the person asks. |
| Source | 28 字, one line | `—— 作者《书名》第几章`, plus "本文作者译" for your own translation. |
| Reader's take label | 6 字 | "我的理解", "Why it matters". |
| Reader's take | 3 lines × 23 字 (70) | In your words: what it means and why it lands. |

## Checklist — `05-checklist.dc.html`

| Slot | Budget | Notes |
| --- | --- | --- |
| Title | 11 字 | |
| Subtitle | 26 字, one line | Where the list comes from; "节选" when it is part of a longer list. |
| Items | 5 or 6 rows | Six is the most that fits. A longer list becomes two cards ("1/2", "2/2" in the title). |
| Term | 4 字 | Bold, in a 176 px column. |
| Line | 17 字, one line | A concrete gloss, not the book's sentence copied. |

## Diagram — `06-diagram.dc.html`

Four steps in a loop on a 2 × 2 grid: cards placed in one host `<div>`, an arrow `<svg>` on each side (the design
type's `reference/diagrams.md`). Keep the positions: only the text changes.

| Slot | Budget | Notes |
| --- | --- | --- |
| Title | 11 字 | |
| Subtitle | 26 字 | |
| Step number | 2 characters | `01`…`04`. |
| Step name | 6 字 | A verb first reads best. |
| Step line | 9 字, one line | |
| Caption | 2 lines × 25 字 (40) | Why the loop works, or what order matters. |

A process that is not a loop: remove the fourth arrow (from step 4 back to step 1) and rename its `aria-label`s to
match the cards. Three steps or five do not fit this layout: use the checklist instead. Every arrow's `aria-label`
names its two cards in the card's own words.

## Ending — `07-ending.dc.html`

| Slot | Budget | Notes |
| --- | --- | --- |
| Title | 10 字 | "读完记住这三点". |
| Takeaways | 3 × 17 字 | One line each, one highlight in the set. |
| Question label | 4 字 | "聊聊", "Your turn". |
| Question | 2 lines × 19 字 (36) | One question a reader answers in a sentence. |
| Sign-off | 25 字 | A reason to save or share. |

## Fitting

Count the characters of a slot against its budget, then look at the rendered card. Faults to fix:

- text past its box, under the footer, or overlapping another block;
- a last line of one or two characters (an orphan): cut or swap words until it goes;
- a highlight split across two lines;
- a quotation or statement so short it leaves the card mostly empty: a card with little to say is usually a card to
  merge with its neighbour.

Fix by cutting words. Change a size only when nothing else works, and never below the scale above.
