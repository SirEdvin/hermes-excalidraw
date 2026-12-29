"""Read the actual composer receipt, then retrieve both snapshots through Hermes tools."""
import json
import re
import sqlite3
import sys
from pathlib import Path

home = Path.home()
assert home.name.startswith('inline-')
db = sqlite3.connect('file:' + str(home / '.hermes/state.db') + '?mode=ro', uri=True)
rows = db.execute("SELECT session_id, content FROM messages WHERE role='user' AND instr(content, 'excalidraw_get') > 0").fetchall()
if not rows:
    print('waiting')
    sys.exit(0)
assert len(rows) == 1 and rows[0][0] == 'inline-edit'
new, old = re.findall(r'[0-9a-f]{32}', rows[0][1])
assert old == (home / 'Edit/id').read_text() and old != new
from hermes_cli.plugins import get_plugin_manager
from model_tools import handle_function_call
get_plugin_manager().discover_and_load(force=True)


def fetch(key):
    return json.loads(handle_function_call('excalidraw_get', {'id': key}, session_id='inline-edit'))


assert fetch(old)['drawing'] == (home / 'Edit/docs/architecture.excalidraw').read_text()
result = fetch(new)
assert result['parent'] == old and not result['editable']
print(result['drawing'])
