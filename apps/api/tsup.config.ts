import { defineConfig } from 'tsup';

export default defineConfig({
  entry: {
    server: 'src/server.ts',
    worker: 'src/worker.ts',
    // One-off commands for the production image (see README, "Piloto").
    seed: 'src/seed/run.ts',
    'list-bibles': 'src/bible-sync/list-bibles.ts',
    'promote-admin': 'src/admin/promote-cli.ts',
    'publish-drafts': 'src/admin/publish-cli.ts',
  },
  format: ['esm'],
  target: 'node22',
  platform: 'node',
  clean: true,
  // Workspace packages ship TypeScript source, so they are bundled in.
  noExternal: [/^@bibleapp\//],
});
