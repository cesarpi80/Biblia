import {
  blockContentSchemas,
  BLOCK_PASSAGE_COUNT,
  type CompleteDayResponse,
  type EditorSeriesResponse,
  type MyStudiesResponse,
  type PublicUser,
  type SeriesDetail,
  type SeriesDocument,
  type SeriesSummary,
  type Topic,
  type Track,
} from '@bibleapp/shared';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { readSeedFile, seedStudies } from '../src/seed/studies';
import {
  closeTestContext,
  createChurch,
  createTestContext,
  member,
  registerUser,
  resetDb,
  type TestContext,
} from './helpers';

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

function call(ctx: TestContext, token: string, method: Method, url: string, payload?: object) {
  return ctx.app.inject({
    method,
    url,
    headers: { authorization: `Bearer ${token}` },
    ...(payload ? { payload } : {}),
  });
}

async function seedDocument(track: Track, topicId: string): Promise<SeriesDocument> {
  const seed = await readSeedFile();
  const series = seed.series.find((item) => item.track === track);
  if (!series) throw new Error(`no seed series for ${track}`);
  return { ...series, topicId };
}

async function topicId(ctx: TestContext, slug: string): Promise<string> {
  return (await ctx.db.topic.findUniqueOrThrow({ where: { slug } })).id;
}

async function seededSeriesId(ctx: TestContext, track: Track): Promise<string> {
  const series = await ctx.db.series.findFirstOrThrow({ where: { scope: 'global', track } });
  return series.id;
}

/** Creates a series through the editor API, filled with the seed document. */
async function createSeries(
  ctx: TestContext,
  token: string,
  track: Track,
  options: { topicSlug?: string; edit?: (doc: SeriesDocument) => void } = {},
): Promise<string> {
  const topic = await topicId(ctx, options.topicSlug ?? 'anxiety');
  const created = await call(ctx, token, 'POST', '/editor/series', { topicId: topic, track });
  expect(created.statusCode).toBe(201);
  const { id } = created.json<EditorSeriesResponse>();
  const doc = await seedDocument(track, topic);
  options.edit?.(doc);
  const saved = await call(ctx, token, 'PUT', `/editor/series/${id}`, doc);
  expect(saved.statusCode).toBe(200);
  return id;
}

async function publish(ctx: TestContext, token: string, id: string) {
  return call(ctx, token, 'POST', `/editor/series/${id}/publish`);
}

async function anxietySeries(ctx: TestContext, token: string, track: Track) {
  const response = await call(ctx, token, 'GET', `/studies/topics/anxiety/series?track=${track}`);
  expect(response.statusCode).toBe(200);
  return response.json<{ series: SeriesSummary[] }>().series;
}

