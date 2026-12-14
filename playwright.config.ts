import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 45000,
  use: {
    baseURL: 'http://127.0.0.1:3111',
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  webServer: {
    command: 'npm start -- -p 3111 -H 127.0.0.1',
    url: 'http://127.0.0.1:3111',
    reuseExistingServer: !process.env.CI,
  },
});
