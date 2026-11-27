import {
  type BlockAnswer,
  blockContentSchemas,
  choiceAnswerSchema,
  type CompleteDayResponse,
  journalAnswerSchema,
  type MyStudiesResponse,
  type SeriesDetail,
  type SeriesProgress,
  type SeriesSummary,
  type Topic,
  type Track,
} from '@bibleapp/shared';
import type { Sealer } from '../crypto/sealed';
import type { Db } from '../db';
import { AppError } from '../errors';
import type { Prisma } from '../generated/prisma/client';
import { computeStreak, nextDayUnlocked } from './calendar';
import { displayLanguage, loadViewer, type Viewer, visibleSeriesWhere } from './viewer';

const notFound = (): AppError => new AppError(404, 'errors.notFound');

const summaryInclude = {
  topic: true,
} satisfies Prisma.SeriesInclude;
type SeriesWithTopic = Prisma.SeriesGetPayload<{ include: typeof summaryInclude }>;
type ProgressRow = Prisma.UserSeriesProgressGetPayload<object>;

/** Studies as users see them. Every series lookup goes through visibleSeriesWhere(). */
export class StudyService {
  constructor(
    private readonly db: Db,
    private readonly sealer: Sealer,
    private readonly now: () => Date = () => new Date(),
  ) {}

  viewer(userId: string): Promise<Viewer> {
    return loadViewer(this.db, userId);
  }

  async topics(viewer: Viewer, track: Track): Promise<Topic[]> {
    const [topics, counts] = await Promise.all([
      this.db.topic.findMany({ orderBy: [{ sortOrder: 'asc' }, { slug: 'asc' }] }),
      this.db.series.groupBy({
        by: ['topicId'],
        where: { ...visibleSeriesWhere(viewer), track },
        _count: { _all: true },
      }),
    ]);
    const countByTopic = new Map(counts.map((row) => [row.topicId, row._count._all]));
    return topics.map((topic) => ({
      id: topic.id,
      slug: topic.slug,
      name: viewer.locale === 'es' ? topic.nameEs : topic.nameEn,
      icon: topic.icon,
      isSensitive: topic.isSensitive,
      seriesCount: countByTopic.get(topic.id) ?? 0,
    }));
  }

  async seriesForTopic(viewer: Viewer, slug: string, track: Track): Promise<SeriesSummary[]> {
    const topic = await this.db.topic.findUnique({ where: { slug } });
    if (!topic) throw notFound();
    // Crisis topics never lead with a study (CLAUDE.md section 7).
    if (topic.isSensitive) return [];
    const series = await this.db.series.findMany({
      where: { ...visibleSeriesWhere(viewer), topicId: topic.id, track },
      include: summaryInclude,
      orderBy: { publishedAt: 'desc' },
    });
    return this.summaries(viewer, series);
  }

  async detail(viewer: Viewer, seriesId: string): Promise<SeriesDetail> {
    const series = await this.db.series.findFirst({
      where: { ...visibleSeriesWhere(viewer), id: seriesId },
      include: {
        ...summaryInclude,
        days: {
          orderBy: { dayNumber: 'asc' },
          include: {
            blocks: {
              orderBy: { sortOrder: 'asc' },
              include: {
                passages: { orderBy: { sortOrder: 'asc' }, include: { passage: true } },
                answers: { where: { userId: viewer.id } },
              },
            },
          },
        },
      },
    });
    if (!series) throw notFound();
    const [summary] = await this.summaries(viewer, [series]);
    if (!summary) throw notFound();
    const completedDays = new Set(summary.progress?.completedDays ?? []);
    const language = summary.language;

    return {
      ...summary,
      days: series.days.map((day) => ({
        id: day.id,
        dayNumber: day.dayNumber,
        title: language === 'es' ? day.titleEs : day.titleEn,
        minutes: day.minutes,
        completed: completedDays.has(day.dayNumber),
        blocks: day.blocks.map((block) => ({
          id: block.id,
          type: block.type,
          content: language === 'es' ? block.contentEs : block.contentEn,
          passages: block.passages.map((link) => link.passage.reference),
          answer: this.openAnswer(block.answers[0]?.answer),
        })),
      })),
    };
  }