describe('series editor', () => {
  let ctx: TestContext;
  let admin: string;

  beforeAll(async () => {
    ctx = await createTestContext();
  });
  afterAll(async () => {
    await closeTestContext(ctx);
  });
  beforeEach(async () => {
    await resetDb(ctx.db);
    await seedStudies(ctx.db);
    ctx.jobs.length = 0;
    admin = (await member(ctx, 'super_admin')).token;
  });

  it('seeds the sample anxiety series as valid drafts in both tracks and languages', async () => {
    const list = await call(ctx, admin, 'GET', '/editor/series');
    const series = list.json<{ series: { id: string; status: string; track: Track }[] }>().series;
    expect(series.map((item) => item.track).sort()).toEqual(['exploring', 'growing']);
    expect(series.every((item) => item.status === 'draft')).toBe(true);

    for (const item of series) {
      const detail = (
        await call(ctx, admin, 'GET', `/editor/series/${item.id}`)
      ).json<EditorSeriesResponse>();
      expect(detail.validation.issues).toEqual([]);
      expect(detail.validation.canPublish).toBe(true);
      expect(detail.validation.completeLanguages).toEqual(['es', 'en']);
      expect(detail.document.days).toHaveLength(5);
      expect(detail.estimate.newPassages).toBeGreaterThan(0);
      expect(detail.estimate.callsNow).toBe(detail.estimate.newPassages * 2);
      expect(detail.estimate.churchMonthlyLimit).toBeNull();
    }
  });

  it('is open only to pastors with a church and super admins', async () => {
    const churchId = await createChurch(ctx.db);
    for (const role of ['visitor', 'member', 'leader'] as const) {
      const { token } = await member(ctx, role, churchId);
      expect((await call(ctx, token, 'GET', '/editor/series')).statusCode).toBe(403);
    }
    const homeless = await member(ctx, 'pastor');
    expect((await call(ctx, homeless.token, 'GET', '/editor/series')).statusCode).toBe(403);
    const pastor = await member(ctx, 'pastor', churchId);
    expect((await call(ctx, pastor.token, 'GET', '/editor/series')).statusCode).toBe(200);
  });

  it('keeps each church series inside its church and global series with super admins', async () => {
    const pastorA = await member(ctx, 'pastor', await createChurch(ctx.db));
    const pastorB = await member(ctx, 'pastor', await createChurch(ctx.db));
    const id = await createSeries(ctx, pastorA.token, 'growing');

    expect((await call(ctx, pastorB.token, 'GET', `/editor/series/${id}`)).statusCode).toBe(404);
    expect(
      (await call(ctx, pastorB.token, 'POST', `/editor/series/${id}/publish`)).statusCode,
    ).toBe(404);
    expect((await call(ctx, admin, 'GET', `/editor/series/${id}`)).statusCode).toBe(404);
    const listB = (await call(ctx, pastorB.token, 'GET', '/editor/series')).json<{
      series: unknown[];
    }>();
    expect(listB.series).toEqual([]);

    const globalId = await seededSeriesId(ctx, 'exploring');
    expect((await call(ctx, pastorA.token, 'GET', `/editor/series/${globalId}`)).statusCode).toBe(
      404,
    );
  });

  it('publishes a valid series, queues a sync for its passages and shows it to users', async () => {
    const id = await seededSeriesId(ctx, 'exploring');
    const before = (
      await call(ctx, admin, 'GET', `/editor/series/${id}`)
    ).json<EditorSeriesResponse>();

    const response = await publish(ctx, admin, id);
    expect(response.statusCode).toBe(200);
    expect(response.json<EditorSeriesResponse>().status).toBe('published');
    expect(ctx.jobs).toHaveLength(1);
    const job = ctx.jobs[0];
    expect(job?.kind).toBe('publish');
    expect(job?.kind === 'publish' ? job.passageIds.length : 0).toBe(before.estimate.newPassages);

    const visitor = await member(ctx, 'visitor');
    expect(await anxietySeries(ctx, visitor.token, 'exploring')).toHaveLength(1);
  });

  it('refuses to publish a series that breaks the rules and returns the issues', async () => {
    const created = await call(ctx, admin, 'POST', '/editor/series', {
      topicId: await topicId(ctx, 'anxiety'),
      track: 'growing',
    });
    const { id } = created.json<EditorSeriesResponse>();
    const response = await publish(ctx, admin, id);
    expect(response.statusCode).toBe(422);
    const body = response.json<{ error: { code: string; issues: unknown[] } }>();
    expect(body.error.code).toBe('errors.seriesInvalid');
    expect(body.error.issues.length).toBeGreaterThan(0);
    expect(ctx.jobs).toEqual([]);
  });

  it('rejects malformed passage references when saving', async () => {
    const id = await seededSeriesId(ctx, 'growing');
    const doc = await seedDocument('growing', await topicId(ctx, 'anxiety'));
    const block = doc.days[0]?.blocks.find((item) => item.type === 'passage');
    if (!block) throw new Error('no passage block');
    block.passages = ['Juan 3:16'];
    expect((await call(ctx, admin, 'PUT', `/editor/series/${id}`, doc)).statusCode).toBe(400);
  });

  it('requires unpublishing before editing, and deletes only never-published drafts', async () => {
    const id = await seededSeriesId(ctx, 'growing');
    await publish(ctx, admin, id);
    const doc = await seedDocument('growing', await topicId(ctx, 'anxiety'));
    expect((await call(ctx, admin, 'PUT', `/editor/series/${id}`, doc)).statusCode).toBe(409);
    expect((await call(ctx, admin, 'DELETE', `/editor/series/${id}`)).statusCode).toBe(409);

    expect((await call(ctx, admin, 'POST', `/editor/series/${id}/unpublish`)).statusCode).toBe(200);
    expect((await call(ctx, admin, 'PUT', `/editor/series/${id}`, doc)).statusCode).toBe(200);
    expect((await call(ctx, admin, 'DELETE', `/editor/series/${id}`)).statusCode).toBe(409);

    const draft = await seededSeriesId(ctx, 'exploring');
    expect((await call(ctx, admin, 'DELETE', `/editor/series/${draft}`)).statusCode).toBe(204);
  });

  it('lets only super admins manage topics', async () => {
    const pastor = await member(ctx, 'pastor', await createChurch(ctx.db));
    const topic = {
      slug: 'hope',
      nameEs: 'Esperanza',
      nameEn: 'Hope',
      icon: 'sunrise',
      sortOrder: 100,
      isSensitive: false,
    };
    expect((await call(ctx, pastor.token, 'POST', '/admin/topics', topic)).statusCode).toBe(403);
    expect((await call(ctx, admin, 'POST', '/admin/topics', topic)).statusCode).toBe(201);
    expect((await call(ctx, admin, 'POST', '/admin/topics', topic)).statusCode).toBe(409);
    const topics = await call(ctx, pastor.token, 'GET', '/editor/topics');
    expect(topics.json<{ topics: unknown[] }>().topics).toHaveLength(11);
  });
});

