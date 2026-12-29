"""Run only in the throwaway home created by viewer.spec.ts."""
import sqlite3
import sys
from contextlib import closing
from pathlib import Path
from hermes_constants import get_hermes_home, get_default_hermes_root
from hermes_state import SessionDB

root = Path.home()
assert root.name.startswith('inline-') and get_hermes_home() == get_default_hermes_root() == root / '.hermes'
db = SessionDB()
sample = Path('examples/architecture.excalidraw').read_bytes()
import json
from hermes_cli.plugins import get_plugin_manager
from model_tools import handle_function_call
get_plugin_manager().discover_and_load(force=True)


def call(tool, args, sid):
    value = json.loads(handle_function_call(tool, args, session_id=sid))
    assert 'error' not in value, value.get('error')
    return value


for name in ['North', 'South', 'Repair', 'Empty', 'Edit']:
    workspace = root / name
    file = workspace / 'docs/architecture.excalidraw'
    file.parent.mkdir(parents=True)
    file.write_bytes(sample if name == 'North' else sample.replace(b'Browser', b'Second'))
    if name == 'Empty':
        file.write_text(json.dumps({'type': 'excalidraw', 'version': 2, 'elements': []}))
    if name == 'Edit':
        file.write_text(json.dumps({'type': 'excalidraw', 'version': 2, 'files': {}, 'elements': [
            {'id': 'box', 'type': 'rectangle', 'x': 10, 'y': 10, 'width': 260, 'height': 140,
             'backgroundColor': '#c3fae8', 'fillStyle': 'solid', 'groupIds': ['boxGroup']},
            {'id': 'label', 'type': 'text', 'x': 95, 'y': 65, 'width': 90, 'height': 30,
             'fontSize': 24, 'text': 'Before'},
        ]}))
    sid = 'inline-' + name.lower()
    source = 'desktop' if name in ('North', 'Edit') else 'cli'
    db.create_session(sid, source, cwd=str(workspace), profile_name='default')
    if name in ('North', 'Edit'):
        # Mirror the gateway's local transport stamp in this throwaway DB only.
        with closing(sqlite3.connect(root / '.hermes' / 'state.db')) as conn, conn:
            updated = conn.execute(
                "UPDATE sessions SET source=? WHERE id=? AND created_source='desktop'",
                ('gui' if name == 'Edit' else 'local', sid)
            )
            assert updated.rowcount == 1
    db.set_session_title(sid, name + ' diagram')
    db.append_message(sid, 'user', 'Show docs/architecture.excalidraw inline.')
    preview = name == 'North' and '--with-preview' in sys.argv
    entry = call('excalidraw_publish', {'drawing': file.read_text(), 'name': file.name,
                 'editable': name == 'Edit', 'preview': preview}, sid)
    ref = entry['directive']
    assert call('excalidraw_get', {'id': entry['id']}, sid)['drawing'] == file.read_text()
    (workspace / 'id').write_text(entry['id'])
    if name == 'North':
        file.unlink()  # No viewer fallback to a workspace path is possible.
    if name == 'Repair':
        ref = '::excalidraw{id="' + 'a' * 32 + '"}'
    media = ''
    if preview:
        from gateway.platforms.base import BasePlatformAdapter, validate_media_delivery_path
        from PIL import Image, ImageChops
        assert 'media' in entry, entry
        files, rest = BasePlatformAdapter.extract_media(entry['media'])
        assert len(files) == 1 and not rest.strip()
        path = files[0][0]
        assert validate_media_delivery_path(path) == path and Path(path).stat().st_mode & 0o077 == 0
        with Image.open(path) as image:
            assert image.format == 'PNG' and max(image.size) <= 2048
            assert ImageChops.difference(image.convert('RGB'), Image.new('RGB', image.size, 'white')).getbbox()
        media = entry['media'] + '\n\n'
    db.append_message(sid, 'assistant', 'A plain example:\n\n```text\n'+ref+'\n```\n\n' + 'Before the drawing.\n\n'*18 + media + ref + '\n\nEnd of diagram.', finish_reason='stop')
db.close()
