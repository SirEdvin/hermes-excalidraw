"""Optional offline PNG rendering of supplied snapshot bytes, never a workspace path."""
import os
import subprocess
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent


def render(scene):
    # No gateway secrets or profile environment reach the renderer. Resolve the
    # browser before giving the subprocess an empty, temporary home.
    env = {k: os.environ[k] for k in ('PATH', 'CHROMIUM', 'PLAYWRIGHT_BROWSERS_PATH') if k in os.environ}
    env.setdefault('PLAYWRIGHT_BROWSERS_PATH', str(Path.home() / '.cache/ms-playwright'))
    if 'CHROMIUM' not in env:
        # Multiple Playwright versions can coexist after a Desktop update.
        cache = Path(env['PLAYWRIGHT_BROWSERS_PATH'])
        shells = list(cache.glob('chromium_headless_shell-*/chrome-headless-shell-linux64/chrome-headless-shell'))
        builds = {int(rev): path for path in shells
                  if (rev := path.parents[1].name.removeprefix('chromium_headless_shell-')).isascii()
                  and rev.isdecimal() and len(rev) <= 9 and path.is_file() and os.access(path, os.X_OK)}
        if builds:
            env['CHROMIUM'] = str(builds[max(builds)])
    if not (HERE / 'node_modules/playwright-core/package.json').is_file():
        raise RuntimeError('Preview dependencies not installed. See README.')
    with tempfile.TemporaryDirectory(prefix='inline-render-') as tmp:
        result = subprocess.run(['node', HERE / 'render.mjs'], cwd=HERE, input=scene,
                                env={**env, 'HOME': tmp, 'TMPDIR': tmp}, timeout=25,
                                stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if result.returncode:
        if b"Executable doesn't exist" in result.stderr:
            raise RuntimeError('Preview Chromium not found. See README.')
        raise ValueError
    if not result.stdout.startswith(b'\x89PNG\r\n\x1a\n'):
        raise ValueError
    return result.stdout
