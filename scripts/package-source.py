"""Create the complete runnable source package without private databases or secrets."""
from pathlib import Path
import hashlib
import zipfile

root = Path(__file__).resolve().parents[1]
target = root / 'outputs' / 'SciVerse-Submission-Source-20261202.zip'
target.parent.mkdir(exist_ok=True)
folders = ['src', 'public', 'server/src', 'server/data', 'server/migrations', 'server/tests', 'scripts', 'tests', 'deploy']
files = [p for name in folders for p in (root / name).rglob('*') if p.is_file()]
files += [p for p in root.iterdir() if p.is_file() and
          (p.suffix in {'.md', '.json', '.html', '.ts'} or p.name in {'.gitignore', '.env.example'})]
files += [root / 'server' / name for name in ['Cargo.toml', 'Cargo.lock']]
denied = {'.db', '.sqlite', '.sqlite3', '.apk', '.exe', '.tsbuildinfo', '.pyc'}
files = sorted(set(p for p in files if p.suffix not in denied and '__pycache__' not in p.parts))
with zipfile.ZipFile(target, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
    for path in files:
        archive.write(path, 'SciVerse/' + path.relative_to(root).as_posix())
with zipfile.ZipFile(target) as archive:
    bad = archive.testzip()
    if bad: raise RuntimeError(f'ZIP verification failed: {bad}')
digest = hashlib.file_digest(target.open('rb'), 'sha256').hexdigest()
print(f'{target}\n{len(files)} files, {target.stat().st_size / 1048576:.1f} MiB\nSHA256 {digest}')
