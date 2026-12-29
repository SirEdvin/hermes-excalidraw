import os
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

from dashboard.plugin_api import MAX_BYTES, read_scene, resolve_scene


class SourceTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.name = 'docs/sample.excalidraw'
        self.file = self.root / self.name
        self.file.parent.mkdir()
        self.file.write_bytes(b'{}\r\n')
        self.session = SimpleNamespace(session_id='s', profile_name='p', cwd=str(self.root), hidden=False, source='cli')
        self.reply = SimpleNamespace(role='assistant', content='::excalidraw{file="docs/sample.excalidraw"}', display_kind=None)
        self.store = SimpleNamespace(sessions=SimpleNamespace(get=lambda _: self.session),
                                     messages=SimpleNamespace(read_transcript=lambda _: [self.reply]))

    def test_owner(self):
        resolve = lambda: resolve_scene(self.store, 'p', 's', self.name)
        self.assertEqual(resolve(), b'{}\r\n')
        with self.assertRaises(ValueError):
            resolve_scene(self.store, 'p', 's', self.name, protected=(self.file.parent,))
        for field, value in [('session_id', 'other'), ('profile_name', 'other'), ('profile_name', None),
                             ('hidden', True), ('cwd', None), ('cwd', '/'), ('cwd', 'relative')]:
            previous = getattr(self.session, field)
            setattr(self.session, field, value)
            with self.assertRaises(ValueError, msg=field):
                resolve()
            setattr(self.session, field, previous)
        self.reply.content = 'not a directive'
        with self.assertRaises(ValueError):
            resolve()
        self.reply.content = '::excalidraw{file="docs/sample.excalidraw"}'
        self.reply.role = 'user'
        with self.assertRaises(ValueError):
            resolve()
        self.session = None
        with self.assertRaises(ValueError):
            resolve()

    def test_local_desktop(self):
        self.session.source = 'local'
        self.session.created_source = 'desktop'
        self.assertEqual(resolve_scene(self.store, 'p', 's', self.name), self.file.read_bytes())
        for source, origin in [('local', 'discord'), ('local', None), ('telegram', 'desktop')]:
            self.session.source, self.session.created_source = source, origin
            with self.assertRaises(ValueError):
                resolve_scene(self.store, 'p', 's', self.name)

    def test_unsafe(self):
        for path in [str(self.file), '../sample.excalidraw', 'docs/../docs/sample.excalidraw', 'docs//sample.excalidraw',
                     'docs/./sample.excalidraw', 'docs\\sample.excalidraw', '.git/sample.excalidraw', 'docs/.key.excalidraw',
                     'https://x/d.excalidraw', 'data:text/plain,x.excalidraw', 'x.txt', 'x.excalidraw\0', 'C:/x.excalidraw']:
            with self.assertRaises(ValueError, msg=path):
                read_scene(str(self.root), path)

    def test_links_and_special_files(self):
        (self.root / 'link').symlink_to(self.file.parent)
        (self.root / 'linked.excalidraw').symlink_to(self.file)
        (self.root / 'hard.excalidraw').hardlink_to(self.file)
        os.mkfifo(self.root / 'pipe.excalidraw')
        for name in ['link/sample.excalidraw', 'linked.excalidraw', 'hard.excalidraw', 'pipe.excalidraw']:
            with self.assertRaises((ValueError, OSError)):
                read_scene(str(self.root), name)

    def test_limit(self):
        self.file.write_bytes(b' ' * (MAX_BYTES + 1))
        with self.assertRaises(ValueError):
            read_scene(str(self.root), self.name)

    def test_gui_transport(self):
        self.session.source = 'gui'
        self.session.created_source = 'desktop'
        self.assertEqual(resolve_scene(self.store, 'p', 's', self.name), self.file.read_bytes())
        for origin in ('discord', 'cli', None):
            self.session.created_source = origin
            with self.assertRaises(ValueError):
                resolve_scene(self.store, 'p', 's', self.name)

    def test_explicit_copy(self):
        import hashlib
        from dashboard.plugin_api import save_copy
        original = self.file.read_bytes()
        digest = hashlib.sha256(original).hexdigest()
        drawing = '{"type":"excalidraw","version":2,"elements":[],"files":{}}'
        def save(data=drawing):
            return save_copy(self.store, 'p', 's', self.name, digest, data)
        with self.assertRaises(ValueError):
            save()
        self.reply.content = self.reply.content[:-1] + ' editable="true"}'
        for bad in ['{}', 'null', 'not json', drawing.replace('[]', '[{"type":"iframe"}]')]:
            with self.assertRaises(ValueError):
                save(bad)
        self.assertEqual(list(self.file.parent.iterdir()), [self.file])
        out = self.root / save()
        self.assertEqual(out.parent, self.file.parent)
        self.assertNotEqual(out, self.file)
        self.assertEqual(out.stat().st_mode & 0o777, 0o600)
        self.assertNotEqual(out, self.root / save())
        self.assertEqual(self.file.read_bytes(), original)
        self.file.write_bytes(b'changed')
        with self.assertRaises(ValueError):
            save()
