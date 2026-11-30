/**
 * Turns the passage content returned by API.Bible (`content-type=json`) into
 * paragraphs of verse-numbered segments for display.
 *
 * API.Bible's JSON is a tree of `{ type: 'tag', name, attrs: { style }, items }`
 * and `{ type: 'text', text }` nodes: `para` tags are paragraphs and `verse`
 * tags (style `v`) carry the verse number. The real format must be confirmed
 * with the first real call, so this reader is tolerant: unknown shapes are
 * walked for text, and a plain string is accepted as one paragraph.
 */

export interface ScriptureSegment {
  /** Verse number that starts at this segment, if any. */
  verse?: string;
  text: string;
}

export type ScriptureParagraph = ScriptureSegment[];

type Node = Record<string, unknown>;

const isNode = (value: unknown): value is Node =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const style = (node: Node): string | undefined => {
  const attrs = node.attrs;
  return isNode(attrs) && typeof attrs.style === 'string' ? attrs.style : undefined;
};

const childrenOf = (node: Node): unknown[] => (Array.isArray(node.items) ? node.items : []);

function collectText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(collectText).join('');
  if (!isNode(value)) return '';
  if (typeof value.text === 'string') return value.text;
  return childrenOf(value).map(collectText).join('');
}

const stripTags = (html: string): string =>
  html
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export function scriptureParagraphs(content: unknown): ScriptureParagraph[] {
  if (typeof content === 'string') {
    const text = stripTags(content);
    return text ? [[{ text }]] : [];
  }

  const paragraphs: ScriptureParagraph[] = [];
  let current: ScriptureParagraph = [];
  let pendingVerse: string | undefined;

  const flush = () => {
    const cleaned = current
      .map((segment) => ({ ...segment, text: segment.text.replace(/\s+/g, ' ') }))
      .filter((segment) => segment.text.trim() !== '' || segment.verse);
    if (cleaned.length > 0) {
      const first = cleaned[0];
      if (first) first.text = first.text.trimStart();
      paragraphs.push(cleaned);
    }
    current = [];
  };

  const pushText = (text: string) => {
    if (!text) return;
    if (pendingVerse !== undefined) {
      current.push({ verse: pendingVerse, text });
      pendingVerse = undefined;
    } else {
      const last = current[current.length - 1];
      if (last) last.text += text;
      else current.push({ text });
    }
  };

  const walk = (value: unknown) => {
    if (Array.isArray(value)) {
      value.forEach(walk);
      return;
    }
    if (typeof value === 'string') {
      pushText(value);
      return;
    }
    if (!isNode(value)) return;

    if (value.name === 'verse' || style(value) === 'v') {
      const number = collectText(value).trim() || (isNode(value.attrs) ? value.attrs.number : '');
      pendingVerse = typeof number === 'string' ? number : undefined;
      return;
    }
    if (value.name === 'para') {
      flush();
      childrenOf(value).forEach(walk);
      flush();
      return;
    }
    // Notes and titles are excluded by the request parameters; skip any that slip through.
    if (value.name === 'note' || (value.name === 'char' && style(value) === 'f')) return;
    if (typeof value.text === 'string') {
      pushText(value.text);
      return;
    }
    childrenOf(value).forEach(walk);
  };

  walk(content);
  flush();
  return paragraphs;
}

/** All the words of a passage on one line, e.g. for the memory-verse practice. */
export function scripturePlainText(content: unknown): string {
  return scriptureParagraphs(content)
    .flatMap((paragraph) => paragraph.map((segment) => segment.text))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Words in a passage, to time the readings. Only the number is ever stored. */
export function scriptureWordCount(content: unknown): number {
  const text = scripturePlainText(content);
  return text ? text.split(' ').length : 0;
}
