import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  testMatch: '*.spec.js',
  timeout: 90_000,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: 'http://localhost:8080',
    viewport: { width: 390, height: 760 },
    hasTouch: true,
    // a software graphics driver, so 3D works on machines without a graphics card
    launchOptions: {
      executablePath: process.env.CHROME_PATH || undefined,
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    },
  },
  webServer: {
    command: 'npx http-server -p 8080 -c-1 _site',
    url: 'http://localhost:8080',
    reuseExistingServer: !process.env.CI,
  },
});
