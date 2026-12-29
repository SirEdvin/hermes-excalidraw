"""Mounted only behind the Hermes plugin API authentication + profile gate."""
import base64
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


def read_scene(cwd: str, file: str) -> bytes:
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
            return data
    finally:
        os.close(fd)


def resolve_scene(store, profile, session, file, *, protected=()):
    row = store.sessions.get(session)
    if (not row or not profile or row.profile_name != profile or row.session_id != session
            or row.hidden or not row.cwd):
        raise ValueError
    # The gateway stamps local sessions with their originating client in created_source.
    source = getattr(row, 'created_source', None) if row.source == 'local' else row.source
    if source not in {'cli', 'tui', 'desktop', 'webapp'}:
        raise ValueError
    target = Path(row.cwd) / file
    if any(target.is_relative_to(root) for root in protected):
        raise ValueError
    # A caller cannot turn this endpoint into a workspace file browser. Require
    # an assistant paragraph in this exact active transcript, not its ancestors.
    directive = f'::excalidraw{{file="{file}"}}'
    if not any(msg.role == 'assistant' and msg.display_kind != 'hidden' and isinstance(msg.content, str)
               and directive in re.split(r'\n[ \t]*\n', msg.content.replace('\r\n', '\n').strip())
               for msg in store.messages.read_transcript(session)):
        raise ValueError
    data = read_scene(row.cwd, file)
    current = store.sessions.get(session)
    if not current or current.cwd != row.cwd or current.profile_name != profile or current.hidden:
        raise ValueError
    return data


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
    from hermes_cli.profile_env import load_env_file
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
    dotenv = load_env_file(home / '.env')
    if 'TERMINAL_ENV' in dotenv and dotenv['TERMINAL_ENV'] != 'local':
        raise ValueError
    policy = build_profile_terminal_scope(home, env_overlay=overlay)
    if policy.get('TERMINAL_ENV') != 'local':
        raise ValueError


@router.post('/scene')
def scene(ref: Reference, response: Response):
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
            data = resolve_scene(store, ref.profile, ref.session, ref.file,
                                 protected=(home, get_default_hermes_root(), '/proc', '/sys', '/dev', '/etc'))
        return {'bytes': base64.b64encode(data).decode('ascii')}
    except (ValueError, OSError):
        raise HTTPException(404, 'Drawing unavailable') from None
