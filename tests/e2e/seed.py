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
ref = '::excalidraw{file="docs/architecture.excalidraw"}'
for name in ['North', 'South', 'Repair', 'Edit']:
    workspace = root / name
    file = workspace / 'docs/architecture.excalidraw'
    file.parent.mkdir(parents=True)
    if name != 'Repair':
        file.write_bytes(sample if name == 'North' else sample.replace(b'Browser', b'Second'))
    if name == 'Edit':
        import json
        file.write_text(json.dumps({'type': 'excalidraw', 'version': 2, 'files': {}, 'elements': [
            {'id': 'box', 'type': 'rectangle', 'x': 10, 'y': 10, 'width': 260, 'height': 140,
             'backgroundColor': '#c3fae8', 'fillStyle': 'solid', 'groupIds': ['boxGroup']},
            {'id': 'label', 'type': 'text', 'x': 95, 'y': 65, 'width': 90, 'height': 30,
             'fontSize': 24, 'text': 'Before'},
        ]}))
        ref = ref[:-1] + ' editable="true"}'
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
    media = ''
    if name == 'North' and '--with-preview' in sys.argv:
        from preview import preview
        media = preview() + '\n\n'
    db.append_message(sid, 'assistant', 'A plain example:\n\n```text\n'+ref+'\n```\n\n' + 'Before the drawing.\n\n'*18 + media + ref + '\n\nEnd of diagram.', finish_reason='stop')
db.close()
