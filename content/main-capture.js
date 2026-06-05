// EMC Range — MAIN world, document_start.
// Captures the page's live Leaflet map. The map isn't on `window` (bundled SPA),
// so we hook L.Map's init (fires for every map construction, so a soft re-init of
// the SPA re-captures) and null the ref when a map unloads. A fire() wrapper is a
// safety net in case a map already existed before we armed.

(() => {
  function setMap(map) {
    window.__emcRangeMap = map;
    window.dispatchEvent(new CustomEvent('emc-range:map-ready'));
    try {
      map.on('unload remove', () => { if (window.__emcRangeMap === map) window.__emcRangeMap = null; });
    } catch (e) {}
  }

  function arm(L) {
    if (!L || !L.Map || arm.done) return;
    arm.done = true;

    try {
      L.Map.addInitHook(function () { setMap(this); console.log('[emc-range] map captured (initHook)'); });
    } catch (e) { console.warn('[emc-range] addInitHook failed', e); }

    // Safety net: if a map was constructed before our hook, grab it on its next event.
    try {
      const orig = L.Evented.prototype.fire;
      L.Evented.prototype.fire = function (type, data, propagate) {
        if (!window.__emcRangeMap && this instanceof L.Map) {
          L.Evented.prototype.fire = orig; // restore once
          setMap(this);
          console.log('[emc-range] map captured (fire fallback)');
        }
        return orig.call(this, type, data, propagate);
      };
    } catch (e) {}
  }

  if (window.L && window.L.Map) { arm(window.L); return; }

  let _L = window.L;
  try {
    Object.defineProperty(window, 'L', {
      configurable: true,
      get() { return _L; },
      set(v) {
        _L = v;
        if (v && v.Map) {
          try { Object.defineProperty(window, 'L', { value: v, writable: true, configurable: true }); } catch (e) {}
          arm(v);
        }
      }
    });
  } catch (e) {
    console.warn('[emc-range] could not hook window.L', e);
  }
})();
