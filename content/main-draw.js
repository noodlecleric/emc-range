// EMC Range — MAIN world. Owns the overlay layer. Receives plain coord data from
// the isolated bridge via window.postMessage and draws the range.

(() => {
  const NS = 'emc-range';
  const ACCENT = '#19d3da';
  let layer = null;     // L.layerGroup of range polygons
  let label = null;     // permanent nation-name tooltip
  let pending = null;   // last payload, drawn once the map is ready

  // Capital reads as one bold solid ring; towns as faint thin dashed outlines with
  // no fill (per-circle fills stacked into "blob soup" and hid the frontier).
  const CAP_STYLE = {
    color: ACCENT, weight: 3, opacity: 0.9, dashArray: null,
    fill: true, fillColor: ACCENT, fillOpacity: 0.06, pane: NS, interactive: false
  };
  const TOWN_STYLE = {
    color: ACCENT, weight: 1, opacity: 0.45, dashArray: '6 6',
    fill: false, pane: NS, interactive: false
  };

  function geom() { return window.__emcRange; }

  // A dedicated pane below the map's claim polygons (overlayPane = 400).
  function ensurePane(map) {
    if (!map.getPane(NS)) {
      map.createPane(NS);
      map.getPane(NS).style.zIndex = 250; // above tiles (200), below claims (400)
    }
  }

  function ensureStyle() {
    if (document.getElementById(NS + '-style')) return;
    const s = document.createElement('style');
    s.id = NS + '-style';
    s.textContent =
      '.leaflet-tooltip.' + NS + '-label{background:transparent;border:none;box-shadow:none;' +
      'color:' + ACCENT + ';font:600 12px/1 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;' +
      'letter-spacing:.04em;text-shadow:0 1px 4px rgba(0,0,0,.85),0 0 2px rgba(0,0,0,.6);padding:0;white-space:nowrap;}' +
      '.leaflet-tooltip.' + NS + '-label:before,.leaflet-tooltip.' + NS + '-label:after{display:none;border:none;}';
    (document.head || document.documentElement).appendChild(s);
  }

  function withMap(cb) {
    if (window.__emcRangeMap) return cb(window.__emcRangeMap);
    window.addEventListener('emc-range:map-ready', () => cb(window.__emcRangeMap), { once: true });
    let tries = 0;
    const iv = setInterval(() => {
      if (window.__emcRangeMap) { clearInterval(iv); cb(window.__emcRangeMap); }
      else if (++tries > 150) clearInterval(iv); // ~15s
    }, 100);
  }

  function clear(map) {
    if (layer) { map.removeLayer(layer); layer = null; }
    if (label) { map.removeLayer(label); label = null; }
  }

  function render(map, payload) {
    clear(map);
    if (!payload || !payload.towns || !payload.towns.length) return;
    const g = geom();
    if (!g) return;
    ensurePane(map);
    ensureStyle();

    const towns = payload.towns.filter(t => g.looksSane(t.x, t.z));
    if (!towns.length) { console.warn('[emc-range] no drawable towns (transform check failed?)'); return; }

    // Draw towns first, capital last so its bold ring sits on top.
    const ordered = towns.slice().sort((a, b) => (a.isCapital === b.isCapital) ? 0 : (a.isCapital ? 1 : -1));
    const rings = ordered.map(t => g.ring(t.x, t.z, t.isCapital ? 5000 : 1500, t.isCapital ? CAP_STYLE : TOWN_STYLE));
    layer = L.layerGroup(rings).addTo(map);

    const cap = towns.find(t => t.isCapital) || towns[0];
    if (payload.nation && cap) {
      label = L.tooltip({ permanent: true, direction: 'center', className: NS + '-label', interactive: false })
        .setLatLng(g.w2ll(cap.x, cap.z))
        .setContent(payload.nation)
        .addTo(map);
    }
    console.log('[emc-range] drew', rings.length, 'ranges for', payload.nation);
  }

  window.addEventListener('message', (e) => {
    if (e.source !== window) return;
    const m = e.data;
    if (!m || m.src !== NS) return;
    if (m.kind === 'RENDER') { pending = m.payload; withMap(map => render(map, pending)); }
    else if (m.kind === 'CLEAR') { pending = null; withMap(map => clear(map)); }
  });
})();
