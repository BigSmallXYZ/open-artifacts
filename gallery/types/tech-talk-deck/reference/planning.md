# Planning the talk

Decide these before you write a slide, and show them in the outline.

## The message

Write the one sentence the audience should be able to repeat afterwards, in 15 words or fewer. "A timeout means
unknown, so let the server remember answers by key" is a message; "Idempotency" is a topic.

Then the parts: two to four steps that carry the message, in an order the audience can follow. Patterns that work for
technical talks:

| Pattern | When |
| --- | --- |
| Problem → idea → how it works → what it cost | A fix, a pattern, a migration |
| What → why → how | Teaching a tool or a concept |
| Before → change → after | An experience report, a rewrite |
| Claim → evidence → what to do | An opinion, a trade-off, a recommendation |

The opening (cover, agenda) promises the message; the close (takeaways) says it again as two or three sentences
the audience can act on.

## Slides for the time slot

`duration` is minutes on stage, questions included. Plan about one and a half minutes for a content slide (three
points, a takeaway), two to three for a code or diagram slide, ten seconds for a section slide, and keep the last
part of the slot for questions.

| Minutes | Slides | Shape |
| --- | --- | --- |
| 5 | 5–7 | Cover, three to five content slides on one idea, takeaways with your contact. No agenda, no sections, no questions slide; at most one code or diagram slide. |
| 10 | 8–11 | Cover, agenda optional, one or two parts with a section slide each, five to seven content slides, takeaways, questions (1–2 min). |
| 20 | 13–17 | Cover, agenda, two or three parts, nine to twelve content slides, takeaways, questions (3–4 min). |
| 30 | 18–24 | Cover, agenda, three parts, thirteen to eighteen content slides, takeaways, questions (5 min). |
| 45 | 24–32 | Cover, agenda, three or four parts, eighteen to twenty-six content slides, a one-slide recap where a long part ends, takeaways, questions (8–10 min). |

The agenda lists the parts with their minutes, questions last; the minutes add up to the slot. The time cues in the
notes add up to the same total, within a minute.

A talk that does not fit is cut by parts and slides, not by cramming: drop the part the message survives without,
and say in your reply what you left out.

## The audience

| `audience` | Background | Code | Words | Prefer |
| --- | --- | --- | --- | --- |
| `experts` | Skip what they know; one slide of context at most | Yes: the interesting lines, edge cases | The field's own terms, undefined | Trade-offs, failure modes, numbers, what did not work |
| `engineers` | One or two slides of context | Yes: short excerpts with markers | Terms defined once when not common | How it works, one level down; a diagram before the code |
| `newcomers` | Start from the problem they would meet | One code slide at most, eight lines or fewer | Every term defined on first use, an analogy where it helps | Diagrams, step-by-step, one example carried through the talk |
| `managers` | The situation and why it matters now | None: a diagram or three points instead | Plain words, no acronyms | Outcomes, cost, risk, time, what to decide |

When the material is a mix (a design document read by both engineers and managers), plan for the audience the
person chose and keep the other's detail in the notes.

## The outline you show

One line for the message, then one line per slide:

```
Message: A timeout means unknown; let the server remember answers by key.

 1  cover     Retries without regret                    0.5 min
 2  agenda    Why retries hurt · Idempotency keys        0.3 min
 3  section   Part 1 — Why retries hurt                  0.2 min
 4  points    Three ways a retry goes wrong              1.5 min
 5  section   Part 2 — Idempotency keys                  0.2 min
 6  points    What makes a good key                        1 min
 7  code      Store the answer, not just the request       2 min
 8  diagram   One payment, two attempts                    1 min
 9  points    What it cost us                              1 min
10  summary   Takeaways                                  0.5 min
11  qa        Questions?                                   2 min
                                               total   ~10 min
```

Say what you assumed (the audience's background, a part you left out) in one line under it.
