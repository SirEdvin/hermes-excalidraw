import hashlib
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

zip_path = Path('dist/hermes-excalidraw-0.3.0.zip')
files = ['plugin.yaml', '__init__.py', 'dashboard/manifest.json', 'dashboard/plugin_api.py',
         'skills/inline-excalidraw/SKILL.md', 'examples/architecture.excalidraw', 'README.md',
         'preview/send.py', 'preview/render.mjs', 'preview/package.json', 'preview/package-lock.json',
         'dist/preview/render.html', 'dist/desktop/plugin.js', 'dist/THIRD-PARTY-NOTICES.txt']
with ZipFile(zip_path, 'w') as archive:
    for name in sorted(files):
        entry = ZipInfo('hermes-excalidraw/' + name.removeprefix('dist/'))
        entry.external_attr = 0o100644 << 16
        archive.writestr(entry, Path(name).read_bytes(), compress_type=ZIP_DEFLATED, compresslevel=9)
print(zip_path, hashlib.sha256(zip_path.read_bytes()).hexdigest())