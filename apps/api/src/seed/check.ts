import {
  isBookCode,
  parsePassageRef,
  TRACKS,
  validateSeries,
  versesInChapter,
} from '@bibleapp/shared';
import type { SeedFile } from './studies';

/**
 * Problems that keep a seed file from being publishable as written: editor
 * errors and warnings, verses that do not exist and a missing track. Empty
 * means both series can be published once a reviewer approves them.
 */
export function seedFileIssues(seed: SeedFile): string[] {
  const issues: string[] = [];
  const tracks = seed.series.map((series) => series.track);
  for (const track of TRACKS) {
    const count = tracks.filter((item) => item === track).length;
    if (count !== 1) issues.push(`expected one ${track} series, found ${count}`);
  }

  for (const series of seed.series) {
    const label = series.track;
    // The topic id only matters to the database; any uuid satisfies the validator.
    const validation = validateSeries({
      ...series,
      topicId: '00000000-0000-4000-8000-000000000000',
    });
    for (const issue of validation.issues) {
      const where = [issue.day && `day ${issue.day}`, issue.block && `block ${issue.block}`]
        .filter(Boolean)
        .join(' ');
      issues.push(
        `${label} ${where}: ${issue.severity} ${issue.code} ${JSON.stringify(issue.params ?? {})}`,
      );
    }
    if (validation.completeLanguages.length !== 2) {
      issues.push(`${label}: complete languages ${validation.completeLanguages.join(',')}`);
    }

    series.days.forEach((day, dayIndex) => {
      for (const block of day.blocks) {
        for (const reference of block.passages) {
          const span = parsePassageRef(reference);
          if (!span || !isBookCode(span.bookCode)) continue;
          const last = versesInChapter(span.bookCode, span.endChapter);
          if (last === undefined || span.endVerse > last) {
            issues.push(
              `${label} day ${dayIndex + 1}: ${reference} goes past the end of the chapter`,
            );
          }
        }
      }
    });
  }
  return issues;
}
