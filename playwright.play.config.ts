import { defineConfig } from '@playwright/test';
import base from './playwright.config';

// Plays the built game for a while and writes play-report/. Run it with `npm run play`. Not part of the
// smoke or the visual suite: it takes as long as a person's.
export default defineConfig({
  ...base,
  testDir: './e2e/play',
  timeout: 240_000,
  globalSetup: './e2e/play/setup.ts',
  globalTeardown: './e2e/play/teardown.ts',
  projects: [{ name: 'play', testMatch: /\.play\.ts$/ }],
});
