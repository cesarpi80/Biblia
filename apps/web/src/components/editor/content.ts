import type { BlockType, EditorBlock, Locale, SeriesDocument } from '@bibleapp/shared';

export type FieldKind = 'line' | 'long' | 'options';

export interface FieldSpec {
  key: 'text' | 'intro' | 'title' | 'body' | 'question' | 'answer' | 'options' | 'prompt';
  kind: FieldKind;
}

/** Editable fields of each block type, mirroring blockContentSchemas in @bibleapp/shared. */
export const BLOCK_FIELDS: Record<BlockType, readonly FieldSpec[]> = {
  hook: [{ key: 'text', kind: 'long' }],
  passage: [{ key: 'intro', kind: 'line' }],
  insight: [
    { key: 'title', kind: 'line' },
    { key: 'body', kind: 'long' },
  ],
  reveal: [
    { key: 'question', kind: 'line' },
    { key: 'answer', kind: 'long' },
  ],
  choice: [
    { key: 'question', kind: 'line' },
    { key: 'options', kind: 'options' },
  ],
  journal: [{ key: 'prompt', kind: 'line' }],
  compare: [{ key: 'question', kind: 'line' }],
  action: [{ key: 'text', kind: 'long' }],
  prayer: [{ key: 'text', kind: 'long' }],
  memory: [{ key: 'intro', kind: 'line' }],
  connect: [{ key: 'text', kind: 'long' }],
};

function asRecord(content: unknown): Record<string, unknown> {
  return typeof content === 'object' && content !== null && !Array.isArray(content)
    ? (content as Record<string, unknown>)
    : {};
}

/** Text shown in an input; choice options are edited one per line. */
export function readField(content: unknown, field: FieldSpec): string {
  const value = asRecord(content)[field.key];
  if (field.kind === 'options') {
    return Array.isArray(value) ? value.filter((item) => typeof item === 'string').join('\n') : '';
  }
  return typeof value === 'string' ? value : '';
}

export function writeField(content: unknown, field: FieldSpec, value: string): unknown {
  return {
    ...asRecord(content),
    [field.key]: field.kind === 'options' ? value.split('\n') : value,
  };
}

export function emptyContent(type: BlockType): Record<string, unknown> {
  return Object.fromEntries(
    BLOCK_FIELDS[type].map((field) => [field.key, field.kind === 'options' ? [] : '']),
  );
}

export function newBlock(type: BlockType, passageCount: number): EditorBlock {
  return {
    type,
    content: { es: emptyContent(type), en: emptyContent(type) },
    passages: Array.from({ length: passageCount }, () => ''),
  };
}

/** What gets validated and saved: blank option lines and blank optional intros are dropped. */
function cleanContent(content: unknown): unknown {
  if (content === null) return null;
  const record = { ...asRecord(content) };
  if (Array.isArray(record.options)) {
    record.options = record.options.filter(
      (item): item is string => typeof item === 'string' && item.trim() !== '',
    );
  }
  if (record.intro === '') delete record.intro;
  return record;
}

/** Trims references and drops empty optional fields, as the validator expects. */
export function normalizeBlock(block: EditorBlock): EditorBlock {
  return {
    ...block,
    passages: block.passages.map((reference) => reference.trim()),
    content: { es: cleanContent(block.content.es), en: cleanContent(block.content.en) },
  };
}

export function normalizeDocument(doc: SeriesDocument): SeriesDocument {
  return {
    ...doc,
    days: doc.days.map((day) => ({ ...day, blocks: day.blocks.map(normalizeBlock) })),
  };
}

export function contentFor(block: EditorBlock, locale: Locale): Record<string, unknown> {
  return asRecord(block.content[locale]);
}
