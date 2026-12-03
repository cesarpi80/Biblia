import { describe, expect, it } from 'vitest';
import { seedFileIssues } from '../src/seed/check';
import { readSeedFile, SEED_TOPICS, seedFiles } from '../src/seed/studies';

describe('seed catalogue', () => {
  it('has one publishable file per non-sensitive topic, in both tracks and languages', async () => {
    const files = await seedFiles();
    const slugs: string[] = [];
    for (const file of files) {
      const seed = await readSeedFile(file);
      slugs.push(seed.topicSlug);
      expect({ file: file.pathname, issues: seedFileIssues(seed) }).toEqual({
        file: file.pathname,
        issues: [],
      });
    }
    const expected = SEED_TOPICS.filter((topic) => !('isSensitive' in topic)).map((t) => t.slug);
    expect(slugs.sort()).toEqual([...expected].sort());
  });

  it('never gives two series of the catalogue the same Spanish title', async () => {
    const titles = await Promise.all(
      (await seedFiles()).map(async (file) =>
        (await readSeedFile(file)).series.map((series) => series.title.es),
      ),
    );
    const flat = titles.flat();
    expect(new Set(flat).size).toBe(flat.length);
  });
});
