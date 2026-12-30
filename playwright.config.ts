import { defineConfig, devices } from '@playwright/test'

// Definida por scripts/cloud-e2e.mjs, que roda só os testes da nuvem.
const isCloud = !!process.env.SUPABASE_SECRET_KEY

const iPhone = devices['iPhone 11']

export default defineConfig({
  testDir: isCloud ? 'tests/cloud' : 'tests/e2e',
  globalSetup: './tests/e2e/fixtures.ts',
  fullyParallel: true,
  timeout: isCloud ? 60_000 : 20_000,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: 'http://localhost:4173', locale: 'pt-BR' },
  projects: [
    { name: 'celular', use: { ...iPhone, browserName: 'chromium' } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    // O motor do Safari. Só roda no CI, porque precisa ser baixado à parte.
    ...(process.env.CI
      ? [
          {
            name: 'webkit',
            use: {
              ...iPhone,
              browserName: 'webkit' as const,
              // Com service worker, o Playwright não consegue cortar a conexão no WebKit.
              serviceWorkers: isCloud ? ('block' as const) : ('allow' as const),
            },
          },
        ]
      : []),
  ],
  webServer: {
    command: 'npm run preview -- --port 4173 --strictPort',
    port: 4173,
    // O servidor da nuvem depende do endereço do Supabase: precisa ser sempre novo.
    reuseExistingServer: !process.env.CI && !isCloud,
  },
})
