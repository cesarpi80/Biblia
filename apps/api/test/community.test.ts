import type {
  AdminChurch,
  Announcement,
  AuthResponse,
  ChurchEvent,
  ChurchSettings,
  ContactRequest,
  MyChurchResponse,
  PrayerRequest,
  Report,
  Sermon,
} from '@bibleapp/shared';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Notifier } from '../src/community/notifier';
import { churchScoped, scopeArgs } from '../src/community/scope';
import {
  type FileStorage,
  parseChannelInput,
  parseVideoFeed,
  type PushMessage,
  YouTubeClient,
} from '../src/community/services';
import {
  closeTestContext,
  createChurch,
  createTestContext,
  member,
  resetDb,
  type TestContext,
  uniqueEmail,
  VALID_PASSWORD,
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

const CHANNEL_ID = `UC${'a'.repeat(22)}`;
const FEED = `<?xml version="1.0"?><feed xmlns:yt="http://www.youtube.com/xml/schemas/2015">
<entry><yt:videoId>video-one</yt:videoId><title>Domingo &amp; familia</title>
<published>2026-11-01T15:00:00+00:00</published>
<media:group><media:thumbnail url="https://i.ytimg.com/vi/video-one/hqdefault.jpg" width="480"/></media:group></entry>
<entry><yt:videoId>video-two</yt:videoId><title>Miércoles</title>
<published>2026-11-04T01:00:00+00:00</published></entry>
</feed>`;

function fakeYouTube(): YouTubeClient {
  return new YouTubeClient({
    apiKey: 'test-youtube-key',
    fetch: (url) => {
      if (url.startsWith('https://www.googleapis.com/')) {
        const found = url.includes('forHandle=%40iglesia') || url.includes(`id=${CHANNEL_ID}`);
        return Promise.resolve(
          Response.json({ items: found ? [{ id: CHANNEL_ID, snippet: { title: 'Canal' } }] : [] }),
        );
      }
      return Promise.resolve(new Response(FEED));
    },
  });
}

const fakeStorage: FileStorage = {
  presignUpload: (key) => Promise.resolve(`https://storage.test/${key}?signature=put`),
  signedUrl: (key) => Promise.resolve(`https://storage.test/${key}?signature=get`),
};

const announcementInput = (overrides: Partial<Record<string, unknown>> = {}) => ({
  title: 'Aviso',
  body: 'Texto del aviso',
  imageKey: null,
  pinned: false,
  publishAt: null,
  expiresAt: null,
  ...overrides,
});

const eventInput = (overrides: Partial<Record<string, unknown>> = {}) => {
  const start = Date.now() + 3 * 24 * 60 * 60 * 1000;
  return {
    title: 'Reunión',
    description: 'Descripción',
    location: 'Salón',
    startsAt: new Date(start).toISOString(),
    endsAt: new Date(start + 2 * 60 * 60 * 1000).toISOString(),
    allDay: false,
    ...overrides,
  };
};

interface Church {
  id: string;
  pastor: { id: string; token: string };
  leader: { id: string; token: string };
  member: { id: string; token: string };
}

async function church(
  ctx: TestContext,
  languageMode: 'es' | 'en' | 'bilingual' = 'es',
): Promise<Church> {
  const id = await createChurch(ctx.db, { languageMode });
  return {
    id,
    pastor: await member(ctx, 'pastor', id),
    leader: await member(ctx, 'leader', id),
    member: await member(ctx, 'member', id),
  };
}

async function postPrayer(
  ctx: TestContext,
  token: string,
  overrides: Partial<{
    body: string;
    visibility: 'church' | 'pastor_only';
    anonymous: boolean;
  }> = {},
): Promise<PrayerRequest> {
  const response = await call(ctx, token, 'POST', '/church/prayers', {
    body: 'Oren por mi familia',
    visibility: 'church',
    anonymous: false,
    ...overrides,
  });
  expect(response.statusCode).toBe(201);
  return response.json<PrayerRequest>();
}

describe('community', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestContext({ youtube: fakeYouTube(), storage: fakeStorage });
  });
  beforeEach(async () => {
    await resetDb(ctx.db);
    ctx.communityJobs.length = 0;
    ctx.mails.length = 0;
  });
  afterEach(() => undefined);
  afterAll(async () => {
    await closeTestContext(ctx);
  });

  describe('church scope', () => {
    it('injects church_id into where clauses and created rows', () => {
      expect(scopeArgs('findMany', { where: { pinned: true } }, 'c1')).toEqual({
        where: { pinned: true, churchId: 'c1' },
      });
      expect(scopeArgs('findMany', undefined, 'c1')).toEqual({ where: { churchId: 'c1' } });
      // A caller cannot override the church: the injected value wins.
      expect(scopeArgs('create', { data: { churchId: 'other', title: 'x' } }, 'c1')).toEqual({
        data: { churchId: 'c1', title: 'x' },
      });
      expect(scopeArgs('createMany', { data: [{ a: 1 }, { a: 2 }] }, 'c1')).toEqual({
        data: [
          { a: 1, churchId: 'c1' },
          { a: 2, churchId: 'c1' },
        ],
      });
      expect(scopeArgs('upsert', { where: { id: 'x' }, create: {}, update: {} }, 'c1')).toEqual({
        where: { id: 'x', churchId: 'c1' },
        create: { churchId: 'c1' },
        update: {},
      });
      expect(() => scopeArgs('somethingNew', {}, 'c1')).toThrow();
    });

    it('never returns or changes rows of another church, for every community table', async () => {
      const a = await church(ctx);
      const b = await church(ctx);
      const rows = async (churchId: string, userId: string) => {
        const db = churchScoped(ctx.db, churchId);
        const prayer = await db.prayerRequest.create({
          data: { churchId, userId, body: { v: 1 }, visibility: 'church' },
        });
        return {
          announcement: await db.announcement.create({
            data: { churchId, title: 't', body: 'b', publishAt: new Date() },
          }),
          sermon: await db.sermon.create({
            data: { churchId, youtubeVideoId: 'same-video', title: 't', publishedAt: new Date() },
          }),
          prayer,
          reaction: await db.prayerReaction.create({
            data: { churchId, requestId: prayer.id, userId },
          }),
          event: await db.event.create({
            data: { churchId, title: 't', startsAt: new Date(), endsAt: new Date() },
          }),
          contact: await db.contactRequest.create({ data: { churchId, userId, message: 'm' } }),
          report: await db.report.create({
            data: {
              churchId,
              targetType: 'prayer_request',
              targetId: prayer.id,
              reporterId: userId,
              reason: 'r',
            },
          }),
        };
      };
      await rows(a.id, a.member.id);
      const other = await rows(b.id, b.member.id);

      const scopedA = churchScoped(ctx.db, a.id);
      const models = [
        ['announcement', scopedA.announcement, other.announcement.id],
        ['sermon', scopedA.sermon, other.sermon.id],
        ['prayerRequest', scopedA.prayerRequest, other.prayer.id],
        ['prayerReaction', scopedA.prayerReaction, other.reaction.id],
        ['event', scopedA.event, other.event.id],
        ['contactRequest', scopedA.contactRequest, other.contact.id],
        ['report', scopedA.report, other.report.id],
      ] as const;
      for (const [name, delegate, otherId] of models) {
        const client = delegate as unknown as {
          findMany(args?: object): Promise<{ churchId: string }[]>;
          findUnique(args: object): Promise<unknown>;
          updateMany(args: object): Promise<{ count: number }>;
          deleteMany(args: object): Promise<{ count: number }>;
        };
        const listed = await client.findMany();
        expect(listed.length, name).toBe(1);
        expect(
          listed.every((row) => row.churchId === a.id),
          name,
        ).toBe(true);
        expect(await client.findUnique({ where: { id: otherId } }), name).toBeNull();
        expect((await client.updateMany({ where: { id: otherId }, data: {} })).count, name).toBe(0);
        expect((await client.deleteMany({ where: { id: otherId } })).count, name).toBe(0);
      }
      // A create that names another church is rewritten to the scoped one.
      const forged = await scopedA.event.create({
        data: { churchId: b.id, title: 'x', startsAt: new Date(), endsAt: new Date() },
      });
      expect(forged.churchId).toBe(a.id);
    });
  });

  describe('registration and approval', () => {
    const registration = (email: string) => ({
      church: {
        name: 'Iglesia Esperanza',
        city: 'Monterrey',
        country: 'mx',
        languageMode: 'bilingual',
        contactEmail: 'contacto@example.com',
      },
      pastor: {
        email,
        password: VALID_PASSWORD,
        displayName: 'Pastor Juan',
        locale: 'es',
        ageConfirmed: true,
      },
    });

    it('creates a pending church whose applicant becomes pastor on approval', async () => {
      const email = uniqueEmail();
      const response = await ctx.app.inject({
        method: 'POST',
        url: '/churches/register',
        payload: registration(email),
      });
      expect(response.statusCode).toBe(201);
      const session = response.json<AuthResponse>();
      expect(session.user.role).toBe('visitor');
      const token = session.tokens.accessToken;

      const mine = (await call(ctx, token, 'GET', '/me/church')).json<MyChurchResponse>();
      expect(mine.church).toBeNull();
      expect(mine.application?.status).toBe('pending');
      const churchId = mine.application?.id ?? '';
      const stored = await ctx.db.church.findUniqueOrThrow({ where: { id: churchId } });
      expect(stored.country).toBe('MX');
      expect(stored.joinCode).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);

      // Pending churches are not searchable and their space is closed.
      const visitor = await member(ctx, 'visitor');
      const search = await call(ctx, visitor.token, 'GET', '/churches/search?q=Esperanza');
      expect(search.json<{ churches: unknown[] }>().churches).toHaveLength(0);

      const admin = await member(ctx, 'super_admin');
      const list = await call(ctx, admin.token, 'GET', '/admin/churches?status=pending');
      expect(list.json<{ churches: AdminChurch[] }>().churches[0]?.applicant?.email).toBe(email);

      // Only super admins approve.
      for (const role of ['pastor', 'member', 'visitor'] as const) {
        const user = await member(ctx, role);
        const denied = await call(ctx, user.token, 'POST', `/admin/churches/${churchId}/status`, {
          status: 'approved',
        });
        expect(denied.statusCode, role).toBe(403);
      }
      const approve = await call(ctx, admin.token, 'POST', `/admin/churches/${churchId}/status`, {
        status: 'approved',
      });
      expect(approve.statusCode).toBe(204);

      const pastor = await ctx.db.user.findUniqueOrThrow({ where: { id: session.user.id } });
      expect(pastor.role).toBe('pastor');
      expect(pastor.churchId).toBe(churchId);
      expect(ctx.mails).toHaveLength(1);
      expect(ctx.mails[0]?.to).toBe(email);
      expect(ctx.mails[0]?.text).toContain('http://panel.test');

      // The access token carries the old role until renewed; a fresh sign-in sees the church.
      const login = await ctx.app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { email, password: VALID_PASSWORD },
      });
      const fresh = login.json<AuthResponse>().tokens.accessToken;
      const after = (await call(ctx, fresh, 'GET', '/me/church')).json<MyChurchResponse>();
      expect(after.church?.myRole).toBe('pastor');
      expect(after.application).toBeNull();

      // Approving again does not send a second email.
      await call(ctx, admin.token, 'POST', `/admin/churches/${churchId}/status`, {
        status: 'approved',
      });
      expect(ctx.mails).toHaveLength(1);
    });

    it('closes the community space of suspended and pending churches', async () => {
      for (const status of ['pending', 'suspended'] as const) {
        const id = await createChurch(ctx.db, { status });
        const user = await member(ctx, 'pastor', id);
        const response = await call(ctx, user.token, 'GET', '/church/announcements');
        expect(response.statusCode, status).toBe(403);
        expect(response.json<{ error: { code: string } }>().error.code).toBe(
          'errors.churchNotApproved',
        );
      }
    });
  });

  describe('membership', () => {
    it('joins with a code, rejects bad codes and keeps one church at a time', async () => {
      const a = await church(ctx);
      const { joinCode } = await ctx.db.church.findUniqueOrThrow({ where: { id: a.id } });
      const visitor = await member(ctx, 'visitor');

      const bad = await call(ctx, visitor.token, 'POST', '/church/join', { code: 'ZZZZZZZZ' });
      expect(bad.statusCode).toBe(404);
      const malformed = await call(ctx, visitor.token, 'POST', '/church/join', { code: 'abc' });
      expect(malformed.statusCode).toBe(400);

      const joined = await call(ctx, visitor.token, 'POST', '/church/join', {
        code: joinCode.toLowerCase(),
      });
      expect(joined.statusCode).toBe(200);
      expect(joined.json<MyChurchResponse>().church?.id).toBe(a.id);

      const again = await call(ctx, a.pastor.token, 'POST', '/church/join', { code: joinCode });
      expect(again.statusCode).toBe(409);

      const lastPastor = await call(ctx, a.pastor.token, 'POST', '/church/leave');
      expect(lastPastor.statusCode).toBe(409);
      const leave = await call(ctx, a.member.token, 'POST', '/church/leave');
      expect(leave.statusCode).toBe(204);
      const left = await ctx.db.user.findUniqueOrThrow({ where: { id: a.member.id } });
      expect(left).toMatchObject({ churchId: null, role: 'visitor' });
    });

    it('lets only the pastor name leaders, and never change a pastor', async () => {
      const a = await church(ctx);
      const b = await church(ctx);
      const promote = (token: string, id: string) =>
        call(ctx, token, 'PATCH', `/church/members/${id}`, { role: 'leader' });

      expect((await promote(a.leader.token, a.member.id)).statusCode).toBe(403);
      expect((await promote(a.member.token, a.member.id)).statusCode).toBe(403);
      expect((await promote(a.pastor.token, a.member.id)).statusCode).toBe(204);
      expect((await promote(a.pastor.token, a.pastor.id)).statusCode).toBe(403);
      // Another church's member is simply not found.
      expect((await promote(a.pastor.token, b.member.id)).statusCode).toBe(404);

      const members = await call(ctx, a.leader.token, 'GET', '/church/members');
      expect(members.statusCode).toBe(200);
      const plain = await member(ctx, 'member', a.id);
      expect((await call(ctx, plain.token, 'GET', '/church/members')).statusCode).toBe(403);
    });

    it('keeps settings to pastors and hides the giving link while the flag is off', async () => {
      const a = await church(ctx);
      const update = await call(ctx, a.pastor.token, 'PATCH', '/church/settings', {
        givingUrl: 'https://example.org/ofrendas',
      });
      expect(update.statusCode).toBe(200);
      const settings = update.json<ChurchSettings>();
      expect(settings.joinLink).toBe(`bibleapp://join/${settings.joinCode}`);
      expect(settings.givingEnabled).toBe(false);
      expect(
        (await call(ctx, a.leader.token, 'PATCH', '/church/settings', { name: 'Otra' })).statusCode,
      ).toBe(403);

      const mine = (await call(ctx, a.member.token, 'GET', '/me/church')).json<MyChurchResponse>();
      expect(mine.church?.givingUrl).toBeNull();

      const flagged = await createTestContext({ env: { FEATURE_GIVING_LINK: true } });
      try {
        const shown = (
          await call(flagged, a.member.token, 'GET', '/me/church')
        ).json<MyChurchResponse>();
        expect(shown.church?.givingUrl).toBe('https://example.org/ofrendas');
      } finally {
        await closeTestContext(flagged);
      }

      const regenerated = await call(ctx, a.pastor.token, 'POST', '/church/join-code');
      expect(regenerated.json<ChurchSettings>().joinCode).not.toBe(settings.joinCode);
    });

    it('signs uploads under the church prefix and rejects foreign keys', async () => {
      const a = await church(ctx);
      const b = await church(ctx);
      const upload = await call(ctx, a.leader.token, 'POST', '/church/uploads', {
        kind: 'announcement',
        contentType: 'image/png',
        size: 1000,
      });
      expect(upload.statusCode).toBe(200);
      const { key } = upload.json<{ key: string }>();
      expect(key).toMatch(new RegExp(`^churches/${a.id}/announcement/.+\\.png$`));
      expect(
        (
          await call(ctx, a.member.token, 'POST', '/church/uploads', {
            kind: 'announcement',
            contentType: 'image/png',
            size: 1000,
          })
        ).statusCode,
      ).toBe(403);
      const tooBig = await call(ctx, a.leader.token, 'POST', '/church/uploads', {
        kind: 'logo',
        contentType: 'image/png',
        size: 6 * 1024 * 1024,
      });
      expect(tooBig.statusCode).toBe(400);

      const created = await call(
        ctx,
        a.leader.token,
        'POST',
        '/church/announcements',
        announcementInput({ imageKey: key }),
      );
      expect(created.json<Announcement>().imageUrl).toContain(key);
      const foreign = await call(
        ctx,
        a.leader.token,
        'POST',
        '/church/announcements',
        announcementInput({ imageKey: `churches/${b.id}/announcement/x.png` }),
      );
      expect(foreign.statusCode).toBe(400);
    });

    it('answers 503 for uploads when storage is not configured', async () => {
      const offline = await createTestContext();
      try {
        const id = await createChurch(offline.db);
        const pastor = await member(offline, 'pastor', id);
        const response = await call(offline, pastor.token, 'POST', '/church/uploads', {
          kind: 'logo',
          contentType: 'image/jpeg',
          size: 10,
        });
        expect(response.statusCode).toBe(503);
      } finally {
        await closeTestContext(offline);
      }
    });
  });

  describe('announcements and events', () => {
    it('lets pastors and leaders publish, and shows members only current ones', async () => {
      const a = await church(ctx);
      expect(
        (await call(ctx, a.member.token, 'POST', '/church/announcements', announcementInput()))
          .statusCode,
      ).toBe(403);

      const now = Date.now();
      await call(
        ctx,
        a.leader.token,
        'POST',
        '/church/announcements',
        announcementInput({ title: 'Normal' }),
      );
      await call(
        ctx,
        a.pastor.token,
        'POST',
        '/church/announcements',
        announcementInput({
          title: 'Fijado',
          pinned: true,
          publishAt: new Date(now - 60_000).toISOString(),
        }),
      );
      await call(
        ctx,
        a.pastor.token,
        'POST',
        '/church/announcements',
        announcementInput({ title: 'Futuro', publishAt: new Date(now + 3_600_000).toISOString() }),
      );
      await call(
        ctx,
        a.pastor.token,
        'POST',
        '/church/announcements',
        announcementInput({
          title: 'Vencido',
          publishAt: new Date(now - 7_200_000).toISOString(),
          expiresAt: new Date(now - 3_600_000).toISOString(),
        }),
      );
      // Published-now announcements wake the notifier right away.
      expect(ctx.communityJobs.filter((job) => job.kind === 'tick')).toHaveLength(3);

      const list = await call(ctx, a.member.token, 'GET', '/church/announcements');
      expect(
        list.json<{ announcements: Announcement[] }>().announcements.map((x) => x.title),
      ).toEqual(['Fijado', 'Normal']);
      const memberAll = await call(ctx, a.member.token, 'GET', '/church/announcements?all=true');
      expect(memberAll.json<{ announcements: unknown[] }>().announcements).toHaveLength(2);
      const staffAll = await call(ctx, a.leader.token, 'GET', '/church/announcements?all=true');
      expect(staffAll.json<{ announcements: unknown[] }>().announcements).toHaveLength(4);

      const invalid = await call(
        ctx,
        a.pastor.token,
        'POST',
        '/church/announcements',
        announcementInput({
          publishAt: new Date(now).toISOString(),
          expiresAt: new Date(now - 1000).toISOString(),
        }),
      );
      expect(invalid.statusCode).toBe(400);
    });

    it('lists events in range and resets reminders when an event moves', async () => {
      const a = await church(ctx);
      expect(
        (await call(ctx, a.member.token, 'POST', '/church/events', eventInput())).statusCode,
      ).toBe(403);
      const created = await call(ctx, a.leader.token, 'POST', '/church/events', eventInput());
      expect(created.statusCode).toBe(201);
      const event = created.json<ChurchEvent>();

      const backwards = await call(
        ctx,
        a.leader.token,
        'POST',
        '/church/events',
        eventInput({ endsAt: new Date(Date.now()).toISOString() }),
      );
      expect(backwards.statusCode).toBe(400);

      const listed = await call(ctx, a.member.token, 'GET', '/church/events');
      expect(listed.json<{ events: ChurchEvent[] }>().events.map((x) => x.id)).toEqual([event.id]);
      const before = await call(
        ctx,
        a.member.token,
        'GET',
        `/church/events?to=${encodeURIComponent(new Date().toISOString())}`,
      );
      expect(before.json<{ events: unknown[] }>().events).toHaveLength(0);

      await ctx.db.event.update({ where: { id: event.id }, data: { reminded24h: true } });
      const later = new Date(Date.parse(event.startsAt) + 86_400_000);
      await call(
        ctx,
        a.pastor.token,
        'PUT',
        `/church/events/${event.id}`,
        eventInput({
          startsAt: later.toISOString(),
          endsAt: new Date(later.getTime() + 3_600_000).toISOString(),
        }),
      );
      const stored = await ctx.db.event.findUniqueOrThrow({ where: { id: event.id } });
      expect(stored.reminded24h).toBe(false);
    });
  });

  describe('prayer requests', () => {
    it('stores bodies encrypted and blocks offensive words', async () => {
      const a = await church(ctx);
      const prayer = await postPrayer(ctx, a.member.token, { body: 'Texto muy privado' });
      const stored = await ctx.db.prayerRequest.findUniqueOrThrow({ where: { id: prayer.id } });
      expect(JSON.stringify(stored.body)).not.toContain('privado');
      expect(prayer.body).toBe('Texto muy privado');

      const blocked = await call(ctx, a.member.token, 'POST', '/church/prayers', {
        body: 'qué MIERDA',
        visibility: 'church',
        anonymous: false,
      });
      expect(blocked.statusCode).toBe(400);
      expect(blocked.json<{ error: { code: string } }>().error.code).toBe('errors.contentBlocked');
    });

    it('hides the author of anonymous requests from everyone but the author', async () => {
      const a = await church(ctx);
      await postPrayer(ctx, a.member.token, { anonymous: true });
      const forPastor = (await call(ctx, a.pastor.token, 'GET', '/church/prayers')).json<{
        prayers: PrayerRequest[];
      }>();
      expect(forPastor.prayers[0]?.authorName).toBeNull();
      const forAuthor = (await call(ctx, a.member.token, 'GET', '/church/prayers')).json<{
        prayers: PrayerRequest[];
      }>();
      expect(forAuthor.prayers[0]).toMatchObject({ isMine: true, authorName: 'Test User' });
    });

    it('shows pastor-only requests to the pastor and the author only', async () => {
      const a = await church(ctx);
      const privateRequest = await postPrayer(ctx, a.member.token, { visibility: 'pastor_only' });
      expect(ctx.communityJobs).toContainEqual({
        kind: 'pastors',
        churchId: a.id,
        event: 'privatePrayer',
      });

      const other = await member(ctx, 'member', a.id);
      for (const viewer of [other, a.leader, a.pastor]) {
        const general = await call(ctx, viewer.token, 'GET', '/church/prayers');
        expect(general.json<{ prayers: unknown[] }>().prayers).toHaveLength(0);
      }
      const pastorView = await call(ctx, a.pastor.token, 'GET', '/church/prayers?scope=private');
      expect(pastorView.json<{ prayers: PrayerRequest[] }>().prayers[0]?.id).toBe(
        privateRequest.id,
      );
      expect(
        (await call(ctx, a.leader.token, 'GET', '/church/prayers?scope=private')).statusCode,
      ).toBe(403);
      const mine = await call(ctx, a.member.token, 'GET', '/church/prayers?scope=mine');
      expect(mine.json<{ prayers: unknown[] }>().prayers).toHaveLength(1);

      // Leaders and other members cannot reach it by id either.
      for (const viewer of [other, a.leader]) {
        const praying = await call(
          ctx,
          viewer.token,
          'POST',
          `/church/prayers/${privateRequest.id}/praying`,
        );
        expect(praying.statusCode).toBe(404);
        const report = await call(ctx, viewer.token, 'POST', '/church/reports', {
          targetType: 'prayer_request',
          targetId: privateRequest.id,
          reason: 'x',
        });
        expect(report.statusCode).toBe(404);
      }
      const hide = await call(
        ctx,
        a.leader.token,
        'PATCH',
        `/church/prayers/${privateRequest.id}/status`,
        {
          status: 'hidden',
        },
      );
      expect(hide.statusCode).toBe(404);
    });

    it('toggles "praying" and applies moderation rights', async () => {
      const a = await church(ctx);
      const request = await postPrayer(ctx, a.member.token);
      const first = await call(
        ctx,
        a.leader.token,
        'POST',
        `/church/prayers/${request.id}/praying`,
      );
      expect(first.json<PrayerRequest>()).toMatchObject({ prayingCount: 1, iAmPraying: true });
      const second = await call(
        ctx,
        a.leader.token,
        'POST',
        `/church/prayers/${request.id}/praying`,
      );
      expect(second.json<PrayerRequest>()).toMatchObject({ prayingCount: 0, iAmPraying: false });

      const other = await member(ctx, 'member', a.id);
      const status = (token: string, value: string) =>
        call(ctx, token, 'PATCH', `/church/prayers/${request.id}/status`, { status: value });
      expect((await status(other.token, 'answered')).statusCode).toBe(403);
      expect((await status(a.member.token, 'answered')).statusCode).toBe(200);
      expect((await status(a.member.token, 'hidden')).statusCode).toBe(403);
      expect((await status(a.leader.token, 'hidden')).statusCode).toBe(200);
      // Once hidden, the author cannot bring it back.
      expect((await status(a.member.token, 'open')).statusCode).toBe(403);

      const visible = await call(ctx, other.token, 'GET', '/church/prayers');
      expect(visible.json<{ prayers: unknown[] }>().prayers).toHaveLength(0);
      const moderation = await call(
        ctx,
        a.leader.token,
        'GET',
        '/church/prayers?includeHidden=true',
      );
      expect(moderation.json<{ prayers: unknown[] }>().prayers).toHaveLength(1);

      expect(
        (await call(ctx, other.token, 'DELETE', `/church/prayers/${request.id}`)).statusCode,
      ).toBe(404);
      expect(
        (await call(ctx, a.member.token, 'DELETE', `/church/prayers/${request.id}`)).statusCode,
      ).toBe(204);
    });
  });

  describe('sermons', () => {
    it('connects a channel, imports the feed and hides single videos', async () => {
      const a = await church(ctx);
      const denied = await call(ctx, a.leader.token, 'POST', '/church/sermons/channel', {
        url: '@iglesia',
      });
      expect(denied.statusCode).toBe(403);
      const missing = await call(ctx, a.pastor.token, 'POST', '/church/sermons/channel', {
        url: 'https://www.youtube.com/@nadie',
      });
      expect(missing.statusCode).toBe(404);
      const notYouTube = await call(ctx, a.pastor.token, 'POST', '/church/sermons/channel', {
        url: 'https://example.com/@iglesia',
      });
      expect(notYouTube.statusCode).toBe(400);

      const connected = await call(ctx, a.pastor.token, 'POST', '/church/sermons/channel', {
        url: 'https://www.youtube.com/@iglesia/videos',
      });
      expect(connected.statusCode).toBe(200);
      expect(connected.json()).toEqual({ channelId: CHANNEL_ID, title: 'Canal', imported: 2 });

      const sermons = (await call(ctx, a.member.token, 'GET', '/church/sermons')).json<{
        sermons: Sermon[];
      }>().sermons;
      expect(sermons.map((x) => x.title)).toEqual(['Miércoles', 'Domingo & familia']);
      const target = sermons[0]?.id ?? '';
      expect(
        (await call(ctx, a.pastor.token, 'PATCH', `/church/sermons/${target}`, { hidden: true }))
          .statusCode,
      ).toBe(204);
      const after = await call(ctx, a.member.token, 'GET', '/church/sermons');
      expect(after.json<{ sermons: unknown[] }>().sermons).toHaveLength(1);
      const all = await call(ctx, a.leader.token, 'GET', '/church/sermons?all=true');
      expect(all.json<{ sermons: unknown[] }>().sermons).toHaveLength(2);
    });
  });

  describe('contact requests and reports', () => {
    it('lets visitors contact an approved church and pastors follow up', async () => {
      const a = await church(ctx);
      const visitor = await member(ctx, 'visitor');
      const sent = await call(ctx, visitor.token, 'POST', `/churches/${a.id}/contact`, {
        message: 'Quisiera hablar con alguien',
      });
      expect(sent.statusCode).toBe(201);
      expect(ctx.communityJobs).toContainEqual({
        kind: 'pastors',
        churchId: a.id,
        event: 'contact',
      });
      const duplicate = await call(ctx, visitor.token, 'POST', `/churches/${a.id}/contact`, {
        message: 'Otra vez',
      });
      expect(duplicate.statusCode).toBe(409);

      const pending = await createChurch(ctx.db, { status: 'pending' });
      expect(
        (
          await call(ctx, visitor.token, 'POST', `/churches/${pending}/contact`, {
            message: 'Hola',
          })
        ).statusCode,
      ).toBe(404);

      expect((await call(ctx, a.leader.token, 'GET', '/church/contact-requests')).statusCode).toBe(
        403,
      );
      const list = await call(ctx, a.pastor.token, 'GET', '/church/contact-requests');
      const [request] = list.json<{ requests: ContactRequest[] }>().requests;
      expect(request?.message).toBe('Quisiera hablar con alguien');
      const handled = await call(
        ctx,
        a.pastor.token,
        'PATCH',
        `/church/contact-requests/${request?.id ?? ''}`,
        {
          status: 'handled',
        },
      );
      expect(handled.statusCode).toBe(204);
    });

    it('collects reports and lets the pastor remove the content', async () => {
      const a = await church(ctx);
      const request = await postPrayer(ctx, a.member.token, { body: 'Contenido dudoso' });
      const reporter = await member(ctx, 'member', a.id);
      for (const user of [reporter, a.leader]) {
        const reported = await call(ctx, user.token, 'POST', '/church/reports', {
          targetType: 'prayer_request',
          targetId: request.id,
          reason: 'No es apropiado',
        });
        expect(reported.statusCode).toBe(201);
      }
      expect((await call(ctx, a.leader.token, 'GET', '/church/reports')).statusCode).toBe(403);
      const reports = (await call(ctx, a.pastor.token, 'GET', '/church/reports')).json<{
        reports: Report[];
      }>().reports;
      expect(reports).toHaveLength(2);
      expect(reports[0]?.preview).toBe('Contenido dudoso');

      const resolved = await call(
        ctx,
        a.pastor.token,
        'PATCH',
        `/church/reports/${reports[0]?.id ?? ''}`,
        {
          status: 'resolved',
          removeContent: true,
        },
      );
      expect(resolved.statusCode).toBe(204);
      const stored = await ctx.db.prayerRequest.findUniqueOrThrow({ where: { id: request.id } });
      expect(stored.status).toBe('hidden');
      const open = await call(ctx, a.pastor.token, 'GET', '/church/reports');
      expect(open.json<{ reports: unknown[] }>().reports).toHaveLength(0);
    });
  });

  describe('isolation between two churches', () => {
    it('never shows or changes another church’s data through the API', async () => {
      const a = await church(ctx);
      const b = await church(ctx);

      const seed = async (c: Church) => {
        const announcement = (
          await call(ctx, c.pastor.token, 'POST', '/church/announcements', announcementInput())
        ).json<Announcement>();
        const event = (
          await call(ctx, c.pastor.token, 'POST', '/church/events', eventInput())
        ).json<ChurchEvent>();
        const prayer = await postPrayer(ctx, c.member.token);
        const privatePrayer = await postPrayer(ctx, c.member.token, { visibility: 'pastor_only' });
        await call(ctx, c.leader.token, 'POST', `/church/prayers/${prayer.id}/praying`);
        await ctx.db.sermon.create({
          data: {
            churchId: c.id,
            youtubeVideoId: 'shared-id',
            title: 's',
            publishedAt: new Date(),
          },
        });
        const visitor = await member(ctx, 'visitor');
        await call(ctx, visitor.token, 'POST', `/churches/${c.id}/contact`, { message: 'Hola' });
        await call(ctx, c.leader.token, 'POST', '/church/reports', {
          targetType: 'announcement',
          targetId: announcement.id,
          reason: 'r',
        });
        const sermon = await ctx.db.sermon.findFirstOrThrow({ where: { churchId: c.id } });
        const contact = await ctx.db.contactRequest.findFirstOrThrow({ where: { churchId: c.id } });
        const report = await ctx.db.report.findFirstOrThrow({ where: { churchId: c.id } });
        return { announcement, event, prayer, privatePrayer, sermon, contact, report };
      };
      const dataA = await seed(a);
      const dataB = await seed(b);

      // Every list only contains the viewer's church.
      const ids = async (token: string, url: string, key: string) => {
        const body = (await call(ctx, token, 'GET', url)).json<Record<string, { id: string }[]>>();
        return body[key]?.map((x) => x.id);
      };
      expect(await ids(a.pastor.token, '/church/announcements?all=true', 'announcements')).toEqual([
        dataA.announcement.id,
      ]);
      expect(await ids(a.pastor.token, '/church/events', 'events')).toEqual([dataA.event.id]);
      expect(await ids(a.pastor.token, '/church/prayers?includeHidden=true', 'prayers')).toEqual([
        dataA.prayer.id,
      ]);
      expect(await ids(a.pastor.token, '/church/prayers?scope=private', 'prayers')).toEqual([
        dataA.privatePrayer.id,
      ]);
      expect(await ids(a.pastor.token, '/church/sermons?all=true', 'sermons')).toEqual([
        dataA.sermon.id,
      ]);
      expect(await ids(a.pastor.token, '/church/contact-requests', 'requests')).toEqual([
        dataA.contact.id,
      ]);
      expect(await ids(a.pastor.token, '/church/reports', 'reports')).toEqual([dataA.report.id]);
      const prayers = (await call(ctx, a.member.token, 'GET', '/church/prayers')).json<{
        prayers: PrayerRequest[];
      }>();
      expect(prayers.prayers[0]?.prayingCount).toBe(1);
      const members = await ids(a.pastor.token, '/church/members', 'members');
      expect(members?.sort()).toEqual([a.pastor.id, a.leader.id, a.member.id].sort());
      const dashboard = (await call(ctx, a.pastor.token, 'GET', '/church/dashboard')).json<{
        members: number;
        openPrayers: number;
        openContacts: number;
        openReports: number;
      }>();
      expect(dashboard).toMatchObject({
        members: 3,
        openPrayers: 2,
        openContacts: 1,
        openReports: 1,
      });

      // Writes aimed at church B's rows from church A find nothing.
      const pastor = a.pastor.token;
      const attempts: [Method, string, object?][] = [
        ['PUT', `/church/announcements/${dataB.announcement.id}`, announcementInput()],
        ['DELETE', `/church/announcements/${dataB.announcement.id}`],
        ['PUT', `/church/events/${dataB.event.id}`, eventInput()],
        ['DELETE', `/church/events/${dataB.event.id}`],
        ['POST', `/church/prayers/${dataB.prayer.id}/praying`],
        ['PATCH', `/church/prayers/${dataB.prayer.id}/status`, { status: 'hidden' }],
        ['DELETE', `/church/prayers/${dataB.prayer.id}`],
        ['PATCH', `/church/sermons/${dataB.sermon.id}`, { hidden: true }],
        ['PATCH', `/church/contact-requests/${dataB.contact.id}`, { status: 'handled' }],
        [
          'PATCH',
          `/church/reports/${dataB.report.id}`,
          { status: 'resolved', removeContent: true },
        ],
        ['POST', '/church/reports', { targetType: 'event', targetId: dataB.event.id, reason: 'r' }],
      ];
      for (const [method, url, payload] of attempts) {
        const response = await call(ctx, pastor, method, url, payload);
        expect(response.statusCode, `${method} ${url}`).toBe(404);
      }

      // Church B is untouched.
      expect(await ids(b.pastor.token, '/church/announcements?all=true', 'announcements')).toEqual([
        dataB.announcement.id,
      ]);
      expect(await ids(b.pastor.token, '/church/events', 'events')).toEqual([dataB.event.id]);
      const prayerB = await ctx.db.prayerRequest.findUniqueOrThrow({
        where: { id: dataB.prayer.id },
      });
      expect(prayerB.status).toBe('open');
      expect(
        await ctx.db.sermon.findUniqueOrThrow({ where: { id: dataB.sermon.id } }),
      ).toMatchObject({
        hidden: false,
      });
      expect(
        await ctx.db.contactRequest.findUniqueOrThrow({ where: { id: dataB.contact.id } }),
      ).toMatchObject({
        status: 'open',
      });
      expect(
        await ctx.db.report.findUniqueOrThrow({ where: { id: dataB.report.id } }),
      ).toMatchObject({
        status: 'open',
      });
    });
  });

  describe('notifications', () => {
    it('sends each announcement and event reminder once, only to its church', async () => {
      const a = await church(ctx);
      const b = await church(ctx);
      const tokens = {
        author: 'ExponentPushToken[author]',
        member: 'ExponentPushToken[member]',
        other: 'ExponentPushToken[other]',
        stale: 'ExponentPushToken[stale]',
      };
      expect(
        (
          await call(ctx, a.member.token, 'POST', '/me/devices', {
            expoToken: tokens.member,
            platform: 'ios',
          })
        ).statusCode,
      ).toBe(204);
      await call(ctx, a.pastor.token, 'POST', '/me/devices', {
        expoToken: tokens.author,
        platform: 'android',
      });
      await call(ctx, a.leader.token, 'POST', '/me/devices', {
        expoToken: tokens.stale,
        platform: 'android',
      });
      await call(ctx, b.member.token, 'POST', '/me/devices', {
        expoToken: tokens.other,
        platform: 'ios',
      });

      await call(
        ctx,
        a.pastor.token,
        'POST',
        '/church/announcements',
        announcementInput({ title: 'Ayuno' }),
      );
      const start = Date.now() + 30 * 60 * 1000;
      await call(
        ctx,
        a.pastor.token,
        'POST',
        '/church/events',
        eventInput({
          startsAt: new Date(start).toISOString(),
          endsAt: new Date(start + 3_600_000).toISOString(),
        }),
      );

      const sent: PushMessage[] = [];
      const notifier = new Notifier(
        ctx.db,
        {
          send: (messages) => {
            sent.push(...messages);
            return Promise.resolve({ invalidTokens: [tokens.stale] });
          },
        },
        { info: () => undefined, warn: () => undefined, error: () => undefined },
      );
      expect(await notifier.runTick()).toEqual({ announcements: 1, reminders: 1 });
      const announcementTargets = sent
        .filter((m) => m.data?.type === 'announcement')
        .map((m) => m.to);
      expect(announcementTargets.sort()).toEqual([tokens.member, tokens.stale].sort());
      expect(sent.find((m) => m.data?.type === 'announcement')?.body).toBe('Ayuno');
      const eventTargets = sent.filter((m) => m.data?.type === 'event').map((m) => m.to);
      expect(eventTargets).not.toContain(tokens.other);
      expect(eventTargets).toContain(tokens.author);
      expect(sent.find((m) => m.data?.type === 'event')?.title).toBe('En una hora');

      // Stale tokens are dropped, and nothing is sent twice.
      expect(await ctx.db.deviceToken.count({ where: { expoToken: tokens.stale } })).toBe(0);
      sent.length = 0;
      expect(await notifier.runTick()).toEqual({ announcements: 0, reminders: 0 });
      expect(sent).toHaveLength(0);

      // Pastor notices never carry a private request's content.
      await notifier.notifyPastors(a.id, 'privatePrayer');
      expect(sent.map((m) => m.to)).toEqual([tokens.author]);
      expect(sent[0]?.body).toBe('Un miembro compartió una petición solo para el pastor.');

      expect(
        (await call(ctx, a.member.token, 'DELETE', '/me/devices', { expoToken: tokens.member }))
          .statusCode,
      ).toBe(204);
      expect(await ctx.db.deviceToken.count({ where: { expoToken: tokens.member } })).toBe(0);
    });
  });
});

