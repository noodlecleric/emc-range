// EMC Range — Phase 0 spike, step 1: reconnaissance (read-only)
//
// HOW TO RUN:
//   1. Open https://map.earthmc.net in Chrome.
//   2. Open DevTools (Cmd-Opt-I) -> Console.
//   3. Paste this whole file, press Enter.
//   4. Copy the [emc-range] output back so we can derive the coordinate transform.
//
// This only READS the map. It does not draw anything yet.

(() => {
  const log = (...a) => console.log('[emc-range]', ...a);

  if (typeof L === 'undefined') {
    log('Leaflet (L) is NOT defined on window. The page may load it late or under a bundle.');
    log('candidate globals:', Object.keys(window).filter(k => /map|leaflet|squaremap|pl3x|earth|config|settings/i.test(k)).slice(0, 50));
    return;
  }
  log('Leaflet present. version =', L.version);

  // Find the live map instance.
  let map = (window.map instanceof L.Map) ? window.map : null;
  if (!map) {
    for (const k in window) {
      try { if (window[k] instanceof L.Map) { map = window[k]; log('found L.Map at window.' + k); break; } } catch (_) {}
    }
  }
  if (!map) {
    const el = document.querySelector('.leaflet-container');
    log('No L.Map found on window.', el ? '.leaflet-container exists (may need document_start addInitHook to capture).' : 'No .leaflet-container either.');
    log('candidate globals:', Object.keys(window).filter(k => /map|squaremap|pl3x|earth|config|settings/i.test(k)).slice(0, 50));
    return;
  }

  globalThis.__emcRangeMap = map;
  log('map captured. zoom =', map.getZoom(), 'center =', JSON.stringify(map.getCenter()), 'bounds =', map.getBounds().toBBoxString());

  const crs = map.options.crs;
  log('crs.code =', crs && crs.code);
  log('crs.transformation =', crs && crs.transformation);   // <- the affine coefficients we want
  log('crs.projection =', crs && crs.projection);
  try { log('crs.scale(currentZoom) =', crs.scale(map.getZoom())); } catch (_) {}
  try { log('map.options.minZoom/maxZoom =', map.getMinZoom(), map.getMaxZoom()); } catch (_) {}

  // Look for the map's own world<->latlng helpers and any town markers we can calibrate against.
  log('map fns that look coordinate-ish:', Object.keys(map).filter(k => /project|unproject|latLng|coord|world|block/i.test(k)).slice(0, 30));

  let layerCount = 0, sampleMarker = null;
  map.eachLayer(l => {
    layerCount++;
    if (!sampleMarker && l.getLatLng) sampleMarker = l;
  });
  log('layer count =', layerCount);
  if (sampleMarker) log('sample marker latlng =', JSON.stringify(sampleMarker.getLatLng()));

  log('done. Paste the above lines back.');
})();
