# The layouts

Every slide is 1920 × 1080 with 128 px margins; content slides keep 160 px at the bottom for the footer. The classes
are in `project/deck.css`; use them as the starter's slides do, and add a class there (not an inline style) when a
slide needs something new. Budgets are in characters of English text; a Chinese character counts as two.

## Type scale

| Use | Face | Size |
| --- | --- | --- |
| Cover, section and questions title (`h1`) | Space Grotesk 700 | 112 px |
| Slide headline (`h2`) | Space Grotesk 700 | 72 px |
| Card titles, agenda parts, takeaways (`h3`) | Space Grotesk 700 | 44 px |
| Lead line (`.lead`) | Inter | 44 px |
| Body, notes beside code, captions | Inter | 36 px |
| Code (`.code`) | JetBrains Mono | 28 px |
| Kicker, footer, edge labels | Inter | 24 px |

Nothing goes below 24 px. If a slot only fits at a smaller size, there is too much in it.

## Slots and budgets

| Layout | Slot | Budget |
| --- | --- | --- |
| Cover | `.kicker` | Event · date, 40 |
| | `h1` | 45, two lines at most |
| | `.lead` | 70, one line |
| | `.byline` | Name 30, role 45 |
| Agenda | `.item` | Three to five rows; part name 40, minutes "5 min" |
| Section | `.kicker` | "Part N" |
| | `h1` | 26 on one line, two lines at most |
| | `.lead` | 80 |
| Three points | `h2` | 40, one line: the claim |
| | `.card` | Exactly three; `h3` 18 (one line), `.body` 60 (three lines). The title and body block is pinned at 232 px so the three titles line up |
| Code | `h2` | 40, one line |
| | `pre.code` | 12 lines at most, 54 characters a line at most |
| | `.note` | One per marker, three (four if short); 65 each |
| Diagram | `h2` | 40, one line |
| | `.node` | Six at most; 14 a box, one line (two if the box is taller) |
| | `.edge` | 20, one line |
| | `.caption` | 90, one line |
| Takeaways | `.take` | Exactly three; 60 each, one line |
| Questions | `h1` | "Questions?" or the question you want asked |
| | `.links` | Up to three rows, label 10, value 40 |
| Every content slide | `.foot` | The talk's title, 60 |

## Code

- Real code from the material, cut to the lines that make the point. Mark the lines the notes talk about with
  `<span class="m">// 1</span>` (or `# 1` in Python and shell), at the end of the line, and give each marker a
  `.note` in the same order.
- Colour by hand, sparingly: `<span class="k">` keywords, `<span class="s">` strings, `<span class="c">` comments,
  `<span class="m">` the markers. Plain text for everything else.
- Escape `<`, `>` and `&` as `&lt;`, `&gt;` and `&amp;`. Indent with two spaces; no tabs.
- Code you shortened says so in the notes, or with a `…` line where lines were removed.
- More than twelve lines: split it into two code slides, or show the shape as a diagram and the key lines as code.
- For `newcomers`, eight lines at most; for `managers`, no code slide.

## Diagrams

The diagram is a pinned host, `<div class="diagram">` (1664 × 520), holding boxes (`<p class="node">`, 320 × 140,
placed with `left`/`top`), connectors (`<x-connector x1 y1 x2 y2>`, coordinates inside the host) and edge labels
(`<p class="edge">`, placed the same way). Write boxes first, then connectors, then labels. Keep the comment that
lists each box's `x,y,w,h`: it is how the next edit finds them. The slides type's `reference/diagrams.md` has the
connector's attributes and how to check it.

- Grid: three columns at `left` 0, 672, 1344, or four at 0, 448, 896, 1344 (128 px gaps); rows at `top` 40 and 340.
  Taller or wider boxes are fine when every box in a row or column matches.
- A connector runs from the middle of one box's edge to the middle of the other's: for boxes at (0, 40) and
  (672, 40), `x1="320" y1="110" x2="672" y2="110"`. `head="both"` for a two-way exchange.
- An edge label sits above a horizontal connector (its `top` 48 px above the line, the gap's width) or beside a
  vertical one (20 px to its right), at least 8 px clear of the line and the boxes.
- `.node.hot` is the one box the slide is about; at most one per diagram.
- One flow or one structure per diagram. More than six boxes is two diagrams, or a simpler one.

## Fitting

Check a slot by its widest line. At these sizes a line holds about:

| Slot | Width | Characters a line |
| --- | --- | --- |
| `h1` | 1664 px | 27 |
| `h2` | 1664 px | 42 |
| `h3` in a card | 432 px | 18 |
| `.body` in a card | 432 px | 20 |
| `.lead` | 1664 px | 70 |
| Code | 976 px | 58 |
| `.note` beside code | 456 px | 24 |
| `.take` | 1544 px | 64 |

Over budget: cut words; then split the slide. Do not change the sizes in `deck.css` for one slide.
