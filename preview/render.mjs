import { chromium } from 'playwright-core'
import { readFileSync } from 'node:fs'

const text = new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(0))
const html = readFileSync(new URL('./render.html', import.meta.url), 'utf8')
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, timeout: 10000 })
try {
  const page = await browser.newPage({ offline: true, serviceWorkers: 'block', acceptDownloads: false })
  let requested = false
  await page.route('**/*', (route) => {
    requested = true
    return route.abort()
  })
  await page.setContent(html, { waitUntil: 'domcontentloaded', timeout: 5000 })
  const uri = await page.evaluate((value) => window.renderPreview(value), text)
  if (requested || !uri.startsWith('data:image/png;base64,')) throw Error('Render refused')
  process.stdout.write(Buffer.from(uri.slice(22), 'base64'))
} finally {
  await browser.close()
}
