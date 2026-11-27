import type { Db } from '../db';
import { monthKey } from './constants';

/**
 * Monthly counter of real API.Bible calls. A call may only be made after
 * reserveCall() succeeds; the reservation is atomic, so concurrent callers can
 * never push the month past the hard limit.
 */
export class QuotaGuard {
  constructor(
    private readonly db: Db,
    private readonly hardLimit: number,
  ) {}

  get limit(): number {
    return this.hardLimit;
  }

  /** Counts one call for the month of `now`. Returns false when the limit is reached. */
  async reserveCall(now: Date): Promise<boolean> {
    const rows = await this.db.$queryRaw<{ count: number }[]>`
      INSERT INTO bible_api_calls (id, month, count, created_at, updated_at)
      VALUES (gen_random_uuid(), ${monthKey(now)}, 1, now(), now())
      ON CONFLICT (month) DO UPDATE
        SET count = bible_api_calls.count + 1, updated_at = now()
        WHERE bible_api_calls.count < ${this.hardLimit}
      RETURNING count`;
    return rows.length > 0 && this.hardLimit > 0;
  }

  async used(now: Date): Promise<number> {
    const row = await this.db.bibleApiCall.findUnique({ where: { month: monthKey(now) } });
    return row?.count ?? 0;
  }
}
