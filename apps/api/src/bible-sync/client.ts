import { parsePassageRef } from '@bibleapp/shared';
import { z } from 'zod';
import { API_MAX_RETRIES, API_RETRY_BASE_DELAY_MS } from './constants';
import type { QuotaGuard } from './quota';

/**
 * Whether two passage ids cover the same verses. API.Bible answers
 * `1PE.5.7-1PE.5.7` with the id `1PE.5.7`.
 */
function sameVerses(a: string, b: string): boolean {
  const left = parsePassageRef(a);
  const right = parsePassageRef(b);
  return (
    left !== null &&
    right !== null &&
    left.bookCode === right.bookCode &&
    left.startChapter === right.startChapter &&
    left.startVerse === right.startVerse &&
    left.endChapter === right.endChapter &&
    left.endVerse === right.endVerse
  );
}

export type BibleApiErrorKind = 'quota_exhausted' | 'http' | 'network' | 'invalid_response';

export class BibleApiError extends Error {
  constructor(
    readonly kind: BibleApiErrorKind,
    readonly status?: number,
  ) {
    super(status ? `API.Bible ${kind} (${status})` : `API.Bible ${kind}`);
    this.name = 'BibleApiError';
  }
}

export interface ApiPassage {
  reference: string;
  content: unknown;
  verseCount: number;
  copyright: string;
  /** Null if API.Bible did not send one (its location in `meta` is not yet confirmed). */
  fumsToken: string | null;
}

/**
 * Shape documented at https://docs.api.bible/guides/passages. The FUMS token is
 * documented as `meta.fumsToken` (https://docs.api.bible/resources/fair-use).
 */
const passageResponseSchema = z.object({
  data: z.object({
    id: z.string(),
    content: z.unknown(),
    verseCount: z.number().int().nonnegative(),
    copyright: z.string(),
  }),
  meta: z.object({ fumsToken: z.string().min(1).optional() }).optional(),
});

const biblesResponseSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      abbreviation: z.string().nullish(),
      abbreviationLocal: z.string().nullish(),
      name: z.string().nullish(),
      nameLocal: z.string().nullish(),
      language: z.object({ id: z.string(), name: z.string().nullish() }).nullish(),
    }),
  ),
});
export type ApiBibleSummary = z.infer<typeof biblesResponseSchema>['data'][number];

/** Passage text options: plain structured content, no notes or headings. */
const PASSAGE_QUERY = {
  'content-type': 'json',
  'include-notes': 'false',
  'include-titles': 'false',
  'include-chapter-numbers': 'false',
  'include-verse-numbers': 'true',
  'include-verse-spans': 'false',
} as const;

export interface BibleApiClientOptions {
  baseUrl: string;
  apiKey: string;
  quota: QuotaGuard;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => Date;
  maxRetries?: number;
  retryBaseDelayMs?: number;
}

function isRetryable(status: number): boolean {
  return status === 429 || status >= 500;
}

/**
 * The only code that talks to API.Bible. Server-side only; every attempt
 * (retries included) is counted against the monthly quota before it is sent.
 */
export class BibleApiClient {
  private readonly fetchFn: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => Date;
  private readonly maxRetries: number;
  private readonly retryBaseDelayMs: number;

  constructor(private readonly options: BibleApiClientOptions) {
    this.fetchFn = options.fetch ?? globalThis.fetch;
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.now = options.now ?? (() => new Date());
    this.maxRetries = options.maxRetries ?? API_MAX_RETRIES;
    this.retryBaseDelayMs = options.retryBaseDelayMs ?? API_RETRY_BASE_DELAY_MS;
  }

  async getPassage(bibleId: string, reference: string): Promise<ApiPassage> {
    const path = `/bibles/${encodeURIComponent(bibleId)}/passages/${encodeURIComponent(reference)}`;
    const parsed = passageResponseSchema.safeParse(await this.request(path, PASSAGE_QUERY));
    if (!parsed.success) throw new BibleApiError('invalid_response');
    // API.Bible truncates long passages and reports the shortened range in `id`.
    if (!sameVerses(parsed.data.data.id, reference)) throw new BibleApiError('invalid_response');
    return {
      reference,
      content: parsed.data.data.content,
      verseCount: parsed.data.data.verseCount,
      copyright: parsed.data.data.copyright,
      fumsToken: parsed.data.meta?.fumsToken ?? null,
    };
  }

  async listBibles(): Promise<ApiBibleSummary[]> {
    const parsed = biblesResponseSchema.safeParse(await this.request('/bibles', {}));
    if (!parsed.success) throw new BibleApiError('invalid_response');
    return parsed.data.data;
  }

  private async request(path: string, query: Record<string, string>): Promise<unknown> {
    const url = new URL(`${this.options.baseUrl.replace(/\/$/, '')}${path}`);
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);

    for (let attempt = 0; ; attempt += 1) {
      if (!(await this.options.quota.reserveCall(this.now()))) {
        throw new BibleApiError('quota_exhausted');
      }

      let failure: BibleApiError;
      try {
        const response = await this.fetchFn(url, {
          headers: { 'api-key': this.options.apiKey, accept: 'application/json' },
        });
        if (response.ok) {
          try {
            return await response.json();
          } catch {
            throw new BibleApiError('invalid_response', response.status);
          }
        }
        failure = new BibleApiError('http', response.status);
        if (!isRetryable(response.status)) throw failure;
      } catch (error) {
        if (error instanceof BibleApiError) throw error;
        failure = new BibleApiError('network');
      }

      if (attempt >= this.maxRetries) throw failure;
      await this.sleep(this.retryBaseDelayMs * 2 ** attempt);
    }
  }
}
