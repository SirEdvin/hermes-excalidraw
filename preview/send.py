"""Local agent only. Render a new message's PNG, never serve files to a client."""
import io
import os
import runpy
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image
from gateway.platforms.base import cache_image_from_bytes, validate_media_delivery_path
from hermes_constants import get_default_hermes_root, get_hermes_home, profile_name_for_home
from persistence_assembly import open_persistence_reader

HERE = Path(__file__).resolve().parent
reader = runpy.run_path(str(HERE.parent / 'dashboard/plugin_api.py'))


def snapshot(file):
    # This is an explicit pre-send action, not an HTTP fallback for missing directives.
    # There is no client-supplied workspace, profile, session or output filename.
    sid = os.environ.get('HERMES_SESSION_ID')
    if not sid:
        raise ValueError
    profile = profile_name_for_home(get_hermes_home())
    home = reader['local_home'](profile)
    with open_persistence_reader(home / 'state.db') as store:
        row = store.sessions.get(sid)
        if (not row or row.hidden or row.session_id != sid or not row.cwd
                or not profile or row.profile_name != profile):
            raise ValueError
        if not reader['local_client'](row):
            raise ValueError
        protected = (home, get_default_hermes_root(), '/proc', '/sys', '/dev', '/etc')
        if any((Path(row.cwd) / file).is_relative_to(root) for root in protected):
            raise ValueError
        return row.cwd, reader['read_scene'](row.cwd, file)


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
    with Image.open(io.BytesIO(result.stdout), formats=['PNG']) as image:
        if max(image.size) > 2048:
            raise ValueError
        image.verify()
    return result.stdout


def send(file):
    before = snapshot(file)
    png = render(before[1])
    if snapshot(file) != before:
        raise ValueError
    path = cache_image_from_bytes(png, '.png')
    if validate_media_delivery_path(path) != path:
        raise ValueError
    print('MEDIA:' + path)


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit('Usage: send.py relative/path.excalidraw')
    try:
        send(sys.argv[1])
    except RuntimeError as err:
        sys.exit(str(err) if str(err).startswith('Preview ') else 'Preview unavailable.')
    except Exception:
        sys.exit('Preview unavailable. Check the owning local session, drawing and renderer.')