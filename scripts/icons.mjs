// Gera os PNGs do app a partir de public/icon.svg. Rode só quando o ícone mudar:
//   node scripts/icons.mjs
import { readFileSync } from 'node:fs'
import { chromium } from '@playwright/test'

const svg = readFileSync('public/icon.svg', 'utf8')
const square = svg.replace(' rx="112"', '')
const browser = await chromium.launch()

async function save(markup, size, file) {
  const page = await browser.newPage({ viewport: { width: size, height: size } })
  await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px}</style>${markup}`)
  await page.screenshot({ path: `public/${file}`, omitBackground: true })
  await page.close()
}

await save(svg, 192, 'icon-192.png')
await save(svg, 512, 'icon-512.png')
await save(square, 512, 'icon-maskable.png')
await save(square, 180, 'apple-touch-icon.png')
await browser.close()
