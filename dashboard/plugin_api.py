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
            or row.hidden or row.source not in {'cli', 'tui', 'desktop', 'webapp'} or not row.cwd):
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


@router.post('/scene')
def scene(ref: Reference, response: Response):
    from hermes_constants import get_default_hermes_root, get_hermes_home, profile_name_for_home
    from persistence_assembly import open_persistence_reader
    from hermes_cli.config import load_config
    home = get_hermes_home()
    response.headers['Cache-Control'] = 'no-store'
    try:
        if (profile_name_for_home(home) != ref.profile
                or load_config().get('terminal', {}).get('backend', 'local') != 'local'):
            raise ValueError
        with open_persistence_reader(home / 'state.db') as store:
            data = resolve_scene(store, ref.profile, ref.session, ref.file,
                                 protected=(home, get_default_hermes_root(), '/proc', '/sys', '/dev', '/etc'))
        return {'bytes': base64.b64encode(data).decode('ascii')}
    except (ValueError, OSError):
        raise HTTPException(404, 'Drawing unavailable') from None
