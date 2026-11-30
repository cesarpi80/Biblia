import {
  CHURCH_SERIES_PER_MONTH,
  type EditorSeriesListItem,
  type EditorSeriesResponse,
  parsePassageRef,
  type PublishEstimate,
  type SeriesDocument,
  type SeriesValidation,
  singleChapterVerseCount,
  testamentOf,
  type Track,
  validateSeries,
} from '@bibleapp/shared';
import type { JobQueue } from '../bible-sync/jobs';
import type { RequiredPassagesProvider } from '../bible-sync/required-passages';
import { MonthlyBookService } from '../bible-sync/monthly-book';
import type { Db } from '../db';
import { AppError, forbidden, notFound } from '../errors';
import { type Passage, Prisma } from '../generated/prisma/client';
import type { AuthUser } from '../plugins/auth';

/** Where an editor may write: super admins own the global catalogue, pastors their church. */
export type EditorAccess = { scope: 'global' } | { scope: 'church'; churchId: string };

const WORST_CASE_CALLS_PER_PAIR = 2;
const DEFAULT_DAYS = 5;
const DEFAULT_MINUTES = 10;

const fullInclude = {
  days: {
    orderBy: { dayNumber: 'asc' },
    include: {
      blocks: {
        orderBy: { sortOrder: 'asc' },
        include: { passages: { orderBy: { sortOrder: 'asc' }, include: { passage: true } } },
      },
    },
  },
} satisfies Prisma.SeriesInclude;
type FullSeries = Prisma.SeriesGetPayload<{ include: typeof fullInclude }>;

