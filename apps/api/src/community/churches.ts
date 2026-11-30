import { randomInt } from 'node:crypto';
import {
  type AdminChurch,
  type ChurchDashboard,
  type ChurchRegistrationInput,
  type ChurchSettings,
  JOIN_CODE_ALPHABET,
  JOIN_CODE_LENGTH,
  joinDeepLink,
  type MyChurchResponse,
  type PublicChurch,
  translate,
} from '@bibleapp/shared';
import type { FastifyBaseLogger } from 'fastify';
import type { Db } from '../db';
import { AppError, forbidden } from '../errors';
import { type Church, Prisma } from '../generated/prisma/client';
import type { ChurchContext } from './plugin';
import { churchScoped } from './scope';
import type { FileStorage, Mailer } from './services';
import { keyBelongsTo } from './services';

type Logger = Pick<FastifyBaseLogger, 'info' | 'warn' | 'error'>;
const notFound = (): AppError => new AppError(404, 'errors.notFound');

export function generateJoinCode(): string {
  return Array.from(
    { length: JOIN_CODE_LENGTH },
    () => JOIN_CODE_ALPHABET[randomInt(JOIN_CODE_ALPHABET.length)],
  ).join('');
}

function slugify(name: string): string {
  return (
    name
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60) || 'iglesia'
  );
}

const isUniqueViolation = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

export interface ChurchServiceOptions {
  db: Db;
  mailer: Mailer;
  storage: FileStorage | null;
  logger: Logger;
  webUrl: string;
  givingEnabled: boolean;
  now?: () => Date;
}

export class ChurchService {
  private readonly db: Db;
  private readonly now: () => Date;

  constructor(private readonly options: ChurchServiceOptions) {
    this.db = options.db;
    this.now = options.now ?? (() => new Date());
  }

  signedUrl(key: string | null): Promise<string | null> {
    if (!key || !this.options.storage) return Promise.resolve(null);
    return this.options.storage.signedUrl(key);
  }

  private async publicChurch(church: Church): Promise<PublicChurch> {
    return {
      id: church.id,
      name: church.name,
      city: church.city,
      country: church.country,
      languageMode: church.languageMode,
      logoUrl: await this.signedUrl(church.logoUrl),
    };
  }

