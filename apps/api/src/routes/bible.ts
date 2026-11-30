import {
  adminMonthlyBooksResponseSchema,
  bibleUsageResponseSchema,
  monthKeySchema,
  monthlyBookInputSchema,
  monthlyBookResponseSchema,
  monthlyBookSchema,
  passageReadQuerySchema,
  passageReadResponseSchema,
  passageViewsInputSchema,
  passageViewsResponseSchema,
} from '@bibleapp/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { monthKey } from '../bible-sync/constants';
import { enqueueViews } from '../bible-sync/fums';
import type { JobQueue } from '../bible-sync/jobs';
import { MonthlyBookService, monthlyBookCalls } from '../bible-sync/monthly-book';
import { readPassages } from '../bible-sync/reader';
import { bibleUsage, type UsageDeps } from '../bible-sync/usage';
import { AppError } from '../errors';
import { requireAuthUser } from '../plugins/auth';

export interface BibleRoutesOptions extends UsageDeps {
  jobs: JobQueue;
  now: () => Date;
}

/** Worst-case calls per study pair in a month (two refreshes in a 31-day month). */
const WORST_CASE_CALLS_PER_PAIR = 2;

/** Scripture is served only from our cache; these routes never call API.Bible. */
export const bibleRoutes: FastifyPluginAsyncZod<BibleRoutesOptions> = (app, deps) => {
  app.get(
    '/bible/passages',
    {
      preHandler: app.authenticate,
      schema: { querystring: passageReadQuerySchema, response: { 200: passageReadResponseSchema } },
    },
    async (request) => ({
      items: await readPassages(deps.db, request.query.refs, request.query.version, deps.now()),
    }),
  );

  app.post(
    '/bible/views',
    {
      preHandler: app.authenticate,
      schema: { body: passageViewsInputSchema, response: { 202: passageViewsResponseSchema } },
    },
    async (request, reply) => {
      const { id } = requireAuthUser(request);
      const queued = await enqueueViews(deps.db, id, request.body);
      return reply.status(202).send({ queued });
    },
  );

  app.get(
    '/admin/bible/usage',
    {
      preHandler: app.authorize('super_admin'),
      schema: { response: { 200: bibleUsageResponseSchema } },
    },
    () => bibleUsage(deps, deps.now()),
  );

  const monthly = new MonthlyBookService(deps.db);
  const monthParams = z.object({ month: monthKeySchema });

  async function budgetContext() {
    const [studies, activeVersions] = await Promise.all([
      deps.requiredPassages(deps.db),
      deps.db.bibleVersion.count({ where: { active: true } }),
    ]);
    const versions = activeVersions || 2;
    return { versions, seriesWorstCase: studies.length * versions * WORST_CASE_CALLS_PER_PAIR };
  }

  /** Changing the current month's book moves the cache at once instead of at 03:00 UTC. */
  async function resyncIfCurrent(month: string): Promise<void> {
    if (month === monthKey(deps.now())) await deps.jobs.enqueueBibleSync({ kind: 'manual' });
  }

  app.get(
    '/bible/monthly-book',
    {
      preHandler: app.authenticate,
      schema: { response: { 200: monthlyBookResponseSchema } },
    },
    async () => ({ book: await monthly.current(deps.now()) }),
  );

  app.get(
    '/admin/monthly-books',
    {
      preHandler: app.authorize('super_admin'),
      schema: { response: { 200: adminMonthlyBooksResponseSchema } },
    },
    async () => {
      const currentMonth = monthKey(deps.now());
      const [books, budget] = await Promise.all([monthly.fromMonth(currentMonth), budgetContext()]);
      return {
        items: books.map((book) => ({
          ...book,
          estimatedCalls: monthlyBookCalls(book, budget.versions),
        })),
        currentMonth,
        hardLimit: deps.quota.limit,
        seriesWorstCase: budget.seriesWorstCase,
      };
    },
  );

  app.put(
    '/admin/monthly-books/:month',
    {
      preHandler: app.authorize('super_admin'),
      schema: {
        params: monthParams,
        body: monthlyBookInputSchema,
        response: { 200: monthlyBookSchema },
      },
    },
    async (request) => {
      const { month } = request.params;
      const budget = await budgetContext();
      const calls = monthlyBookCalls(
        monthly.preview(month, request.body.bookCode),
        budget.versions,
      );
      if (budget.seriesWorstCase + calls > deps.quota.limit) {
        throw new AppError(409, 'errors.bibleBudgetExceeded');
      }
      const book = await monthly.set(month, request.body.bookCode, deps.now());
      await resyncIfCurrent(month);
      return book;
    },
  );

  app.delete(
    '/admin/monthly-books/:month',
    {
      preHandler: app.authorize('super_admin'),
      schema: { params: monthParams, response: { 204: z.null() } },
    },
    async (request, reply) => {
      await monthly.remove(request.params.month, deps.now());
      await resyncIfCurrent(request.params.month);
      return reply.status(204).send(null);
    },
  );

  return Promise.resolve();
};
