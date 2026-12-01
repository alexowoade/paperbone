/**
 * Vitest workspace.
 *
 * Without this, `npx vitest run` at the repo root picks up every test file
 * with default settings: node environment, no setup files and no @core/*
 * alias, which fails. Listing the projects makes the root command delegate to
 * each package's own vitest.config.ts.
 */
export default [
  'packages/core',
  'apps/snapshop',
  'apps/snapflyer',
  'apps/snapdose',
  'workers'
];
