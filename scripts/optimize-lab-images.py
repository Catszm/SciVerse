"""Build optional lossless WebP siblings; retain PNGs for browser fallback."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image

root = Path(__file__).resolve().parents[1] / 'public/lab-engines'

def optimize(path):
    target = path.with_suffix('.png.webp')
    if not target.exists() or target.stat().st_mtime < path.stat().st_mtime:
        with Image.open(path) as image:
            image.save(target, 'WEBP', lossless=True, method=4, exact=True)
    original, optimized = path.stat().st_size, target.stat().st_size
    if optimized >= original:
        target.unlink()
        return original, original
    return original, optimized

if __name__ == '__main__':
    paths = [p for p in root.rglob('*.png') if p.stat().st_size >= 50000]
    with ThreadPoolExecutor(max_workers=4) as pool:
        sizes = list(pool.map(optimize, paths))
    print(f'{len(paths)} images: {sum(a for a, _ in sizes):,} → {sum(b for _, b in sizes):,} bytes (lossless)')
