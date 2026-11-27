import type { Db } from '../db';
import type { Passage } from '../generated/prisma/client';

/** Passages the cache must hold: those used by published series. */
export type RequiredPassagesProvider = (db: Db) => Promise<Passage[]>;

/** Passages cited by any block of a published series. */
export const publishedSeriesPassagesProvider: RequiredPassagesProvider = (db) =>
  db.passage.findMany({
    where: { blocks: { some: { block: { day: { series: { status: 'published' } } } } } },
    orderBy: { reference: 'asc' },
  });

/** Every row in `passages`; used by tests that exercise the sync without series. */
export const allPassagesProvider: RequiredPassagesProvider = (db) =>
  db.passage.findMany({ orderBy: { reference: 'asc' } });
