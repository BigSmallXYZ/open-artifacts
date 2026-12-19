import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  addDiagramStep,
  applyCellsToChart,
  buildTableSpanGrid,
  buildViewContext,
  chartDisplayKind,
  chartToCells,
  checkSlidesProject,
  compileSlide,
  createSourceDeck,
  displayedNotes,
  isMergedCell,
  mapChartColors,
  moveDiagramStep,
  normalizeDeckGuides,
  normalizeDeckIndex,
  operationSplitsMerge,
  packCompactChartRows,
  parseDeckSize,
  parseNoteLines,
  parseUnicodeMath,
  readDiagramSteps,
  readSourceSlide,
  reflowDiagram,
  removeDiagramStep,
  renderChartSvg,
  replaceNoteWords,
  replaceOnSlide,
  routeTurnPoints,
  searchSlide,
  serializeDeckIndex,
  serializeNoteLines,
  serializeSlide,
  setChartDisplayKind,
  setDiagramStepLevel,
  slideDimensions,
  slideNotShownParts,
  stepTableCell,
  transposeChart,
  unicodeMathToMathMl,
  unmergeTableCell,
  unpackCompactChartRows,
  updateDeckGuide,
  validateViewContext,
  withImageFlip,
  type BoxNode,
  type ChartNode,
  type ConnectorNode,
  type ImageNode,
  type ShapeNode,
  type TableNode,
  type TextNode,
} from '../src/index.ts';

describe('deck sizes, guides, faces, layouts, and moves', () => {
  it('computes dimensions for arbitrary aspect ratios up to 3:1 and rejects extreme ratios', () => {
    assert.deepEqual(slideDimensions('16:9'), { width: 1920, height: 1080 });
    assert.deepEqual(slideDimensions('4:3'), { width: 1440, height: 1080 });
    assert.deepEqual(slideDimensions('9:16'), { width: 1080, height: 1920 });
    assert.deepEqual(slideDimensions('1:1'), { width: 1080, height: 1080 });
    assert.deepEqual(slideDimensions('297:210'), { width: 1527, height: 1080 });
    assert.equal(parseDeckSize('4:1'), undefined);
    assert.equal(parseDeckSize('0:10'), undefined);
  });

  it('normalizes and round-trips guides, moves, layouts, and multi-file faces', () => {
    const idx = normalizeDeckIndex({
      v: 5,
      title: 'Test',
      size: '9:16',
      order: ['s1'],
      guides: { x: [540, 120, 540], y: [960], zero: 'center' },
      moves: { s1: 0.8, 's1->s2': { duration: 1.2, easing: 'ease-out' } },
      layouts: [{ id: 'cover', name: 'Cover', file: 'project/layouts/cover.html' }],
      faces: {
        inter: {
          family: 'Inter',
          files: [
            { src: '/_blob/0123456789abcdef0123456789abcdef', weight: 400, style: 'normal' },
            { src: '/_blob/fedcba9876543210fedcba9876543210', weight: 700, style: 'italic' },
          ],
        },
      },
    });
    assert.deepEqual(idx.guides, { x: [120, 540], y: [960], zero: 'center' });
    assert.equal(idx.faces.inter?.files?.length, 2);
    const updated = updateDeckGuide(idx.guides, 'x', 120, 240);
    assert.deepEqual(updated?.x, [240, 540]);
    const back = normalizeDeckIndex(JSON.parse(serializeDeckIndex(idx)));
    assert.deepEqual(back.guides, idx.guides);
    assert.deepEqual(back.moves, idx.moves);
    assert.deepEqual(back.layouts, idx.layouts);
    assert.equal(normalizeDeckGuides({ x: [] }), undefined);
  });
});

