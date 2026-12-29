"""Mounted only behind the Hermes plugin API authentication + profile gate."""
import base64
import hashlib
import json
import secrets
from contextlib import contextmanager
import os
import re
import stat
from pathlib import Path

from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel, ConfigDict, Field

router = APIRouter()
MAX_BYTES = 4 * 1024 * 1024


class Reference(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)
    session: str = Field(min_length=1, max_length=256)
    profile: str = Field(min_length=1, max_length=128)
    file: str = Field(min_length=1, max_length=512)


class Edit(Reference):
    revision: str = Field(pattern=r'^[a-f0-9]{64}$')
    drawing: str = Field(max_length=MAX_BYTES)


def local_client(row):
    origin = getattr(row, 'created_source', None)
    if row.source == 'gui':
        return origin in {'desktop', 'webapp'}
    source = origin if row.source == 'local' else row.source
    return source in {'cli', 'tui', 'desktop', 'webapp'}


@contextmanager
def opened_scene(cwd: str, file: str):
    parts = file.split('/')
    if (os.name != 'posix' or not cwd or not cwd.startswith('/') or cwd.startswith('//')
            or cwd == '/' or str(Path(cwd)) != cwd or '..' in Path(cwd).parts
            or len(file) > 512 or not file.endswith('.excalidraw')
            or any(not re.fullmatch(r'[\w-][\w .-]*', part) for part in parts)):
        raise ValueError
    # Walk even the trusted root without following a link. Never resolve a name
    # then reopen it, and never wait for a writer on an unexpected FIFO.
    directory = os.O_DIRECTORY | os.O_NOFOLLOW | os.O_RDONLY
    fd = os.open('/', directory)
    try:
        for part in (*Path(cwd).parts[1:], *parts[:-1]):
            child = os.open(part, directory, dir_fd=fd)
            os.close(fd)
            fd = child
        leaf = os.open(parts[-1], os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=fd)
        with os.fdopen(leaf, 'rb') as stream:
            info = os.fstat(leaf)
            if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or info.st_size > MAX_BYTES:
                raise ValueError
            data = stream.read(MAX_BYTES + 1)
            if len(data) != info.st_size or os.fstat(leaf).st_mtime_ns != info.st_mtime_ns:
                raise ValueError
            yield fd, data
    finally:
        os.close(fd)


def read_scene(cwd: str, file: str) -> bytes:
    with opened_scene(cwd, file) as (_, data):
        return data


def authorized_root(store, profile, session, file, protected, editable):
    row = store.sessions.get(session)
    if (not row or not profile or row.profile_name != profile or row.session_id != session
            or row.hidden or not row.cwd):
        raise ValueError
    # The gateway stamps local sessions with their originating client in created_source.
    if not local_client(row):
        raise ValueError
    target = Path(row.cwd) / file
    if any(target.is_relative_to(root) for root in protected):
        raise ValueError
    # A caller cannot turn this endpoint into a workspace file browser. Require
    # an assistant paragraph in this exact active transcript, not its ancestors.
    suffix = ' editable="true"' if editable else ''
    directive = f'::excalidraw{{file="{file}"{suffix}}}'
    if not any(msg.role == 'assistant' and msg.display_kind != 'hidden' and isinstance(msg.content, str)
               and directive in re.split(r'\n[ \t]*\n', msg.content.replace('\r\n', '\n').strip())
               for msg in store.messages.read_transcript(session)):
        raise ValueError
    return row.cwd


def resolve_scene(store, profile, session, file, *, protected=(), editable=False):
    def root():
        return authorized_root(store, profile, session, file, protected, editable)
    cwd = root()
    data = read_scene(cwd, file)
    if root() != cwd:
        raise ValueError
    return data


def validate_copy(text):
    if len(text.encode()) > MAX_BYTES:
        raise ValueError
    doc = json.loads(text)
    if (not isinstance(doc, dict) or doc.get('type') != 'excalidraw' or doc.get('version') != 2
            or not isinstance(doc.get('elements'), list) or len(doc['elements']) > 2000
            or not isinstance(doc.get('files'), dict) or len(doc['files']) > 256
            or doc.keys() - {'type', 'version', 'source', 'elements', 'files', 'appState'}):
        raise ValueError
    allowed = {'rectangle', 'ellipse', 'diamond', 'text', 'arrow', 'line', 'frame', 'image', 'freedraw'}
    for item in doc['elements']:
        if (not isinstance(item, dict) or item.get('type') not in allowed
                or item.get('link') or item.get('customData')):
            raise ValueError
    for item in doc['files'].values():
        if (not isinstance(item, dict) or item.get('mimeType') != 'image/png'
                or not re.fullmatch(r'data:image/png;base64,iVBORw0KGgo[A-Za-z0-9+/]*={0,2}', item.get('dataURL', ''))):
            raise ValueError
    doc['source'] = 'hermes-excalidraw'
    doc['appState'] = {}
    data = json.dumps(doc, allow_nan=False, ensure_ascii=False, separators=(',', ':')).encode()
    if len(data) > MAX_BYTES:
        raise ValueError
    return data


