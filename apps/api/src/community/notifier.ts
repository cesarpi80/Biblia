import { type Locale, translate } from '@bibleapp/shared';
import type { FastifyBaseLogger } from 'fastify';
import type { Db } from '../db';
import type { Prisma } from '../generated/prisma/client';
import type { PushMessage, PushSender } from './services';

type Logger = Pick<FastifyBaseLogger, 'info' | 'warn' | 'error'>;
const HOUR = 60 * 60 * 1000;
/** Announcements that were never notified within a day are not notified late. */
const ANNOUNCEMENT_GRACE = 24 * HOUR;

const MEMBER_ROLES = ['pastor', 'leader', 'member'] as const;

interface Text {
  key: string;
  params?: Record<string, string | number>;
}

/**
 * Push notifications to church members. Texts are translated per recipient.
 * Private prayer requests never appear in general notifications: pastors only
 * get a notice without its content.
 */
export class Notifier {
  constructor(
    private readonly db: Db,
    private readonly push: PushSender,
    private readonly logger: Logger,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async notify(
    where: Prisma.UserWhereInput,
    title: Text,
    body: Text,
    data: Record<string, string>,
  ): Promise<number> {
    const users = await this.db.user.findMany({
      where,
      select: { locale: true, deviceTokens: { select: { expoToken: true } } },
    });
    const messages: PushMessage[] = users.flatMap((user) => {
      const locale: Locale = user.locale;
      return user.deviceTokens.map((device) => ({
        to: device.expoToken,
        title: translate(locale, title.key, title.params),
        body: translate(locale, body.key, body.params),
        data,
      }));
    });
    if (messages.length === 0) return 0;
    const { invalidTokens } = await this.push.send(messages);
    if (invalidTokens.length > 0) {
      await this.db.deviceToken.deleteMany({ where: { expoToken: { in: invalidTokens } } });
    }
    return messages.length;
  }

  private churchMembers(churchId: string, excludeUserId?: string | null): Prisma.UserWhereInput {
    return {
      churchId,
      role: { in: [...MEMBER_ROLES] },
      church: { status: 'approved' },
      ...(excludeUserId ? { id: { not: excludeUserId } } : {}),
    };
  }

  /** Contact requests and private prayer requests: a notice to the church's pastors. */
  notifyPastors(churchId: string, kind: 'contact' | 'privatePrayer'): Promise<number> {
    return this.notify(
      { churchId, role: 'pastor' },
      { key: `notifications.${kind}Title` },
      { key: `notifications.${kind}Body` },
      { type: kind },
    );
  }

  /** Due announcements and event reminders (24 hours and 1 hour before). Runs every 5 minutes. */
  async runTick(): Promise<{ announcements: number; reminders: number }> {
    const now = this.now();
    let announcements = 0;
    let reminders = 0;

    const due = await this.db.announcement.findMany({
      where: {
        notifiedAt: null,
        publishAt: { lte: now, gte: new Date(now.getTime() - ANNOUNCEMENT_GRACE) },
        church: { status: 'approved' },
      },
      include: { church: { select: { name: true } } },
    });
    for (const announcement of due) {
      // Claim it first so two workers never send the same notification.
      const claimed = await this.db.announcement.updateMany({
        where: { id: announcement.id, notifiedAt: null },
        data: { notifiedAt: now },
      });
      if (claimed.count === 0) continue;
      announcements += 1;
      await this.notify(
        this.churchMembers(announcement.churchId, announcement.authorId),
        { key: 'notifications.announcementTitle', params: { church: announcement.church.name } },
        { key: 'notifications.announcementBody', params: { title: announcement.title } },
        { type: 'announcement', id: announcement.id },
      );
    }

    const soon = new Date(now.getTime() + HOUR);
    const tomorrow = new Date(now.getTime() + 24 * HOUR);
    const events = await this.db.event.findMany({
      where: {
        startsAt: { gt: now, lte: tomorrow },
        OR: [{ reminded1h: false, startsAt: { lte: soon } }, { reminded24h: false }],
        church: { status: 'approved' },
      },
    });
    for (const event of events) {
      const isSoon = event.startsAt <= soon;
      if (!isSoon && event.reminded24h) continue;
      const claimed = await this.db.event.updateMany({
        where: { id: event.id, ...(isSoon ? { reminded1h: false } : { reminded24h: false }) },
        data: isSoon ? { reminded1h: true, reminded24h: true } : { reminded24h: true },
      });
      if (claimed.count === 0) continue;
      reminders += 1;
      await this.notify(
        this.churchMembers(event.churchId),
        { key: isSoon ? 'notifications.eventSoonTitle' : 'notifications.eventTomorrowTitle' },
        { key: 'notifications.eventBody', params: { title: event.title } },
        { type: 'event', id: event.id },
      );
    }

    if (announcements || reminders) {
      this.logger.info({ announcements, reminders }, 'community notifications sent');
    }
    return { announcements, reminders };
  }
}
