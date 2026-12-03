# Website build — Astro

Use Node 24 (`.nvmrc`). No Ruby, Jekyll, Bundler or github-pages gem is used.

    npm ci --ignore-scripts
    npm audit
    npm run build
    npm run preview

`docs/` remains the source for static company/product pages, images and
presentations. `scripts/prepare-static.mjs` copies these into an ignored public
staging folder and compiles the existing blog Sass. Templates, YAML config,
Ruby manifests and Markdown source are not published.

`src/` contains native Astro layouts and generated routes for the ten old
Markdown posts, categories, tags, about/quicklinks, archive, 404, RSS and sitemap.
Post URLs use the frontmatter date, not the filename: the Vim and Compass posts
have differing dates in their filenames. The compatibility fixture in
`qa/security/legacy-posts.json` records the pre-migration generated URLs and
heading anchors. `npm run build` checks them and verifies that standalone
marketing/product pages are copied byte for byte. Math is rendered at build
time with KaTeX and local fonts, instead of relying on a MathJax CDN script.
The four old YouTube includes are converted to equivalent iframe markup.
The original Markdown content remains in docs/_posts and docs/page.

## GitHub Pages migration (when this PR is merged)

PR checks build and audit but never deploy. Wait for those checks to pass.
Before merging, set repository Settings → Pages → Build and deployment →
Source to **GitHub Actions**. This keeps the last published deployment in place.
Then merge and let **Build and audit website** publish the new artifact; run
it on master manually if needed. Do not merge while the legacy /docs Jekyll
publisher is active: docs is now static/content input, not a Jekyll project.
This is a one-time publishing-source change; CNAME and custom-domain settings
stay the same. Verify the deployment after merging. Production settings have
not been changed by this PR.

The uuBright Home product site is a separate Cloudflare Pages static deployment.
The source uses `home.uubright.com` for canonical URLs, the sitemap, and product links.

```sh
python3 scripts/package-mymedia-site.py artifacts/uubright-home-preview
```

For the cutover, attach `home.uubright.com` in Cloudflare Pages and wait for
HTTPS. Verify the landing page, download, guides, and `/frame/` routes on the
new host. Keep the backup service as the target of `/frame/*`. The current
Mac download and its checksum stay as published.

A companion PR removes the owner-selected Bible-study/church pages and unused
presentation servers; the retained technical/work/math decks stay static.

References:
- https://docs.astro.build/en/guides/migrate-to-astro/from-jekyll/
- https://docs.astro.build/en/guides/deploy/github/

## Direct Frame player

The default Pages package keeps redirecting to the backup host. To serve Frame,
approval, and the phone remote directly on the Home origin, first stage the
companion backup API change with `MMB_FRAME_HOME_ENABLED=1`, then package:

```sh
python3 scripts/package-mymedia-site.py --direct-frame artifacts/uubright-home-frame
node --test scripts/pages/home-frame-worker.test.mjs
```

Deploy the output directory via Cloudflare Pages direct upload. The included
`_worker.js` forwards only the listed Frame and sign-in operations to the
backup host. QR approval and the web player stay on Home. Google and Apple
continue to use the registered provider callback on the backup host.
Other Pages hostnames still redirect Frame requests to the backup host.

Before switching the public deployment, verify Home QR and same-device sign-in,
playlist and media delivery, offline playback, the phone remote, and the
per-client rate limiter through the deployed proxy. Home needs its own browser
pairing and cache. Keep the backup-origin player available for existing
shortcuts. To roll back the Home route, deploy the standard package without
`--direct-frame`.

Set the Pages secret `FRAME_PROXY_KEY` to the same value as the backup API's
`MMB_FRAME_PROXY_KEY`. The Worker signs the client address on POST requests so
the backup API can keep applying its per-client pairing and sign-in limits.

### Temporary share links

The direct Frame package also serves the temporary share page, code entry,
playlist, and photo requests on Home. Its Worker forwards a share session
cookie only on protected playback routes. The Backup API checks that session
and serves the JPEG.

Deploy the direct Frame package with `FRAME_PROXY_KEY` configured before
enabling `MMB_FRAME_SHARE_HOME_ENABLED=1` in the Backup API. Test a new Home
link with an access code and refresh the unlocked page to confirm the cookie
is saved on Home. Previously issued Backup links keep their original address
and follow the Backup API's existing-session rules.
