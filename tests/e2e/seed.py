"""Run only in the throwaway home created by viewer.spec.ts."""
from pathlib import Path
from hermes_constants import get_hermes_home, get_default_hermes_root
from hermes_state import SessionDB

root = Path.home()
assert root.name.startswith('inline-') and get_hermes_home() == get_default_hermes_root() == root / '.hermes'
db = SessionDB()
sample = Path('examples/architecture.excalidraw').read_bytes()
ref = '::excalidraw{file="docs/architecture.excalidraw"}'
for name in ['North', 'South', 'Repair']:
    workspace = root / name
    file = workspace / 'docs/architecture.excalidraw'
    file.parent.mkdir(parents=True)
    if name != 'Repair':
        file.write_bytes(sample if name == 'North' else sample.replace(b'Browser', b'Second'))
    sid = 'inline-' + name.lower()
    db.create_session(sid, 'cli', cwd=str(workspace), profile_name='default')
    db.set_session_title(sid, name + ' diagram')
    db.append_message(sid, 'user', 'Show docs/architecture.excalidraw inline.')
    db.append_message(sid, 'assistant', 'A plain example:\n\n```text\n'+ref+'\n```\n\n' + 'Before the drawing.\n\n'*18 + ref + '\n\nEnd of diagram.', finish_reason='stop')
db.close()