describe('publishing limits', () => {
  let clock = new Date('2026-11-15T12:00:00Z');
  let ctx: TestContext;

  afterEach(async () => {
    await closeTestContext(ctx);
  });

  it('allows a church 4 new series per calendar month; republishing does not count', async () => {
    ctx = await createTestContext({ now: () => clock });
    await resetDb(ctx.db);
    await seedStudies(ctx.db);
    const pastor = await member(ctx, 'pastor', await createChurch(ctx.db));
    const tracks: Track[] = ['exploring', 'growing', 'exploring', 'growing', 'exploring'];
    const ids: string[] = [];
    for (const track of tracks) ids.push(await createSeries(ctx, pastor.token, track));

    for (const id of ids.slice(0, 4))
      expect((await publish(ctx, pastor.token, id)).statusCode).toBe(200);
    const fifth = ids[4] ?? '';
    const detail = (
      await call(ctx, pastor.token, 'GET', `/editor/series/${fifth}`)
    ).json<EditorSeriesResponse>();
    expect(detail.estimate.churchPublishedThisMonth).toBe(4);
    expect(detail.estimate.churchMonthlyLimit).toBe(4);
    const refused = await publish(ctx, pastor.token, fifth);
    expect(refused.statusCode).toBe(409);
    expect(refused.json<{ error: { code: string } }>().error.code).toBe(
      'errors.churchMonthlyLimit',
    );

    const first = ids[0] ?? '';
    await call(ctx, pastor.token, 'POST', `/editor/series/${first}/unpublish`);
    expect((await publish(ctx, pastor.token, first)).statusCode).toBe(200);

    // Another church has its own allowance.
    const other = await member(ctx, 'pastor', await createChurch(ctx.db));
    expect(
      (await publish(ctx, other.token, await createSeries(ctx, other.token, 'growing'))).statusCode,
    ).toBe(200);

    clock = new Date('2026-12-01T00:30:00Z');
    expect((await publish(ctx, pastor.token, fifth)).statusCode).toBe(200);
  });

  it('refuses to publish when the worst-case monthly API.Bible calls exceed the cap', async () => {
    ctx = await createTestContext({ env: { BIBLE_API_MONTHLY_HARD_LIMIT: 50 } });
    await resetDb(ctx.db);
    await seedStudies(ctx.db);
    const admin = (await member(ctx, 'super_admin')).token;
    const id = await seededSeriesId(ctx, 'exploring');

    const detail = (
      await call(ctx, admin, 'GET', `/editor/series/${id}`)
    ).json<EditorSeriesResponse>();
    expect(detail.estimate.withinBudget).toBe(false);
    expect(detail.estimate.worstCaseMonthlyCallsAfter).toBe(detail.estimate.newPassages * 2 * 2);

    const response = await publish(ctx, admin, id);
    expect(response.statusCode).toBe(409);
    expect(response.json<{ error: { code: string } }>().error.code).toBe(
      'errors.bibleBudgetExceeded',
    );
    expect(ctx.jobs).toEqual([]);
    expect((await ctx.db.series.findUniqueOrThrow({ where: { id } })).status).toBe('draft');
  });
});