  async start(viewer: Viewer, seriesId: string): Promise<SeriesProgress> {
    await this.requireVisible(viewer, seriesId);
    await this.db.userSeriesProgress.upsert({
      where: { userId_seriesId: { userId: viewer.id, seriesId } },
      create: { userId: viewer.id, seriesId, startedAt: this.now() },
      update: {},
    });
    const progress = await this.progressFor(viewer, [seriesId]);
    const result = progress.get(seriesId);
    if (!result) throw notFound();
    return result;
  }

  /**
   * Marks a day done. Days are completed in order; repeating a completed day is
   * harmless. The last day completes the series.
   */
  async completeDay(
    viewer: Viewer,
    seriesId: string,
    dayNumber: number,
  ): Promise<CompleteDayResponse> {
    const series = await this.requireVisible(viewer, seriesId);
    const day = await this.db.seriesDay.findUnique({
      where: { seriesId_dayNumber: { seriesId, dayNumber } },
    });
    if (!day) throw notFound();

    const now = this.now();
    const progress = await this.db.userSeriesProgress.upsert({
      where: { userId_seriesId: { userId: viewer.id, seriesId } },
      create: { userId: viewer.id, seriesId, startedAt: now },
      update: {},
    });
    if (dayNumber > progress.currentDay) throw new AppError(409, 'errors.conflict');

    await this.db.userDayCompletion.upsert({
      where: { userId_dayId: { userId: viewer.id, dayId: day.id } },
      create: { userId: viewer.id, dayId: day.id, completedAt: now },
      update: {},
    });

    const isLast = dayNumber === series.daysCount;
    if (dayNumber === progress.currentDay) {
      await this.db.userSeriesProgress.update({
        where: { id: progress.id },
        data: isLast
          ? { completedAt: progress.completedAt ?? now }
          : { currentDay: progress.currentDay + 1 },
      });
    }

    const updated = (await this.progressFor(viewer, [seriesId])).get(seriesId);
    if (!updated) throw notFound();
    const seriesCompleted = updated.completedAt !== null;
    return {
      progress: updated,
      streak: await this.streak(viewer),
      seriesCompleted,
      nextSuggestion: seriesCompleted ? await this.suggestNext(viewer, series) : null,
    };
  }

  /** Saves the user's private answer to a choice or journal block, encrypted at rest. */
  async saveAnswer(viewer: Viewer, blockId: string, answer: BlockAnswer): Promise<void> {
    const block = await this.db.dayBlock.findFirst({
      where: { id: blockId, day: { series: visibleSeriesWhere(viewer) } },
      include: { day: { include: { series: true } } },
    });
    if (!block) throw notFound();

    if (block.type === 'choice') {
      const parsed = choiceAnswerSchema.safeParse(answer);
      const language = displayLanguage(block.day.series, viewer);
      const content = blockContentSchemas.choice.safeParse(
        language === 'es' ? block.contentEs : block.contentEn,
      );
      const options = content.success ? content.data.options.length : 0;
      if (!parsed.success || parsed.data.optionIndex >= options) {
        throw new AppError(400, 'errors.validation');
      }
    } else if (block.type === 'journal') {
      if (!journalAnswerSchema.safeParse(answer).success) {
        throw new AppError(400, 'errors.validation');
      }
    } else {
      throw new AppError(400, 'errors.validation');
    }

    const sealed = this.sealer.seal(answer);
    await this.db.userBlockAnswer.upsert({
      where: { userId_blockId: { userId: viewer.id, blockId } },
      create: { userId: viewer.id, blockId, answer: sealed },
      update: { answer: sealed },
    });
  }

  async myStudies(viewer: Viewer): Promise<MyStudiesResponse> {
    const rows = await this.db.userSeriesProgress.findMany({
      where: { userId: viewer.id, series: visibleSeriesWhere(viewer) },
      include: { series: { include: { ...summaryInclude, days: true } } },
      orderBy: { updatedAt: 'desc' },
    });
    const summaries = await this.summaries(
      viewer,
      rows.map((row) => row.series),
    );
    const byId = new Map(summaries.map((summary) => [summary.id, summary]));
    const inProgress = summaries.filter((summary) => !summary.progress?.completedAt);
    const completed = summaries.filter((summary) => Boolean(summary.progress?.completedAt));

    const active = rows.find((row) => !row.completedAt);
    const activeSummary = active ? byId.get(active.seriesId) : undefined;
    const activeDay = active?.series.days.find((day) => day.dayNumber === active.currentDay);
    const today =
      active && activeSummary && activeDay
        ? {
            series: activeSummary,
            dayNumber: activeDay.dayNumber,
            dayTitle: activeSummary.language === 'es' ? activeDay.titleEs : activeDay.titleEn,
            minutes: activeDay.minutes,
          }
        : null;

    return { inProgress, completed, streak: await this.streak(viewer), today };
  }

