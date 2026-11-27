import { ROLES, type Role } from '@bibleapp/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  closeTestContext,
  createTestContext,
  resetDb,
  type TestContext,
  userWithRole,
} from './helpers';

let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext({
    extraRoutes: (app) => {
      app.get('/test/pastor-area', { preHandler: app.authorize('pastor', 'super_admin') }, () => ({
        ok: true,
      }));
    },
  });
});
afterAll(async () => {
  await closeTestContext(ctx);
});
beforeEach(async () => {
  await resetDb(ctx.db);
});

const pastorAreaStatus: Record<Role, number> = {
  super_admin: 200,
  pastor: 200,
  leader: 403,
  member: 403,
  visitor: 403,
};

describe('role permissions', () => {
  it.each(ROLES)('GET /me is available to %s', async (role) => {
    const token = await userWithRole(ctx, role);
    const response = await ctx.app.inject({
      method: 'GET',
      url: '/me',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(response.statusCode).toBe(200);
  });

  it.each(ROLES)('authorize(pastor, super_admin) gives %s the expected status', async (role) => {
    const token = await userWithRole(ctx, role);
    const response = await ctx.app.inject({
      method: 'GET',
      url: '/test/pastor-area',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(response.statusCode).toBe(pastorAreaStatus[role]);
  });

  it('reads the role from the database, so a role change applies immediately', async () => {
    const token = await userWithRole(ctx, 'pastor');
    const me = await ctx.app.inject({
      method: 'GET',
      url: '/me',
      headers: { authorization: `Bearer ${token}` },
    });
    const { user } = me.json<{ user: { id: string } }>();
    await ctx.db.user.update({ where: { id: user.id }, data: { role: 'member' } });

    const response = await ctx.app.inject({
      method: 'GET',
      url: '/test/pastor-area',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(response.statusCode).toBe(403);
  });

  it('rejects anonymous requests with 401 before checking the role', async () => {
    const response = await ctx.app.inject({ method: 'GET', url: '/test/pastor-area' });
    expect(response.statusCode).toBe(401);
  });
});
