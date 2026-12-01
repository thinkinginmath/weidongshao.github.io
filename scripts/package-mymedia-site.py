"""Package the uuBright Home site for Cloudflare Pages."""
import argparse
from pathlib import Path
import shutil,zipfile
root=Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('output', nargs='?', type=Path, default=root/'artifacts/photos-site-current-beta')
parser.add_argument('--host', choices=('photos.uubright.com', 'home.uubright.com'), default='photos.uubright.com')
args = parser.parse_args()
out=args.output.resolve()
assert out!=root and out!=root/'docs/mymedia'
if out.exists():shutil.rmtree(out)
shutil.copytree(root/'docs/mymedia',out)
if args.host == 'home.uubright.com':
    for path in out.rglob('*'):
        if path.suffix in {'.html', '.xml', '.txt'} and path.is_file():
            original = path.read_text(encoding='utf-8')
            updated = original.replace('https://photos.uubright.com', 'https://home.uubright.com')
            if updated != original:
                path.write_text(updated, encoding='utf-8')
(out/'assets').mkdir(exist_ok=True)
shutil.copy(root/'docs/assets/uubright-mark.svg',out/'assets/uubright-mark.svg')
release=__import__('json').loads((out/'release-current.json').read_text())
(out/'_redirects').write_text('/download/mac-arm64 '+release['downloadUrl']+' 302\n/frame https://backup.uubright.com/frame/ 302\n/frame/* https://backup.uubright.com/frame/:splat 302\n/mymedia / 301\n/mymedia/* /:splat 301\n')
# Static bundle: no script injection, worker, subscriber database or analytics.
with zipfile.ZipFile(out.with_suffix('.zip'),'w',zipfile.ZIP_DEFLATED) as z:
 for p in sorted(out.rglob('*')):
  if p.is_file():z.write(p,p.relative_to(out))
print(out);print(out.with_suffix('.zip'))
