import { createDb } from '../db';
import { loadEnv } from '../env';
import { promoteToSuperAdmin } from './promote';

/** Usage: pnpm --filter @bibleapp/api admin:promote person@example.com */
const email = process.argv[2];
if (!email) {
  console.error('Usage: admin:promote <email of an existing account>');
  process.exit(1);
}

const MESSAGES = {
  promoted: 'The account is now super administrator.',
  alreadySuperAdmin: 'The account was already super administrator.',
  notFound: 'No account uses that email. Sign up in the app or the panel first.',
  belongsToChurch: 'The account belongs to a church. Use an account without a church.',
} as const;

const env = loadEnv();
const db = createDb(env.DATABASE_URL);
try {
  const result = await promoteToSuperAdmin(db, email);
  console.warn(MESSAGES[result]);
  if (result === 'notFound' || result === 'belongsToChurch') process.exitCode = 1;
} finally {
  await db.$disconnect();
}
