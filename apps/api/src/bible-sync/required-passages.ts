import type { Db } from '../db';
import type { Passage } from '../generated/prisma/client';

/** Passages the cache must hold: those used by published series. */
export type RequiredPassagesProvider = (db: Db) => Promise<Passage[]>;

/**
 * Phase 1 stand-in until series exist (Phase 2): every row in `passages` is
 * considered in use. Phase 2 replaces it with a query over published series.
 */
export const allPassagesProvider: RequiredPassagesProvider = (db) =>
  db.passage.findMany({ orderBy: { reference: 'asc' } });
