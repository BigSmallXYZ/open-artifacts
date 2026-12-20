#!/usr/bin/env node
// Writes the tech-talk-deck template's starter (its layouts, with slot text and note prompts) and this example (a
// ten-minute talk, made up for the gallery) as Slides files. From the repository's top folder:
//   node gallery/examples/tech-talk-deck/deck.gen.mjs starter gallery/types/tech-talk-deck/starter
//   node gallery/examples/tech-talk-deck/deck.gen.mjs example gallery/examples/tech-talk-deck
// Then run the slides type's check on both, and take the previews again if the slides changed.
import fs from 'node:fs';
import path from 'node:path';

const [, , which, out] = process.argv;

const CSS = `/* Tech talk: the deck's look. Light slides on paper, dark cover and close, one blue statement slide per part. */
section { background: #F4F2EC; color: #15171D; font-family: Inter, sans-serif; font-size: 36px; line-height: 1.4; padding: 128px 128px 160px; display: flex; flex-direction: column; gap: 48px; counter-increment: page; }
section.dark { background: #15171D; color: #F4F2EC; padding: 128px; gap: 32px; }
section.statement { background: #2F55D4; color: #FFFFFF; padding: 128px; gap: 32px; justify-content: center; }
h1 { font-family: 'Space Grotesk', sans-serif; font-size: 112px; line-height: 1.05; font-weight: 700; letter-spacing: -2px; }
h2 { font-family: 'Space Grotesk', sans-serif; font-size: 72px; line-height: 1.1; font-weight: 700; letter-spacing: -1px; }
h3 { font-family: 'Space Grotesk', sans-serif; font-size: 44px; line-height: 1.2; font-weight: 700; }
p { font-size: 36px; line-height: 1.4; }

.kicker { font-size: 24px; line-height: 1.3; font-weight: 700; letter-spacing: 3px; text-transform: uppercase; color: #2F55D4; }
.dark .kicker { color: #8FA8FF; }
.statement .kicker { color: #DCE4FF; }
.lead { font-size: 44px; line-height: 1.3; color: #5A5E68; }
.dark .lead { color: #B9BDC7; }
.statement .lead { color: #DCE4FF; }
.spacer { flex: 1; }

/* The footer band: talk title and page number, one pinned row. */
.foot { position: absolute; left: 128px; bottom: 64px; width: 1664px; height: 32px; display: flex; flex-direction: row; justify-content: space-between; font-size: 24px; color: #6A6E78; }
.foot p { font-size: 24px; line-height: 1.3; }
.folio { font-size: 24px; line-height: 1.3; }
.folio::after { content: counter(page); }

/* Cover */
.byline { display: flex; flex-direction: column; gap: 4px; }
.byline .name { font-size: 36px; font-weight: 700; }
.byline .role { font-size: 36px; color: #B9BDC7; }

/* Agenda */
.agenda { display: flex; flex-direction: column; }
.agenda .item { display: grid; grid-template-columns: 160px 1fr 240px; align-items: center; padding: 28px 0; border-top: 2px solid #D9D5CA; }
.agenda .num { font-family: 'Space Grotesk', sans-serif; font-size: 44px; font-weight: 700; color: #2F55D4; }
.agenda .time { font-size: 36px; color: #5A5E68; text-align: right; }

/* Three points */
.cards { flex: 1; display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 40px; }
.card { display: flex; flex-direction: column; justify-content: space-between; gap: 32px; padding: 48px; border-radius: 24px; background: #FBFAF6; border: 2px solid #E4E0D5; }
.card .said { display: flex; flex-direction: column; gap: 20px; height: 232px; }
.card .num { font-family: 'Space Grotesk', sans-serif; font-size: 72px; line-height: 1; font-weight: 700; color: #2F55D4; }
.card .body { font-size: 36px; color: #4E525C; }

/* Code */
.code-row { display: grid; grid-template-columns: 1072px 1fr; gap: 56px; align-items: start; }
.code { font-family: 'JetBrains Mono', monospace; font-size: 28px; line-height: 1.5; padding: 44px 48px; border-radius: 20px; background: #15171D; color: #E8E6E0; }
.code .k { color: #8FA8FF; }
.code .s { color: #F2B880; }
.code .c { color: #8A8F99; }
.code .m { color: #7FD6B0; font-weight: 700; }
.notes { display: flex; flex-direction: column; gap: 32px; padding: 20px 0 0 0; }
.note { display: flex; flex-direction: row; gap: 24px; align-items: start; }
.note .tag { width: 56px; height: 56px; border-radius: 28px; background: #15171D; color: #7FD6B0; font-family: 'JetBrains Mono', monospace; font-size: 28px; font-weight: 700; text-align: center; line-height: 56px; flex: none; }
.note .text { font-size: 36px; line-height: 1.35; }

/* Diagram */
.diagram { position: relative; width: 1664px; height: 520px; }
.node { position: absolute; width: 320px; height: 140px; border-radius: 20px; background: #FBFAF6; border: 3px solid #15171D; font-family: 'Space Grotesk', sans-serif; font-size: 36px; font-weight: 700; text-align: center; align-content: center; }
.node.hot { background: #2F55D4; border: 3px solid #2F55D4; color: #FFFFFF; }
.edge { position: absolute; font-size: 24px; line-height: 1.3; color: #5A5E68; text-align: center; }
.caption { font-size: 36px; color: #5A5E68; }

/* Takeaways */
.takeaways { flex: 1; display: flex; flex-direction: column; justify-content: center; gap: 56px; }
.take { display: grid; grid-template-columns: 120px 1fr; align-items: baseline; }
.take .num { font-family: 'Space Grotesk', sans-serif; font-size: 72px; line-height: 1; font-weight: 700; color: #2F55D4; }

/* Questions */
.links { display: flex; flex-direction: column; gap: 12px; }
.links p { font-size: 36px; }
.links .label { color: #8FA8FF; font-weight: 700; }
`;

