# Vendor libraries

All files here are local, pinned copies used by the player engines in
`dev/modules/music/scripts/player/` and by the graph engines in
`dev/modules/wiki/scripts/graph/`. They are loaded lazily only when the
corresponding engine is selected; the site never depends on a CDN at runtime.

| File | Library | Version | License |
| --- | --- | --- | --- |
| `wavesurfer.min.js` | WaveSurfer.js | 7.x (existing local copy) | BSD-2-Clause |
| `peaks.min.js` | Peaks.js | 3.1.0 | BSD-3-Clause |
| `howler.min.js` | Howler.js | 2.2.4 | MIT |
| `waviz.min.js` | Waviz | 1.0.0 | MIT |
| `jquery.min.js` | jQuery (JointJS dependency) | 2.2.4 | MIT |
| `d3-dispatch.min.js` | D3 dispatch (d3-force dependency) | 3.0.1 | ISC |
| `d3-quadtree.min.js` | D3 quadtree (d3-force dependency) | 3.0.1 | ISC |
| `d3-timer.min.js` | D3 timer (d3-force dependency) | 3.0.1 | ISC |
| `d3-force.min.js` | D3 force layout for the graph engine | 3.0.0 | ISC |
| `cytoscape.min.js` | Cytoscape.js graph engine | 3.30.4 | MIT |
| `sigma.min.js` | Sigma.js 1.x renderer | 1.0.3 | MIT |
| `vis-network.min.js` | vis-network standalone UMD | 9.1.9 | Apache-2.0 / MIT |
| `force-graph.min.js` | vasturiano/force-graph | 1.48.0 | MIT |
| `3d-force-graph.min.js` | vasturiano/3d-force-graph (Three.js bundled) | 1.73.0 | MIT |
| `springy.js` | Springy force layout | 2.7.1 | MIT |
| `underscore-min.js` | Underscore (JointJS dependency) | 1.13.6 | MIT |
| `backbone-min.js` | Backbone (JointJS dependency) | 1.6.0 | MIT |
| `joint.min.js` | JointJS | 3.7.4 | MPL-2.0 |

All libraries are loaded lazily only when the corresponding player or graph
engine is selected. jQuery stays pinned to the last 2.x release because JointJS
and its Backbone/Underscore stack were written against that API.
