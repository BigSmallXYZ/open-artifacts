import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BLANK_TAIL_NOTICE, blankTail, blankTailNotice, exportNotesTitle, fontsLeftOutNote, fontSubstitutionNote } from '../src/lib/export-notices.ts';

describe('blank space below an artboard’s content', () => {
  it(`is worth a notice from ${BLANK_TAIL_NOTICE} px`, () => {
    assert.equal(blankTail(1080, 300), 780);
    assert.equal(blankTail(1080, 1080 - BLANK_TAIL_NOTICE), BLANK_TAIL_NOTICE);
    assert.equal(blankTail(1080, 1080 - BLANK_TAIL_NOTICE + 1), null);
    assert.equal(blankTail(1080, 0), null, 'nothing measured');
  });

  it('names one artboard with the blank space rounded to 10 px', () => {
    assert.equal(blankTailNotice([]), null);
    assert.equal(blankTailNotice([{ name: 'Home', tail: 784 }]), '“Home”’s frame is about 780 px taller than its content, so the file ends with that much blank space.');
  });

  it('names up to three artboards and counts more, with the largest blank space', () => {
    assert.equal(
      blankTailNotice([
        { name: 'Home', tail: 450 },
        { name: 'About', tail: 916 },
      ]),
      '“Home”, “About” have frames taller than their content (by up to about 920 px), so each ends with blank space in the file.',
    );
    assert.equal(
      blankTailNotice([
        { name: 'A', tail: 400 },
        { name: 'B', tail: 500 },
        { name: 'C', tail: 600 },
      ]),
      '“A”, “B”, “C” have frames taller than their content (by up to about 600 px), so each ends with blank space in the file.',
    );
    assert.equal(
      blankTailNotice(['A', 'B', 'C', 'D'].map((name, i) => ({ name, tail: 400 + i * 101 }))),
      '4 artboards have frames taller than their content (by up to about 700 px), so each ends with blank space in the file.',
    );
  });
});

describe('the Export notes toast', () => {
  it('is the one note, or the first and a count of the rest', () => {
    assert.equal(exportNotesTitle([]), null);
    assert.equal(exportNotesTitle(['Some fonts could not be embedded.']), 'Export notes: Some fonts could not be embedded.');
    assert.equal(exportNotesTitle(['A.', 'B.', 'C.']), 'Export notes: A. (+2 more)');
  });

  it('says how many of the rest are about fonts', () => {
    assert.equal(exportNotesTitle(['A.', 'B.'], 1), 'Export notes: A. (+1 more, about fonts)');
    assert.equal(exportNotesTitle(['A.', 'B.', 'C.'], 2), 'Export notes: A. (+2 more, 2 about fonts)');
    assert.equal(exportNotesTitle(['A.', 'B.', 'C.'], 5), 'Export notes: A. (+2 more, 2 about fonts)', 'never more than the rest');
    assert.equal(exportNotesTitle(['A.'], 1), 'Export notes: A.');
  });
});

describe('notes about fonts', () => {
  it('names up to four fonts a picture could not use, then counts the rest', () => {
    assert.equal(fontSubstitutionNote(['Inter']), 'Couldn\u2019t fully use Inter, so some text may appear in a substitute font.');
    assert.equal(fontSubstitutionNote(['A', 'B', 'C', 'D']), 'Couldn\u2019t fully use A, B, C, and D, so some text may appear in a substitute font.');
    assert.equal(fontSubstitutionNote(['A', 'B', 'C', 'D', 'E']), 'Couldn\u2019t fully use A, B, C, and 2 other fonts, so some text may appear in a substitute font.');
    assert.match(fontSubstitutionNote([]), /^Some text in this export may be in a substitute font/);
  });

  it('says which web fonts a file left out and that their text keeps its look only online', () => {
    assert.equal(fontsLeftOutNote(['Lora']), 'The font Lora couldn\u2019t be included in the file. Its text keeps that typeface only while online.');
    assert.equal(fontsLeftOutNote(['Lora', 'Inter']), 'The fonts Lora and Inter couldn\u2019t be included in the file. Their text keeps those typefaces only while online.');
    assert.match(fontsLeftOutNote([]), /^Some web fonts couldn\u2019t be included/);
  });
});
