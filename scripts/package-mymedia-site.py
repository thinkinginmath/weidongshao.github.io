"""Package the uuBright Home site for Cloudflare Pages."""
import argparse
from pathlib import Path
import shutil,zipfile
root=Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('output', nargs='?', type=Path, default=root/'artifacts/uubright-home-site')
parser.add_argument('--direct-frame', action='store_true',
                    help='Proxy the Frame player on Home without redirecting to the backup host.')
args = parser.parse_args()
out=args.output.resolve()
assert out!=root and out!=root/'docs/mymedia'
if out.exists():shutil.rmtree(out)
shutil.copytree(root/'docs/mymedia',out)
(out/'assets').mkdir(exist_ok=True)
shutil.copy(root/'docs/assets/uubright-mark.svg',out/'assets/uubright-mark.svg')
release=__import__('json').loads((out/'release-current.json').read_text())
redirects = ['/download/mac-arm64 '+release['downloadUrl']+' 302', '/mymedia / 301', '/mymedia/* /:splat 301']
if args.direct_frame:
    shutil.copyfile(root/'scripts/pages/home-frame-worker.mjs', out/'_worker.js')
    shutil.copyfile(root/'scripts/pages/home-frame-routes.json', out/'_routes.json')
else:
    redirects.extend(['/share https://backup.uubright.com/frame/guest 302',
                      '/share/ https://backup.uubright.com/frame/guest 302',
                      '/tv https://backup.uubright.com/frame/watch.html 302',
                      '/tv/ https://backup.uubright.com/frame/watch.html 302'])
    redirects.extend(['/library https://backup.uubright.com/library/ 302',
                      '/library/ https://backup.uubright.com/library/ 302'])
    redirects.extend(['/frame https://backup.uubright.com/frame/ 302',
                      '/frame/* https://backup.uubright.com/frame/:splat 302'])
(out/'_redirects').write_text('\n'.join(redirects)+'\n')
with zipfile.ZipFile(out.with_suffix('.zip'),'w',zipfile.ZIP_DEFLATED) as z:
 for p in sorted(out.rglob('*')):
  if p.is_file():z.write(p,p.relative_to(out))
print(out);print(out.with_suffix('.zip'))