describe('charts compile, serialize, render, edit, and search', () => {
  const sampleHtml = `<section id="c1">
    <x-chart kind="column" legend="bottom" labels="value" grid="on" style="position:absolute;left:100px;top:120px;width:900px;height:520px"><table><caption>Quarterly Revenue</caption><tr><th>Quarter</th><th data-color="#257de0">North</th><th data-color="#f47230">South</th></tr><tr><td>Q1</td><td>120</td><td>80</td></tr><tr><td>Q2</td><td>150</td><td>95</td></tr><tr><td>Q3</td><td>180</td><td>110</td></tr></table></x-chart>
  </section>`;

  it('round-trips <x-chart>, renders SVG across all display kinds, and edits data', () => {
    const res = compileSlide(sampleHtml, { id: 'c1', lints: false });
    assert.equal(res.held, false, JSON.stringify(res.diagnostics));
    const node = res.slide.children[0] as ChartNode;
    assert.equal(node.kind, 'chart');
    assert.equal(node.chart.title, 'Quarterly Revenue');
    assert.equal(node.chart.series.length, 2);
    assert.equal(chartDisplayKind(node.chart), 'column');

    const serialized = serializeSlide(res.slide);
    const res2 = compileSlide(serialized, { id: 'c1', lints: false });
    assert.equal(serializeSlide(res2.slide), serialized);

    for (const kind of ['column', 'stacked-column', 'bar', 'stacked-bar', 'line', 'area', 'combo', 'pie', 'doughnut', 'scatter', 'bubble', 'radar', 'waterfall', 'funnel'] as const) {
      const switched = setChartDisplayKind(node.chart, kind);
      const rendered = renderChartSvg(switched, { width: 800, height: 480 });
      assert.match(rendered.svg, /^<svg\b/);
    }

    const cells = chartToCells(node.chart);
    assert.equal(cells[0]?.[1], 'North');
    cells[1]![1] = '200';
    const edited = applyCellsToChart(node.chart, cells);
    assert.equal(edited?.series[0]?.values[0], 200);
    const transposed = transposeChart(node.chart);
    assert.equal(transposed?.categories[0], 'North');

    const recolored = mapChartColors(node.chart, () => '#112233');
    assert.equal(recolored.series[0]?.color, '#112233');

    const matches = searchSlide(res.slide, 'North');
    assert.equal(matches.length, 1);
    const replaced = replaceOnSlide(res.slide, 'North', 'East', {});
    assert.equal((replaced.slide.children[0] as ChartNode).chart.series[0]?.name, 'East');

    const packed = packCompactChartRows(node.chart);
    assert.equal(unpackCompactChartRows(JSON.stringify(packed)).length, 3);
  });
});

describe('editable diagrams', () => {
  it('compiles data-diagram, adds/moves/indents/removes steps, and reflows all 9 kinds', () => {
    const html = `<section id="d1">
      <div data-group data-diagram="steps" style="position:absolute;left:80px;top:160px;width:1600px;height:600px">
        <div id="step-1" style="position:absolute;left:0;top:0;width:300px;height:140px"><p>Discover</p></div>
        <div id="step-2" style="position:absolute;left:360px;top:0;width:300px;height:140px"><p>Design</p></div>
        <div id="step-3" style="position:absolute;left:720px;top:0;width:300px;height:140px"><p>Deliver</p></div>
      </div>
    </section>`;
    const res = compileSlide(html, { id: 'd1', lints: false });
    assert.equal(res.held, false);
    let box = res.slide.children[0] as BoxNode;
    assert.equal(box.diagram, 'steps');
    assert.equal(readDiagramSteps(box).length, 3);

    box = addDiagramStep(box, 'Launch');
    assert.equal(readDiagramSteps(box).length, 4);
    box = setDiagramStepLevel(box, 1, 1);
    assert.equal(readDiagramSteps(box)[1]?.level, 1);
    box = moveDiagramStep(box, 3, -1);
    assert.equal(readDiagramSteps(box)[2]?.label, 'Launch');
    box = removeDiagramStep(box, 2);
    assert.equal(readDiagramSteps(box).length, 3);

    for (const kind of ['list', 'row', 'steps', 'grid', 'cycle', 'hub', 'tree', 'pyramid', 'venn'] as const) {
      const flowed = reflowDiagram(box, kind);
      assert.equal(flowed.diagram, kind);
      assert.ok(flowed.children.length >= 3);
    }
  });
});

