import type {
  AdminSummaryResponse,
  BadgesResponse,
  MarkReadingResponse,
  MonthlyBookResponse,
  MonthlySummaryResponse,
  SummaryDocument,
} from '@bibleapp/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MonthlyBookService } from '../src/bible-sync/monthly-book';
import {
  closeTestContext,
  createChurch,
  createTestContext,
  member,
  resetDb,
  type TestContext,
} from './helpers';

const NOW = new Date('2026-11-15T12:00:00Z');
let ctx: TestContext;
let clock = NOW;

beforeAll(async () => {
  ctx = await createTestContext({ now: () => clock });
});
afterAll(async () => {
  await closeTestContext(ctx);
});
beforeEach(async () => {
  clock = NOW;
  ctx.jobs.length = 0;
  await resetDb(ctx.db);
});

const auth = (token: string) => ({ authorization: `Bearer ${token}` });

async function mark(token: string, dayNumber: number, read = true) {
  return ctx.app.inject({
    method: read ? 'POST' : 'DELETE',
    url: `/bible/monthly-book/days/${dayNumber}/read`,
    headers: auth(token),
  });
}

async function readingPlan(token: string) {
  const response = await ctx.app.inject({
    method: 'GET',
    url: '/bible/monthly-book',
    headers: auth(token),
  });
  return response.json<MonthlyBookResponse>().book;
}

describe('daily readings', () => {
  it('marks only open days: in the cached segment and not in the future', async () => {
    // Ruth: 4 chapters spread over November, on the 1st, 8th, 16th and 23rd.
    await new MonthlyBookService(ctx.db).set('2026-11', ['RUT'], NOW);
    const user = await member(ctx, 'visitor');

    const plan = await readingPlan(user.token);
    expect(plan?.days.filter((day) => day.chapters.length > 0).map((day) => day.date)).toEqual([
      '2026-11-01',
      '2026-11-08',
      '2026-11-16',
      '2026-11-23',
    ]);
    expect(plan?.days.filter((day) => day.open).map((day) => day.dayNumber)).toEqual([1, 8]);

    const future = await mark(user.token, 16);
    expect(future.statusCode).toBe(409);
    expect(future.json<{ error: { code: string } }>().error.code).toBe('errors.readingNotOpen');
    expect((await mark(user.token, 2)).statusCode).toBe(409);
    expect((await mark(user.token, 40)).statusCode).toBe(400);

    const first = await mark(user.token, 1);
    expect(first.statusCode).toBe(200);
    expect(first.json<MarkReadingResponse>().progress).toEqual({
      readDays: 1,
      readingDays: 4,
      streak: 1,
    });
    // Marking twice changes nothing.
    expect((await mark(user.token, 1)).json<MarkReadingResponse>().progress.readDays).toBe(1);
    expect((await readingPlan(user.token))?.days[0]?.read).toBe(true);

    const undo = await mark(user.token, 1, false);
    expect(undo.json<MarkReadingResponse>().progress.readDays).toBe(0);
  });

  it('awards the book and month badges once', async () => {
    await new MonthlyBookService(ctx.db).set('2026-11', ['RUT'], NOW);
    const user = await member(ctx, 'visitor');
    clock = new Date('2026-11-23T12:00:00Z');

    for (const day of [1, 8, 16]) {
      expect((await mark(user.token, day)).json<MarkReadingResponse>().newBadges).toEqual([]);
    }
    const last = (await mark(user.token, 23)).json<MarkReadingResponse>();
    expect(last.newBadges.map((badge) => [badge.code, badge.ref]).sort()).toEqual([
      ['book_complete', '2026-11:RUT'],
      ['month_complete', '2026-11'],
    ]);

    await mark(user.token, 23, false);
    expect((await mark(user.token, 23)).json<MarkReadingResponse>().newBadges).toEqual([]);

    const badges = await ctx.app.inject({
      method: 'GET',
      url: '/me/badges',
      headers: auth(user.token),
    });
    expect(badges.json<BadgesResponse>().badges).toHaveLength(2);
  });

  it('awards the 7-day streak on the seventh day in a row', async () => {
    await new MonthlyBookService(ctx.db).set('2026-11', ['GEN'], NOW);
    const user = await member(ctx, 'visitor');
    for (let day = 1; day <= 7; day += 1) {
      clock = new Date(`2026-11-0${day}T18:00:00Z`);
      const result = (await mark(user.token, day)).json<MarkReadingResponse>();
      expect(result.progress.streak).toBe(day);
      expect(result.newBadges.map((badge) => badge.code)).toEqual(day === 7 ? ['streak_7'] : []);
    }
  });

  it('keeps progress when the same books are saved again and resets it for other books', async () => {
    const service = new MonthlyBookService(ctx.db);
    await service.set('2026-11', ['RUT'], NOW);
    const user = await member(ctx, 'visitor');
    await mark(user.token, 1);

    await service.set('2026-11', ['RUT'], NOW);
    expect((await readingPlan(user.token))?.progress.readDays).toBe(1);

    await service.set('2026-11', ['RUT', 'JUD'], NOW);
    expect((await readingPlan(user.token))?.progress.readDays).toBe(0);
  });

  it('times the readings with the real words once the server has counted them', async () => {
    const service = new MonthlyBookService(ctx.db);
    await service.set('2026-11', ['JUD'], NOW);
    const user = await member(ctx, 'visitor');
    // Estimate: 25 verses x 25 words / 180 words per minute = 3.5 minutes.
    expect((await readingPlan(user.token))?.days[0]?.minutes).toBe(3);

    const version = await ctx.db.bibleVersion.create({
      data: { code: 'RVR1960', apiBibleId: 'bible-rvr', language: 'es' },
    });
    const passage = await ctx.db.passage.findUniqueOrThrow({
      where: { reference: 'JUD.1.1-JUD.1.25' },
    });
    await ctx.db.passageWordCount.create({
      data: { passageId: passage.id, bibleVersionId: version.id, wordCount: 1800 },
    });
    expect((await readingPlan(user.token))?.days[0]?.minutes).toBe(10);
  });
});

