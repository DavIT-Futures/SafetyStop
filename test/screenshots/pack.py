"""Screenshots (build/shots/{pl,en}/*.png) -> assets/screens/{pl,en}/*.webp for the website,
plus the UI dumps and JS errors in test/screenshots/out for review."""
import pathlib, shutil, sys
from PIL import Image

src = pathlib.Path('build/shots')
dst = pathlib.Path('assets/screens')
out = pathlib.Path('test/screenshots/out')
shutil.rmtree(out, ignore_errors=True)
out.mkdir(parents=True)
for f in sorted(src.rglob('*.png')):
    rel = f.relative_to(src)
    im = Image.open(f).convert('RGB')
    w = 540
    im = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
    target = (dst / rel).with_suffix('.webp') if len(rel.parts) == 2 else (out / rel).with_suffix('.webp')
    target.parent.mkdir(parents=True, exist_ok=True)
    im.save(target, 'WEBP', quality=82, method=6)
    print(target, target.stat().st_size // 1024, 'KB')
for f in list(src.rglob('*.xml')) + list(src.glob('*.txt')):
    t = out / f.relative_to(src)
    t.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy(f, t)
(out / 'logcat.txt').unlink(missing_ok=True)
