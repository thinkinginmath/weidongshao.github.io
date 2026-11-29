# Public beta refresh — November 29, 2026

## Product and offer

The homepage leads with finding photos, verified second copies and Frame, with reviewed cleanup/organize and collection printing as supporting stories. Frame Plus has a dedicated page and public quick-start guide. It is explicitly free during beta, no card, no automatic subscription, and a separate opt-in for any future paid offer. The documented beta limits are two displays sharing one published collection, up to 150 photos; TV browsers remain a preview.

Existing Cloudflare Pages project `mymedia-photos` and domains stay in place. `/frame/` redirects to the existing `backup.uubright.com/frame/` origin so the site does not create another pairing store. No backend deployment, billing activation or pairing mutation is part of this release.

## Download candidate

- Version: **0.2.0-beta.1**, build **2525**, Apple Silicon, macOS 14+.
- Source: `thinkinginmath/mymedia` commit `3990fa393e95d413a9e7f161e9a4c64467b542ce` (#388 and #389 merged; #390 is not included).
- Signer: Developer ID Application: uuBright LLC (N6U79FN377).
- App and DMG: Apple notarization accepted, tickets stapled, signature and Gatekeeper checks passed.
- DMG: 196,081,654 bytes, SHA-256 `3c0da6384b389fbd90e52053e8b7adc0a190af8f7d80195d0c018023d93cc922`.
- `release-current.json` and `checksums/build2525.sha256` identify the exact artifact. Historical build-80 metadata is preserved separately.
- Automatic-update feed remains **paused** pending actual signed N-to-N+1 acceptance. This is a manual-download beta, not a claim that the custom updater has completed acceptance.

## Checks

- Signed packaged-app smoke: isolated profile; library load, cloud runtime signed out, native semantic embedding/query, dark appearance, normal quit and original bytes unchanged passed.
- Quarantined DMG passed Gatekeeper, then the read-only mounted app passed the same fresh-profile smoke.
- Native UI: saved a 26-photo public-domain sample collection; opened Prepare for print with real crop pixels/PPI warnings; opened Frame Plus collection preview/access steps without signing in or uploading anything.
- Screenshots are actual build-2525 captures. The NASA original bytes and dates come from the existing credited sample records. The Frame hero is labeled illustrative. No owner's library or account was used.
- Responsive browser inspection: phone and desktop page geometry, no horizontal overflow and no broken images. Local route/asset/anchor checks and the Node 24 Astro build/static-copy checks pass.
- Astro patched from 7.4.5 to 7.4.13 for GHSA-r3h5-4585-7x3w; npm audit passes.
- Read-only deployment checks: Stripe secret-key mode is test; public backup capabilities report paidPlans=false; Frame Plus entitlement requirement is off. These settings were not changed.

Public HTTPS readback of the full DMG matches its published length and SHA-256; the updater ZIP was also read back and hash-checked before the paused feed was published. The live beta feed reports paused=true. Cloudflare site publication follows the green source checks. No physical-phone, separate-drive, TV or new iPad acceptance is claimed by the release smoke.