describe('rich text, UnicodeMath, timing, transitions, and speaker notes', () => {
  it('parses UnicodeMath and renders valid MathML', () => {
    const ast = parseUnicodeMath('(a^2 + b^2)/c_0 = \u221a(x + 1)');
    assert.equal(ast.kind, 'row');
    const ml = unicodeMathToMathMl('(a^2 + b^2)/c_0 = \u221a(x + 1)');
    assert.match(ml, /<math\b/);
    assert.match(ml, /<mfrac>/);
    assert.match(ml, /<msqrt>/);
  });

  it('round-trips sup/sub, math, mailto, data-href, timing, transitions, advance, loop, and kept-markup', () => {
    const html = `<section id="t1" data-transition-style="wipe left 600ms" data-advance="8s" data-loop data-not-shown="&lt;canvas width=&quot;10&quot;&gt;&lt;/canvas&gt;">
      <p id="p1" data-timing="effect:rise;step:1;duration:500ms;easing:ease-out" data-href="#t2" data-columns="2 40" data-tabs="300 r900" data-space="16" data-lines="align:center | shift:24" style="position:absolute;left:100px;top:100px;width:800px;align-content:center">H<sub>2</sub>O and x<sup>2</sup> <span data-words="math">a/b</span> <a href="mailto:team@example.org">Email</a></p>
      <aside>
        **Opening** with *emphasis*
        - Point one
          - Subpoint
        1. Next step
      </aside>
    </section>`;
    const res = compileSlide(html, { id: 't1', lints: false });
    assert.equal(res.held, false, JSON.stringify(res.diagnostics));
    assert.equal(res.slide.transitionStyle?.as, 'wipe');
    assert.equal(res.slide.advance, 8);
    assert.equal(res.slide.loop, true);
    assert.equal(slideNotShownParts(res.slide).length, 1);

    const p = res.slide.children[0] as TextNode;
    assert.equal(p.link, '#t2');
    assert.equal(p.columns?.count, 2);
    assert.equal(p.tabs?.length, 2);
    assert.equal(p.runs.some((r) => r.marks?.sub), true);
    assert.equal(p.runs.some((r) => r.marks?.sup), true);
    assert.equal(p.runs.some((r) => r.marks?.math), true);
    assert.equal(p.runs.some((r) => r.marks?.href === 'mailto:team@example.org'), true);

    const serialized = serializeSlide(res.slide);
    assert.equal(serializeSlide(compileSlide(serialized, { id: 't1', lints: false }).slide), serialized);

    const noteLines = parseNoteLines(res.slide.notes);
    assert.equal(noteLines.length, 4);
    assert.equal(noteLines[0]?.runs[0]?.bold, true);
    assert.equal(noteLines[2]?.level, 1);
    assert.equal(serializeNoteLines(noteLines).includes('**Opening**'), true);
    assert.equal(displayedNotes(res.slide.notes).text.includes('Opening with emphasis'), true);
    const rep = replaceNoteWords(res.slide.notes, 'Opening', 'Intro');
    assert.equal(rep.replaced, 1);
    assert.equal(rep.text.includes('**Intro**'), true);
  });
});

