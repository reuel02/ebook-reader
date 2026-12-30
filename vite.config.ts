import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'
import { VitePWA } from 'vite-plugin-pwa'

interface VercelConfig {
  headers: { source: string; headers: { key: string; value: string }[] }[]
}

// O preview local usa os mesmos cabeçalhos da produção, para que os testes
// peguem qualquer recurso bloqueado pela CSP.
const vercel = JSON.parse(
  readFileSync(new URL('./vercel.json', import.meta.url), 'utf8'),
) as VercelConfig
const productionHeaders = Object.fromEntries(
  vercel.headers.find((h) => h.source === '/(.*)')!.headers.map((h) => [h.key, h.value]),
)

const { VITE_SUPABASE_URL: cloudUrl, VITE_SUPABASE_PUBLISHABLE_KEY: cloudKey = '' } = loadEnv(
  process.env.NODE_ENV ?? 'development',
  process.cwd(),
)

// Tudo o que começa com VITE_ vai para dentro do app, à vista de qualquer um.
const isSecretKey =
  cloudKey.startsWith('sb_secret_') ||
  Buffer.from(cloudKey.split('.')[1] ?? '', 'base64').toString().includes('service_role')
if (isSecretKey) {
  throw new Error(
    'VITE_SUPABASE_PUBLISHABLE_KEY está com a chave SECRETA do Supabase. Use a chave pública (sb_publishable_...).',
  )
}

// Só nos testes com o Supabase local: a produção já libera *.supabase.co.
if (cloudUrl && !cloudUrl.includes('.supabase.co')) {
  const csp = 'Content-Security-Policy'
  productionHeaders[csp] = productionHeaders[csp]!.replace(
    'connect-src',
    `connect-src ${new URL(cloudUrl).origin}`,
  )
}

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: { target: ['safari18', 'chrome125', 'firefox128'], chunkSizeWarningLimit: 700 },
  preview: { headers: productionHeaders },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      manifest: {
        id: '/',
        name: 'Marginália',
        short_name: 'Marginália',
        description: 'Seu leitor pessoal de livros em PDF.',
        lang: 'pt-BR',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#f4f5f2',
        theme_color: '#f4f5f2',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Já na primeira visita, para o app funcionar sem internet sem ser reaberto.
        clientsClaim: true,
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,woff2,wasm,pfb,ttf,icc}'],
        globIgnores: ['**/*-{cyrillic,cyrillic-ext,greek,greek-ext,vietnamese}-*', '**/*_nowasm_fallback.js'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        navigateFallback: '/index.html',
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/pdfjs/'),
            handler: 'CacheFirst',
            options: { cacheName: 'pdfjs-extras' },
          },
        ],
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    include: ['tests/unit/**/*.test.ts'],
    setupFiles: ['tests/unit/setup.ts'],
  },
})
