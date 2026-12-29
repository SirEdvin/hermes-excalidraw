"""Exercise the packaged route and real Hermes policy/store, never a live profile."""
import base64
import importlib.util
import os
import runpy
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from zipfile import ZipFile

from fastapi import FastAPI
from fastapi.testclient import TestClient


class PolicyTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        root = Path(cls.enterClassContext(tempfile.TemporaryDirectory(prefix='inline-policy-')))
        cls.home = root / '.hermes'
        cls.managed = root / 'managed'
        cls.managed.mkdir()
        sys.path.insert(0, os.environ['HERMES_SOURCE'])
        cls.enterClassContext(patch.dict(os.environ, {
            'PATH': os.environ['PATH'], 'HOME': str(root), 'HERMES_HOME': str(cls.home),
            'HERMES_MANAGED_DIR': str(cls.managed), 'TMPDIR': str(root),
            'HERMES_DISABLE_LAZY_INSTALLS': '1', 'GIT_CEILING_DIRECTORIES': str(root),
        }, clear=True))
        with ZipFile('dist/hermes-excalidraw-0.3.1.zip') as archive:
            path = archive.extract('hermes-excalidraw/dashboard/plugin_api.py', cls.home / 'plugins')
        spec = importlib.util.spec_from_file_location('packaged_reader', path)
        cls.api = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cls.api)
        runpy.run_path('tests/e2e/seed.py')
        app = FastAPI()
        app.include_router(cls.api.router)
        cls.client = cls.enterClassContext(TestClient(app))

    def setUp(self):
        self.ref = dict(session='inline-north', profile='default', file='docs/architecture.excalidraw')
        self.config = self.home / 'config.yaml'
        self.config.write_text('{}')
        self.dotenv = self.home / '.env'
        self.dotenv.unlink(missing_ok=True)
        (self.managed / 'config.yaml').unlink(missing_ok=True)
        self.enterContext(patch.dict(os.environ))
        os.environ.pop('TERMINAL_ENV', None)

    def allowed(self, label=b'Browser'):
        response = self.client.post('/scene', json=self.ref)
        self.assertEqual(response.status_code, 200)
        sample = Path('examples/architecture.excalidraw').read_bytes()
        self.assertEqual(base64.b64decode(response.json()['bytes']), sample.replace(b'Browser', label))

    def denied(self):
        with patch.object(self.api, 'read_scene', wraps=self.api.read_scene) as read:
            response = self.client.post('/scene', json=self.ref)
        read.assert_not_called()
        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.json(), {'detail': 'Drawing unavailable'})

    def test_copy_policy(self):
        import json
        drawing = json.dumps(dict(type='excalidraw', version=2, elements=[], files={}))
        def save(ref, revision):
            return self.client.post('/copy', json={**ref, 'drawing': drawing, 'revision': revision})
        read = self.client.post('/scene', json=self.ref).json()
        self.assertEqual(save(self.ref, read['revision']).status_code, 404)
        self.assertEqual(self.client.post('/scene', json={**self.ref, 'editable': True}).status_code, 404)
        edit = {**self.ref, 'session': 'inline-edit'}
        read = self.client.post('/scene', json={**edit, 'editable': True}).json()
        revision = read['revision']
        self.assertEqual(save(edit, '0' * 64).status_code, 404)
        self.assertEqual(save({**edit, 'destination': 'other.excalidraw'}, revision).status_code, 422)
        os.environ['TERMINAL_ENV'] = 'ssh'
        self.assertEqual(save(edit, revision).status_code, 404)
        os.environ['TERMINAL_ENV'] = 'local'
        saved = save(edit, revision)
        self.assertEqual(saved.status_code, 200)
        self.assertRegex(saved.json()['file'], r'^docs/edited-[0-9a-f]{24}\.excalidraw$')

    def test_launch(self):
        self.allowed()
        os.environ['TERMINAL_ENV'] = 'ssh'
        self.denied()
        self.config.write_text('terminal: {backend: local}')
        self.denied()
        os.environ['TERMINAL_ENV'] = 'local'
        self.allowed()

    def test_profile(self):
        for config in ('terminal: {backend: docker}', 'terminal: {env_type: ssh}',
                       'terminal: {backend: null}', 'terminal: [', 'terminal: invalid'):
            with self.subTest(config=config):
                self.config.write_text(config)
                self.denied()
        self.config.write_text('{}')
        self.dotenv.write_text('export TERMINAL_ENV="ssh"\n')
        self.denied()
        os.environ['TERMINAL_ENV'] = 'local'
        self.config.write_text('terminal: {backend: local}')
        self.denied()
        for backend in ('', 'docker', 'op://unresolved'):
            self.dotenv.write_text(f'TERMINAL_ENV={backend}\n')
            self.denied()
        self.dotenv.unlink()
        self.dotenv.mkdir()
        self.addCleanup(self.dotenv.rmdir)
        self.denied()

    def test_managed(self):
        for config in ('terminal: {backend: docker}', 'terminal: ['):
            with self.subTest(config=config):
                (self.managed / 'config.yaml').write_text(config)
                self.denied()

    def test_scope(self):
        from terminal_backends.terminal_scope import TerminalPolicyRefusal, set_terminal_scope
        from hermes_cli.config_backend import ConfigBackendUnavailable
        for policy in ({'TERMINAL_ENV': 'ssh'}, {}, TerminalPolicyRefusal('private reason')):
            with self.subTest(policy=policy), set_terminal_scope(policy):
                self.denied()
        with set_terminal_scope({'TERMINAL_ENV': 'local'}):
            self.allowed()
            self.config.write_text('terminal: {backend: docker}')
            self.denied()
        self.config.write_text('{}')
        with patch('hermes_cli.config_backend.config_exists', side_effect=ConfigBackendUnavailable('private reason')):
            self.denied()
        with patch('terminal_backends.terminal_scope.build_profile_terminal_scope', return_value={}):
            self.denied()
        os.environ['HERMES_PLUGIN_HOST_PROCESS'] = '1'
        self.denied()

    def test_routing(self):
        from agent.runtime_scope import bind_profile_scope
        from agent.secret_scope import set_multiplex_active, set_secret_scope
        from hermes_constants import set_hermes_home_override
        from hermes_state import SessionDB
        from tui_gateway.launch_profile_policy import activate_multi_profile_hosting, launch_profile_runtime_scope

        routed = self.home / 'profiles' / 'other'
        routed.mkdir(parents=True)
        (routed / 'config.yaml').write_text('terminal: {backend: local}')
        os.environ['TERMINAL_ENV'] = 'ssh'
        activate_multi_profile_hosting()
        self.addCleanup(set_multiplex_active, False)
        os.environ['TERMINAL_ENV'] = 'local'  # must not replace the frozen launch policy
        self.denied()  # unbound multiplex request
        with launch_profile_runtime_scope(self.home):
            self.denied()
        with set_secret_scope({}, profile_home=str(self.home)):  # Webapp: no terminal bound
            self.denied()
        self.ref['profile'] = 'other'
        with bind_profile_scope(routed, hydrate_secrets=False):
            db = SessionDB()
            try:
                db.create_session('inline-north', 'cli', cwd=str(self.home.parent / 'South'), profile_name='other')
                db.append_message('inline-north', 'assistant', '::excalidraw{file="docs/architecture.excalidraw"}')
            finally:
                db.close()
            os.environ['TERMINAL_ENV'] = 'ssh'  # unrelated launch settings never select a routed backend
            self.allowed(b'Second')
            (routed / '.env').write_text('TERMINAL_ENV=ssh\n')
            self.denied()
        (routed / '.env').unlink()
        os.environ['TERMINAL_ENV'] = 'local'
        with set_hermes_home_override(routed), set_secret_scope({}, profile_home=str(routed)):
            self.allowed(b'Second')
            (routed / 'config.yaml').write_text('terminal: {backend: ssh}')
            self.denied()
        (routed / 'config.yaml').write_text('{}')
        with set_hermes_home_override(routed):  # missing owner binding
            self.denied()
            with set_secret_scope({}, profile_home=str(self.home)):
                self.denied()


if __name__ == '__main__':
    unittest.main(verbosity=2)
