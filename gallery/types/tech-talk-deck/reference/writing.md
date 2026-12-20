# Writing the talk

## Headlines

A headline says what the slide proves. Read the headlines alone, in order: they should tell the talk.

| Topic (avoid) | Point (write) |
| --- | --- |
| Architecture | One payment, two attempts |
| Results | p99 fell from 900 ms to 120 ms |
| Our solution | Store the answer, not just the request |
| Summary | Takeaways (the three lines below carry the point) |

- Short and concrete: a number, a verb, the thing itself. Within `reference/layouts.md`'s budget, on one line.
- One grammar for every headline of the talk (all statements, or all questions), sentence case.
- No filler: "Let's dive into", "a journey through", "exploring", "revolutionary", "In conclusion".
- The cover's title promises what the audience will learn or be able to do; the lead line says why this audience
  should care.

## Speaker notes

Every slide gets notes, in its `<aside>` (the slide's last element, 4,000 characters at most). They are what the
speaker will say, so the slides can stay sparse:

- Start with a time cue in bold, on its own line: `<p><b>About 2 minutes.</b></p>`. Cues add up to the time slot.
- Then the script, in full sentences, as the speaker would say it out loud: short sentences, "we" and "you", one
  idea per paragraph (`<p>`). About 130 words a minute: a 2-minute slide holds about 250 words.
- Stage directions in italics where they help: `<i>(Pause.)</i>`, `<i>(Point at line 2.)</i>`.
- Code slides: walk through the markers in order ("One: … Two: …"); say what the code does, do not read it aloud.
- Diagram slides: trace one request or one case through the boxes.
- Section slides: one sentence, ten seconds.
- The questions slide: "Repeat each question before you answer it", then the two or three questions you expect,
  each with a one- or two-sentence answer, as a list.
- Never put in the notes what the speaker could not say on stage: no source dumps, no TODOs. A placeholder the person
  must fill (`[their own example]`) is bracketed and listed in your reply.

The person may ask for short cue notes instead of a script ("just bullet points"): then a bold time cue and three to
five short bullets per slide.

## Sources, quotations and credit

- **Paraphrase by default.** Turn the material into your own headlines, cards and notes; shorter than the source and
  differently phrased. Do not paste a post's paragraphs into notes and call them a script.
- **Quotations** are exact, short (a sentence), and name who said or wrote them on the slide. At most one or two in a
  talk. Not sure it is word for word? Paraphrase it.
- **Figures, benchmarks and claims** come from the material and name their source: a caption under a chart or
  figure ("Source: load test, March, 3 runs"), or the notes for a figure said aloud. A figure the material does not
  give is a placeholder, never an estimate presented as fact.
- **Code** from another project: a short excerpt (a slide's worth), its project named in the caption or the notes,
  its license kept (an excerpt of MIT or Apache code in a talk is fine; credit it). Simplified code says so.
- **Pictures, logos and screenshots**: only what the person gives you, uploaded as the slides type says. Someone
  else's diagram is redrawn in the deck's boxes and credited ("After the project's design doc").
- **The speaker's own work** needs no credit line; a colleague's or a team's does ("Work by the payments team").

## Before you hand it over

- The headlines, read in order, tell the talk.
- Every slide has notes with a time cue; the cues and the agenda agree with the time slot.
- No slide has a paragraph; no slot is over budget; the check is clean.
- Every figure, quotation and excerpt has a source; every placeholder is listed in your reply.
