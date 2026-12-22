import { defineConfig } from '@playwright/test'

// Needs a fresh `npm run build`: the server below only serves what was built.
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  timeout: 30_000,
  use: { baseURL: 'http://localhost:3123', actionTimeout: 5_000 },
  webServer: { command: 'npm run start -- -p 3123', url: 'http://localhost:3123', reuseExistingServer: false },
  projects: [
    { name: 'laptop', use: { viewport: { width: 1366, height: 768 } } },
    { name: 'phone', use: { viewport: { width: 375, height: 812 } } },
  ],
})
