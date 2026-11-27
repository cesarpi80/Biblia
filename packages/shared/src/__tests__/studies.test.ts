import { describe, expect, it } from 'vitest';
import {
  type EditorBlock,
  type EditorDay,
  type SeriesDocument,
  validateSeries,
} from '../schemas/studies';

const both = <T>(value: T) => ({ es: value, en: value });

function block(type: EditorBlock['type'], passages: string[] = [], content?: unknown): EditorBlock {
  const defaults: Record<EditorBlock['type'], unknown> = {
    hook: { text: 'Hook' },
    passage: {},
    insight: { title: 'Idea', body: 'Body' },
    reveal: { question: 'Q', answer: 'A' },
    choice: { question: 'Q', options: ['A', 'B'] },
    journal: { prompt: 'P' },
    compare: { question: 'Q' },
    action: { text: 'Do it' },
    prayer: { text: 'Pray' },
    memory: {},
    connect: { text: 'Talk' },
  };
  return { type, passages, content: both(content ?? defaults[type]) };
}

function day(closing: EditorBlock): EditorDay {
  return {
    title: both('Day'),
    minutes: 10,
    blocks: [
      block('hook'),
      block('passage', ['MAT.6.25-MAT.6.34']),
      block('insight'),
      block('choice'),
      block('passage', ['PHP.4.6-PHP.4.7']),
      block('compare', ['PSA.23.1-PSA.23.6', 'JHN.14.27-JHN.14.27']),
      block('journal'),
      block('action'),
      closing,
    ],
  };
}

function exploringSeries(): SeriesDocument {
  return {
    topicId: '00000000-0000-4000-8000-000000000000',
    track: 'exploring',
    title: both('Title'),
    summary: both('Summary'),
    days: [
      day(block('memory', ['PHP.4.6-PHP.4.6'])),
      day(block('memory', ['PHP.4.6-PHP.4.6'])),
      day(block('memory', ['PHP.4.6-PHP.4.6'])),
      day(block('memory', ['PHP.4.6-PHP.4.6'])),
      day(block('connect')),
    ],
  };
}

const codes = (doc: SeriesDocument) => validateSeries(doc).issues.map((issue) => issue.code);

describe('validateSeries', () => {
  it('accepts a series that follows every rule', () => {
    const result = validateSeries(exploringSeries());
    expect(result.issues).toEqual([]);
    expect(result.canPublish).toBe(true);
    expect(result.completeLanguages).toEqual(['es', 'en']);
    expect(result.passages).toHaveLength(5);
  });

  it('requires 5 to 7 days', () => {
    const doc = exploringSeries();
    doc.days = doc.days.slice(1);
    expect(codes(doc)).toContain('daysCount');
  });

  it('requires 8 to 12 minutes per day', () => {
    const doc = exploringSeries();
    doc.days[0] = { ...day(block('memory', ['PHP.4.6-PHP.4.6'])), minutes: 15 };
    expect(validateSeries(doc).issues).toContainEqual(
      expect.objectContaining({ code: 'dayMinutes', day: 1 }),
    );
  });

  it('requires 4 to 6 distinct passages with both testaments each day', () => {
    const doc = exploringSeries();
    doc.days[1] = {
      title: both('Day'),
      minutes: 10,
      blocks: [
        block('hook'),
        block('passage', ['MAT.6.25-MAT.6.34']),
        block('memory', ['MAT.6.33-MAT.6.33']),
      ],
    };
    const result = codes(doc);
    expect(result).toContain('dayPassagesCount');
    expect(result).toContain('dayNeedsOldTestament');
  });

  it('rejects passages over 20 verses and warns over 12', () => {
    const doc = exploringSeries();
    const first = doc.days[0];
    if (!first) throw new Error();
    first.blocks[1] = block('passage', ['PSA.119.1-PSA.119.21']);
    first.blocks[4] = block('passage', ['PSA.119.1-PSA.119.15']);
    const issues = validateSeries(doc).issues;
    expect(issues).toContainEqual(
      expect.objectContaining({ code: 'passageTooLong', severity: 'error' }),
    );
    expect(issues).toContainEqual(
      expect.objectContaining({ code: 'passageLong', severity: 'warning' }),
    );
  });

  it('rejects ranges across chapters and malformed references', () => {
    const doc = exploringSeries();
    const first = doc.days[0];
    if (!first) throw new Error();
    first.blocks[1] = block('passage', ['PHP.3.20-PHP.4.1']);
    first.blocks[4] = block('passage', ['nonsense']);
    expect(codes(doc)).toEqual(expect.arrayContaining(['passageCrossChapter', 'passageInvalid']));
  });

  it('requires compare to put the Old Testament first and the New second', () => {
    const doc = exploringSeries();
    const first = doc.days[0];
    if (!first) throw new Error();
    first.blocks[5] = block('compare', ['JHN.14.27-JHN.14.27', 'PSA.23.1-PSA.23.6']);
    expect(codes(doc)).toContain('compareNeedsOtAndNt');
  });

  it('keeps prayer for growing and connect for exploring', () => {
    const exploring = exploringSeries();
    exploring.days[0] = day(block('prayer'));
    expect(codes(exploring)).toContain('prayerOnlyGrowing');

    const growing = { ...exploringSeries(), track: 'growing' as const };
    expect(codes(growing)).toContain('connectOnlyExploring');
  });

  it('requires connect on the last exploring day', () => {
    const doc = exploringSeries();
    doc.days[4] = day(block('memory', ['PHP.4.6-PHP.4.6']));
    expect(codes(doc)).toContain('exploringLastDayNeedsConnect');
  });

  it('publishes with one complete language and warns about the other', () => {
    const doc = exploringSeries();
    doc.title = { es: 'Título', en: '' };
    const result = validateSeries(doc);
    expect(result.completeLanguages).toEqual(['es']);
    expect(result.canPublish).toBe(true);
    expect(result.issues).toContainEqual(
      expect.objectContaining({ code: 'languageIncomplete', params: { language: 'en' } }),
    );
  });

  it('cannot publish without any complete language', () => {
    const doc = exploringSeries();
    const first = doc.days[0];
    if (!first) throw new Error();
    first.blocks[0] = { type: 'hook', passages: [], content: { es: { text: '' }, en: null } };
    const result = validateSeries(doc);
    expect(result.canPublish).toBe(false);
    expect(codes(doc)).toContain('noCompleteLanguage');
  });

  it('warns when a day does not start with a hook or end with a closing block', () => {
    const doc = exploringSeries();
    const first = doc.days[0];
    if (!first) throw new Error();
    first.blocks = [
      ...first.blocks.slice(1, -1),
      block('hook'),
      block('memory', ['PHP.4.6-PHP.4.6']),
    ].reverse();
    expect(codes(doc)).toEqual(expect.arrayContaining(['dayOrderStart', 'dayOrderEnd']));
  });
});
