/** The selection toolbar's colour menus: each colour's row and what a choice announces. */
import { uiFormat, uiText } from '@openartifactsai/ui/language';
import { HIGHLIGHT_COLORS, type HighlightColor, TEXT_COLORS, type TextColor } from '../editor/schema.ts';

/** How each colour reads in the menu; grey is spelled the American way on the page. */
const COLOR_WORDS: Record<(typeof TEXT_COLORS)[number] | (typeof HIGHLIGHT_COLORS)[number], string> = {
  grey: uiText('Gray'),
  red: uiText('Red'),
  orange: uiText('Orange'),
  yellow: uiText('Yellow'),
  green: uiText('Green'),
  teal: uiText('Teal'),
  blue: uiText('Blue'),
  purple: uiText('Purple'),
  pink: uiText('Pink'),
};

/** Each colour's word inside an announcement. */
const SAID_WORDS: typeof COLOR_WORDS = {
  grey: uiText('gray'),
  red: uiText('red'),
  orange: uiText('orange'),
  yellow: uiText('yellow'),
  green: uiText('green'),
  teal: uiText('teal'),
  blue: uiText('blue'),
  purple: uiText('purple'),
  pink: uiText('pink'),
};

export interface ColorRow<Key extends string> {
  key: Key;
  /** The row's own word ("Red"). */
  label: string;
  /** Said once the choice has landed ("Text color red"). */
  said: string;
}

export const TEXT_COLOR_ROWS: readonly ColorRow<TextColor>[] = TEXT_COLORS.map(key => ({
  key,
  label: COLOR_WORDS[key],
  said: uiFormat`Text color ${SAID_WORDS[key]}`,
}));

export const DEFAULT_TEXT_ROW: ColorRow<'default'> = { key: 'default', label: uiText('Default'), said: uiText('Text color default') };

export const HIGHLIGHT_ROWS: readonly ColorRow<HighlightColor>[] = HIGHLIGHT_COLORS.map(key => ({
  key,
  label: COLOR_WORDS[key],
  said: uiFormat`Highlight ${SAID_WORDS[key]}`,
}));

export const HIGHLIGHT_OFF = uiText('Highlight off');
