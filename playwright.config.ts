import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests',
  testMatch: /.*\.spec\.ts/,
  timeout: 45000,
  use: {
    baseURL: 'http://127.0.0.1:4173',
    isMobile: true,
    hasTouch: true,
    locale: 'ja-JP',
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    actionTimeout: 5000,
  },
  projects: [
    { name: 'chrome', use: { browserName: 'chromium', channel: 'chrome' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: true,
  },
})
