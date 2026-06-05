// EMC Range — Phase 0 spike, step 2: capture the map instance + dump the transform
//
// The map instance isn't on `window` (bundled SPA), so we capture it by wrapping
// Leaflet's event dispatcher. After pasting, DRAG OR ZOOM THE MAP ONCE to trigger
// capture. Still read-only, no drawing.
//
// HOW TO RUN:
//   1. https://map.earthmc.net  ->  DevTools Console  ->  paste this  ->  Enter.
//   2. Drag the map a little (or scroll-zoom once).
//   3. Copy all [emc-range] lines back.

(() => {
  const log = (...a) => console.log('[emc-range]', ...a);
  if (typeof L === 'undefined') return log('Leaflet missing');
  if (globalThis.__emcRangeMap) { dump(globalThis.__emcRangeMap); return; }

  log('Patched event dispatcher. NOW: drag or zoom the map once to capture it.');
  const orig = L.Evented.prototype.fire;
  L.Evented.prototype.fire = function (type, data, propagate) {
    if (!globalThis.__emcRangeMap && this instanceof L.Map) {
      globalThis.__emcRangeMap = this;
      L.Evented.prototype.fire = orig; // restore, no lasting overhead
      log('captured map via event:', type);
      dump(this);
    }
    return orig.call(this, type, data, propagate);
  };

  function dump(map) {
    globalThis.__emcRangeMap = map;
    const crs = map.options.crs;
    const z = map.getZoom();
    log('zoom =', z, 'min/max =', map.getMinZoom(), map.getMaxZoom());
    log('center =', JSON.stringify(map.getCenter()), 'bounds =', map.getBounds().toBBoxString());
    log('crs.code =', crs && crs.code);
    log('crs.transformation (raw) =', crs && crs.transformation);
    try { log('crs.transformation (json) =', JSON.stringify(crs.transformation)); } catch (_) {}
    log('crs.projection (raw) =', crs && crs.projection);
    try {
      const zooms = [...Array(map.getMaxZoom() + 1).keys()];
      log('crs.scale(z) for z=0..max =', JSON.stringify(zooms.map(zz => crs.scale(zz))));
    } catch (_) {}
    try {
      log('project([0,0]) =', JSON.stringify(map.project([0, 0], z)));
      log('unproject([0,0]) =', JSON.stringify(map.unproject([0, 0], z)));
    } catch (_) {}

    // Town name labels are markers; their latlng = that town's anchor coord.
    // Claims are polygons. Grab a few of each so we can calibrate world<->latlng.
    const markers = [], polys = [];
    map.eachLayer(l => {
      try {
        if (l.getLatLng && markers.length < 10) {
          let label = (l.options && (l.options.title || l.options.alt)) || '';
          if (!label && l.getTooltip && l.getTooltip()) label = l.getTooltip().getContent();
          if (!label && l._icon) label = (l._icon.textContent || l._icon.alt || '').trim();
          markers.push({ ll: l.getLatLng(), label: String(label || '').replace(/\s+/g, ' ').slice(0, 40) });
        } else if (l.getBounds && polys.length < 5) {
          polys.push({ bbox: l.getBounds().toBBoxString() });
        }
      } catch (_) {}
    });
    log('sample markers (latlng + label) =', JSON.stringify(markers));
    log('sample polygon bboxes =', JSON.stringify(polys));
    log('DONE. globalThis.__emcRangeMap is set. Paste all [emc-range] lines back.');
  }
})();