  /**
   * Creates the pending church with the applicant as a visitor. The applicant
   * becomes its pastor only when a super admin approves it.
   */
  async createApplication(applicantId: string, input: ChurchRegistrationInput['church']) {
    const base = slugify(input.name);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        return await this.db.church.create({
          data: {
            ...input,
            slug: attempt === 0 ? base : `${base}-${generateJoinCode().toLowerCase().slice(0, 4)}`,
            joinCode: generateJoinCode(),
            status: 'pending',
            applicantId,
          },
        });
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
      }
    }
    throw new AppError(409, 'errors.conflict');
  }

  async mine(userId: string): Promise<MyChurchResponse> {
    const user = await this.db.user.findUnique({
      where: { id: userId },
      include: { church: true },
    });
    if (!user) throw forbidden();
    const application = await this.db.church.findFirst({
      where: { applicantId: userId, status: 'pending' },
      orderBy: { createdAt: 'desc' },
    });
    const church = user.church?.status === 'approved' ? user.church : null;
    const hasSermons = church
      ? (await churchScoped(this.db, church.id).sermon.count({ where: { hidden: false } })) > 0
      : false;
    return {
      church: church
        ? {
            ...(await this.publicChurch(church)),
            contactEmail: church.contactEmail,
            givingUrl: this.options.givingEnabled ? church.givingUrl : null,
            hasSermons,
            myRole: user.role,
          }
        : null,
      application: application
        ? {
            id: application.id,
            name: application.name,
            status: application.status,
            createdAt: application.createdAt.toISOString(),
          }
        : null,
    };
  }

  async search(query: { q?: string; city?: string; country?: string }): Promise<PublicChurch[]> {
    const churches = await this.db.church.findMany({
      where: {
        status: 'approved',
        ...(query.q ? { name: { contains: query.q, mode: 'insensitive' } } : {}),
        ...(query.city ? { city: { contains: query.city, mode: 'insensitive' } } : {}),
        ...(query.country ? { country: query.country } : {}),
      },
      orderBy: { name: 'asc' },
      take: 50,
    });
    return Promise.all(churches.map((church) => this.publicChurch(church)));
  }

  /** Joins with a code or QR. One church at a time in v1. */
  async join(userId: string, code: string): Promise<void> {
    const user = await this.db.user.findUnique({ where: { id: userId } });
    if (!user) throw forbidden();
    if (user.role === 'super_admin') throw forbidden();
    if (user.churchId) throw new AppError(409, 'errors.alreadyInChurch');
    const church = await this.db.church.findUnique({ where: { joinCode: code } });
    if (!church || church.status !== 'approved') throw new AppError(404, 'errors.joinCodeInvalid');
    await this.db.user.update({
      where: { id: userId },
      data: { churchId: church.id, role: 'member' },
    });
  }

  async leave(context: ChurchContext): Promise<void> {
    if (context.role === 'pastor') {
      const pastors = await this.db.user.count({
        where: { churchId: context.church.id, role: 'pastor' },
      });
      if (pastors <= 1) throw new AppError(409, 'errors.lastPastor');
    }
    await this.db.user.update({
      where: { id: context.userId },
      data: { churchId: null, role: 'visitor' },
    });
  }

  async contact(userId: string, churchId: string, message: string): Promise<void> {
    const church = await this.db.church.findUnique({ where: { id: churchId } });
    if (!church || church.status !== 'approved') throw notFound();
    const user = await this.db.user.findUnique({ where: { id: userId } });
    if (!user) throw forbidden();
    if (user.churchId === churchId) throw new AppError(409, 'errors.conflict');
    const scoped = churchScoped(this.db, churchId);
    const open = await scoped.contactRequest.count({ where: { userId, status: 'open' } });
    if (open > 0) throw new AppError(409, 'errors.conflict');
    await scoped.contactRequest.create({ data: { churchId, userId, message } });
  }

  // -------------------------------------------------------------------------
  // Pastor settings and members
  // -------------------------------------------------------------------------

  async settings(church: Church): Promise<ChurchSettings> {
    return {
      id: church.id,
      name: church.name,
      city: church.city,
      country: church.country,
      languageMode: church.languageMode,
      contactEmail: church.contactEmail,
      givingUrl: church.givingUrl,
      logoUrl: await this.signedUrl(church.logoUrl),
      youtubeChannelId: church.youtubeChannelId,
      joinCode: church.joinCode,
      joinLink: joinDeepLink(church.joinCode),
      status: church.status,
      givingEnabled: this.options.givingEnabled,
    };
  }

  async updateSettings(
    church: Church,
    input: Partial<{
      name: string;
      city: string;
      country: string;
      languageMode: Church['languageMode'];
      contactEmail: string;
      givingUrl: string | null;
      logoKey: string | null;
    }>,
  ): Promise<ChurchSettings> {
    const { logoKey, ...rest } = input;
    if (logoKey && !keyBelongsTo(logoKey, church.id)) throw new AppError(400, 'errors.validation');
    const updated = await this.db.church.update({
      where: { id: church.id },
      data: { ...rest, ...(logoKey !== undefined ? { logoUrl: logoKey } : {}) },
    });
    return this.settings(updated);
  }

  async regenerateJoinCode(church: Church): Promise<ChurchSettings> {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        const updated = await this.db.church.update({
          where: { id: church.id },
          data: { joinCode: generateJoinCode() },
        });
        return await this.settings(updated);
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
      }
    }
    throw new AppError(409, 'errors.conflict');
  }

  async members(churchId: string) {
    const users = await this.db.user.findMany({
      where: { churchId },
      orderBy: [{ role: 'asc' }, { displayName: 'asc' }],
    });
    return users.map((user) => ({
      id: user.id,
      displayName: user.displayName,
      email: user.email,
      role: user.role,
      joinedAt: user.updatedAt.toISOString(),
    }));
  }

  /** Pastors name leaders; they cannot change pastors or themselves. */
  async setMemberRole(context: ChurchContext, memberId: string, role: 'leader' | 'member') {
    const target = await this.db.user.findFirst({
      where: { id: memberId, churchId: context.church.id },
    });
    if (!target) throw notFound();
    if (target.id === context.userId || (target.role !== 'leader' && target.role !== 'member')) {
      throw forbidden();
    }
    await this.db.user.update({ where: { id: target.id }, data: { role } });
  }

  async dashboard(context: ChurchContext): Promise<ChurchDashboard> {
    const { church, db: scoped } = context;
    const since = new Date(this.now().getTime() - 30 * 24 * 60 * 60 * 1000);
    const [members, active, openPrayers, openContacts, openReports, progress] = await Promise.all([
      this.db.user.count({ where: { churchId: church.id } }),
      this.db.user.count({
        where: { churchId: church.id, dayCompletions: { some: { completedAt: { gte: since } } } },
      }),
      scoped.prayerRequest.count({ where: { status: 'open' } }),
      scoped.contactRequest.count({ where: { status: 'open' } }),
      scoped.report.count({ where: { status: 'open' } }),
      this.db.userSeriesProgress.groupBy({
        by: ['seriesId'],
        where: { user: { churchId: church.id } },
        _count: { _all: true },
        orderBy: { _count: { seriesId: 'desc' } },
        take: 5,
      }),
    ]);
    const series = await this.db.series.findMany({
      where: { id: { in: progress.map((row) => row.seriesId) } },
      select: { id: true, titleEs: true, titleEn: true },
    });
    const titles = new Map(
      series.map((item) => [
        item.id,
        church.languageMode === 'en' ? item.titleEn || item.titleEs : item.titleEs || item.titleEn,
      ]),
    );
    return {
      members,
      activeMembers: active,
      openPrayers,
      openContacts,
      openReports,
      topSeries: progress.map((row) => ({
        id: row.seriesId,
        title: titles.get(row.seriesId) ?? '',
        starts: row._count._all,
      })),
    };
  }

  // -------------------------------------------------------------------------
  // Super admin
  // -------------------------------------------------------------------------

  async adminList(status?: Church['status']): Promise<AdminChurch[]> {
    const churches = await this.db.church.findMany({
      where: status ? { status } : {},
      include: {
        applicant: { select: { displayName: true, email: true } },
        _count: { select: { users: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return churches.map((church) => ({
      id: church.id,
      name: church.name,
      city: church.city,
      country: church.country,
      languageMode: church.languageMode,
      contactEmail: church.contactEmail,
      status: church.status,
      members: church._count.users,
      applicant: church.applicant,
      createdAt: church.createdAt.toISOString(),
    }));
  }

  /**
   * Approval makes the applicant the church's pastor and emails them; a
   * suspension blocks the whole community space but keeps its data.
   */
  async setStatus(churchId: string, status: 'approved' | 'suspended'): Promise<void> {
    const church = await this.db.church.findUnique({
      where: { id: churchId },
      include: { applicant: true },
    });
    if (!church) throw notFound();
    const firstApproval = status === 'approved' && church.reviewedAt === null;

    await this.db.$transaction(async (tx) => {
      await tx.church.update({
        where: { id: churchId },
        data: { status, reviewedAt: church.reviewedAt ?? this.now() },
      });
      const applicant = church.applicant;
      if (firstApproval && applicant && applicant.role !== 'super_admin') {
        if (applicant.churchId && applicant.churchId !== churchId) {
          throw new AppError(409, 'errors.alreadyInChurch');
        }
        await tx.user.update({
          where: { id: applicant.id },
          data: { churchId, role: 'pastor' },
        });
      }
    });

    if (firstApproval && church.applicant) {
      const locale = church.applicant.locale;
      try {
        await this.options.mailer.send({
          to: church.applicant.email,
          subject: translate(locale, 'emails.approvedSubject', { church: church.name }),
          text: translate(locale, 'emails.approvedBody', {
            name: church.applicant.displayName,
            church: church.name,
            url: this.options.webUrl,
          }),
        });
      } catch (error) {
        this.options.logger.error({ err: error, churchId }, 'approval email failed');
      }
    }
  }
}
