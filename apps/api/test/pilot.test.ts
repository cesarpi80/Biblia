import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { promoteToSuperAdmin } from '../src/admin/promote';
import {
  closeTestContext,
  createChurch,
  createTestContext,
  member,
  registerUser,
  resetDb,
  type TestContext,
  uniqueEmail,
} from './helpers';

let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext();
});
afterAll(async () => {
  await closeTestContext(ctx);
});
beforeEach(async () => {
  await resetDb(ctx.db);
});

describe('promoting the first super administrator', () => {
  it('promotes an existing account by email, ignoring case and spaces', async () => {
    const email = uniqueEmail();
    const { user } = await registerUser(ctx.app, { email });

    expect(await promoteToSuperAdmin(ctx.db, `  ${email.toUpperCase()} `)).toBe('promoted');
    const stored = await ctx.db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(stored.role).toBe('super_admin');
    expect(await promoteToSuperAdmin(ctx.db, email)).toBe('alreadySuperAdmin');
  });

  it('never creates accounts', async () => {
    expect(await promoteToSuperAdmin(ctx.db, uniqueEmail())).toBe('notFound');
    expect(await ctx.db.user.count()).toBe(0);
  });

  it('refuses a church member', async () => {
    const churchId = await createChurch(ctx.db);
    const pastor = await member(ctx, 'pastor', churchId);
    const { email } = await ctx.db.user.findUniqueOrThrow({ where: { id: pastor.id } });

    expect(await promoteToSuperAdmin(ctx.db, email)).toBe('belongsToChurch');
    const stored = await ctx.db.user.findUniqueOrThrow({ where: { id: pastor.id } });
    expect(stored.role).toBe('pastor');
  });
});
