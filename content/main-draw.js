// EMC Range — MAIN world. Owns the overlay layer. Receives plain coord data from
// the isolated bridge via window.postMessage and draws the range, either as
// individual rings or as a single union outline.

(() => {
  const NS = 'emc-range';
  const GRAY = '#d0d7de';
  let layer = null;     // L.layerGroup of the overlay
  let label = null;     // permanent nation-name tooltip
  let pending = null;   // last payload, redrawn on (re)capture

  function geom() { return window.__emcRange; }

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
      'font:600 12px/1 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;' +
      'letter-spacing:.04em;text-shadow:0 1px 4px rgba(0,0,0,.85),0 0 2px rgba(0,0,0,.6);padding:0;white-space:nowrap;}' +
      '.leaflet-tooltip.' + NS + '-label:before,.leaflet-tooltip.' + NS + '-label:after{display:none;border:none;}';
    (document.head || document.documentElement).appendChild(s);
  }

  function mapLive(map) {
    try { return !!(map && map.getContainer && document.body.contains(map.getContainer())); }
    catch (e) { return false; }
  }

  function withMap(cb) {
    if (mapLive(window.__emcRangeMap)) return cb(window.__emcRangeMap);
    let tries = 0;
    const iv = setInterval(() => {
      if (mapLive(window.__emcRangeMap)) { clearInterval(iv); cb(window.__emcRangeMap); }
      else if (++tries > 150) clearInterval(iv); // ~15s
    }, 100);
  }

  function clear(map) {
    if (layer) { try { map.removeLayer(layer); } catch (e) {} layer = null; }
    if (label) { try { map.removeLayer(label); } catch (e) {} label = null; }
  }

  function drawCircles(g, towns, color) {
    const capStyle = { color, weight: 4, opacity: 0.95, dashArray: null, fill: true, fillColor: color, fillOpacity: 0.05, pane: NS, interactive: false };
    const townStyle = { color, weight: 2.5, opacity: 0.85, dashArray: '7 5', fill: false, pane: NS, interactive: false };
    const ordered = towns.slice().sort((a, b) => (a.isCapital === b.isCapital) ? 0 : (a.isCapital ? 1 : -1));
    return ordered.map(t => g.ring(t.x, t.z, t.isCapital ? 5000 : 1500, t.isCapital ? capStyle : townStyle));
  }

  function drawUnion(g, towns, color) {
    const circles = towns.map(t => ({ x: t.x, z: t.z, r: t.isCapital ? 5000 : 1500 }));
    const loops = g.unionOutline(circles);
    if (!loops || !loops.length) return null; // fall back to circles
    const style = { color, weight: 3, opacity: 1, fill: true, fillColor: color, fillOpacity: 0.18, pane: NS, interactive: false };
    return loops.map(loop => L.polygon(loop.map(([x, z]) => g.w2ll(x, z)), style));
  }

  function addLabel(g, payload, cap, color) {
    if (!payload.nation || !cap) return;
    label = L.tooltip({ permanent: true, direction: 'center', className: NS + '-label', interactive: false })
      .setLatLng(g.w2ll(cap.x, cap.z))
      .setContent('<span style="color:' + color + '">' + String(payload.nation).replace(/[<>&]/g, '') + '</span>')
      .addTo(window.__emcRangeMap);
  }

  // Compute + render a redundancy suggestion for one lynchpin into redSub.
  function showRedundancy(g, towns, l, redSub) {
    redSub.clearLayers();
    let res;
    try { res = g.redundancy(towns, l.idx); } catch (e) { console.warn('[emc-range] redundancy failed', e); return; }
    if (!res || res.empty) {
      window.postMessage({ src: NS, kind: 'STATUS', text: (res && res.needsChain) ? 'Gap too wide — one town can’t bridge it; needs a chain' : 'No single-town redundancy spot found' }, location.origin);
      return;
    }
    try {
      const loops = g.unionOutline(res.cells.map(([x, z]) => ({ x, z, r: res.cell })));
      if (loops) for (const loop of loops) redSub.addLayer(L.polygon(loop.map(([x, z]) => g.w2ll(x, z)),
        { color: '#2ecc71', weight: 1, opacity: 0.5, fill: true, fillColor: '#2ecc71', fillOpacity: 0.15, pane: NS, interactive: false }));
    } catch (e) { /* zone shading is optional */ }
    const b = res.best;
    redSub.addLayer(g.ring(b.x, b.z, 1500, { color: '#2ecc71', weight: 1.5, opacity: 0.7, dashArray: '5 5', fill: false, pane: NS, interactive: false }));
    redSub.addLayer(L.circleMarker(g.w2ll(b.x, b.z), { radius: 6, color: '#2ecc71', weight: 2, fill: true, fillColor: '#0b3d23', fillOpacity: 1 })
      .bindTooltip('Build a town in this green zone to save ' + res.lostCount + ' town' + (res.lostCount > 1 ? 's' : '') + ' · verify terrain/claims in-game'));
    window.postMessage({ src: NS, kind: 'STATUS', text: 'Redundancy: build in the green zone to save ' + res.lostCount + ' town' + (res.lostCount > 1 ? 's' : '') + ' (verify terrain/claims)' }, location.origin);
  }

  // Chain-risk view: faint base reach + lynchpin/vulnerable/orphan markers.
  function drawRisk(g, towns) {
    const risk = g.chainRisk(towns);
    const group = L.layerGroup();
    const hoverSub = L.layerGroup();
    const redSub = L.layerGroup();
    group.addLayer(hoverSub);
    group.addLayer(redSub);
    const sev = c => c >= 4 ? '#ff4d4f' : c >= 2 ? '#ff8c00' : '#f5a524';
    const lynchIdx = new Set(risk.lynch.map(l => l.idx));

    // faint base reach for context (under claims); capital ring drawn faint red for reference
    for (let i = 0; i < towns.length; i++) {
      const t = towns[i];
      const isCap = (i === risk.cap || t.isCapital);
      const r = isCap ? 5000 : 1500;
      const style = isCap
        ? { color: '#ff4d4f', weight: 1.5, opacity: 0.5, dashArray: '6 5', fill: true, fillColor: '#ff4d4f', fillOpacity: 0.04, pane: NS, interactive: false }
        : { color: '#9aa4ad', weight: 1, opacity: 0.22, fill: false, pane: NS, interactive: false };
      group.addLayer(g.ring(t.x, t.z, r, style));
    }
    for (const oi of risk.orphans) {
      const t = towns[oi];
      group.addLayer(L.circleMarker(g.w2ll(t.x, t.z), { radius: 4, color: '#8a949c', weight: 2, dashArray: '2 2', fill: true, fillColor: '#14161a', fillOpacity: 1 })
        .bindTooltip('Orphaned (already out of reach): ' + (t.name || 'town')));
    }
    for (const vi of risk.vulnerable) {
      if (lynchIdx.has(vi)) continue;
      const t = towns[vi];
      group.addLayer(L.circleMarker(g.w2ll(t.x, t.z), { radius: 4, color: '#f5a524', weight: 2, fill: true, fillColor: '#1c2026', fillOpacity: 1 })
        .bindTooltip('At risk if its lynchpin leaves: ' + (t.name || 'town')));
    }
    for (const l of risk.lynch) {
      const t = towns[l.idx];
      const col = sev(l.count);
      const a = g.w2ll(t.x, t.z);
      const m = L.circleMarker(a, { radius: 5 + Math.min(l.count, 8), color: col, weight: 2, fill: true, fillColor: col, fillOpacity: 0.85 })
        .bindTooltip('Lynchpin: ' + (t.name || 'town') + ' — holds ' + l.count + ' town' + (l.count > 1 ? 's' : '') + ' · click for redundancy zone');
      m.on('mouseover', () => {
        hoverSub.clearLayers();
        for (const li of l.lost) {
          const b = g.w2ll(towns[li].x, towns[li].z);
          hoverSub.addLayer(L.polyline([a, b], { color: col, weight: 2, opacity: 0.9, dashArray: '4 3', interactive: false }));
          hoverSub.addLayer(L.circleMarker(b, { radius: 4, color: col, weight: 2, fill: true, fillColor: col, fillOpacity: 0.9, interactive: false }));
        }
      });
      m.on('mouseout', () => hoverSub.clearLayers());
      m.on('click', () => showRedundancy(g, towns, l, redSub));
      group.addLayer(m);
    }
    const c = towns[risk.cap];
    group.addLayer(L.circleMarker(g.w2ll(c.x, c.z), { radius: 6, color: '#19d3da', weight: 2, fill: true, fillColor: '#19d3da', fillOpacity: 0.9 })
      .bindTooltip('Capital: ' + (c.name || '')));

    const top = risk.lynch[0];
    const txt = risk.lynch.length
      ? (risk.lynch.length + ' lynchpin' + (risk.lynch.length > 1 ? 's' : '') + ', top holds ' + top.count + (risk.orphans.length ? ' · ' + risk.orphans.length + ' orphaned' : ''))
      : ('No lynchpins, chain is resilient' + (risk.orphans.length ? ' · ' + risk.orphans.length + ' orphaned' : ''));
    window.postMessage({ src: NS, kind: 'STATUS', text: txt }, location.origin);
    return group;
  }

  function render(map, payload) {
    clear(map);
    if (!payload || !payload.towns || !payload.towns.length) return;
    const g = geom();
    if (!g) return;
    if (!g.transformLooksValid(map)) {
      console.warn('[emc-range] map coordinate system changed; refusing to draw (transform self-check failed)');
      return;
    }
    ensurePane(map);
    ensureStyle();

    const towns = payload.towns.filter(t => g.looksSane(t.x, t.z));
    if (!towns.length) { console.warn('[emc-range] no drawable towns'); return; }
    const color = payload.color || GRAY;
    const cap = towns.find(t => t.isCapital) || towns[0];

    if (payload.mode === 'risk') {
      try {
        layer = drawRisk(g, towns).addTo(map);
        addLabel(g, payload, cap, color);
        return;
      } catch (e) { console.warn('[emc-range] risk view failed, falling back to circles', e); }
    }

    let shapes = null;
    if (payload.mode === 'union') {
      try { shapes = drawUnion(g, towns, color); }
      catch (e) { console.warn('[emc-range] union failed, falling back to circles', e); }
    }
    if (!shapes) shapes = drawCircles(g, towns, color);
    layer = L.layerGroup(shapes).addTo(map);
    addLabel(g, payload, cap, color);
    console.log('[emc-range] drew', shapes.length, payload.mode === 'union' ? 'union loop(s)' : 'ring(s)', 'for', payload.nation);
  }

  window.addEventListener('message', (e) => {
    if (e.source !== window) return;
    const m = e.data;
    if (!m || m.src !== NS) return;
    if (m.kind === 'RENDER') { pending = m.payload; withMap(map => render(map, pending)); }
    else if (m.kind === 'CLEAR') { pending = null; withMap(map => clear(map)); }
  });

  // Redraw the last payload if the map is (re)captured after a soft SPA re-init.
  window.addEventListener('emc-range:map-ready', () => {
    if (pending && mapLive(window.__emcRangeMap)) render(window.__emcRangeMap, pending);
  });
})();
