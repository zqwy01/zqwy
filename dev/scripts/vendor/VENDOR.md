# Vendor libraries

Machine-readable source of truth: [`vendor-manifest.json`](./vendor-manifest.json).

This directory contains pinned local copies of third-party browser libraries used by
music player engines (`dev/modules/music/scripts/player/`) and wiki graph engines
(`dev/modules/wiki/scripts/graph/`). Files are loaded lazily by the selected engine;
the site does not depend on a CDN at runtime.

## Inventory

| File | Package | Version | License | Source | Used by |
| --- | --- | --- | --- | --- | --- |
| `3d-force-graph.min.js` | 3d-force-graph | 1.73.0 | MIT | https://github.com/vasturiano/3d-force-graph | Wiki graph engine `force3d` |
| `backbone-min.js` | backbone | 1.6.0 | MIT | https://backbonejs.org/ | JointJS dependency (wiki graph) |
| `cytoscape.min.js` | cytoscape | 3.30.4 | MIT | https://js.cytoscape.org/ | Wiki graph engine `cytoscape` |
| `d3-dispatch.min.js` | d3-dispatch | 3.0.1 | ISC | https://github.com/d3/d3-dispatch | d3-force dependency (wiki graph) |
| `d3-force.min.js` | d3-force | 3.0.0 | ISC | https://github.com/d3/d3-force | Wiki graph engine `d3` |
| `d3-quadtree.min.js` | d3-quadtree | 3.0.1 | ISC | https://github.com/d3/d3-quadtree | d3-force dependency (wiki graph) |
| `d3-timer.min.js` | d3-timer | 3.0.1 | ISC | https://github.com/d3/d3-timer | d3-force dependency (wiki graph) |
| `force-graph.min.js` | force-graph | 1.48.0 | MIT | https://github.com/vasturiano/force-graph | Wiki graph engine `force-graph` |
| `howler.min.js` | howler.js | 2.2.4 | MIT | https://howlerjs.com/ | Music player engine `howler` |
| `joint.min.js` | jointjs | 3.7.4 | MPL-2.0 | https://www.jointjs.com/ | Wiki graph engine `joint` |
| `jquery.min.js` | jquery | 2.2.4 | MIT | https://jquery.com/ | JointJS dependency; pinned to 2.x for JointJS/Backbone stack |
| `peaks.min.js` | peaks.js | 3.1.0 | BSD-3-Clause | https://github.com/bbc/peaks.js | Music player engine `peaks` (version recorded in manifest; minified bundle header omits it) |
| `sigma.min.js` | sigma.js | 1.0.3 | MIT | https://github.com/jacomyal/sigma.js | Wiki graph engine `sigma` (legacy 1.x renderer) |
| `springy.js` | springy | 2.7.1 | MIT | https://github.com/dhotson/springy | Wiki graph engine `springy` |
| `underscore-min.js` | underscore | 1.13.6 | MIT | https://underscorejs.org/ | JointJS dependency (wiki graph) |
| `vis-network.min.js` | vis-network | 9.1.9 | MIT OR Apache-2.0 | https://github.com/visjs/vis-network | Wiki graph engine `vis` |
| `wavesurfer.min.js` | wavesurfer.js | 7.x | BSD-3-Clause | https://wavesurfer.xyz/ | Music player engine `wavesurfer` (existing local pinned copy; exact patch not embedded in bundle header) |
| `waviz.min.js` | waviz | 1.0.0 | MIT | https://github.com/Waviz-Team/Waviz | Music player engine `waviz` (version recorded in manifest; bundle header omits it) |

## Policy

- Add/update a library by replacing the file, updating `vendor-manifest.json` (version, license, source, bytes, sha256), and keeping this table in sync.
- Do not add CDN runtime dependencies for these engines.
- Remove files that are no longer referenced by code/service worker manifests.
- Verify locally/CI with `npm run verify:vendor`.

## Verification

`node scripts/verify_vendor.mjs` checks:

- every manifest entry has package/version/license/source/checksum/size/usage;
- manifest checksums and sizes match actual files;
- no unmanifested `.js/.mjs/.css/.map/.wasm` assets exist in `dev/scripts/vendor/`;
- README lists every vendored file;
- when `dist/scripts/vendor/` exists, it is not stale relative to the manifest.
