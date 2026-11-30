import type { Db } from '../db';

export type PromoteResult = 'promoted' | 'alreadySuperAdmin' | 'notFound' | 'belongsToChurch';

/**
 * Makes an existing account super administrator. The person signs up first in
 * the app or the panel, so no password ever goes through the command line.
 * Church members are refused: in v1 a user belongs to one church, and the
 * super administrator works across all of them.
 */
export async function promoteToSuperAdmin(db: Db, rawEmail: string): Promise<PromoteResult> {
  const email = rawEmail.trim().toLowerCase();
  const user = await db.user.findUnique({ where: { email } });
  if (!user) return 'notFound';
  if (user.role === 'super_admin') return 'alreadySuperAdmin';
  if (user.churchId) return 'belongsToChurch';
  await db.user.update({ where: { id: user.id }, data: { role: 'super_admin' } });
  return 'promoted';
}
