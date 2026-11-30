#!/usr/bin/env python3
"""Package only static output for the server's restricted SSH receiver."""
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import sys
import tarfile

source = Path(sys.argv[1])
archive = Path(sys.argv[2])
assert source.is_dir() and not source.is_symlink(), 'Expected a static output directory'
assert os.environ['GITHUB_REF'] == 'refs/heads/main', 'Only main may be deployed'
sha = os.environ['GITHUB_SHA']
assert re.fullmatch(r'[0-9a-f]{40}', sha), 'Invalid commit'
run = os.environ['GITHUB_RUN_NUMBER']
attempt = os.environ['GITHUB_RUN_ATTEMPT']
assert re.fullmatch(r'[1-9][0-9]{0,11}', run), 'Invalid run number'
assert re.fullmatch(r'[1-9][0-9]{0,5}', attempt), 'Invalid attempt'
assert (source / 'index.html').is_file(), 'Missing index.html'
marker = source / '__deployment.json'
assert not marker.is_symlink(), 'Invalid deployment marker'
marker.write_text(json.dumps({
    'repository': os.environ['GITHUB_REPOSITORY'],
    'ref': os.environ['GITHUB_REF'], 'commit': sha,
    'run_number': int(run), 'run_attempt': int(attempt),
}, indent=2) + '\n')

allowed = {'.html', '.css', '.js', '.mjs', '.json', '.xml', '.txt', '.svg',
           '.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.ico', '.woff',
           '.woff2', '.ttf', '.otf', '.wasm', '.webmanifest', '.pdf'}
paths = sorted(source.rglob('*'))
assert len(paths) + 1 <= 20000, 'Too many files'
size = 0
for path in paths:
    relative = path.relative_to(source)
    assert all(not p.startswith('.') and '\\' not in p for p in relative.parts), 'Hidden or invalid path'
    mode = path.lstat().st_mode
    assert stat.S_ISREG(mode) or stat.S_ISDIR(mode), 'Links/devices are forbidden'
    if stat.S_ISREG(mode):
        assert path.suffix.lower() in allowed or path.name == 'CNAME', 'Non-static file'
        assert path.name not in {'package.json', 'package-lock.json', 'tsconfig.json'}, 'Source configuration'
        size += path.stat().st_size
assert size <= 200 * 1024 * 1024, 'Expanded output exceeds receiver limit'

def normalize(info):
    info.uid = info.gid = 0
    info.uname = info.gname = ''
    info.mode = 0o755 if info.isdir() else 0o644
    return info

with tarfile.open(archive, 'w:gz', format=tarfile.USTAR_FORMAT) as package:
    package.add(source, arcname='public', recursive=False, filter=normalize)
    for path in paths:
        package.add(path, arcname='public/' + path.relative_to(source).as_posix(),
                    recursive=False, filter=normalize)
assert archive.stat().st_size <= 80 * 1024 * 1024, 'Archive exceeds receiver limit'
digest = hashlib.sha256(archive.read_bytes()).hexdigest()
print(f'{len(paths)} entries, {size} expanded bytes; SHA256 {digest}')
if os.environ.get('GITHUB_OUTPUT'):
    with open(os.environ['GITHUB_OUTPUT'], 'a') as output:
        output.write(f'sha256={digest}\n')
