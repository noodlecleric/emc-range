// EMC Range — Phase 0 spike, step 4: first pixel.
// Draws Aba's capital 5000 range + Bioko's 1500 range using the confirmed transform.
// Needs globalThis.__emcRangeMap (run recon2.js + drag the map first if undefined).
//
// Paste, then ZOOM OUT to see the big capital ring. Re-paste to redraw (clears prior).

(() => {
  const log = (...a) => console.log('[emc-range]', ...a);
  const map = globalThis.__emcRangeMap;
  if (!map) return log('no map captured — run recon2.js and drag the map first');

  const K = 32;
  const w2ll = (x, z) => [-z / K, x / K]; // -> [lat, lng]

  function ring(cx, cz, rBlocks, opts) {
    const n = 96, pts = [];
    for (let i = 0; i < n; i++) {
      const a = 2 * Math.PI * i / n;
      pts.push(w2ll(cx + rBlocks * Math.cos(a), cz + rBlocks * Math.sin(a)));
    }
    return L.polygon(pts, Object.assign({
      color: '#19d3da', weight: 2, dashArray: '8 6',
      fill: true, fillColor: '#19d3da', fillOpacity: 0.08
    }, opts || {}));
  }

  if (globalThis.__emcRangeLayer) map.removeLayer(globalThis.__emcRangeLayer);
  globalThis.__emcRangeLayer = L.layerGroup([
    ring(2568, 6424, 5000),                                                   // Aba capital range
    ring(3144, 6698, 1500),                                                   // Bioko town range
    L.circleMarker(w2ll(2568, 6424), { radius: 4, color: '#19d3da', fillColor: '#19d3da', fillOpacity: 1 }),
    L.circleMarker(w2ll(3144, 6698), { radius: 3, color: '#ffffff', fillColor: '#ffffff', fillOpacity: 1 })
  ]).addTo(map);

  log('drawn: capital 5000 ring + Bioko 1500 ring. Zoom out to see the big one. Dots mark the centers.');
})();