function startOfMonthUtc(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

function toDocument(series: FullSeries): SeriesDocument {
  return {
    topicId: series.topicId,
    track: series.track,
    title: { es: series.titleEs, en: series.titleEn },
    summary: { es: series.summaryEs, en: series.summaryEn },
    days: series.days.map((day) => ({
      title: { es: day.titleEs, en: day.titleEn },
      minutes: day.minutes,
      blocks: day.blocks.map((block) => ({
        type: block.type,
        content: { es: block.contentEs, en: block.contentEn },
        passages: block.passages.map((link) => link.passage.reference),
      })),
    })),
  };
}

function jsonOrNull(value: unknown): Prisma.InputJsonValue | typeof Prisma.DbNull {
  return value === null || value === undefined ? Prisma.DbNull : value;
}

export interface EditorServiceOptions {
  db: Db;
  requiredPassages: RequiredPassagesProvider;
  hardLimit: number;
  jobs: JobQueue;
  now?: () => Date;
}

export class EditorService {
  private readonly db: Db;
  private readonly now: () => Date;

  constructor(private readonly options: EditorServiceOptions) {
    this.db = options.db;
    this.now = options.now ?? (() => new Date());
  }

  access(user: AuthUser): EditorAccess {
    if (user.role === 'super_admin') return { scope: 'global' };
    if (user.role === 'pastor' && user.churchId)
      return { scope: 'church', churchId: user.churchId };
    throw forbidden();
  }

  private scopeWhere(access: EditorAccess): Prisma.SeriesWhereInput {
    return access.scope === 'global'
      ? { scope: 'global' }
      : { scope: 'church', churchId: access.churchId };
  }

  async list(access: EditorAccess): Promise<EditorSeriesListItem[]> {
    const series = await this.db.series.findMany({
      where: this.scopeWhere(access),
      orderBy: { updatedAt: 'desc' },
    });
    return series.map((item) => ({
      id: item.id,
      topicId: item.topicId,
      track: item.track,
      scope: item.scope,
      status: item.status,
      title: { es: item.titleEs, en: item.titleEn },
      daysCount: item.daysCount,
      updatedAt: item.updatedAt.toISOString(),
      publishedAt: item.publishedAt?.toISOString() ?? null,
    }));
  }

  /** New drafts start with five empty 10-minute days. */
  async create(
    access: EditorAccess,
    authorId: string | null,
    input: { topicId: string; track: Track },
  ): Promise<string> {
    const topic = await this.db.topic.findUnique({ where: { id: input.topicId } });
    if (!topic) throw new AppError(400, 'errors.validation');
    const series = await this.db.series.create({
      data: {
        topicId: topic.id,
        track: input.track,
        scope: access.scope,
        churchId: access.scope === 'church' ? access.churchId : null,
        authorId,
        daysCount: DEFAULT_DAYS,
        days: {
          create: Array.from({ length: DEFAULT_DAYS }, (_, index) => ({
            dayNumber: index + 1,
            minutes: DEFAULT_MINUTES,
          })),
        },
      },
    });
    return series.id;
  }

  async get(access: EditorAccess, seriesId: string): Promise<EditorSeriesResponse> {
    const series = await this.load(access, seriesId);
    const document = toDocument(series);
    const validation = validateSeries(document);
    return {
      id: series.id,
      status: series.status,
      scope: series.scope,
      document,
      validation: {
        issues: validation.issues,
        completeLanguages: validation.completeLanguages,
        canPublish: validation.canPublish,
      },
      estimate: await this.estimate(series, validation),
    };
  }

  /** Replaces the whole draft. Published series must be unpublished before editing. */
  async save(access: EditorAccess, seriesId: string, document: SeriesDocument): Promise<void> {
    const series = await this.load(access, seriesId);
    if (series.status !== 'draft') throw new AppError(409, 'errors.conflict');
    const topic = await this.db.topic.findUnique({ where: { id: document.topicId } });
    if (!topic) throw new AppError(400, 'errors.validation');

    const references = document.days.flatMap((day) => day.blocks.flatMap((b) => b.passages));
    const passages = await this.ensurePassages(references);

    await this.db.$transaction(async (tx) => {
      await tx.seriesDay.deleteMany({ where: { seriesId } });
      await tx.series.update({
        where: { id: seriesId },
        data: {
          topicId: document.topicId,
          track: document.track,
          titleEs: document.title.es,
          titleEn: document.title.en,
          summaryEs: document.summary.es,
          summaryEn: document.summary.en,
          daysCount: document.days.length,
        },
      });
      for (const [dayIndex, day] of document.days.entries()) {
        await tx.seriesDay.create({
          data: {
            seriesId,
            dayNumber: dayIndex + 1,
            titleEs: day.title.es,
            titleEn: day.title.en,
            minutes: day.minutes,
            blocks: {
              create: day.blocks.map((block, blockIndex) => ({
                sortOrder: blockIndex,
                type: block.type,
                contentEs: jsonOrNull(block.content.es),
                contentEn: jsonOrNull(block.content.en),
                passages: {
                  create: block.passages.map((reference, passageIndex) => {
                    const passage = passages.get(reference);
                    if (!passage) throw new AppError(400, 'errors.validation');
                    return { passageId: passage.id, sortOrder: passageIndex };
                  }),
                },
              })),
            },
          },
        });
      }
    });
  }

  /**
   * Publishes after the content rules, the church's monthly limit and the
   * API.Bible budget all pass, then queues a sync for its missing passages.
   */
  async publish(access: EditorAccess, seriesId: string): Promise<EditorSeriesResponse> {
    const series = await this.load(access, seriesId);
    if (series.status === 'published') return this.get(access, seriesId);

    const validation = validateSeries(toDocument(series));
    if (!validation.canPublish) {
      throw new AppError(422, 'errors.seriesInvalid', validation.issues);
    }
    const estimate = await this.estimate(series, validation);
    if (
      estimate.churchMonthlyLimit !== null &&
      series.firstPublishedAt === null &&
      (estimate.churchPublishedThisMonth ?? 0) >= estimate.churchMonthlyLimit
    ) {
      throw new AppError(409, 'errors.churchMonthlyLimit');
    }
    if (!estimate.withinBudget) throw new AppError(409, 'errors.bibleBudgetExceeded');

    const now = this.now();
    await this.db.series.update({
      where: { id: seriesId },
      data: {
        status: 'published',
        publishedAt: now,
        firstPublishedAt: series.firstPublishedAt ?? now,
        completeEs: validation.completeLanguages.includes('es'),
        completeEn: validation.completeLanguages.includes('en'),
        daysCount: series.days.length,
      },
    });

    const passageIds = [
      ...new Set(
        series.days.flatMap((day) =>
          day.blocks.flatMap((block) => block.passages.map((link) => link.passageId)),
        ),
      ),
    ];
    if (passageIds.length > 0) {
      await this.options.jobs.enqueueBibleSync({ kind: 'publish', passageIds });
    }
    return this.get(access, seriesId);
  }

  async unpublish(access: EditorAccess, seriesId: string): Promise<void> {
    await this.load(access, seriesId);
    await this.db.series.update({ where: { id: seriesId }, data: { status: 'draft' } });
  }

  /** Only drafts that were never published can be deleted (users may have progress). */
  async remove(access: EditorAccess, seriesId: string): Promise<void> {
    const series = await this.load(access, seriesId);
    if (series.status !== 'draft' || series.firstPublishedAt) {
      throw new AppError(409, 'errors.conflict');
    }
    await this.db.series.delete({ where: { id: seriesId } });
  }

  // -------------------------------------------------------------------------

  private async load(access: EditorAccess, seriesId: string): Promise<FullSeries> {
    const series = await this.db.series.findFirst({
      where: { ...this.scopeWhere(access), id: seriesId },
      include: fullInclude,
    });
    if (!series) throw notFound();
    return series;
  }

  /** Creates missing rows in `passages` for valid references. */
  private async ensurePassages(references: readonly string[]): Promise<Map<string, Passage>> {
    const unique = [...new Set(references)];
    const rows = unique.flatMap((reference) => {
      const span = parsePassageRef(reference);
      if (!span) throw new AppError(400, 'errors.validation');
      return [
        {
          reference,
          testament: testamentOf(span.bookCode),
          // Ranges across chapters cannot be counted offline; the validator blocks publishing them.
          verseCount: singleChapterVerseCount(span) ?? 0,
          bookCode: span.bookCode,
          startChapter: span.startChapter,
          startVerse: span.startVerse,
          endChapter: span.endChapter,
          endVerse: span.endVerse,
        },
      ];
    });
    if (rows.length > 0) await this.db.passage.createMany({ data: rows, skipDuplicates: true });
    const passages = await this.db.passage.findMany({ where: { reference: { in: unique } } });
    return new Map(passages.map((passage) => [passage.reference, passage]));
  }

  private async estimate(
    series: FullSeries,
    validation: SeriesValidation,
  ): Promise<PublishEstimate> {
    const [required, activeVersions] = await Promise.all([
      this.options.requiredPassages(this.db),
      this.db.bibleVersion.count({ where: { active: true } }),
    ]);
    const versions = activeVersions || 2;
    const requiredRefs = new Set(required.map((passage) => passage.reference));
    const newPassages =
      series.status === 'published'
        ? 0
        : validation.passages.filter((reference) => !requiredRefs.has(reference)).length;
    const monthlyBook = await new MonthlyBookService(this.db).worstMonthCalls(this.now(), versions);
    const worstCaseMonthlyCallsAfter =
      (required.length + newPassages) * versions * WORST_CASE_CALLS_PER_PAIR + monthlyBook;

    let churchPublishedThisMonth: number | null = null;
    if (series.scope === 'church' && series.churchId) {
      churchPublishedThisMonth = await this.db.series.count({
        where: {
          scope: 'church',
          churchId: series.churchId,
          firstPublishedAt: { gte: startOfMonthUtc(this.now()) },
        },
      });
    }

    return {
      newPassages,
      callsNow: newPassages * versions,
      worstCaseMonthlyCallsAfter,
      hardLimit: this.options.hardLimit,
      withinBudget: newPassages === 0 || worstCaseMonthlyCallsAfter <= this.options.hardLimit,
      churchPublishedThisMonth,
      churchMonthlyLimit: series.scope === 'church' ? CHURCH_SERIES_PER_MONTH : null,
    };
  }
}
