// EMC Range — MAIN world. Pure geometry, shared with main-draw via window.__emcRange.
// Transform confirmed in the Phase 0 spike (see spike/FINDINGS.md):
//   lat = -blockZ / K , lng = blockX / K , K = 32, no offset.

(() => {
  const K = 32;
  const ACCENT = '#19d3da';

  // world block coords -> Leaflet [lat, lng]
  function w2ll(x, z) { return [-z / K, x / K]; }

  // a range circle as a polygon of points (CRS-agnostic; avoids L.circle radius units).
  // Style is decided by the caller (main-draw) so capital vs town can differ.
  function ring(cx, cz, rBlocks, opts) {
    const n = 96, pts = [];
    for (let i = 0; i < n; i++) {
      const a = 2 * Math.PI * i / n;
      pts.push(w2ll(cx + rBlocks * Math.cos(a), cz + rBlocks * Math.sin(a)));
    }
    return L.polygon(pts, Object.assign({ interactive: false }, opts || {}));
  }

  // sanity guard: catch an obviously broken transform (e.g. EMC changes the map)
  function looksSane(x, z) {
    const [lat, lng] = w2ll(x, z);
    return Number.isFinite(lat) && Number.isFinite(lng) &&
           Math.abs(lat) < 5000 && Math.abs(lng) < 5000;
  }

  window.__emcRange = { K, ACCENT, w2ll, ring, looksSane };
})();
