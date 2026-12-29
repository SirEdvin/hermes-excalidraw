import argparse
import hashlib
import json
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

parser = argparse.ArgumentParser()
parser.add_argument('--sync', action='store_true', help='Refresh the Git runtime after building')
args = parser.parse_args()
runtime = ['desktop/plugin.js', 'THIRD-PARTY-NOTICES.txt']
for name in runtime:
    path = Path(name)
    built = (Path('dist') / path).read_bytes()
    if args.sync:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(built)
    elif not path.is_file() or path.read_bytes() != built:
        raise SystemExit(f'{name} differs from the build. Run npm run sync-runtime and review the diff.')
if args.sync:
    raise SystemExit(0)

version = json.loads(Path('package.json').read_text())['version']
zip_path = Path(f'dist/hermes-excalidraw-{version}.zip')
files = ['plugin.yaml', '__init__.py', 'dashboard/manifest.json', 'dashboard/plugin_api.py',
         'skills/inline-excalidraw/SKILL.md', 'examples/architecture.excalidraw', 'README.md',
         'preview/send.py', 'preview/render.mjs', 'preview/package.json', 'preview/package-lock.json',
         *runtime]
with ZipFile(zip_path, 'w') as archive:
    for name in sorted(files):
        entry = ZipInfo('hermes-excalidraw/' + name)
        entry.external_attr = 0o100644 << 16
        archive.writestr(entry, Path(name).read_bytes(), compress_type=ZIP_DEFLATED, compresslevel=9)
print(zip_path, hashlib.sha256(zip_path.read_bytes()).hexdigest())