const FACES = {
  'space-grotesk': { family: 'Space Grotesk', href: 'https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400..700&display=swap' },
  inter: { family: 'Inter', href: 'https://fonts.googleapis.com/css2?family=Inter:wght@400..700&display=swap' },
  'jetbrains-mono': { family: 'JetBrains Mono', href: 'https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400..700&display=swap' },
};

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const notes = (n) => `<aside>${n}</aside>`;
const foot = (title) => `<div class="foot"><p>${esc(title)}</p><div class="folio"></div></div>`;

const L = {
  cover: (id, c) => `<section id="${id}" class="dark">
<p class="kicker">${esc(c.kicker)}</p>
<div class="spacer"></div>
<h1>${esc(c.title)}</h1>
<p class="lead">${esc(c.lead)}</p>
<div class="spacer"></div>
<div class="byline"><p class="name">${esc(c.name)}</p><p class="role">${esc(c.role)}</p></div>
${notes(c.notes)}
</section>
`,
  agenda: (id, c) => `<section id="${id}">
<h2>${esc(c.title)}</h2>
<div class="agenda">
${c.items.map(([n, what, time]) => `<div class="item"><p class="num">${esc(n)}</p><h3>${esc(what)}</h3><p class="time">${esc(time)}</p></div>`).join('\n')}
</div>
${foot(c.talk)}
${notes(c.notes)}
</section>
`,
  section: (id, c) => `<section id="${id}" class="statement">
<p class="kicker">${esc(c.kicker)}</p>
<h1>${esc(c.title)}</h1>
<p class="lead">${esc(c.lead)}</p>
${notes(c.notes)}
</section>
`,
  points: (id, c) => `<section id="${id}">
<h2>${esc(c.title)}</h2>
<div class="cards">
${c.cards.map(([n, h, body]) => `<div class="card"><p class="num">${esc(n)}</p><div class="said"><h3>${esc(h)}</h3><p class="body">${esc(body)}</p></div></div>`).join('\n')}
</div>
${foot(c.talk)}
${notes(c.notes)}
</section>
`,
  code: (id, c) => `<section id="${id}">
<h2>${esc(c.title)}</h2>
<div class="code-row">
<pre class="code">${c.code}</pre>
<div class="notes">
${c.callouts.map(([n, t]) => `<div class="note"><p class="tag">${esc(n)}</p><p class="text">${esc(t)}</p></div>`).join('\n')}
</div>
</div>
${foot(c.talk)}
${notes(c.notes)}
</section>
`,
  diagram: (id, c) => {
    // Boxes first, then connectors, then labels (paint order). Node list: A 0,40,320,140  B 672,40,320,140
    // C 1344,40,320,140  D 672,340,320,140.
    const [a, b, cc, d] = c.nodes;
    const [ab, bc, bd] = c.edges;
    return `<section id="${id}">
<h2>${esc(c.title)}</h2>
<!-- A 0,40,320,140  B 672,40,320,140  C 1344,40,320,140  D 672,340,320,140 -->
<div class="diagram">
<p class="node" style="left: 0px; top: 40px">${esc(a)}</p>
<p class="node hot" style="left: 672px; top: 40px">${esc(b)}</p>
<p class="node" style="left: 1344px; top: 40px">${esc(cc)}</p>
<p class="node" style="left: 672px; top: 340px">${esc(d)}</p>
<x-connector x1="320" y1="110" x2="672" y2="110" style="color: #15171D; border-width: 3px"></x-connector>
<x-connector x1="992" y1="110" x2="1344" y2="110" style="color: #15171D; border-width: 3px"></x-connector>
<x-connector x1="832" y1="180" x2="832" y2="340" head="both" style="color: #2F55D4; border-width: 3px"></x-connector>
<p class="edge" style="left: 336px; top: 62px; width: 320px">${esc(ab)}</p>
<p class="edge" style="left: 1008px; top: 62px; width: 320px">${esc(bc)}</p>
<p class="edge" style="left: 852px; top: 244px; width: 320px; text-align: left">${esc(bd)}</p>
</div>
<p class="caption">${esc(c.caption)}</p>
${foot(c.talk)}
${notes(c.notes)}
</section>
`;
  },
  summary: (id, c) => `<section id="${id}">
<h2>${esc(c.title)}</h2>
<div class="takeaways">
${c.items.map((t, i) => `<div class="take"><p class="num">${i + 1}</p><h3>${esc(t)}</h3></div>`).join('\n')}
</div>
${foot(c.talk)}
${notes(c.notes)}
</section>
`,
  qa: (id, c) => `<section id="${id}" class="dark">
<p class="kicker">${esc(c.kicker)}</p>
<div class="spacer"></div>
<h1>${esc(c.title)}</h1>
<p class="lead">${esc(c.lead)}</p>
<div class="spacer"></div>
<div class="links">
${c.links.map(([k, v]) => `<p><span class="label">${esc(k)}</span>  ${esc(v)}</p>`).join('\n')}
</div>
${notes(c.notes)}
</section>
`,
};

