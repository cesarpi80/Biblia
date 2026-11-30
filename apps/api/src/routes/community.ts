import {
  type Announcement,
  announcementInputSchema,
  announcementSchema,
  announcementsQuerySchema,
  announcementsResponseSchema,
  type ChurchEvent,
  churchEventSchema,
  connectChannelInputSchema,
  connectChannelResponseSchema,
  containsBlockedWords,
  contactRequestsResponseSchema,
  eventInputSchema,
  eventsQuerySchema,
  eventsResponseSchema,
  prayerInputSchema,
  type PrayerRequest,
  prayerRequestSchema,
  prayersQuerySchema,
  prayersResponseSchema,
  reportInputSchema,
  reportsResponseSchema,
  resolveReportInputSchema,
  sermonsResponseSchema,
  setContactStatusInputSchema,
  setPrayerStatusInputSchema,
  setSermonHiddenInputSchema,
} from '@bibleapp/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { JobQueue } from '../bible-sync/jobs';
import type { ChurchService } from '../community/churches';
import { type ChurchContext, requireChurchContext } from '../community/plugin';
import type { ChurchDb } from '../community/scope';
import type { SermonService } from '../community/sermons';
import {
  keyBelongsTo,
  parseChannelInput,
  type YouTubeClient,
  YouTubeError,
} from '../community/services';
import type { Sealer } from '../crypto/sealed';
import type { Db } from '../db';
import { AppError, forbidden } from '../errors';
import type { Prisma } from '../generated/prisma/client';

export interface CommunityRoutesOptions {
  db: Db;
  churches: ChurchService;
  sermons: SermonService;
  youtube: YouTubeClient;
  sealer: Sealer;
  jobs: JobQueue;
  now: () => Date;
}

const idParams = z.object({ id: z.uuid() });
const notFound = (): AppError => new AppError(404, 'errors.notFound');
const DAY = 24 * 60 * 60 * 1000;

type AnnouncementRow = Prisma.AnnouncementGetPayload<{
  include: { author: { select: { displayName: true } } };
}>;
type PrayerRow = Prisma.PrayerRequestGetPayload<{
  include: { user: { select: { displayName: true } }; reactions: { select: { userId: true } } };
}>;

const toEvent = (event: Prisma.EventGetPayload<object>): ChurchEvent => ({
  id: event.id,
  title: event.title,
  description: event.description,
  location: event.location,
  startsAt: event.startsAt.toISOString(),
  endsAt: event.endsAt.toISOString(),
  allDay: event.allDay,
});