def save_copy(store, profile, session, file, revision, drawing, *, protected=()):
    def root():
        return authorized_root(store, profile, session, file, protected, True)
    cwd = root()
    data = validate_copy(drawing)
    # Never accept an output path. Pin the verified parent through creation.
    name = 'edited-' + secrets.token_hex(12) + '.excalidraw'
    relative = str(Path(file).with_name(name))
    if len(relative) > 512:
        raise ValueError
    with opened_scene(cwd, file) as (directory, original):
        if hashlib.sha256(original).hexdigest() != revision or root() != cwd:
            raise ValueError
        flags = os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW
        fd = os.open(name, flags, 0o600, dir_fd=directory)
        try:
            with os.fdopen(fd, 'wb') as out:
                out.write(data)
                out.flush()
                os.fsync(out.fileno())
        except OSError:
            os.unlink(name, dir_fd=directory)
            raise
    return relative


def local_home(profile: str) -> Path:
    """Require agreement between the request binding and the owner's current policy."""
    from agent.runtime_scope import owns_bound_scope
    from agent.secret_scope import current_secret_scope, current_secret_scope_home, is_multiplex_active
    from hermes_cli.plugin_isolation import HOST_PROCESS_ENV, home_moved_refusal, is_launch_home
    from hermes_cli.profiles_run_elsewhere import home_runs_elsewhere
    from hermes_constants import get_hermes_home, hermes_home_key, profile_name_for_home
    from hermes_scope import current_scope

    home = get_hermes_home()
    if (profile_name_for_home(home) != profile or home_moved_refusal(home) or home_runs_elsewhere(home)
            or os.environ.get(HOST_PROCESS_ENV) == '1'):
        # A separate plugin host cannot attest to the gateway's launch environment.
        raise ValueError
    launch = is_launch_home(home)
    multiplex = is_multiplex_active()
    stamp = current_secret_scope_home()
    if ((current_scope() is not None and not owns_bound_scope(home))
            or (multiplex and current_secret_scope() is None)
            or (stamp is not None and hermes_home_key(stamp) != hermes_home_key(home))
            or (not launch and not stamp)):
        raise ValueError
    require_local_terminal(home, launch=launch, multiplex=multiplex)
    return home


def require_local_terminal(home: Path, *, launch: bool, multiplex: bool) -> None:
    from hermes_cli import managed_scope
    from hermes_cli.config_backend import config_exists, read_config_doc_readonly
    from hermes_cli.config import load_env
    from terminal_backends.terminal_scope import build_profile_terminal_scope, get_terminal_scope, terminal_env
    from tui_gateway.launch_profile_policy import launch_terminal_env

    # Webapp binds the profile but not necessarily a terminal. Never let a
    # refusal or incomplete bound policy fall through to process defaults.
    if get_terminal_scope() is not None and terminal_env('TERMINAL_ENV') != 'local':
        raise ValueError
    overlay = None
    if launch:
        # Only the single-profile process owns the live environment. Do not
        # freeze it early or consult it for a secondary profile.
        env = launch_terminal_env() if multiplex else os.environ
        if 'TERMINAL_ENV' in env:
            overlay = {'TERMINAL_ENV': env['TERMINAL_ENV']}
            if overlay['TERMINAL_ENV'] != 'local':
                raise ValueError

    # The host merges by precedence. A local override must not mask a
    # conflicting declaration when interpreting a stored workspace path.
    config = home / 'config.yaml'
    raw = read_config_doc_readonly(config) if config_exists(config) else None
    for doc in (raw, managed_scope.load_managed_config(strict=True)):
        if doc is None:
            continue
        terminal = doc.get('terminal', {})
        if not isinstance(terminal, dict) or any(
                terminal[k] != 'local' for k in ('backend', 'env_type') if k in terminal):
            raise ValueError
    # Consult Hermes for the bound profile, not a path or a merged value
    # that could hide a conflicting backend behind a local override.
    if load_env().get('TERMINAL_ENV', 'local') != 'local':
        raise ValueError
    policy = build_profile_terminal_scope(home, env_overlay=overlay)
    if policy.get('TERMINAL_ENV') != 'local':
        raise ValueError


class View(Reference):
    editable: bool = False


@router.post('/scene')
def scene(ref: View, response: Response):
    return handle(ref, response)


@router.post('/copy')
def copy_scene(ref: Edit, response: Response):
    return handle(ref, response)


def handle(ref, response):
    from hermes_cli.config_backend import ConfigBackendUnavailable
    from hermes_constants import get_default_hermes_root
    from persistence_assembly import open_persistence_reader
    response.headers['Cache-Control'] = 'no-store'
    try:
        home = local_home(ref.profile)
    except (Exception, ConfigBackendUnavailable):
        # Policy resolution can refuse, fail to parse or lose its config backend.
        raise HTTPException(404, 'Drawing unavailable') from None
    try:
        with open_persistence_reader(home / 'state.db') as store:
            protected = (home, get_default_hermes_root(), '/proc', '/sys', '/dev', '/etc')
            if isinstance(ref, Edit):
                path = save_copy(store, ref.profile, ref.session, ref.file, ref.revision,
                                 ref.drawing, protected=protected)
                return {'file': path}
            data = resolve_scene(store, ref.profile, ref.session, ref.file,
                                 protected=protected, editable=ref.editable)
        return {'bytes': base64.b64encode(data).decode('ascii'),
                'revision': hashlib.sha256(data).hexdigest()}
    except (ValueError, TypeError, RecursionError, OSError):
        raise HTTPException(404, 'Drawing unavailable') from None
