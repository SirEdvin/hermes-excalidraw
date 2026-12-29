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
    let denial = 0
    await expect
      .poll(
        async () => {
          denial = (
            await page.request.post(origin + '/api/plugins/hermes-excalidraw/copy', { data: {} })
          ).status()
          return denial
        },
        { timeout: 20000 },
      )
      .not.toBe(503)
    expect([401, 403]).toContain(denial)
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
      await expect.poll(() => readdirSync(dir).length, { timeout: 7500 }).toBe(2)
      const copy = readdirSync(dir).find((n) => /^edited-[0-9a-f]{24}\.excalidraw$/.test(n))!
      expect(JSON.parse(readFileSync(join(dir, copy), 'utf8'))).toEqual(edited)
      expect(readFileSync(original)).toEqual(bytes)
      const receipt = () =>
        execFileSync(
          'python3',
          [
            '-c',
            `import sqlite3,sys;db=sqlite3.connect('file:'+sys.argv[1]+'?mode=ro',uri=True);print(db.execute("SELECT session_id FROM messages WHERE role='user' AND instr(content,?)>0",(sys.argv[2],)).fetchall())`,
            join(home, '.hermes/state.db'),
            copy,
          ],
          { encoding: 'utf8' },
        ).trim()
      await expect.poll(receipt, { timeout: 12000 }).toBe("[('inline-edit',)]")
      console.log('Confirmed saved edit, original unchanged, transcript receipt', receipt())
      expect(errors).toEqual([])
      expect(external).toEqual([])
    } catch (e) {
      console.log('Editor status', await card.innerText({ timeout: 1000 }).catch(() => ''))
      await page.screenshot({ path: 'test-results/edit-failure.png', timeout: 2500 }).catch(() => {})
      throw e
    } finally {
      await page.close()
    }
  }, false)
})