const summary = (reference: string): SummaryDocument => ({
  blocks: [
    {
      type: 'insight',
      content: { es: { title: 'Lo más importante', body: 'Resumen de prueba.' }, en: null },
      passages: [],
    },
    { type: 'passage', content: { es: {}, en: null }, passages: [reference] },
  ],
});

describe('month summary', () => {
  it('is written by the super admin and opens on the last reading day', async () => {
    await new MonthlyBookService(ctx.db).set('2026-11', ['JHN'], NOW);
    const admin = await member(ctx, 'super_admin');
    const pastor = await member(ctx, 'pastor', await createChurch(ctx.db));
    const reader = await member(ctx, 'visitor');
    const english = await member(ctx, 'visitor', null, { locale: 'en' });

    const denied = await ctx.app.inject({
      method: 'PUT',
      url: '/admin/monthly-books/2026-11/summary',
      headers: auth(pastor.token),
      payload: summary('JHN.3.16-JHN.3.17'),
    });
    expect(denied.statusCode).toBe(403);

    const outside = await ctx.app.inject({
      method: 'PUT',
      url: '/admin/monthly-books/2026-11/summary',
      headers: auth(admin.token),
      payload: summary('ROM.8.28-ROM.8.28'),
    });
    expect(outside.json<AdminSummaryResponse>().status).toBe('draft');
    const invalid = await ctx.app.inject({
      method: 'POST',
      url: '/admin/monthly-books/2026-11/summary/publish',
      headers: auth(admin.token),
    });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json<{ error: { code: string } }>().error.code).toBe('errors.summaryInvalid');

    await ctx.app.inject({
      method: 'PUT',
      url: '/admin/monthly-books/2026-11/summary',
      headers: auth(admin.token),
      payload: summary('JHN.3.16-JHN.3.17'),
    });
    const published = await ctx.app.inject({
      method: 'POST',
      url: '/admin/monthly-books/2026-11/summary/publish',
      headers: auth(admin.token),
    });
    expect(published.json<AdminSummaryResponse>().status).toBe('published');
    // The summary's passage is now kept cached for the month.
    const required = await new MonthlyBookService(ctx.db).currentPassages(NOW);
    expect(required.map((passage) => passage.reference)).toContain('JHN.3.16-JHN.3.17');

    expect((await readingPlan(reader.token))?.summary).toEqual({
      published: true,
      available: false,
      // John's last chapter is read on the 29th; the 30th is for catching up.
      opensOn: '2026-11-29',
    });
    const early = await ctx.app.inject({
      method: 'GET',
      url: '/bible/monthly-book/summary',
      headers: auth(reader.token),
    });
    expect(early.statusCode).toBe(409);

    clock = new Date('2026-11-29T12:00:00Z');
    const open = await ctx.app.inject({
      method: 'GET',
      url: '/bible/monthly-book/summary',
      headers: auth(reader.token),
    });
    expect(open.statusCode).toBe(200);
    const body = open.json<MonthlySummaryResponse>();
    expect(body.blocks.map((block) => block.type)).toEqual(['insight', 'passage']);
    expect(body.blocks[1]?.passages).toEqual(['JHN.3.16-JHN.3.17']);

    // Written only in Spanish: English readers do not see it.
    expect((await readingPlan(english.token))?.summary.published).toBe(false);
    const missing = await ctx.app.inject({
      method: 'GET',
      url: '/bible/monthly-book/summary',
      headers: auth(english.token),
    });
    expect(missing.statusCode).toBe(404);
  });

  it('goes back to draft when the books change and its passages no longer fit', async () => {
    const service = new MonthlyBookService(ctx.db);
    await service.set('2026-11', ['JHN'], NOW);
    const admin = await member(ctx, 'super_admin');
    await service.saveSummary('2026-11', summary('JHN.3.16-JHN.3.17'), admin.id);
    await service.setSummaryStatus('2026-11', 'published', NOW, { versions: 2, available: 4500 });

    await service.set('2026-11', ['MRK'], NOW);
    expect((await service.summaryForAdmin('2026-11')).status).toBe('draft');
  });
});