describe('YouTube parsing', () => {
  it('accepts handles, channel ids and channel addresses', () => {
    expect(parseChannelInput('@iglesia')).toEqual({ kind: 'handle', value: '@iglesia' });
    expect(parseChannelInput(CHANNEL_ID)).toEqual({ kind: 'id', value: CHANNEL_ID });
    expect(parseChannelInput(`youtube.com/channel/${CHANNEL_ID}`)).toEqual({
      kind: 'id',
      value: CHANNEL_ID,
    });
    expect(parseChannelInput('https://m.youtube.com/@iglesia/streams')).toEqual({
      kind: 'handle',
      value: '@iglesia',
    });
    expect(parseChannelInput('https://www.youtube.com/user/iglesia')).toEqual({
      kind: 'username',
      value: 'iglesia',
    });
    expect(parseChannelInput('https://evil.example/@iglesia')).toBeNull();
    expect(parseChannelInput('https://notyoutube.com/@iglesia')).toBeNull();
    expect(parseChannelInput('hola')).toBeNull();
  });

  it('reads videos from the public feed', () => {
    const videos = parseVideoFeed(FEED);
    expect(videos).toHaveLength(2);
    expect(videos[0]).toEqual({
      videoId: 'video-one',
      title: 'Domingo & familia',
      publishedAt: new Date('2026-11-01T15:00:00Z'),
      thumbnailUrl: 'https://i.ytimg.com/vi/video-one/hqdefault.jpg',
    });
    expect(videos[1]?.thumbnailUrl).toBeNull();
  });
});
