import type { FastifyBaseLogger } from 'fastify';
import type { Db } from '../db';
import { churchScoped } from './scope';
import type { YouTubeClient } from './services';

type Logger = Pick<FastifyBaseLogger, 'info' | 'warn' | 'error'>;

/**
 * Reads each church's public YouTube feed every 6 hours (CLAUDE.md section 9).
 * Only metadata is stored; videos play in YouTube's embedded player.
 */
export class SermonService {
  constructor(
    private readonly db: Db,
    private readonly youtube: YouTubeClient,
    private readonly logger: Logger,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** Returns how many new videos were added. */
  async syncChurch(churchId: string): Promise<number> {
    const church = await this.db.church.findUnique({ where: { id: churchId } });
    if (!church?.youtubeChannelId || church.status !== 'approved') return 0;
    const videos = await this.youtube.fetchFeed(church.youtubeChannelId);
    const scoped = churchScoped(this.db, churchId);
    let added = 0;
    for (const video of videos) {
      const existing = await scoped.sermon.findFirst({
        where: { youtubeVideoId: video.videoId },
        select: { id: true },
      });
      if (existing) {
        await scoped.sermon.update({
          where: { id: existing.id },
          data: { title: video.title, thumbnailUrl: video.thumbnailUrl },
        });
      } else {
        await scoped.sermon.create({
          data: {
            churchId,
            youtubeVideoId: video.videoId,
            title: video.title,
            thumbnailUrl: video.thumbnailUrl,
            publishedAt: video.publishedAt,
          },
        });
        added += 1;
      }
    }
    await this.db.church.update({ where: { id: churchId }, data: { sermonsSyncedAt: this.now() } });
    return added;
  }

  async syncAll(): Promise<void> {
    const churches = await this.db.church.findMany({
      where: { status: 'approved', youtubeChannelId: { not: null } },
      select: { id: true },
    });
    for (const church of churches) {
      try {
        await this.syncChurch(church.id);
      } catch (error) {
        this.logger.warn({ err: error, churchId: church.id }, 'sermon feed failed');
      }
    }
  }
}
