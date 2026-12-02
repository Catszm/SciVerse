"""Verify Cargo archives against Cargo.lock and prepare a portable offline build."""
from pathlib import Path
import tomllib,hashlib,tarfile,json,urllib.request,concurrent.futures
ROOT=Path(__file__).resolve().parents[1]
cache=ROOT/'work/toolchain/cargo/registry/cache/index.crates.io-1949cf8c6b5b557f'
vendor=ROOT/'work/vendor';vendor.mkdir(exist_ok=True)
packages=[p for p in tomllib.loads((ROOT/'server/Cargo.lock').read_text())['package'] if 'checksum' in p]
def prepare(p):
    name=f"{p['name']}-{p['version']}";archive=cache/(name+'.crate')
    if not archive.exists():
        with urllib.request.urlopen(f"https://static.crates.io/crates/{p['name']}/{name}.crate",timeout=45) as r:archive.write_bytes(r.read())
    if hashlib.sha256(archive.read_bytes()).hexdigest()!=p['checksum']:raise RuntimeError('checksum mismatch '+name)
    dest=vendor/name
    if not dest.exists():
        with tarfile.open(archive) as tar:tar.extractall(vendor,filter='data')
    files={x.relative_to(dest).as_posix():hashlib.sha256(x.read_bytes()).hexdigest() for x in dest.rglob('*') if x.is_file() and x.name!='.cargo-checksum.json'}
    (dest/'.cargo-checksum.json').write_text(json.dumps({'files':files,'package':p['checksum']}))
    return name
if __name__=='__main__':
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        for result in pool.map(prepare,packages):print(result,flush=True)
    print(f'Verified {len(packages)} dependencies')
