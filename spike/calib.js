// EMC Range — Phase 0 spike, step 3: calibration.
// Run AFTER centering the map (via its search box) on a town whose home-block
// x/z you know. Report the printed latlng + the town's x z. Do this for 2 towns.
// Requires globalThis.__emcRangeMap (from recon2.js); do not reload the tab.
console.log('[emc-range] center =', JSON.stringify(globalThis.__emcRangeMap.getCenter()));
