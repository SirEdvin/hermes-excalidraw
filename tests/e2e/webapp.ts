import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createServer } from 'node:net'
import { expect } from '@playwright/test'

export async function webapp(run, withPreview = true) {
  const home = mkdtempSync(join(tmpdir(), 'inline-'))
  const profile = join(home, '.hermes')
  const plugins = join(profile, 'plugins')
  mkdirSync(plugins, { recursive: true })
  const env: Record<string, string | undefined> = {
    PATH: process.env.PATH,
    HOME: home,
    HERMES_HOME: profile,
    TMPDIR: home,
    GIT_CEILING_DIRECTORIES: home,
    PYTHONPATH: process.env.HERMES_SOURCE,
    PYTHONDONTWRITEBYTECODE: '1',
    HERMES_GATEWAY_LOCK_DIR: join(home, 'locks'),
    HERMES_DISABLE_LAZY_INSTALLS: '1',
  }
  if (!env.PYTHONPATH) throw Error('Set HERMES_SOURCE to the Hermes checkout with dist-webapp built')
  const py = (...args: string[]) =>
    execFileSync('python3', args, { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  const socket = createServer().listen(0, '127.0.0.1')
  await once(socket, 'listening')
  const port = socket.address().port
  socket.close()
  const origin = `http://127.0.0.1:${port}`
  writeFileSync(
    join(profile, 'config.yaml'),
    JSON.stringify({
      gateway: { multiplex_profiles: false },
      webapp: { enabled: true, host: '127.0.0.1', port },
      plugins: { enabled: ['hermes-excalidraw'] },
      model: { provider: 'custom', default: 'no-inference', base_url: 'http://127.0.0.1:1/v1' },
      auxiliary: { title_generation: { enabled: false } },
    }),
  )
  py('-m', 'zipfile', '-e', 'dist/hermes-excalidraw-0.3.1.zip', plugins)
  if (withPreview)
    execFileSync('npm', [
      'ci',
      '--prefix',
      join(plugins, 'hermes-excalidraw/preview'),
      '--offline',
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
    ])
  if (process.env.CHROMIUM) env['CHROMIUM'] = process.env.CHROMIUM
  env['PLAYWRIGHT_BROWSERS_PATH'] =
    process.env.PLAYWRIGHT_BROWSERS_PATH || join(process.env.HOME!, '.cache/ms-playwright')
  env['HERMES_MEDIA_DELIVERY_STRICT'] = '1'
  py('tests/e2e/seed.py', ...(withPreview ? ['--with-preview'] : []))
  const child = spawn('python3', ['-m', 'gateway.run'], { env, stdio: ['ignore', 'pipe', 'pipe'] })
  for (const pipe of [child.stdout, child.stderr]) pipe.resume()
  try {
    let link = ''
    await expect
      .poll(
        () => {
          if (child.exitCode !== null) throw Error('Gateway stopped')
          try {
            link = py(
              '-c',
              `from pathlib import Path;from hermes_cli.webapp_launcher import _control;print(_control(Path.home()/'.hermes','webapp-launch')['result']['url'])`,
            ).trim()
          } catch {
            return false
          }
          return link.startsWith(origin + '/webapp/launch#')
        },
        { timeout: 50000, intervals: [500, 1000] },
      )
      .toBe(true)
    await run({ home, origin, link })
  } finally {
    if (child.exitCode === null) {
      const done = once(child, 'exit')
      child.kill('SIGTERM')
      const timeout = setTimeout(() => child.kill('SIGKILL'), 15000)
      await done
      clearTimeout(timeout)
    }

    rmSync(home, { recursive: true, force: true })
  }
}
