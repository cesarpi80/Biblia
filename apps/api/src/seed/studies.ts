import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { seriesDocumentSchema } from '@bibleapp/shared';
import { z } from 'zod';
import type { Db } from '../db';
import { EditorService } from '../studies/editor';

/** Initial catalogue (CLAUDE.md section 7). Sensitive topics lead to human help, not a study. */
export const SEED_TOPICS = [
  { slug: 'anxiety', nameEs: 'Ansiedad', nameEn: 'Anxiety', icon: 'cloud-rain', sortOrder: 10 },
  { slug: 'grief', nameEs: 'Duelo', nameEn: 'Grief', icon: 'heart-crack', sortOrder: 20 },
  { slug: 'debt', nameEs: 'Deudas', nameEn: 'Debt', icon: 'wallet', sortOrder: 30 },
  {
    slug: 'marriage',
    nameEs: 'Matrimonio',
    nameEn: 'Marriage',
    icon: 'heart-handshake',
    sortOrder: 40,
  },
  {
    slug: 'loneliness',
    nameEs: 'Soledad',
    nameEn: 'Loneliness',
    icon: 'user-round',
    sortOrder: 50,
  },
  { slug: 'work', nameEs: 'Trabajo', nameEn: 'Work', icon: 'briefcase', sortOrder: 60 },
  { slug: 'parenting', nameEs: 'Crianza', nameEn: 'Parenting', icon: 'baby', sortOrder: 70 },
  {
    slug: 'forgiveness',
    nameEs: 'Perdón',
    nameEn: 'Forgiveness',
    icon: 'hand-heart',
    sortOrder: 80,
  },
  {
    slug: 'self-harm',
    nameEs: 'Pensamientos de hacerme daño',
    nameEn: 'Thoughts of self-harm',
    icon: 'life-buoy',
    sortOrder: 900,
    isSensitive: true,
  },
  {
    slug: 'domestic-violence',
    nameEs: 'Violencia en el hogar',
    nameEn: 'Violence at home',
    icon: 'shield-alert',
    sortOrder: 910,
    isSensitive: true,
  },
] as const;

const seedFileSchema = z.object({
  topicSlug: z.string(),
  series: z.array(seriesDocumentSchema.omit({ topicId: true })),
});

export type SeedFile = z.infer<typeof seedFileSchema>;

// apps/api/prisma/seed-data, seen from src/seed (tsx) or from dist (production image).
const SEED_DIR = 'prisma/seed-data/';
const fromSource = new URL(`../../${SEED_DIR}`, import.meta.url);
const fromBuild = new URL(`../${SEED_DIR}`, import.meta.url);
export const SEED_DATA_DIR = existsSync(fromSource) ? fromSource : fromBuild;
export const ANXIETY_SERIES_FILE = new URL('anxiety-series.json', SEED_DATA_DIR);

/** Every series file of the initial catalogue, one per topic. */
export async function seedFiles(): Promise<URL[]> {
  const names = (await readdir(SEED_DATA_DIR)).filter((name) => name.endsWith('-series.json'));
  return names.sort().map((name) => new URL(name, SEED_DATA_DIR));
}

export async function readSeedFile(file: URL = ANXIETY_SERIES_FILE): Promise<SeedFile> {
  return seedFileSchema.parse(JSON.parse(await readFile(file, 'utf8')));
}

export interface SeedResult {
  topics: number;
  createdSeries: number;
  skippedSeries: number;
}

/**
 * Idempotent: topics are upserted by slug; a series is created as a global
 * draft only if no global series with the same Spanish title exists.
 * Only references are stored; the verses arrive from API.Bible after publishing.
 */
export async function seedStudies(
  db: Db,
  files: readonly URL[] = [ANXIETY_SERIES_FILE],
): Promise<SeedResult> {
  for (const topic of SEED_TOPICS) {
    const data = { isSensitive: false, ...topic };
    await db.topic.upsert({ where: { slug: topic.slug }, create: data, update: data });
  }

  // Drafts never trigger a sync or touch the budget, so the job queue is inert here.
  const editor = new EditorService({
    db,
    requiredPassages: () => Promise.resolve([]),
    hardLimit: 0,
    jobs: { enqueueBibleSync: () => Promise.resolve(), enqueueCommunity: () => Promise.resolve() },
  });

  let createdSeries = 0;
  let skippedSeries = 0;
  for (const file of files) {
    const seed = await readSeedFile(file);
    const topic = await db.topic.findUniqueOrThrow({ where: { slug: seed.topicSlug } });
    for (const series of seed.series) {
      const exists = await db.series.findFirst({
        where: {
          scope: 'global',
          topicId: topic.id,
          track: series.track,
          titleEs: series.title.es,
        },
      });
      if (exists) {
        skippedSeries += 1;
        continue;
      }
      const access = { scope: 'global' } as const;
      const id = await editor.create(access, null, { topicId: topic.id, track: series.track });
      await editor.save(access, id, { ...series, topicId: topic.id });
      createdSeries += 1;
    }
  }
  return { topics: SEED_TOPICS.length, createdSeries, skippedSeries };
}
