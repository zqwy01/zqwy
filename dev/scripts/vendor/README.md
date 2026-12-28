# Vendor libraries

Pinned local copies of third-party browser libraries used by the music player
engines (`dev/modules/music/scripts/player/`) and wiki graph engines
(`dev/modules/wiki/scripts/graph/`). They are loaded lazily only when the
corresponding engine is selected; the site never depends on a CDN at runtime.

- Human-readable inventory: [`VENDOR.md`](./VENDOR.md)
- Machine-readable manifest (version/license/source/checksum): [`vendor-manifest.json`](./vendor-manifest.json)

When adding/updating/removing a vendor file, update both docs and the manifest,
then run:

```sh
npm run verify:vendor
```
