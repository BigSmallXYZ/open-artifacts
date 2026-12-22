import { uiText } from '@openartifactsai/ui/language';

/** A word whose English means two things here is filed once for each, as `<English>|<sense>`. English stays as written. */
export function uiSense(text: string, sense: string): string {
  const key = `${text}|${sense}`;
  const said = uiText(key);
  return said === key ? text : said;
}