describe('rich tables with merges, custom shapes, connectors, media, and view context', () => {
  it('compiles merged <table data-cells>, navigates spans, detects split merges, and unmerges', () => {
    const html = `<section id="m1">
      <table data-cells style="position:absolute;left:80px;top:80px;width:900px">
        <colgroup><col style="width:300px"><col style="width:300px"><col style="width:300px"></colgroup>
        <tr height="60"><th colspan="2" style="vertical-align:middle;border-bottom:2px solid #333333">Merged</th><th>Right</th></tr>
        <tr><td>A</td><td>B</td><td>C</td></tr>
      </table>
    </section>`;
    const res = compileSlide(html, { id: 'm1', lints: false });
    assert.equal(res.held, false, JSON.stringify(res.diagnostics));
    const table = res.slide.children[0] as TableNode;
    assert.equal(table.ownCells, true);
    assert.deepEqual(table.colWidths, ['300px', '300px', '300px']);
    assert.equal(table.rows[0]?.height, 60);
    assert.equal(isMergedCell(table.rows[0]?.cells[0]), true);

    const grid = buildTableSpanGrid(table);
    assert.equal(grid.cols, 3);
    assert.equal(operationSplitsMerge(table, 'col', 'insert-before', 1), true);
    assert.deepEqual(stepTableCell(table, [0, 0], 'Tab', false), [0, 1]);
    const unmerged = unmergeTableCell(table, 0, 0);
    assert.equal(unmerged.rows[0]?.cells.length, 3);
    assert.equal(isMergedCell(unmerged.rows[0]?.cells[0]), false);
  });

  it('supports freeform shapes, connector turns/heads, picture flip/effects, and sound files', () => {
    const html = `<section id="g1">
      <x-shape kind="rect" outline="M0 0 L100 0 L50 100 Z" dash="6 3" text-inset="10 15 10 15" aria-label="Triangle" style="position:absolute;left:40px;top:40px;width:200px;height:150px;background:#257de0"></x-shape>
      <x-connector x1="100" y1="100" x2="500" y2="300" head-start="dot" head-end="diamond" head-size="1.5 2" dash="4 2" turn="h 50 curved" style="color:#111111;border-width:3px"></x-connector>
      <img src="/_blob/0123456789abcdef0123456789abcdef" alt="Photo" data-flip="x" data-crop="1.5 2 20% 40%" data-reflection="30" data-contact-shadow="40" data-outline="M0 0 L100 0 L100 100 L0 100 Z" style="position:absolute;left:600px;top:40px;width:300px;height:200px;object-fit:fill">
      <img alt="Narration" data-video="project/sound/intro.mp3" data-video-hidden data-video-after="1" data-video-trim="2.5 15" style="position:absolute;left:40px;top:400px;width:64px;height:64px">
    </section>`;
    const res = compileSlide(html, { id: 'g1', lints: false });
    assert.equal(res.held, false, JSON.stringify(res.diagnostics));
    const [shape, conn, img, sound] = res.slide.children as [ShapeNode, ConnectorNode, ImageNode, ImageNode];
    assert.equal(shape.outline, 'M0 0 L100 0 L50 100 Z');
    assert.deepEqual(shape.dash, [6, 3]);
    assert.equal(conn.headStart, 'dot');
    assert.equal(conn.headEnd, 'diamond');
    assert.equal(routeTurnPoints(100, 100, 500, 300, conn.turn!).length, 4);
    assert.equal(img.crop?.down, 2);
    assert.equal(img.reflection, 30);
    const flipped = withImageFlip(img, undefined);
    assert.equal(flipped.flip, undefined);
    assert.equal(flipped.crop?.x, 80);
    assert.equal(sound.video?.src, 'project/sound/intro.mp3');
    assert.equal(sound.video?.hidden, true);
    assert.equal(sound.video?.trim?.from, 2.5);
  });

  it('publishes and validates extended view-context fields and checks project assets', () => {
    const ctx = buildViewContext({
      mode: 'grid',
      slideId: 's1',
      slideIndex: 1,
      slideCount: 4,
      dirty: false,
      selected: [],
      sections: ['sec1'],
      sectionEntries: [{ id: 'sec1', label: 'Opening' }],
      embeds: true,
      codeFrames: true,
      skippedSlides: ['s3', 's4'],
    });
    assert.equal(ctx.embeds, true);
    assert.equal(ctx.codeFrames, true);
    assert.deepEqual(ctx.skippedSlides, ['s3', 's4']);
    assert.equal(ctx.skippedCount, 2);
    assert.equal(ctx.selection?.[0]?.kind, 'section');
    assert.ok(validateViewContext(ctx));

    const deck = createSourceDeck('section{background:#ffffff}');
    assert.equal(readSourceSlide('<section id="s1"><p>Hi</p></section>', deck, { id: 's1' }).held, false);
    const files = new Map<string, string>([
      ['deck.json', JSON.stringify({ v: 5, title: 'D', size: '9:16', order: ['s1'], sections: {}, faces: {}, designSystems: [], attachments: {} })],
      ['slides/s1.html', '<section id="s1"><p>Hello</p></section>'],
    ]);
    const problems = checkSlidesProject(files, { lints: false });
    assert.equal(problems.filter((p) => p.level === 'error').length, 0);
  });
});
