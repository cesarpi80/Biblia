import { randomUUID } from 'node:crypto';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { FastifyBaseLogger } from 'fastify';
import nodemailer from 'nodemailer';
import type { Env } from '../env';

type Logger = Pick<FastifyBaseLogger, 'info' | 'warn' | 'error'>;
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

// ---------------------------------------------------------------------------
// Email
// ---------------------------------------------------------------------------

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

export interface Mailer {
  send(message: MailMessage): Promise<void>;
}

/** SMTP when configured; otherwise emails are written to the log (development). */
export function createMailer(env: Env, logger: Logger): Mailer {
  if (!env.SMTP_HOST) {
    return {
      send(message) {
        logger.info(
          { to: message.to, subject: message.subject },
          'email not sent: SMTP_HOST unset',
        );
        return Promise.resolve();
      },
    };
  }
  const transport = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465,
    ...(env.SMTP_USER ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASS ?? '' } } : {}),
  });
  return {
    async send(message) {
      await transport.sendMail({ from: env.SMTP_FROM ?? env.SMTP_USER, ...message });
    },
  };
}

// ---------------------------------------------------------------------------
// File storage (S3-compatible, signed URLs only)
// ---------------------------------------------------------------------------

export interface FileStorage {
  /** Signed PUT URL valid for 10 minutes. */
  presignUpload(key: string, contentType: string): Promise<string>;
  /** Signed GET URL valid for 24 hours. */
  signedUrl(key: string): Promise<string>;
}

export function createS3Storage(env: Env): FileStorage | null {
  if (!env.S3_BUCKET || !env.S3_ACCESS_KEY || !env.S3_SECRET_KEY) return null;
  const bucket = env.S3_BUCKET;
  const client = new S3Client({
    region: env.S3_REGION,
    ...(env.S3_ENDPOINT ? { endpoint: env.S3_ENDPOINT, forcePathStyle: true } : {}),
    credentials: { accessKeyId: env.S3_ACCESS_KEY, secretAccessKey: env.S3_SECRET_KEY },
  });
  return {
    presignUpload: (key, contentType) =>
      getSignedUrl(
        client,
        new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: contentType }),
        {
          expiresIn: 600,
        },
      ),
    signedUrl: (key) =>
      getSignedUrl(client, new GetObjectCommand({ Bucket: bucket, Key: key }), {
        expiresIn: 86_400,
      }),
  };
}

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

/** Keys live under the church's prefix, so a key from one church is useless to another. */
export function uploadKey(churchId: string, kind: string, contentType: string): string {
  return `churches/${churchId}/${kind}/${randomUUID()}.${EXTENSIONS[contentType] ?? 'bin'}`;
}

export const keyBelongsTo = (key: string, churchId: string): boolean =>
  key.startsWith(`churches/${churchId}/`);

// ---------------------------------------------------------------------------
// YouTube
// ---------------------------------------------------------------------------

export interface YouTubeVideo {
  videoId: string;
  title: string;
  publishedAt: Date;
  thumbnailUrl: string | null;
}

export type ChannelInput =
  | { kind: 'id'; value: string }
  | { kind: 'handle'; value: string }
  | { kind: 'username'; value: string };

