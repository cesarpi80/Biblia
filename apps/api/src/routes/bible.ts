import {
  adminMonthlyBooksResponseSchema,
  adminMonthlyPlanSchema,
  adminSummaryResponseSchema,
  badgesResponseSchema,
  bibleUsageResponseSchema,
  markReadingResponseSchema,
  monthKeySchema,
  monthlyBookResponseSchema,
  monthlyPlanInputSchema,
  monthlySummaryResponseSchema,
  passageReadQuerySchema,
  passageReadResponseSchema,
  passageViewsInputSchema,
  passageViewsResponseSchema,
  summaryDocumentSchema,
} from '@bibleapp/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { monthKey } from '../bible-sync/constants';
import { enqueueViews } from '../bible-sync/fums';
import type { JobQueue } from '../bible-sync/jobs';
import { MonthlyBookService } from '../bible-sync/monthly-book';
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
      items: await readPassages(deps.db, request.query.refs, request.query.language, deps.now()),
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

  async function adminLocale(userId: string) {
    const user = await deps.db.user.findUnique({ where: { id: userId }, select: { locale: true } });
    return user?.locale ?? 'es';
  }

  app.get(
    '/bible/monthly-book',
    {
      preHandler: app.authenticate,
      schema: { response: { 200: monthlyBookResponseSchema } },
    },
    async (request) => ({ book: await monthly.forUser(requireAuthUser(request).id, deps.now()) }),
  );

  const dayParams = z.object({ dayNumber: z.coerce.number().int().min(1).max(31) });
  for (const [method, read] of [
    ['post', true],
    ['delete', false],
  ] as const) {
    app[method](
      '/bible/monthly-book/days/:dayNumber/read',
      {
        preHandler: app.authenticate,
        schema: { params: dayParams, response: { 200: markReadingResponseSchema } },
      },
      async (request) =>
        monthly.mark(requireAuthUser(request).id, request.params.dayNumber, read, deps.now()),
    );
  }

  app.get(
    '/bible/monthly-book/summary',
    {
      preHandler: app.authenticate,
      schema: { response: { 200: monthlySummaryResponseSchema } },
    },
    async (request) => monthly.summaryForUser(requireAuthUser(request).id, deps.now()),
  );

  app.get(
    '/me/badges',
    {
      preHandler: app.authenticate,
      schema: { response: { 200: badgesResponseSchema } },
    },
    async (request) => ({ badges: await monthly.badges(requireAuthUser(request).id) }),
  );

  app.get(
    '/admin/monthly-books',
    {
      preHandler: app.authorize('super_admin'),
      schema: { response: { 200: adminMonthlyBooksResponseSchema } },
    },
    async (request) => {
      const currentMonth = monthKey(deps.now());
      const [budget, locale] = await Promise.all([
        budgetContext(),
        adminLocale(requireAuthUser(request).id),
      ]);
      return {
        items: await monthly.adminPlans(currentMonth, locale, budget.versions),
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
        body: monthlyPlanInputSchema,
        response: { 200: adminMonthlyPlanSchema },
      },
    },
    async (request) => {
      const { month } = request.params;
      const { books } = request.body;
      const budget = await budgetContext();
      const existing = await monthly.plan(month);
      const preview = { ...monthly.preview(month, books), summary: existing?.summary ?? null };
      if (budget.seriesWorstCase + monthly.calls(preview, budget.versions) > deps.quota.limit) {
        throw new AppError(409, 'errors.bibleBudgetExceeded');
      }
      await monthly.set(month, books, deps.now());
      await resyncIfCurrent(month);
      const locale = await adminLocale(requireAuthUser(request).id);
      const saved = (await monthly.adminPlans(month, locale, budget.versions)).find(
        (item) => item.month === month,
      );
      if (!saved) throw new AppError(404, 'errors.notFound');
      return saved;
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

  app.get(
    '/admin/monthly-books/:month/summary',
    {
      preHandler: app.authorize('super_admin'),
      schema: { params: monthParams, response: { 200: adminSummaryResponseSchema } },
    },
    async (request) => monthly.summaryForAdmin(request.params.month),
  );

  app.put(
    '/admin/monthly-books/:month/summary',
    {
      preHandler: app.authorize('super_admin'),
      schema: {
        params: monthParams,
        body: summaryDocumentSchema,
        response: { 200: adminSummaryResponseSchema },
      },
    },
    async (request) => {
      const summary = await monthly.saveSummary(
        request.params.month,
        request.body,
        requireAuthUser(request).id,
      );
      await resyncIfCurrent(request.params.month);
      return summary;
    },
  );

  for (const [action, status] of [
    ['publish', 'published'],
    ['unpublish', 'draft'],
  ] as const) {
    app.post(
      `/admin/monthly-books/:month/summary/${action}`,
      {
        preHandler: app.authorize('super_admin'),
        schema: { params: monthParams, response: { 200: adminSummaryResponseSchema } },
      },
      async (request) => {
        const budget = await budgetContext();
        const summary = await monthly.setSummaryStatus(request.params.month, status, deps.now(), {
          versions: budget.versions,
          available: deps.quota.limit - budget.seriesWorstCase,
        });
        await resyncIfCurrent(request.params.month);
        return summary;
      },
    );
  }

  return Promise.resolve();
};
