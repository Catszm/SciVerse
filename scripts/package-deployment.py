"""Package the built website and checksum-verified dependencies, excluding private state."""
from pathlib import Path
import tarfile
ROOT=Path(__file__).resolve().parents[1]
out=ROOT/'outputs';out.mkdir(exist_ok=True)
target=out/'SciVerse-Deploy-20261202.tar.gz'
with tarfile.open(target,'w:gz',compresslevel=2) as tar:
    for name in ['dist','server/src','server/data','server/migrations','server/tests','deploy','work/vendor']:
        tar.add(ROOT/name,arcname='vendor' if name=='work/vendor' else name)
    for name in ['server/Cargo.toml','server/Cargo.lock']:tar.add(ROOT/name,arcname=name)
    for subject in ['physics','chemistry']:
        name=f'public/lab-engines/{subject}/catalog.json'
        tar.add(ROOT/name,arcname=name)
print(f'{target}: {target.stat().st_size/1048576:.1f} MiB')