const T = '[Talk title]';
const STARTER = {
  title: 'Tech talk',
  sections: { opening: ['Opening: who is speaking and what the talk promises', 'cover'], part1: ['Part 1: the problem', 'part-1'], part2: ['Part 2: the idea, in code and a diagram', 'part-2'], close: ['Close: takeaways and questions', 'summary'] },
  slides: [
    ['cover', 'cover', { kicker: '[Event] · [Date]', title: '[Talk title: what the audience will learn]', lead: '[One line on why it matters to this audience]', name: '[Your name]', role: '[Role · Team or company]', notes: '<p><b>About 1 minute.</b> [Introduce yourself in one sentence, then say what the audience will be able to do after this talk.]</p>' }],
    ['agenda', 'agenda', { talk: T, title: 'Agenda', items: [['01', '[First part]', '[5 min]'], ['02', '[Second part]', '[8 min]'], ['03', '[Third part]', '[5 min]'], ['04', 'Questions', '[2 min]']], notes: '<p><b>30 seconds.</b> [Read the parts out once; do not explain them yet.]</p>' }],
    ['part-1', 'section', { kicker: 'Part 1', title: '[Name of the first part]', lead: '[One sentence: what this part shows]', notes: '<p><b>10 seconds.</b> [A pause between parts. Say the one sentence on the slide, nothing more.]</p>' }],
    ['points', 'points', { talk: T, title: '[One claim this slide makes]', cards: [['1', '[First point]', '[One or two lines that back it up]'], ['2', '[Second point]', '[An example, a number or a symptom]'], ['3', '[Third point]', '[Keep the three the same kind of thing]']], notes: '<p><b>About 2 minutes.</b> [Walk through the three points left to right, one example each.]</p><ul><li>[Point 1: the example you tell]</li><li>[Point 2]</li><li>[Point 3]</li></ul>' }],
    ['part-2', 'section', { kicker: 'Part 2', title: '[Name of the second part]', lead: '[One sentence: the idea that answers part 1]', notes: '<p><b>10 seconds.</b> [Say the sentence on the slide.]</p>' }],
    ['code', 'code', { talk: T, title: '[What this code shows]', code: `<span class="c">// [Up to 12 lines, 50 characters each.]</span>
<span class="c">// [Only the lines the point needs.]</span>
<span class="k">function</span> handle(request) {
  <span class="k">const</span> step = first(request);   <span class="m">// 1</span>
  <span class="k">if</span> (!step) <span class="k">return</span> <span class="s">'stop'</span>;

  <span class="k">const</span> next = second(step);     <span class="m">// 2</span>
  <span class="k">return</span> finish(next);          <span class="m">// 3</span>
}`, callouts: [['1', '[What line 1 does, and why it matters]'], ['2', '[The line the audience should remember]'], ['3', '[What happens at the end]']], notes: '<p><b>About 2 minutes.</b> [Point at each numbered line in turn. Do not read the code aloud: say what it does.]</p>' }],
    ['diagram', 'diagram', { talk: T, title: '[What happens when …]', nodes: ['[Client]', '[Service]', '[Dependency]', '[Store]'], edges: ['[request]', '[call]', '[read / write]'], caption: '[One sentence: what to notice in the diagram]', notes: '<p><b>About 1 minute.</b> [Trace one request through the boxes, left to right, then down.]</p>' }],
    ['summary', 'summary', { talk: T, title: 'Takeaways', items: ['[The first thing to remember]', '[The second, as a sentence they could repeat]', '[The third: what to do on Monday]'], notes: '<p><b>1 minute.</b> [Say the three lines, then the one you most want them to keep.]</p>' }],
    ['qa', 'qa', { kicker: 'Thank you', title: 'Questions?', lead: '[Your name]', links: [['Slides', '[link to these slides]'], ['Code', '[link to the code or the post]'], ['Contact', '[handle or email]']], notes: '<p>[Repeat each question before you answer it. Two questions you expect, and your short answers:]</p><ul><li>[Question] — [answer]</li><li>[Question] — [answer]</li></ul>' }],
  ],
};