/** Accepts @handle, a UC… id, or youtube.com/@x, /channel/UC…, /user/x and /c/x addresses. */
export function parseChannelInput(raw: string): ChannelInput | null {
  const input = raw.trim();
  if (/^UC[\w-]{22}$/.test(input)) return { kind: 'id', value: input };
  if (/^@[\w.-]{3,100}$/.test(input)) return { kind: 'handle', value: input };
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`);
  } catch {
    return null;
  }
  if (!/(^|\.)youtube\.com$/i.test(url.hostname)) return null;
  const [first, second] = url.pathname.split('/').filter(Boolean);
  if (!first) return null;
  if (first.startsWith('@')) return { kind: 'handle', value: decodeURIComponent(first) };
  if (first === 'channel' && second && /^UC[\w-]{22}$/.test(second)) {
    return { kind: 'id', value: second };
  }
  if ((first === 'user' || first === 'c') && second) {
    return { kind: 'username', value: decodeURIComponent(second) };
  }
  return null;
}

const decodeXml = (text: string): string =>
  text
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) =>
      String.fromCodePoint(Number.parseInt(code, 16)),
    )
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

/** Parses the public Atom feed https://www.youtube.com/feeds/videos.xml?channel_id=… */
export function parseVideoFeed(xml: string): YouTubeVideo[] {
  const videos: YouTubeVideo[] = [];
  for (const [, entry = ''] of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const videoId = /<yt:videoId>([^<]+)<\/yt:videoId>/.exec(entry)?.[1];
    const title = /<title>([\s\S]*?)<\/title>/.exec(entry)?.[1];
    const published = /<published>([^<]+)<\/published>/.exec(entry)?.[1];
    const thumbnail = /<media:thumbnail[^>]*url="([^"]+)"/.exec(entry)?.[1];
    const publishedAt = published ? new Date(published) : null;
    if (!videoId || title === undefined || !publishedAt || Number.isNaN(publishedAt.getTime())) {
      continue;
    }
    videos.push({
      videoId: videoId.trim(),
      title: decodeXml(title.trim()),
      publishedAt,
      thumbnailUrl: thumbnail ? decodeXml(thumbnail) : null,
    });
  }
  return videos;
}

export class YouTubeError extends Error {}

export class YouTubeClient {
  constructor(private readonly options: { apiKey: string | undefined; fetch?: FetchLike }) {}

  private get fetch(): FetchLike {
    return this.options.fetch ?? fetch;
  }

  /** Resolves a channel address with the Data API (1 quota unit). Null when it does not exist. */
  async resolveChannel(input: ChannelInput): Promise<{ channelId: string; title: string } | null> {
    if (!this.options.apiKey) throw new YouTubeError('YOUTUBE_API_KEY is not set');
    const params = new URLSearchParams({ part: 'snippet', key: this.options.apiKey });
    if (input.kind === 'id') params.set('id', input.value);
    else if (input.kind === 'handle') params.set('forHandle', input.value);
    else params.set('forUsername', input.value);
    const response = await this.fetch(
      `https://www.googleapis.com/youtube/v3/channels?${params.toString()}`,
    );
    if (!response.ok) throw new YouTubeError(`YouTube Data API returned ${response.status}`);
    const body = (await response.json()) as {
      items?: { id?: string; snippet?: { title?: string } }[];
    };
    const item = body.items?.[0];
    if (!item?.id) return null;
    return { channelId: item.id, title: item.snippet?.title ?? '' };
  }

  /** Latest videos from the public feed (no API key or quota needed). */
  async fetchFeed(channelId: string): Promise<YouTubeVideo[]> {
    const response = await this.fetch(
      `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`,
    );
    if (!response.ok) throw new YouTubeError(`YouTube feed returned ${response.status}`);
    return parseVideoFeed(await response.text());
  }
}

// ---------------------------------------------------------------------------
// Expo push notifications
// ---------------------------------------------------------------------------

export interface PushMessage {
  to: string;
  title: string;
  body: string;
  data?: Record<string, string>;
}

export interface PushSender {
  /** Returns tokens Expo reported as no longer registered, to delete them. */
  send(messages: PushMessage[]): Promise<{ invalidTokens: string[] }>;
}

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const EXPO_BATCH = 100;

export class ExpoPushSender implements PushSender {
  constructor(private readonly options: { accessToken: string | undefined; fetch?: FetchLike }) {}

  async send(messages: PushMessage[]): Promise<{ invalidTokens: string[] }> {
    const invalidTokens: string[] = [];
    const doFetch = this.options.fetch ?? fetch;
    for (let start = 0; start < messages.length; start += EXPO_BATCH) {
      const batch = messages.slice(start, start + EXPO_BATCH);
      const response = await doFetch(EXPO_PUSH_URL, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          ...(this.options.accessToken
            ? { authorization: `Bearer ${this.options.accessToken}` }
            : {}),
        },
        body: JSON.stringify(batch.map((message) => ({ ...message, sound: 'default' }))),
      });
      if (!response.ok) continue;
      const body = (await response.json()) as {
        data?: { status?: string; details?: { error?: string } }[];
      };
      body.data?.forEach((ticket, index) => {
        const message = batch[index];
        if (message && ticket.details?.error === 'DeviceNotRegistered') {
          invalidTokens.push(message.to);
        }
      });
    }
    return { invalidTokens };
  }
}
