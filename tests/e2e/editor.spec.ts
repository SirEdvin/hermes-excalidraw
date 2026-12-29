import { test, expect } from '@playwright/test'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { webapp } from './webapp'

test.use({ launchOptions: { executablePath: process.env.CHROMIUM }, viewport: { width: 1360, height: 960 } })
test('edit and submit a copy through the owning composer', async ({ page }) => {
  test.setTimeout(75000)
  page.setDefaultTimeout(4500)
  await webapp(async ({ home, origin, link }) => {
    const errors: string[] = [],
      external: string[] = []
    page.on('pageerror', (e) => {
      errors.push(e.name)
      console.log(e.message.slice(0, 120))
    })
    await page.route('**/*', (route) => {
      const u = new URL(route.request().url())
      if (u.protocol.startsWith('http') && u.origin !== origin) {
        external.push(u.hostname)
        return route.abort()
      }
      return route.continue()
    })
    await page.addInitScript(() => {
      if (window === top) {
        Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true })
        localStorage.setItem(
          'hermes.desktop.pluginDecisions.v2',
          JSON.stringify({ 'hermes-excalidraw': true }),
        )
      }
    })
    const dir = join(home, 'Edit/docs'),
      original = join(dir, 'architecture.excalidraw'),
      bytes = readFileSync(original)
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    await page.goto(link)
    await page.getByText('Edit diagram', { exact: true }).first().click({ timeout: 15000 })
    const card = page.locator('[data-drawing]')
    try {
      await expect(button('Send back')).toBeEnabled({ timeout: 15000 })
      await expect(button('Explore drawing')).toHaveCount(0)
      await card.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
      await button('Expand').click()
      console.log('Expanded')
      const frame = card.frameLocator('iframe').frameLocator('iframe')
      await expect(frame.locator('canvas.interactive')).toBeVisible()
      const canvas = frame.locator('canvas.interactive')
      await expect.poll(async () => (await canvas.boundingBox())!.width).toBeGreaterThan(1100)
      await canvas.dblclick()
      await expect(frame.locator('textarea')).toBeFocused()
      await page.keyboard.press('Control+a')
      await page.keyboard.insertText('Returned')
      await page.keyboard.press('Escape')
      await card.getByRole('button', { name: 'Close', exact: true }).click()
      await card.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
      const download = page.waitForEvent('download', { timeout: 6000 })
      await button('Download edit').click()
      const edited = JSON.parse(readFileSync(await (await download).path(), 'utf8'))
      expect(edited.elements.find((e) => e.id === 'label').text).toBe('Returned')
      expect(edited.elements.find((e) => e.id === 'box').groupIds).toEqual(['boxGroup'])
      expect(readdirSync(dir)).toEqual(['architecture.excalidraw'])
      await card.screenshot({ path: 'test-results/editor.png' })
      await button('Send back').click()
      const receipt = () =>
        execFileSync('python3', ['-B', 'tests/e2e/receipt.py'], {
          encoding: 'utf8',
          env: {
            HOME: home,
            HERMES_HOME: join(home, '.hermes'),
            PATH: process.env.PATH,
            PYTHONPATH: process.env.HERMES_SOURCE,
            TMPDIR: home,
            HERMES_DISABLE_LAZY_INSTALLS: '1',
          },
        }).trim()
      let returned = 'waiting'
      await expect.poll(() => (returned = receipt()), { timeout: 25000 }).not.toBe('waiting')
      expect(JSON.parse(returned.split('\n').pop()!)).toEqual(edited)
      expect(readdirSync(dir)).toEqual(['architecture.excalidraw'])
      expect(readFileSync(original)).toEqual(bytes)
      console.log(
        'Confirmed composer receipt and retrieved revision through excalidraw_get; original unchanged',
      )
      expect(errors).toEqual([])
      expect(external).toEqual([])
    } catch (e) {
      console.log('Visible text', (await page.locator('body').innerText()).slice(-520))
      console.log('Editor status', await card.innerText({ timeout: 1000 }).catch(() => ''))
      await page.screenshot({ path: 'test-results/edit-failure.png', timeout: 2500 }).catch(() => {})
      throw e
    } finally {
      await page.close()
    }
  }, false)
})
