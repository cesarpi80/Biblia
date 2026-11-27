import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Workspace packages ship TypeScript source.
  transpilePackages: ['@bibleapp/shared', '@bibleapp/ui-tokens'],
};

export default nextConfig;
