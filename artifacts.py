"""Append-only profile snapshots. Never accept a filesystem location from a caller."""
import json
import math
import os
import re
import secrets
import stat
from tempfile import NamedTemporaryFile

MAX_BYTES = 4 * 1024 * 1024
KINDS = {'rectangle', 'ellipse', 'diamond', 'text', 'arrow', 'line', 'frame', 'image', 'freedraw'}


def require(condition):
    if not condition:
        raise ValueError('Invalid drawing')


def validate(text):
    require(isinstance(text, str) and len(text) <= MAX_BYTES)
    raw = text.encode('utf-8')
    require(len(raw) <= MAX_BYTES)
    doc = json.loads(text, parse_constant=lambda _: require(False))
    require(isinstance(doc, dict) and doc.get('type') == 'excalidraw' and doc.get('version') == 2)
    elements, files = doc.get('elements'), doc.get('files', {})
    require(isinstance(elements, list) and len(elements) <= 2000)
    require(isinstance(files, dict) and len(files) <= 256)
    for key, image in files.items():
        require(isinstance(image, dict) and key == image.get('id') and image.get('mimeType') == 'image/png')
        require(re.fullmatch(r'data:image/png;base64,iVBORw0KGgo[A-Za-z0-9+/]*={0,2}', image.get('dataURL', '')))
    ids = set()
    points = chars = 0
    for item in elements:
        require(isinstance(item, dict))
        if item.get('isDeleted') is True:
            continue
        key = item.get('id')
        require(isinstance(key, str) and re.fullmatch(r'[a-zA-Z0-9_-]{1,128}', key) and key not in ids)
        ids.add(key)
        require(item.get('type') in KINDS)
        for field in ('x', 'y', 'width', 'height'):
            n = item.get(field)
            require(type(n) in (float, int) and math.isfinite(n) and abs(n) <= 1e6)
            require(n >= 0 or field in ('x', 'y'))
        if item['type'] == 'text':
            value = item.get('text')
            require(isinstance(value, str) and len(value) <= 16384)
            chars += len(value)
        if item['type'] in ('line', 'arrow', 'freedraw'):
            line = item.get('points')
            require(isinstance(line, list) and len(line) >= 2)
            points += len(line)
        if item['type'] == 'image':
            require(item.get('fileId') in files)
    require(points <= 100000 and chars <= 200000)
    return raw


def store(root, text, name, editable=False, parent=None):
    require(isinstance(name, str) and re.fullmatch(r'[\w-][\w .-]{0,110}\.excalidraw', name))
    raw = validate(text)
    key = secrets.token_hex(16)
    meta = dict(id=key, name=name, editable=editable, parent=parent)
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    # Publish only complete records and never replace an existing ID.
    with NamedTemporaryFile(dir=root) as temp:
        temp.write(json.dumps(meta, ensure_ascii=False).encode() + b'\n' + raw)
        temp.flush()
        os.fsync(temp.fileno())
        os.link(temp.name, root / (key + '.snapshot'))
    return meta


def load(root, key):
    require(isinstance(key, str) and re.fullmatch('[0-9a-f]{32}', key))
    fd = os.open(root / (key + '.snapshot'), os.O_RDONLY | getattr(os, 'O_NOFOLLOW', 0) | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as stream:
        require(stat.S_ISREG(os.fstat(fd).st_mode))
        header = stream.readline(1024)
        require(header.endswith(b'\n'))
        meta = json.loads(header)
        require(isinstance(meta, dict) and meta.get('id') == key)
        raw = stream.read(MAX_BYTES + 1)
    require(len(raw) <= MAX_BYTES)
    return {**meta, 'drawing': raw.decode('utf-8')}
