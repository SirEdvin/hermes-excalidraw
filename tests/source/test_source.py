import importlib.util
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace

from hermes_sdk import ToolError
from hermes_sdk.testing import TestHost, FakeServices

spec = importlib.util.spec_from_file_location('drawing_plugin', Path('__init__.py').resolve())
module = sys.modules[spec.name] = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
SCENE = Path('examples/architecture.excalidraw').read_text()


class Snapshots(unittest.TestCase):
    def setUp(self):
        services = FakeServices(session_id='chat')
        self.host = self.enterContext(TestHost(module.plugin, services=services))
        self.rpc = SimpleNamespace(services=services, session_id='chat')

    def publish(self, editable=False, drawing=SCENE):
        return self.host.call_tool('excalidraw_publish', dict(drawing=drawing, name='architecture.excalidraw',
                                                             editable=editable, preview=False))

    def read(self, key):
        return self.host.call_tool('excalidraw_get', {'id': key})

    def test_revision(self):
        source = self.publish(True)
        key = source['id']
        self.assertRegex(key, '^[a-f0-9]{32}$')
        self.assertEqual(source['directive'], f'::excalidraw{{id="{key}" editable="true"}}')
        edited = SCENE.replace('Browser', 'Returned')
        self.assertNotEqual(SCENE, edited)
        new = module.revise(self.rpc, {'id': key, 'drawing': edited})['id']
        self.assertNotEqual(key, new)
        self.assertEqual(self.read(new)['parent'], key)
        self.assertEqual(self.read(new)['drawing'], edited)
        self.assertEqual(self.read(key)['drawing'], SCENE)
        self.assertIn('error', module.revise(self.rpc, {'id': new, 'drawing': SCENE}))

    def test_readonly_and_profile(self):
        key = self.publish()['id']
        self.assertEqual(module.scene(self.rpc, {'id': key})['drawing'], SCENE)
        self.assertIn('error', module.revise(self.rpc, {'id': key, 'drawing': SCENE}))
        with TestHost(module.plugin, services=FakeServices(session_id='chat', profile='other')) as other:
            self.assertIsInstance(other.call_tool('excalidraw_get', {'id': key}), ToolError)
        self.rpc.session_id = ''
        self.assertEqual(module.scene(self.rpc, {'id': key})['drawing'], SCENE)
        self.assertIn('error', module.revise(self.rpc, {'id': self.publish(True)['id'], 'drawing': SCENE}))

    def test_invalid(self):
        for value in ('../etc/passwd', 'a'*32, 'f'*31, 'aa/bb'):
            self.assertIsInstance(self.read(value), ToolError)
        for text in ('[]', '{}', 'not json', SCENE + ' ' * 4194304, SCENE.replace('"rectangle"', '"iframe"')):
            self.assertIsInstance(self.publish(drawing=text), ToolError)
        self.assertIsInstance(self.host.call_tool('excalidraw_publish',
                              {'drawing': SCENE, 'name': '../escape.excalidraw'}), ToolError)

    def test_paging(self):
        drawing = SCENE + ' ' * 40000
        key = self.publish(drawing=drawing)['id']
        part = self.read(key)
        full = part['drawing']
        while part['next_offset'] is not None:
            part = self.host.call_tool('excalidraw_get', {'id': key, 'offset': part['next_offset']})
            full += part['drawing']
        self.assertEqual(full, drawing)
