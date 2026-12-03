import { pathToFileURL } from 'node:url';
import { seedFileIssues } from './check';
import { readSeedFile, seedFiles } from './studies';

// Checks the given seed files, or every file in prisma/seed-data, and lists what keeps them from publishing.
const args = process.argv.slice(2);
const files = args.length > 0 ? args.map((path) => pathToFileURL(path)) : await seedFiles();
let failed = false;
for (const file of files) {
  const issues = seedFileIssues(await readSeedFile(file));
  failed ||= issues.length > 0;
  console.warn(`${file.pathname}: ${issues.length === 0 ? 'ok' : `${issues.length} issues`}`);
  for (const issue of issues) console.warn(`  ${issue}`);
}
process.exitCode = failed ? 1 : 0;
