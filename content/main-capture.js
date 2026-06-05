// EMC Range — MAIN world, document_start.
// Captures the page's live Leaflet map instance. The map isn't on `window`
// (bundled SPA), so we wrap Leaflet's event dispatcher and grab the map the
// first time it fires any event during init. We arm this the instant `window.L`
// is assigned (before the page constructs its map).

(() => {
  function arm(L) {
    if (!L || !L.Evented || arm.done) return;
    arm.done = true;
    const orig = L.Evented.prototype.fire;
    L.Evented.prototype.fire = function (type, data, propagate) {
      if (!window.__emcRangeMap && this instanceof L.Map) {
        window.__emcRangeMap = this;
        L.Evented.prototype.fire = orig; // restore, no lasting overhead
        window.dispatchEvent(new CustomEvent('emc-range:map-ready'));
        console.log('[emc-range] map captured');
      }
      return orig.call(this, type, data, propagate);
    };
  }

  if (window.L && window.L.Evented) { arm(window.L); return; }

  let _L = window.L;
  try {
    Object.defineProperty(window, 'L', {
      configurable: true,
      get() { return _L; },
      set(v) {
        _L = v;
        if (v && v.Evented) {
          // restore a normal data property, then arm
          try { Object.defineProperty(window, 'L', { value: v, writable: true, configurable: true }); } catch (e) {}
          arm(v);
        }
      }
    });
  } catch (e) {
    console.warn('[emc-range] could not hook window.L', e);
  }
})();
