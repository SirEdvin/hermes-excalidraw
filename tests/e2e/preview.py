"""Verify native media extraction against a local, packaged preview, before any directive exists."""
import io
import os
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageChops
from gateway.platforms.base import BasePlatformAdapter, validate_media_delivery_path, get_image_cache_dir
from hermes_state import SessionDB


def preview():
    root = Path.home()
    assert root.name.startswith('inline-')
    workspace = root / 'North'
    relative = 'docs/architecture.excalidraw'
    file = workspace / relative
    data = file.read_bytes()
    script = root / '.hermes/plugins/hermes-excalidraw/preview/send.py'
    db = SessionDB()
    db.create_session('before-send', 'desktop', cwd=str(workspace), profile_name='default')
    db.close()

    def invoke(path=relative, ok=False, **env):
        proc = subprocess.run([sys.executable, '-B', script, path], timeout=35, capture_output=True,
                              env={**os.environ, 'HERMES_SESSION_ID': 'before-send', **env})
        if ok:
            assert proc.returncode == 0, proc.stderr[-550:]
            return proc.stdout.decode().strip()
        assert proc.returncode != 0 and not proc.stdout, (path, proc.returncode)

    line = invoke(ok=True)
    files, rest = BasePlatformAdapter.extract_media(line)
    assert not rest.strip() and len(files) == 1 and not files[0][1]
    path = Path(files[0][0])
    assert path.parent == get_image_cache_dir() and path.stat().st_mode & 0o077 == 0
    assert validate_media_delivery_path(str(path)) == str(path)
    image = Image.open(io.BytesIO(path.read_bytes()))
    assert image.format == 'PNG' and 800 <= image.width <= 2048 and 200 <= image.height <= 2048
    rgb = image.convert('RGB')
    assert ImageChops.difference(rgb, Image.new('RGB', rgb.size, 'white')).getbbox()
    assert file.read_bytes() == data
    invoke('../North/' + relative)
    invoke(TERMINAL_ENV='ssh')
    invoke(HERMES_SESSION_ID='absent')
    invoke(HERMES_SESSION_ID='')
    (workspace / 'alias.excalidraw').symlink_to(file)
    invoke('alias.excalidraw')
    bad = workspace / 'bad.excalidraw'
    for blob in (b'{', b'{"type":"excalidraw","version":2,"elements":[]}',
                 b'{"type":"excalidraw","version":2,"elements":[],"files":{"a":{"dataURL":"https://invalid.example/"}}}'):
        bad.write_bytes(blob)
        invoke('bad.excalidraw')
    print('PNG accepted by Hermes:', image.size, 'negative controls passed', file=sys.stderr)
    return line