describe('studies for users', () => {
  let clock = new Date('2026-11-10T18:00:00Z');
  let ctx: TestContext;
  let admin: string;

  beforeAll(async () => {
    ctx = await createTestContext({ now: () => clock });
  });
  afterAll(async () => {
    await closeTestContext(ctx);
  });
  beforeEach(async () => {
    clock = new Date('2026-11-10T18:00:00Z');
    await resetDb(ctx.db);
    await seedStudies(ctx.db);
    admin = (await member(ctx, 'super_admin')).token;
    for (const track of ['exploring', 'growing'] as const) {
      expect((await publish(ctx, admin, await seededSeriesId(ctx, track))).statusCode).toBe(200);
    }
  });

  it('shows church series only to members of that approved church', async () => {
    const churchA = await createChurch(ctx.db);
    const churchB = await createChurch(ctx.db);
    const pastorA = await member(ctx, 'pastor', churchA);
    const churchSeries = await createSeries(ctx, pastorA.token, 'growing');
    await publish(ctx, pastorA.token, churchSeries);

    const memberA = await member(ctx, 'member', churchA);
    const memberB = await member(ctx, 'member', churchB);
    const visitor = await member(ctx, 'visitor');
    expect(await anxietySeries(ctx, memberA.token, 'growing')).toHaveLength(2);
    expect(await anxietySeries(ctx, memberB.token, 'growing')).toHaveLength(1);
    expect(await anxietySeries(ctx, visitor.token, 'growing')).toHaveLength(1);
    expect(
      (await call(ctx, memberB.token, 'GET', `/studies/series/${churchSeries}`)).statusCode,
    ).toBe(404);
    expect(
      (await call(ctx, memberB.token, 'POST', `/studies/series/${churchSeries}/start`)).statusCode,
    ).toBe(404);
    expect(
      (await call(ctx, memberA.token, 'GET', `/studies/series/${churchSeries}`)).statusCode,
    ).toBe(200);

    await ctx.db.church.update({ where: { id: churchA }, data: { status: 'suspended' } });
    expect(await anxietySeries(ctx, memberA.token, 'growing')).toHaveLength(1);
  });

  it('completes the sample series in both tracks and both languages', async () => {
    for (const track of ['exploring', 'growing'] as const) {
      for (const locale of ['es', 'en'] as const) {
        clock = new Date('2026-11-10T18:00:00Z');
        const user = await member(ctx, 'visitor', null, { locale, track });
        const id = await seededSeriesId(ctx, track);
        const detail = (await call(ctx, user.token, 'GET', `/studies/series/${id}`)).json<{
          series: SeriesDetail;
        }>().series;
        expect(detail.language).toBe(locale);
        expect(detail.days).toHaveLength(5);

        for (const day of detail.days) {
          expect(day.title).not.toBe('');
          for (const block of day.blocks) {
            expect(blockContentSchemas[block.type].safeParse(block.content).success).toBe(true);
            expect(block.passages).toHaveLength(BLOCK_PASSAGE_COUNT[block.type]);
          }
          const done = await call(
            ctx,
            user.token,
            'POST',
            `/studies/series/${id}/days/${day.dayNumber}/complete`,
          );
          expect(done.statusCode).toBe(200);
          clock = new Date(clock.getTime() + 24 * 60 * 60 * 1000);
        }
        const mine = (await call(ctx, user.token, 'GET', '/me/studies')).json<MyStudiesResponse>();
        expect(mine.completed.map((series) => series.id)).toEqual([id]);
        expect(mine.streak.longest).toBe(5);
      }
    }
  });

  it('hides drafts from everyone outside the editor', async () => {
    const draft = await createSeries(ctx, admin, 'growing');
    const visitor = await member(ctx, 'visitor');
    expect((await call(ctx, visitor.token, 'GET', `/studies/series/${draft}`)).statusCode).toBe(
      404,
    );
  });

  it('shows a series only where its languages are complete', async () => {
    const spanishOnly = await createSeries(ctx, admin, 'exploring', {
      topicSlug: 'grief',
      edit: (doc) => {
        doc.title.en = '';
      },
    });
    const published = (await publish(ctx, admin, spanishOnly)).json<EditorSeriesResponse>();
    expect(published.validation.completeLanguages).toEqual(['es']);

    const grief = async (token: string) =>
      (await call(ctx, token, 'GET', '/studies/topics/grief/series?track=exploring')).json<{
        series: SeriesSummary[];
      }>().series.length;
    expect(await grief((await member(ctx, 'visitor', null, { locale: 'es' })).token)).toBe(1);
    expect(await grief((await member(ctx, 'visitor', null, { locale: 'en' })).token)).toBe(0);
    const english = await createChurch(ctx.db, { languageMode: 'en' });
    const bilingual = await createChurch(ctx.db, { languageMode: 'bilingual' });
    const spanish = await createChurch(ctx.db, { languageMode: 'es' });
    expect(await grief((await member(ctx, 'member', english, { locale: 'es' })).token)).toBe(0);
    expect(await grief((await member(ctx, 'member', bilingual)).token)).toBe(0);
    // An English speaker in a Spanish church still gets it, in Spanish.
    const reader = await member(ctx, 'member', spanish, { locale: 'en' });
    const series = (await call(ctx, reader.token, 'GET', `/studies/series/${spanishOnly}`)).json<{
      series: SeriesDetail;
    }>().series;
    expect(series.language).toBe('es');
  });

  it('lists topics in the user language and never leads a sensitive topic with a study', async () => {
    const visitor = await member(ctx, 'visitor', null, { locale: 'en', track: 'growing' });
    const topics = (await call(ctx, visitor.token, 'GET', '/studies/topics')).json<{
      topics: Topic[];
    }>().topics;
    const anxiety = topics.find((topic) => topic.slug === 'anxiety');
    expect(anxiety).toMatchObject({ name: 'Anxiety', seriesCount: 1, isSensitive: false });
    expect(topics.find((topic) => topic.slug === 'self-harm')?.isSensitive).toBe(true);
    const crisis = await call(ctx, visitor.token, 'GET', '/studies/topics/self-harm/series');
    expect(crisis.json<{ series: unknown[] }>().series).toEqual([]);
  });

  it('unlocks one day per calendar day, keeps order, tracks the streak and suggests what is next', async () => {
    const next = await createSeries(ctx, admin, 'exploring', { topicSlug: 'loneliness' });
    await publish(ctx, admin, next);
    const user = await member(ctx, 'visitor', null, { timeZone: 'America/Mexico_City' });
    const id = await seededSeriesId(ctx, 'exploring');
    const complete = (day: number) =>
      call(ctx, user.token, 'POST', `/studies/series/${id}/days/${day}/complete`);

    const started = await call(ctx, user.token, 'POST', `/studies/series/${id}/start`);
    expect(
      started.json<{ progress: { currentDay: number; nextDayUnlocked: boolean } }>().progress,
    ).toMatchObject({
      currentDay: 1,
      nextDayUnlocked: true,
    });

    const day1 = (await complete(1)).json<CompleteDayResponse>();
    expect(day1.progress).toMatchObject({
      currentDay: 2,
      completedDays: [1],
      nextDayUnlocked: false,
    });
    expect(day1.streak).toEqual({ current: 1, longest: 1 });
    expect((await complete(3)).statusCode).toBe(409);

    clock = new Date('2026-11-11T18:00:00Z');
    expect((await complete(2)).json<CompleteDayResponse>().streak).toEqual({
      current: 2,
      longest: 2,
    });
    await complete(3);
    await complete(4);
    const last = (await complete(5)).json<CompleteDayResponse>();
    expect(last.seriesCompleted).toBe(true);
    expect(last.progress.completedDays).toEqual([1, 2, 3, 4, 5]);
    expect(last.nextSuggestion?.id).toBe(next);
    expect((await complete(5)).statusCode).toBe(200);

    const mine = (await call(ctx, user.token, 'GET', '/me/studies')).json<MyStudiesResponse>();
    expect(mine.completed.map((series) => series.id)).toEqual([id]);
    expect(mine.inProgress).toEqual([]);
    expect(mine.today).toBeNull();
    expect(mine.streak).toEqual({ current: 2, longest: 2 });

    clock = new Date('2026-11-14T18:00:00Z');
    const later = (await call(ctx, user.token, 'GET', '/me/studies')).json<MyStudiesResponse>();
    expect(later.streak).toEqual({ current: 0, longest: 2 });
  });

  it('shows the pending day of the active series on the Today screen', async () => {
    const user = await member(ctx, 'visitor');
    const id = await seededSeriesId(ctx, 'growing');
    await call(ctx, user.token, 'POST', `/studies/series/${id}/days/1/complete`);
    const mine = (await call(ctx, user.token, 'GET', '/me/studies')).json<MyStudiesResponse>();
    expect(mine.today).toMatchObject({ dayNumber: 2, series: { id } });
    expect(mine.inProgress).toHaveLength(1);
  });

  it('keeps answers private and encrypted at rest', async () => {
    const user = await member(ctx, 'visitor');
    const other = await member(ctx, 'visitor');
    const id = await seededSeriesId(ctx, 'exploring');
    const detail = (await call(ctx, user.token, 'GET', `/studies/series/${id}`)).json<{
      series: SeriesDetail;
    }>().series;
    const blocks = detail.days.flatMap((day) => day.blocks);
    const journal = blocks.find((block) => block.type === 'journal');
    const choice = blocks.find((block) => block.type === 'choice');
    const passage = blocks.find((block) => block.type === 'passage');
    if (!journal || !choice || !passage) throw new Error('missing block types in seed');

    const secret = 'Me preocupa mucho mi trabajo';
    const saved = await call(ctx, user.token, 'PUT', `/studies/blocks/${journal.id}/answer`, {
      answer: { text: secret },
    });
    expect(saved.statusCode).toBe(204);
    const row = await ctx.db.userBlockAnswer.findFirstOrThrow({ where: { userId: user.id } });
    expect(JSON.stringify(row.answer)).not.toContain('preocupa');

    const read = async (token: string) =>
      (await call(ctx, token, 'GET', `/studies/series/${id}`))
        .json<{ series: SeriesDetail }>()
        .series.days.flatMap((day) => day.blocks)
        .find((block) => block.id === journal.id)?.answer;
    expect(await read(user.token)).toEqual({ text: secret });
    expect(await read(other.token)).toBeNull();

    const answerTo = (blockId: string, answer: object) =>
      call(ctx, user.token, 'PUT', `/studies/blocks/${blockId}/answer`, { answer });
    expect((await answerTo(choice.id, { optionIndex: 0 })).statusCode).toBe(204);
    expect((await answerTo(choice.id, { optionIndex: 9 })).statusCode).toBe(400);
    expect((await answerTo(passage.id, { text: 'x' })).statusCode).toBe(400);
  });

  it('starts every new account with the 08:00 reading reminder', async () => {
    const { user } = await registerUser(ctx.app);
    expect(user.reminderTime).toBe('08:00');
  });

  it('updates the profile track, reminder time and time zone', async () => {
    const user = await member(ctx, 'visitor');
    const response = await call(ctx, user.token, 'PATCH', '/me', {
      track: 'growing',
      reminderTime: '07:30',
      timeZone: 'America/Mexico_City',
      locale: 'en',
    });
    expect(response.statusCode).toBe(200);
    expect(response.json<{ user: PublicUser }>().user).toMatchObject({
      track: 'growing',
      reminderTime: '07:30',
      timeZone: 'America/Mexico_City',
      locale: 'en',
    });
    expect(
      (await call(ctx, user.token, 'PATCH', '/me', { reminderTime: '25:00' })).statusCode,
    ).toBe(400);
    expect(
      (await call(ctx, user.token, 'PATCH', '/me', { timeZone: 'Mars/Base' })).statusCode,
    ).toBe(400);
    expect((await call(ctx, user.token, 'PATCH', '/me', { reminderTime: null })).statusCode).toBe(
      200,
    );
  });
});