const RT = 'Retries without regret';
const P = (...ps) => ps.map((p) => `<p>${p}</p>`).join('');
const EXAMPLE = {
  title: 'Retries without regret',
  sections: {
    opening: ['Opening: who is speaking and what the talk promises', 'cover'],
    part1: ['Why retries hurt: a timeout does not say whether the work happened', 'part-1'],
    part2: ['Idempotency keys: the client names the operation, the server remembers the answer', 'part-2'],
    close: ['Takeaways and questions', 'summary'],
  },
  slides: [
    ['cover', 'cover', { kicker: 'Backend meetup · 10-minute talk', title: 'Retries without regret', lead: 'How idempotency keys make it safe to send a request twice', name: 'Sam Rivera', role: 'Payments platform team',
      notes: P('<b>30 seconds.</b>', `Hi, I'm Sam, and I work on the payments platform. Every one of you has written a retry loop: a request times out, so you send it again. In the next ten minutes I want to show you why that innocent loop once charged some of our customers twice, and the small pattern that means it never can again.`) }],
    ['agenda', 'agenda', { talk: RT, title: 'Agenda', items: [['01', 'Why retries hurt', '2 min'], ['02', 'Idempotency keys', '5 min'], ['03', 'Takeaways', '1 min'], ['04', 'Questions', '2 min']],
      notes: P('<b>20 seconds.</b>', `Two parts: why retries hurt, then the fix, idempotency keys. Then three things to take home, and a couple of minutes for your questions. If something is unclear on the way, just shout.`) }],
    ['part-1', 'section', { kicker: 'Part 1', title: 'Why retries hurt', lead: 'A timeout tells you nothing about whether the work happened.',
      notes: P('<b>10 seconds.</b>', `A timeout tells you nothing about whether the work happened. <i>(Pause.)</i>`) }],
    ['three-ways', 'points', { talk: RT, title: 'Three ways a retry goes wrong', cards: [['1', 'Double charge', 'The first request succeeded; only its response was lost.'], ['2', 'Duplicate email', 'A worker crashed after sending, before marking the job done.'], ['3', 'Ghost order', 'The user clicked again while the first request was still running.']],
      notes: P('<b>About 1.5 minutes.</b>',
        `Here are three ways it goes wrong. The double charge: the card was charged, and only the response got lost on the way back, so the client tried again, and the card was charged again. The duplicate email: a worker sent it, then crashed before it marked the job done, so the queue handed the job to the next worker. The ghost order: someone clicked Buy, the page seemed to hang, so they clicked again, and both clicks went through.`,
        `It's the same cause three times. The caller can't tell "it failed" from "it worked, but I never heard back". And retrying is still the right thing to do: networks drop responses all the time. So the fix can't be "retry less". It has to be "make a retry safe".`,
        `The double charge is the one support hears about. The email is the one nobody notices for months.`) }],
    ['part-2', 'section', { kicker: 'Part 2', title: 'Idempotency keys', lead: 'Let the client name the operation, and let the server remember the answer.',
      notes: P('<b>10 seconds.</b>', `So here is the idea: let the client name the operation, and let the server remember the answer.`) }],
    ['keys', 'points', { talk: RT, title: 'What makes a good key', cards: [['1', 'Made by the client', 'A random ID, made once per operation, before the first try.'], ['2', 'Reused on retry', 'The same key and body on every retry, in a request header.'], ['3', 'Kept by the server', 'Stored with the response, for longer than any client retries.']],
      notes: P('<b>About 1 minute.</b>',
        `An idempotency key is just a name for one operation, and three rules make it work. The client makes it: a random ID, created once, before the first attempt. The client sends the same key, with the same body, on every retry; we use a header called Idempotency-Key. And the server keeps it, together with the response it gave, for longer than any client keeps retrying.`,
        `If the client makes a new key for every attempt, nothing works: the server sees two different operations. That's the bug we see most often in code review.`) }],
    ['code', 'code', { talk: RT, title: 'Store the answer, not just the request', code: `app.post(<span class="s">'/payments'</span>, <span class="k">async</span> (req, res) =&gt; {
  <span class="k">const</span> key = req.header(<span class="s">'Idempotency-Key'</span>);
  <span class="k">const</span> saved = <span class="k">await</span> store.get(key);  <span class="m">// 1</span>
  <span class="k">if</span> (saved) <span class="k">return</span> res.replay(saved);

  <span class="k">const</span> mine = <span class="k">await</span> store.claim(key); <span class="m">// 2</span>
  <span class="k">if</span> (!mine) <span class="k">return</span> res.status(409).end();

  <span class="k">const</span> result = <span class="k">await</span> charge(req.body);
  <span class="k">await</span> store.put(key, result);       <span class="m">// 3</span>
  res.send(result);
});`, callouts: [['1', 'Seen this key before? Send back the stored response.'], ['2', 'First time: claim the key, so a parallel retry waits.'], ['3', 'Save the result before answering, so a lost reply can be replayed.']],
      notes: P('<b>About 2 minutes.</b>',
        `This is the whole handler, trimmed a little for the slide. The key comes in with the request.`,
        `One: have we seen this key? Then we already did the work, so we send back exactly what we answered the first time: same status, same body. The client can't tell it from the original response, which is the point.`,
        `Two: if not, we claim the key. Claiming is an insert that fails when the key is already there, so when two copies arrive at the same moment, only one wins. The other gets a 409 and retries a moment later, by which time the answer is saved.`,
        `Three: we charge, save the result, and only then answer. That order matters. If we answered first and crashed before saving, the retry would find nothing and charge again.`) }],
    ['diagram', 'diagram', { talk: RT, title: 'One payment, two attempts', nodes: ['Client', 'Payments API', 'Card provider', 'Key store'], edges: ['POST + key', 'charge, once', 'look up · save'], caption: 'The retry finds the saved answer in the key store and never reaches the card provider.',
      notes: P('<b>About 1 minute.</b>',
        `Let's follow one payment. The first attempt goes from the client to our API. The API checks the key store, finds nothing, charges the card once and saves the answer. Then the response is lost on the way back.`,
        `The client retries with the same key. This time the API finds the saved answer and returns it straight away. The card provider never hears about the second attempt, and the customer pays once.`) }],
    ['cost', 'points', { talk: RT, title: 'What it cost us', cards: [['1', 'One table', 'Key, request hash, response and expiry. Nothing else changed.'], ['2', 'A 24-hour expiry', 'Longer than our slowest client retries; then the row is deleted.'], ['3', 'A 409 on a race', 'Two copies at once: one wins, the other waits and tries again.']],
      notes: P('<b>About 1 minute.</b>',
        `And what did this cost us? Less than you'd think. One table: the key, a hash of the request so we can reject a different body under the same key, the response, and an expiry.`,
        `A 24-hour expiry, because our slowest client gives up retrying after a few hours; a nightly job deletes the old rows. And one new status code, the 409 for the race. No change at the card provider, and no change in the clients beyond sending the header.`) }],
    ['summary', 'summary', { talk: RT, title: 'Takeaways', items: ['A timeout means unknown, not failed.', 'Let the client name each operation with a key.', 'Store the response, and replay it on a retry.'],
      notes: P('<b>30 seconds.</b>', `Three things to take home. A timeout means unknown, not failed. Let the client name each operation with a key. And store the response, so a retry gets the same answer. If you keep only one, keep the first: a timeout means unknown.`) }],
    ['qa', 'qa', { kicker: 'Thank you', title: 'Questions?', lead: 'Sam Rivera · Payments platform team', links: [['Slides', 'example.com/retries'], ['Code', 'example.com/retries/code'], ['Contact', 'sam@example.com']],
      notes: '<p><b>About 2 minutes.</b></p><p>Repeat each question before you answer it. Questions to expect:</p><ul><li><b>How long do you keep keys?</b> 24 hours: longer than any client keeps retrying.</li><li><b>Same key, different body?</b> We reject it with a 422. It is a bug in the client, and we want to hear about it.</li><li><b>Does GET need a key?</b> No. GET is already safe to repeat; keys are for requests that change something.</li></ul>' }],
  ],
};

function write(dir, deck) {
  const p = path.join(dir, 'project');
  fs.rmSync(p, { recursive: true, force: true });
  fs.mkdirSync(path.join(p, 'slides'), { recursive: true });
  fs.writeFileSync(path.join(p, 'deck.css'), CSS);
  for (const [id, layout, c] of deck.slides) fs.writeFileSync(path.join(p, 'slides', `${id}.html`), L[layout](id, c));
  const index = {
    v: 5,
    createdOnFiles: { v: 1, at: '2026-12-19T12:00:00Z' },
    lists: 'css',
    format: { v: 1, shared: ['project/deck.css'] },
    title: deck.title,
    cover: 'cover',
    order: deck.slides.map(([id]) => id),
    sections: Object.fromEntries(Object.entries(deck.sections).map(([k, [description, start]]) => [k, { description, start }])),
    faces: FACES,
    designSystems: [],
    attachments: {},
  };
  fs.writeFileSync(path.join(p, 'deck.json'), JSON.stringify(index, null, 2) + '\n');
}

if (which === 'starter') write(out, STARTER);
else if (which === 'example') write(out, EXAMPLE);
else throw new Error('starter|example');
