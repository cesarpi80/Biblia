import { parsePassageRef, testamentOf } from '@bibleapp/shared';
import type { Db } from '../src/db';
import type { Passage } from '../src/generated/prisma/client';

export interface FakeApiBible {
  fetch: typeof fetch;
  /** Every request URL, in order. */
  calls: URL[];
  /** Header values of the last request. */
  lastHeaders: () => Headers | null;
}

type Handler = (url: URL, callIndex: number) => Response | Promise<Response>;

function spanCount(reference: string): number {
  const span = parsePassageRef(reference);
  if (!span || span.startChapter !== span.endChapter) return 1;
  return span.endVerse - span.startVerse + 1;
}

/** Placeholder payload: tests never store real scripture text. */
export function passageResponse(bibleId: string, reference: string, withToken = true): Response {
  return Response.json({
    data: {
      id: reference,
      bibleId,
      reference: `Fake ${reference}`,
      content: [{ placeholder: true, reference }],
      verseCount: spanCount(reference),
      copyright: `Fake copyright for ${bibleId}`,
    },
    ...(withToken ? { meta: { fumsToken: `fums-${bibleId}-${reference}` } } : {}),
  });
}

export const defaultHandler: Handler = (url) => {
  const match = /\/bibles\/([^/]+)\/passages\/([^/?]+)$/.exec(url.pathname);
  if (!match?.[1] || !match[2]) return new Response('not found', { status: 404 });
  return passageResponse(decodeURIComponent(match[1]), decodeURIComponent(match[2]));
};

/** Stand-in for API.Bible. No test ever reaches the real service. */
export function createFakeApiBible(handler: Handler = defaultHandler): FakeApiBible {
  const calls: URL[] = [];
  let headers: Headers | null = null;
  const fakeFetch = async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    calls.push(url);
    headers = new Headers(init?.headers);
    return handler(url, calls.length - 1);
  };
  return { fetch: fakeFetch, calls, lastHeaders: () => headers };
}

export async function createPassage(
  db: Db,
  reference: string,
  verseCount = spanCount(reference),
): Promise<Passage> {
  const span = parsePassageRef(reference);
  if (!span) throw new Error(`bad reference ${reference}`);
  return db.passage.create({
    data: {
      reference,
      testament: testamentOf(span.bookCode),
      verseCount,
      bookCode: span.bookCode,
      startChapter: span.startChapter,
      startVerse: span.startVerse,
      endChapter: span.endChapter,
      endVerse: span.endVerse,
    },
  });
}

export const noSleep = (): Promise<void> => Promise.resolve();
