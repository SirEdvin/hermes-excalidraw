import { test, expect } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { webapp } from './webapp'

test.use({
  launchOptions: { executablePath: process.env.CHROMIUM },
  viewport: { width: 1360, height: 960 },
  hasTouch: true,
})
test('packaged directive in the gateway Webapp', async ({ page, browser }) => {
  test.setTimeout(180000)
  await webapp(async ({ home, origin, link }) => {
    console.log('Chromium', browser.version())
    const external: string[] = [],
      errors: string[] = []
    let reads = 0
    const endpoint = origin + '/api/plugins/hermes-excalidraw/scene'
    const fixture = readFileSync('examples/architecture.excalidraw')
    const path = (name: string) => join(home, name, 'docs/architecture.excalidraw')
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    const open = async (name: string) =>
      page
        .getByText(name + ' diagram', { exact: true })
        .first()
        .click({ timeout: 15000 })
    const card = page.locator('[data-drawing]'),
      pad = button('Explore drawing')
    const guest = () => page.frames().find((f) => f.url() === 'about:srcdoc')!
    const view = () => guest().evaluate(() => JSON.parse(document.body.dataset.view!))
    const canvas = () => guest().locator('canvas.static')
    const ready = async () => {
      await expect(pad).toBeEnabled({ timeout: 15000 })
      await expect(card).toHaveCount(1)
      await expect(canvas()).toBeVisible()
      await expect(card.locator('iframe')).toHaveAttribute('sandbox', 'allow-scripts')
      await expect
        .poll(() =>
          guest().evaluate(() =>
            [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family),
          ),
        )
        .toContain('Nunito')
      await card.scrollIntoViewIfNeeded()
    }
    const preview = async () => {
      const image = page.locator('img').filter({ visible: true })
      await expect
        .poll(
          () =>
            image.evaluateAll(
              (items: HTMLImageElement[]) =>
                items.filter((img) => img.complete && img.naturalWidth === 2048 && img.naturalHeight === 957)
                  .length,
            ),
          { timeout: 10000 },
        )
        .toBe(1)
    }
    const download = async (expected: Buffer) => {
      const event = page.waitForEvent('download', { timeout: 5000 })
      await button('Download original').click()
      const file = await event
      expect(file.suggestedFilename()).toBe('architecture.excalidraw')
      expect(readFileSync(await file.path()).equals(expected)).toBe(true)
    }
    await page.route('**/*', (route) => {
      const u = new URL(route.request().url())
      if (u.protocol.startsWith('http') && u.origin !== origin) {
        external.push(u.hostname)
        return route.abort()
      }
      if (u.href.startsWith(endpoint)) reads++
      return route.continue()
    })
    await page.addInitScript(() => {
      // A LAN Webapp over plain HTTP has getRandomValues but no randomUUID.
      if (window === top)
        Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true })
      if (window === top && !localStorage.getItem('hermes.desktop.pluginDecisions.v2'))
        localStorage.setItem(
          'hermes.desktop.pluginDecisions.v2',
          JSON.stringify({ 'hermes-excalidraw': true }),
        )
    })
    page.on('pageerror', (e) => errors.push(e.name))
    try {
      // The launch link can be available while the gateway still returns 503.
      let deniedStatus = 0
      await expect
        .poll(
          async () => {
            const response = await page.request.post(endpoint, {
              data: { session: 'inline-north', profile: 'default', file: 'docs/architecture.excalidraw' },
            })
            deniedStatus = response.status()
            return deniedStatus
          },
          { timeout: 20000 },
        )
        .not.toBe(503)
      expect([401, 403]).toContain(deniedStatus)
      await page.goto(link)
      await open('North')
      await ready()
      await expect(page.getByText('A plain example:', { exact: true })).toBeAttached()
      await expect(page.locator('pre').filter({ hasText: '::excalidraw' }).first()).toBeAttached()
      await expect(page.getByText('End of diagram.', { exact: true })).toBeVisible()
      await preview()
      const start = await view()
      console.log('Initial', start, 'unauthenticated', deniedStatus)
      const rendered = () => guest().evaluate(() => JSON.parse(document.body.dataset.rendered!))
      await expect.poll(async () => (await rendered()).z).toBeCloseTo(start.z)
      await card.screenshot({ path: 'test-results/sample.png' })
      const scroll = () =>
        pad.evaluate((node) => {
          for (let p = node.parentElement; p; p = p.parentElement)
            if (p.scrollHeight > p.clientHeight && ['auto', 'scroll'].includes(getComputedStyle(p).overflowY))
              return p.scrollTop
          return -1
        })
      await pad.hover()
      const before = await scroll()
      await page.mouse.wheel(0, before > 50 ? -100 : 100)
      await expect.poll(scroll).not.toBe(before)
      expect(await view()).toEqual(start)
      await pad.click()
      await page.mouse.wheel(0, -120)
      await expect.poll(async () => (await view()).z).toBeGreaterThan(start.z)
      const box = (await pad.boundingBox())!,
        x = box.x + box.width / 2,
        y = box.y + box.height / 2
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x + 60, y + 30, { steps: 5 })
      await page.mouse.up()
      await expect.poll(async () => (await view()).x).toBeLessThan(start.x)
      const dragged = await view()
      // The image and viewer can move as the conversation scrolls. A pinch is a
      // new gesture; hit-test both fingers at the current position, not the drag's.
      await expect(pad).toHaveAttribute('aria-pressed', 'true')
      await pad.scrollIntoViewIfNeeded()
      const touch = await pad.evaluate((node) => {
        const box = node.getBoundingClientRect()
        const x = box.x + box.width / 2,
          y = box.y + box.height / 2
        if (![x - 65, x + 65].every((u) => document.elementFromPoint(u, y) === node))
          throw Error('Pinch surface obscured')
        return { x, y }
      })
      const cdp = await page.context().newCDPSession(page)
      for (const gap of [30, 45, 65]) {
        await cdp.send('Input.dispatchTouchEvent', {
          type: gap === 30 ? 'touchStart' : 'touchMove',
          touchPoints: [
            { x: touch.x - gap, y: touch.y, id: 1 },
            { x: touch.x + gap, y: touch.y, id: 2 },
          ],
        })
        // Wait for each move to reach the guest before releasing the contacts.
        if (gap > 30) await expect.poll(async () => (await view()).z).toBeCloseTo(dragged.z * (gap / 30), 4)
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      const finalZoom = dragged.z * (65 / 30)
      await expect.poll(async () => (await view()).z).toBeCloseTo(finalZoom, 4)
      await expect.poll(async () => (await rendered()).z).toBeCloseTo(finalZoom, 4)
      const pinched = await view()
      await button('Zoom in').focus()
      await page.keyboard.press('Enter')
      await expect.poll(async () => (await view()).z).toBeCloseTo(pinched.z * 1.25)
      await button('Zoom out').focus()
      await page.keyboard.press('Space')
      await expect.poll(async () => (await view()).z).toBeCloseTo(pinched.z)
      await pad.click()
      await page.keyboard.type('do not edit')
      await pad.evaluate((node) => {
        const data = new DataTransfer()
        data.setData('text/plain', 'not a drawing')
        node.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }))
        node.dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }))
        window.postMessage({ type: 'failed', nonce: 'wrong' }, '*')
        document
          .querySelector('iframe[data-guest-shell]')
          ?.contentWindow?.postMessage({ type: 'fit', nonce: 'wrong' }, '*')
      })
      for (const method of ['Escape', 'Close']) {
        await button('Expand').click()
        await expect(card.getByRole('button', { name: 'Close', exact: true })).toBeVisible()
        await expect.poll(async () => (await pad.boundingBox())!.width).toBeGreaterThan(box.width)
        expect(await view()).toEqual(pinched)
        await expect
          .poll(async () => {
            const state = await rendered()
            return (
              Math.abs(state.z - pinched.z) < 0.001 &&
              state.count === start.count &&
              Math.abs((await pad.boundingBox())!.width / (2 * state.z) - state.scrollX - pinched.x) < 1
            )
          })
          .toBe(true)
        if (method === 'Escape') await page.keyboard.press('Escape')
        else await card.getByRole('button', { name: 'Close', exact: true }).click()
        await expect(button('Expand')).toBeFocused()
        await expect(pad).toHaveAttribute('aria-pressed', 'false')
        expect(await view()).toEqual(pinched)
      }
      await download(fixture)
      expect(readFileSync(path('North')).equals(fixture)).toBe(true)
      await button('Fit').click()
      await expect.poll(view).toEqual(start)
      await pad.click()
      await page.keyboard.press('Escape')
      await expect(pad).toHaveAttribute('aria-pressed', 'false')
      await pad.click()
      await button('Fit').focus()
      await page.keyboard.press('Tab')
      await page.keyboard.press('Tab')
      await page.keyboard.press('Tab')
      await page.keyboard.press('Tab')
      await expect(pad).toHaveAttribute('aria-pressed', 'false')
      console.log('Pan', dragged, 'pinch', pinched, 'Fit', await view())
      const theme = () => page.evaluate(() => document.documentElement.classList.contains('dark'))
      const original = await theme()
      await button('Fit').focus()
      await page.keyboard.press('Shift+x')
      await expect.poll(theme).toBe(!original)
      await expect
        .poll(() => guest().evaluate(() => !!document.querySelector('.theme--dark')))
        .toBe(!original)
      await page.setViewportSize({ width: 360, height: 800 })
      await expect.poll(async () => (await pad.boundingBox())!.width).toBeLessThan(360)
      await card.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
      await expect
        .poll(() => card.evaluate((el) => el.clientWidth <= 360 && el.scrollWidth <= el.clientWidth))
        .toBe(true)
      await button('Download original').click({ trial: true, timeout: 5000 })
      await card.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
      await card.screenshot({ path: 'test-results/narrow.png' })
      await button('Expand').click()
      await expect(card.getByText('Close', { exact: true })).toBeVisible()
      await card.getByText('Close', { exact: true }).click()
      await expect(button('Expand')).toBeFocused()
      await page.setViewportSize({ width: 1360, height: 960 })
      await open('South')
      await ready()
      await download(readFileSync(path('South')))
      await card.screenshot({ path: 'test-results/south.png' })
      // Hold an actual North response while leaving, then let it arrive late.
      let resume, started
      const held = new Promise<void>((r) => (resume = r)),
        pending = new Promise<void>((r) => (started = r))
      await page.route(
        '**/api/plugins/hermes-excalidraw/scene*',
        async (route) => {
          const response = await route.fetch()
          started()
          await held
          await route.fulfill({ response })
        },
        { times: 1 },
      )
      await open('North')
      await pending
      await open('South')
      await ready()
      resume()
      await download(readFileSync(path('South')))
      await open('Repair')
      const retry = button('Retry')
      await expect(retry).toBeVisible()
      await expect(card).toHaveCount(0)
      writeFileSync(path('Repair'), 'not valid')
      await retry.click()
      await expect(page.getByText(/Invalid or unsupported/)).toBeVisible()
      writeFileSync(path('Repair'), JSON.stringify({ type: 'excalidraw', version: 2, elements: [] }))
      await retry.click()
      await expect(page.getByText(/Empty drawing/)).toBeVisible()
      await open('North')
      await ready()
      const reopened = await view()
      await pad.click()
      await page.mouse.wheel(0, -120)
      // A remount must not leave a second handler zooming the same frame.
      await expect.poll(async () => (await rendered()).z).toBeCloseTo(reopened.z * Math.exp(0.36))
      await download(fixture)
      const bad = JSON.parse(fixture.toString())
      bad.elements[0].link = 'https://invalid.example/'
      bad.elements[0].customData = { html: '<script>throw 1</script>' }
      writeFileSync(path('Repair'), JSON.stringify(bad))
      await page.route('**/assets/webapp-guest.html', (route) => route.abort(), { times: 1 })
      await open('Repair')
      await expect(retry).toBeVisible({ timeout: 27000 })
      await expect(card).toHaveCount(0)
      await retry.click()
      await ready()
      await download(readFileSync(path('Repair')))
      expect(external).toEqual([])
      expect(errors).toEqual([])
      const count = reads
      await page.evaluate(() =>
        localStorage.setItem(
          'hermes.desktop.pluginDecisions.v2',
          JSON.stringify({ 'hermes-excalidraw': false }),
        ),
      )
      await page.reload()
      await open('North')
      await expect(page.getByText('End of diagram.', { exact: true })).toBeVisible({ timeout: 10000 })
      await expect(page.locator('p').filter({ hasText: '::excalidraw' }).first()).toBeVisible()
      await expect(card).toHaveCount(0)
      await preview()
      expect(external).toEqual([])
      expect(reads).toEqual(count)
      console.log(
        'Reopen, delayed switch, retry, download and disable passed. External requests:',
        external.length,
      )
    } finally {
      await page.close()
    }
  })
})
