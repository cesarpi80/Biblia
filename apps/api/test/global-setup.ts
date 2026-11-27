import { execFileSync } from 'node:child_process';
import { TEST_DATABASE_URL } from './test-env';

/** Applies all migrations to the test database before any test file runs. */
export default function setup(): void {
  execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
}