export const communityRoutes: FastifyPluginAsyncZod<CommunityRoutesOptions> = (
  app,
  { db, churches, sermons, youtube, sealer, jobs, now },
) => {
  const pastor = { preHandler: app.requireChurch('pastor') };
  const staff = { preHandler: app.requireChurch('pastor', 'leader') };
  const anyMember = { preHandler: app.requireChurch('pastor', 'leader', 'member') };
  const isStaff = (context: ChurchContext) =>
    context.role === 'pastor' || context.role === 'leader';

  // -------------------------------------------------------------------------
  // Announcements
  // -------------------------------------------------------------------------

  const toAnnouncement = async (row: AnnouncementRow): Promise<Announcement> => ({
    id: row.id,
    title: row.title,
    body: row.body,
    imageKey: row.imageKey,
    imageUrl: await churches.signedUrl(row.imageKey),
    pinned: row.pinned,
    publishAt: row.publishAt.toISOString(),
    expiresAt: row.expiresAt?.toISOString() ?? null,
    authorName: row.author?.displayName ?? null,
  });

  const announcementData = (
    context: ChurchContext,
    input: z.infer<typeof announcementInputSchema>,
  ) => {
    if (input.imageKey && !keyBelongsTo(input.imageKey, context.church.id)) {
      throw new AppError(400, 'errors.validation');
    }
    return {
      title: input.title,
      body: input.body,
      imageKey: input.imageKey,
      pinned: input.pinned,
      publishAt: input.publishAt ? new Date(input.publishAt) : now(),
      expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
    };
  };

  app.get(
    '/church/announcements',
    {
      ...anyMember,
      schema: {
        querystring: announcementsQuerySchema,
        response: { 200: announcementsResponseSchema },
      },
    },
    async (request) => {
      const context = requireChurchContext(request);
      const all = request.query.all === 'true' && isStaff(context);
      const current = now();
      const rows = await context.db.announcement.findMany({
        where: all
          ? {}
          : {
              publishAt: { lte: current },
              OR: [{ expiresAt: null }, { expiresAt: { gt: current } }],
            },
        include: { author: { select: { displayName: true } } },
        orderBy: [{ pinned: 'desc' }, { publishAt: 'desc' }],
        take: all ? 200 : 50,
      });
      return { announcements: await Promise.all(rows.map(toAnnouncement)) };
    },
  );

  app.post(
    '/church/announcements',
    { ...staff, schema: { body: announcementInputSchema, response: { 201: announcementSchema } } },
    async (request, reply) => {
      const context = requireChurchContext(request);
      const data = announcementData(context, request.body);
      const row = await context.db.announcement.create({
        data: { ...data, churchId: context.church.id, authorId: context.userId },
        include: { author: { select: { displayName: true } } },
      });
      // Notify now rather than on the next 5-minute tick.
      if (row.publishAt <= now()) await jobs.enqueueCommunity({ kind: 'tick' });
      return reply.status(201).send(await toAnnouncement(row));
    },
  );

  app.put(
    '/church/announcements/:id',
    {
      ...staff,
      schema: {
        params: idParams,
        body: announcementInputSchema,
        response: { 200: announcementSchema },
      },
    },
    async (request) => {
      const context = requireChurchContext(request);
      const existing = await context.db.announcement.findFirst({
        where: { id: request.params.id },
      });
      if (!existing) throw notFound();
      const row = await context.db.announcement.update({
        where: { id: existing.id },
        data: announcementData(context, request.body),
        include: { author: { select: { displayName: true } } },
      });
      return toAnnouncement(row);
    },
  );

  app.delete(
    '/church/announcements/:id',
    { ...staff, schema: { params: idParams, response: { 204: z.null() } } },
    async (request, reply) => {
      const { db: scoped } = requireChurchContext(request);
      const deleted = await scoped.announcement.deleteMany({ where: { id: request.params.id } });
      if (deleted.count === 0) throw notFound();
      return reply.status(204).send(null);
    },
  );

  // -------------------------------------------------------------------------
  // Events
  // -------------------------------------------------------------------------

  app.get(
    '/church/events',
    {
      ...anyMember,
      schema: { querystring: eventsQuerySchema, response: { 200: eventsResponseSchema } },
    },
    async (request) => {
      const { db: scoped } = requireChurchContext(request);
      const from = request.query.from
        ? new Date(request.query.from)
        : new Date(now().getTime() - DAY);
      const rows = await scoped.event.findMany({
        where: {
          endsAt: { gte: from },
          ...(request.query.to ? { startsAt: { lte: new Date(request.query.to) } } : {}),
        },
        orderBy: { startsAt: 'asc' },
        take: 200,
      });
      return { events: rows.map(toEvent) };
    },
  );

  const eventData = (input: z.infer<typeof eventInputSchema>) => ({
    title: input.title,
    description: input.description,
    location: input.location,
    startsAt: new Date(input.startsAt),
    endsAt: new Date(input.endsAt),
    allDay: input.allDay,
  });

  app.post(
    '/church/events',
    { ...staff, schema: { body: eventInputSchema, response: { 201: churchEventSchema } } },
    async (request, reply) => {
      const context = requireChurchContext(request);
      const row = await context.db.event.create({
        data: { ...eventData(request.body), churchId: context.church.id, authorId: context.userId },
      });
      return reply.status(201).send(toEvent(row));
    },
  );

  app.put(
    '/church/events/:id',
    {
      ...staff,
      schema: { params: idParams, body: eventInputSchema, response: { 200: churchEventSchema } },
    },
    async (request) => {
      const { db: scoped } = requireChurchContext(request);
      const existing = await scoped.event.findFirst({ where: { id: request.params.id } });
      if (!existing) throw notFound();
      const data = eventData(request.body);
      const moved = data.startsAt.getTime() !== existing.startsAt.getTime();
      const row = await scoped.event.update({
        where: { id: existing.id },
        // A new start time gets fresh reminders.
        data: { ...data, ...(moved ? { reminded24h: false, reminded1h: false } : {}) },
      });
      return toEvent(row);
    },
  );

  app.delete(
    '/church/events/:id',
    { ...staff, schema: { params: idParams, response: { 204: z.null() } } },
    async (request, reply) => {
      const { db: scoped } = requireChurchContext(request);
      const deleted = await scoped.event.deleteMany({ where: { id: request.params.id } });
      if (deleted.count === 0) throw notFound();
      return reply.status(204).send(null);
    },
  );

  // -------------------------------------------------------------------------
  // Prayer requests (bodies encrypted at rest)
  // -------------------------------------------------------------------------

  const prayerInclude = {
    user: { select: { displayName: true } },
    reactions: { select: { userId: true } },
  } as const;

  const toPrayer = (row: PrayerRow, viewerId: string): PrayerRequest => {
    const isMine = row.userId === viewerId;
    const body = sealer.open(row.body);
    return {
      id: row.id,
      body: typeof body === 'string' ? body : '',
      visibility: row.visibility,
      anonymous: row.anonymous,
      status: row.status,
      authorName: row.anonymous && !isMine ? null : row.user.displayName,
      isMine,
      prayingCount: row.reactions.length,
      iAmPraying: row.reactions.some((reaction) => reaction.userId === viewerId),
      createdAt: row.createdAt.toISOString(),
    };
  };

  /** Who may see a request: everyone for shared ones, the pastor and the author for private ones. */
  const canSee = (
    context: ChurchContext,
    row: { userId: string; visibility: string; status: string },
  ) => {
    if (row.userId === context.userId) return true;
    if (row.visibility === 'pastor_only') return context.role === 'pastor';
    return row.status !== 'hidden' || isStaff(context);
  };

  const findVisiblePrayer = async (context: ChurchContext, id: string): Promise<PrayerRow> => {
    const row = await context.db.prayerRequest.findFirst({ where: { id }, include: prayerInclude });
    if (!row || !canSee(context, row)) throw notFound();
    return row;
  };

  app.get(
    '/church/prayers',
    {
      ...anyMember,
      schema: { querystring: prayersQuerySchema, response: { 200: prayersResponseSchema } },
    },
    async (request) => {
      const context = requireChurchContext(request);
      const { scope, includeHidden } = request.query;
      const statuses =
        includeHidden === 'true' && isStaff(context)
          ? (['open', 'answered', 'hidden'] as const)
          : (['open', 'answered'] as const);
      let where: Prisma.PrayerRequestWhereInput;
      if (scope === 'mine') {
        where = { userId: context.userId };
      } else if (scope === 'private') {
        if (context.role !== 'pastor') throw forbidden();
        where = { visibility: 'pastor_only', status: { in: [...statuses] } };
      } else {
        where = { visibility: 'church', status: { in: [...statuses] } };
      }
      const rows = await context.db.prayerRequest.findMany({
        where,
        include: prayerInclude,
        orderBy: { createdAt: 'desc' },
        take: 100,
      });
      return { prayers: rows.map((row) => toPrayer(row, context.userId)) };
    },
  );

  app.post(
    '/church/prayers',
    { ...anyMember, schema: { body: prayerInputSchema, response: { 201: prayerRequestSchema } } },
    async (request, reply) => {
      const context = requireChurchContext(request);
      if (containsBlockedWords(request.body.body)) throw new AppError(400, 'errors.contentBlocked');
      const row = await context.db.prayerRequest.create({
        data: {
          churchId: context.church.id,
          userId: context.userId,
          body: sealer.seal(request.body.body),
          visibility: request.body.visibility,
          anonymous: request.body.anonymous,
        },
        include: prayerInclude,
      });
      if (row.visibility === 'pastor_only') {
        await jobs.enqueueCommunity({
          kind: 'pastors',
          churchId: context.church.id,
          event: 'privatePrayer',
        });
      }
      return reply.status(201).send(toPrayer(row, context.userId));
    },
  );

  app.post(
    '/church/prayers/:id/praying',
    { ...anyMember, schema: { params: idParams, response: { 200: prayerRequestSchema } } },
    async (request) => {
      const context = requireChurchContext(request);
      const row = await findVisiblePrayer(context, request.params.id);
      const mine = row.reactions.some((reaction) => reaction.userId === context.userId);
      if (mine) {
        await context.db.prayerReaction.deleteMany({
          where: { requestId: row.id, userId: context.userId },
        });
      } else {
        await context.db.prayerReaction.create({
          data: { churchId: context.church.id, requestId: row.id, userId: context.userId },
        });
      }
      return toPrayer(await findVisiblePrayer(context, row.id), context.userId);
    },
  );

  /**
   * Pastors moderate everything; leaders moderate shared requests; authors may
   * mark their own as answered or reopen them, but not unhide them.
   */
  app.patch(
    '/church/prayers/:id/status',
    {
      ...anyMember,
      schema: {
        params: idParams,
        body: setPrayerStatusInputSchema,
        response: { 200: prayerRequestSchema },
      },
    },
    async (request) => {
      const context = requireChurchContext(request);
      const row = await findVisiblePrayer(context, request.params.id);
      const { status } = request.body;
      const moderator =
        context.role === 'pastor' || (context.role === 'leader' && row.visibility === 'church');
      const author =
        row.userId === context.userId && status !== 'hidden' && row.status !== 'hidden';
      if (!moderator && !author) throw forbidden();
      await context.db.prayerRequest.update({ where: { id: row.id }, data: { status } });
      return toPrayer(await findVisiblePrayer(context, row.id), context.userId);
    },
  );

  app.delete(
    '/church/prayers/:id',
    { ...anyMember, schema: { params: idParams, response: { 204: z.null() } } },
    async (request, reply) => {
      const context = requireChurchContext(request);
      const row = await findVisiblePrayer(context, request.params.id);
      if (row.userId !== context.userId && context.role !== 'pastor') throw forbidden();
      await context.db.prayerRequest.deleteMany({ where: { id: row.id } });
      return reply.status(204).send(null);
    },
  );

  // -------------------------------------------------------------------------
  // Sermons
  // -------------------------------------------------------------------------

  app.get(
    '/church/sermons',
    {
      ...anyMember,
      schema: {
        querystring: z.object({ all: z.enum(['true', 'false']).optional() }),
        response: { 200: sermonsResponseSchema },
      },
    },
    async (request) => {
      const context = requireChurchContext(request);
      const all = request.query.all === 'true' && isStaff(context);
      const rows = await context.db.sermon.findMany({
        where: all ? {} : { hidden: false },
        orderBy: { publishedAt: 'desc' },
        take: 50,
      });
      return {
        sermons: rows.map((row) => ({
          id: row.id,
          youtubeVideoId: row.youtubeVideoId,
          title: row.title,
          thumbnailUrl: row.thumbnailUrl,
          publishedAt: row.publishedAt.toISOString(),
          hidden: row.hidden,
        })),
      };
    },
  );

  app.post(
    '/church/sermons/channel',
    {
      ...pastor,
      schema: { body: connectChannelInputSchema, response: { 200: connectChannelResponseSchema } },
    },
    async (request) => {
      const context = requireChurchContext(request);
      const input = parseChannelInput(request.body.url);
      if (!input) throw new AppError(400, 'errors.youtubeChannelNotFound');
      let channel: { channelId: string; title: string } | null;
      try {
        channel = await youtube.resolveChannel(input);
      } catch (error) {
        if (error instanceof YouTubeError) throw new AppError(503, 'errors.youtubeUnavailable');
        throw error;
      }
      if (!channel) throw new AppError(404, 'errors.youtubeChannelNotFound');
      await db.church.update({
        where: { id: context.church.id },
        data: { youtubeChannelId: channel.channelId },
      });
      let imported = 0;
      try {
        imported = await sermons.syncChurch(context.church.id);
      } catch (error) {
        // The channel stays connected; the 6-hour job retries the feed.
        request.log.warn({ err: error }, 'first sermon import failed');
      }
      return { channelId: channel.channelId, title: channel.title, imported };
    },
  );

  app.delete(
    '/church/sermons/channel',
    { ...pastor, schema: { response: { 204: z.null() } } },
    async (request, reply) => {
      const context = requireChurchContext(request);
      await db.church.update({
        where: { id: context.church.id },
        data: { youtubeChannelId: null },
      });
      await context.db.sermon.deleteMany({});
      return reply.status(204).send(null);
    },
  );

  app.patch(
    '/church/sermons/:id',
    {
      ...pastor,
      schema: { params: idParams, body: setSermonHiddenInputSchema, response: { 204: z.null() } },
    },
    async (request, reply) => {
      const { db: scoped } = requireChurchContext(request);
      const updated = await scoped.sermon.updateMany({
        where: { id: request.params.id },
        data: { hidden: request.body.hidden },
      });
      if (updated.count === 0) throw notFound();
      return reply.status(204).send(null);
    },
  );

  // -------------------------------------------------------------------------
  // Visitor contact requests
  // -------------------------------------------------------------------------

  app.get(
    '/church/contact-requests',
    { ...pastor, schema: { response: { 200: contactRequestsResponseSchema } } },
    async (request) => {
      const { db: scoped } = requireChurchContext(request);
      const rows = await scoped.contactRequest.findMany({
        include: { user: { select: { displayName: true, email: true, locale: true } } },
        orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
        take: 200,
      });
      return {
        requests: rows.map((row) => ({
          id: row.id,
          userName: row.user.displayName,
          userEmail: row.user.email,
          locale: row.user.locale,
          message: row.message,
          status: row.status,
          createdAt: row.createdAt.toISOString(),
        })),
      };
    },
  );

  app.patch(
    '/church/contact-requests/:id',
    {
      ...pastor,
      schema: { params: idParams, body: setContactStatusInputSchema, response: { 204: z.null() } },
    },
    async (request, reply) => {
      const { db: scoped } = requireChurchContext(request);
      const updated = await scoped.contactRequest.updateMany({
        where: { id: request.params.id },
        data: { status: request.body.status },
      });
      if (updated.count === 0) throw notFound();
      return reply.status(204).send(null);
    },
  );

  // -------------------------------------------------------------------------
  // Reports
  // -------------------------------------------------------------------------

  /** The reported content, if it exists in this church and the reporter can see it. */
  const reportTarget = async (
    context: ChurchContext,
    scoped: ChurchDb,
    targetType: z.infer<typeof reportInputSchema>['targetType'],
    targetId: string,
  ): Promise<string | null> => {
    if (targetType === 'prayer_request') {
      const row = await scoped.prayerRequest.findFirst({ where: { id: targetId } });
      if (!row || !canSee(context, row)) return null;
      const body = sealer.open(row.body);
      return typeof body === 'string' ? body : '';
    }
    if (targetType === 'announcement') {
      const row = await scoped.announcement.findFirst({ where: { id: targetId } });
      return row ? `${row.title}: ${row.body}` : null;
    }
    const row = await scoped.event.findFirst({ where: { id: targetId } });
    return row ? `${row.title}: ${row.description}` : null;
  };

  app.post(
    '/church/reports',
    { ...anyMember, schema: { body: reportInputSchema, response: { 201: z.null() } } },
    async (request, reply) => {
      const context = requireChurchContext(request);
      const { targetType, targetId, reason } = request.body;
      if ((await reportTarget(context, context.db, targetType, targetId)) === null)
        throw notFound();
      const existing = await context.db.report.findFirst({
        where: { reporterId: context.userId, targetType, targetId },
      });
      if (!existing) {
        await context.db.report.create({
          data: {
            churchId: context.church.id,
            reporterId: context.userId,
            targetType,
            targetId,
            reason,
          },
        });
      }
      return reply.status(201).send(null);
    },
  );

  app.get(
    '/church/reports',
    {
      ...pastor,
      schema: {
        querystring: z.object({ status: z.enum(['open', 'resolved', 'dismissed']).optional() }),
        response: { 200: reportsResponseSchema },
      },
    },
    async (request) => {
      const context = requireChurchContext(request);
      const rows = await context.db.report.findMany({
        where: { status: request.query.status ?? 'open' },
        orderBy: { createdAt: 'desc' },
        take: 200,
      });
      return {
        reports: await Promise.all(
          rows.map(async (row) => {
            const preview = await reportTarget(context, context.db, row.targetType, row.targetId);
            return {
              id: row.id,
              targetType: row.targetType,
              targetId: row.targetId,
              reason: row.reason,
              status: row.status,
              preview: preview === null ? null : preview.slice(0, 280),
              createdAt: row.createdAt.toISOString(),
            };
          }),
        ),
      };
    },
  );

  app.patch(
    '/church/reports/:id',
    {
      ...pastor,
      schema: { params: idParams, body: resolveReportInputSchema, response: { 204: z.null() } },
    },
    async (request, reply) => {
      const { db: scoped } = requireChurchContext(request);
      const report = await scoped.report.findFirst({ where: { id: request.params.id } });
      if (!report) throw notFound();
      if (request.body.removeContent) {
        const where = { id: report.targetId };
        if (report.targetType === 'prayer_request') {
          await scoped.prayerRequest.updateMany({ where, data: { status: 'hidden' } });
        } else if (report.targetType === 'announcement') {
          await scoped.announcement.deleteMany({ where });
        } else {
          await scoped.event.deleteMany({ where });
        }
      }
      // Every open report on the same content is settled together.
      await scoped.report.updateMany({
        where: { targetType: report.targetType, targetId: report.targetId, status: 'open' },
        data: { status: request.body.status },
      });
      return reply.status(204).send(null);
    },
  );

  return Promise.resolve();
};
