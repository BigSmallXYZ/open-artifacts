
/** The editor language is local to this page. Only interface labels go through the dictionary. */
export const languages = [
  'am', 'bho', 'bn', 'da', 'de-DE', 'es-419', 'es-ES', 'fi', 'fil', 'fr-FR', 'gu', 'ha', 'hi-IN', 'id-ID',
  'it-IT', 'ja-JP', 'kn', 'ko-KR', 'ml', 'mr', 'nb', 'nl', 'pt-BR', 'ru', 'sv', 'sw', 'ta', 'te', 'th',
  'tr', 'uk', 'vi', 'zh-Hans', 'zh-Hant',
] as const;

export type Language = typeof languages[number];
export type Messages = Readonly<Record<string, string>>;
export interface Dictionary {
  lang: string;
  messages: Messages;
}

export interface LanguageRequest {
  search: string;
  frameName?: string | undefined;
  host?: { lang: string; settled?: Messages; words?: Promise<Messages | null> } | undefined;
}

const english: Dictionary = { lang: 'en', messages: {} };
let current = english;

function languageOf({ host, search, frameName }: LanguageRequest): string | undefined {
  const explicit = host?.lang ?? new URLSearchParams(search).get('lang');
  if (explicit !== null) return explicit;
  if (!frameName) return;
  try {
    const frame: unknown = JSON.parse(frameName);
    if (frame && typeof frame === 'object' && 'lang' in frame && typeof frame.lang === 'string') return frame.lang;
  } catch {
    // A named frame is usually a plain identifier.
  }
}

export function matchLanguage(tag: string): Language | undefined {
  try {
    const requested = new Intl.Locale(tag);
    const exact = languages.find(lang => requested.baseName === lang);
    if (exact) return exact;
    const { language, script } = requested.maximize();
    return languages.find(lang => {
      const available = new Intl.Locale(lang).maximize();
      return available.language === language && available.script === script;
    });
  } catch {
    return;
  }
}

export function languageDirection(tag: string): 'ltr' | 'rtl' {
  const script = new Intl.Locale(tag).maximize().script;
  return script && ['Arab', 'Hebr', 'Thaa', 'Syrc', 'Nkoo', 'Adlm', 'Rohg'].includes(script) ? 'rtl' : 'ltr';
}

function validMessages(value: unknown): value is Messages {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const entries = Object.values(value);
  return entries.length > 0 && entries.every(label => typeof label === 'string' && label.trim());
}

export async function dictionaryFor(
  request: LanguageRequest,
  read: (language: Language, signal: AbortSignal) => Promise<unknown>,
  timeout = 3000,
): Promise<Dictionary> {
  const tag = languageOf(request);
  if (!tag) return english;
  const abort = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const supplied = request.host?.settled ?? request.host?.words;
    const local = matchLanguage(tag);
    if (!supplied && !local) return english;
    const lang = supplied ? new Intl.Locale(tag).baseName : local!;
    const deadline = new Promise<null>(resolve => {
      timer = setTimeout(() => { abort.abort(); resolve(null); }, timeout);
    });
    const messages = await Promise.race([supplied ?? read(local!, abort.signal), deadline]);
    return validMessages(messages) ? { lang, messages } : english;
  } catch {
    return english;
  } finally {
    clearTimeout(timer);
  }
}

export function formatLabel(messages: Messages, key: string, values: readonly unknown[] = []): string {
  const format = Object.hasOwn(messages, key) ? messages[key] ?? key : key;
  if (!values.length) return format;
  // A replacement value is user content and may itself contain braces or dollar signs.
  return format.replace(/\{(\d+)\}/g, (token: string, digits: string) => {
    const index = Number(digits) - 1;
    return index >= 0 && index < values.length ? String(values[index] ?? '') : token;
  });
}

export function uiText(key: string): string {
  return formatLabel(current.messages, key);
}

export function uiFormat(parts: TemplateStringsArray, ...values: unknown[]): string {
  const key = parts.reduce((text, part, index) => text + '{' + index + '}' + part);
  return formatLabel(current.messages, key, values);
}

export async function loadLanguage(): Promise<void> {
  const host = (window as Window & { openArtifactsWhiteboardLanguage?: LanguageRequest['host'] }).openArtifactsWhiteboardLanguage;
  current = await dictionaryFor({ search: location.search, frameName: window === parent ? undefined : window.name, host }, async (tag, signal) => {
    const result = await fetch(`./locales/${tag}.json`, { signal, credentials: 'same-origin' });
    return result.ok ? result.json() : null;
  });
  document.documentElement.lang = current.lang;
  document.documentElement.dir = languageDirection(current.lang);
  document.title = uiText('Whiteboard');
}