  // -------------------------------------------------------------------------

  private async requireVisible(viewer: Viewer, seriesId: string): Promise<SeriesWithTopic> {
    const series = await this.db.series.findFirst({
      where: { ...visibleSeriesWhere(viewer), id: seriesId },
      include: summaryInclude,
    });
    if (!series) throw notFound();
    return series;
  }

  private openAnswer(stored: Prisma.JsonValue | undefined): BlockAnswer | null {
    if (stored === undefined) return null;
    const value = this.sealer.open(stored);
    const parsed = choiceAnswerSchema.or(journalAnswerSchema).safeParse(value);
    return parsed.success ? parsed.data : null;
  }

  private async streak(viewer: Viewer) {
    const completions = await this.db.userDayCompletion.findMany({
      where: { userId: viewer.id },
      select: { completedAt: true },
    });
    return computeStreak(
      completions.map((row) => row.completedAt),
      this.now(),
      viewer.timeZone,
    );
  }

  private async progressFor(
    viewer: Viewer,
    seriesIds: readonly string[],
  ): Promise<Map<string, SeriesProgress>> {
    const [rows, completions] = await Promise.all([
      this.db.userSeriesProgress.findMany({
        where: { userId: viewer.id, seriesId: { in: [...seriesIds] } },
      }),
      this.db.userDayCompletion.findMany({
        where: { userId: viewer.id, day: { seriesId: { in: [...seriesIds] } } },
        include: { day: { select: { seriesId: true, dayNumber: true } } },
      }),
    ]);
    const now = this.now();
    return new Map(
      rows.map((row: ProgressRow) => {
        const own = completions.filter((completion) => completion.day.seriesId === row.seriesId);
        const last = own.reduce<Date | null>(
          (latest, completion) =>
            !latest || completion.completedAt > latest ? completion.completedAt : latest,
          null,
        );
        return [
          row.seriesId,
          {
            currentDay: row.currentDay,
            completedDays: own.map((completion) => completion.day.dayNumber).sort((a, b) => a - b),
            startedAt: row.startedAt.toISOString(),
            completedAt: row.completedAt?.toISOString() ?? null,
            nextDayUnlocked: nextDayUnlocked(last, now, viewer.timeZone),
          },
        ];
      }),
    );
  }

  private async summaries(
    viewer: Viewer,
    series: readonly SeriesWithTopic[],
  ): Promise<SeriesSummary[]> {
    const progress = await this.progressFor(
      viewer,
      series.map((item) => item.id),
    );
    return series.map((item) => {
      const language = displayLanguage(item, viewer);
      return {
        id: item.id,
        topicId: item.topicId,
        topicSlug: item.topic.slug,
        topicName: viewer.locale === 'es' ? item.topic.nameEs : item.topic.nameEn,
        track: item.track,
        scope: item.scope,
        language,
        title: language === 'es' ? item.titleEs : item.titleEn,
        summary: language === 'es' ? item.summaryEs : item.summaryEn,
        daysCount: item.daysCount,
        progress: progress.get(item.id) ?? null,
      };
    });
  }

  /** Same topic first, then the nearest topics by catalogue order; same track, not started yet. */
  private async suggestNext(
    viewer: Viewer,
    finished: SeriesWithTopic,
  ): Promise<SeriesSummary | null> {
    const candidates = await this.db.series.findMany({
      where: {
        ...visibleSeriesWhere(viewer),
        track: finished.track,
        id: { not: finished.id },
        progress: { none: { userId: viewer.id } },
        topic: { isSensitive: false },
      },
      include: summaryInclude,
    });
    const distance = (candidate: SeriesWithTopic) =>
      candidate.topicId === finished.topicId
        ? -1
        : Math.abs(candidate.topic.sortOrder - finished.topic.sortOrder);
    const best = [...candidates].sort((a, b) => distance(a) - distance(b))[0];
    if (!best) return null;
    const [summary] = await this.summaries(viewer, [best]);
    return summary ?? null;
  }
}
