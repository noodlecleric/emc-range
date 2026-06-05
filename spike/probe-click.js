// EMC Range — Phase 0 spike, step 3b: precise calibration via clicks/popups.
// Needs globalThis.__emcRangeMap (run recon2.js + drag the map first if undefined).
//
// HOW TO RUN:
//   1. Paste this. You'll see "listeners attached".
//   2. ZOOM IN on a town first (more zoom = more precise), then CLICK on it.
//      If a popup/tooltip opens, even better (that's the exact marker location).
//   3. Report the CLICK / POPUP / TOOLTIP lines for each town, plus its block x z.

(() => {
  const log = (...a) => console.log('[emc-range]', ...a);
  const map = globalThis.__emcRangeMap;
  if (!map) return log('no map captured — run recon2.js and drag the map first, then re-run this');

  const clean = (c) => String(c == null ? '' : (c.outerHTML || c)).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);

  map.on('click', (e) => log('CLICK latlng =', JSON.stringify(e.latlng), '| current zoom =', map.getZoom()));

  map.on('popupopen', (e) => {
    const s = e.popup && e.popup._source;
    log('POPUP latlng =', (s && s.getLatLng) ? JSON.stringify(s.getLatLng()) : '(no marker)',
        '| text =', clean(e.popup.getContent && e.popup.getContent()));
  });

  map.on('tooltipopen', (e) => {
    const s = e.tooltip && e.tooltip._source;
    log('TOOLTIP latlng =', (s && s.getLatLng) ? JSON.stringify(s.getLatLng()) : '(no marker)',
        '| text =', clean(e.tooltip.getContent && e.tooltip.getContent()));
  });

  log('listeners attached. Zoom in, then click on a town. Report the CLICK/POPUP/TOOLTIP lines + the town\'s block x z.');
})();
