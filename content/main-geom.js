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

  // per-point finiteness guard
  function looksSane(x, z) {
    const [lat, lng] = w2ll(x, z);
    return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) < 5000 && Math.abs(lng) < 5000;
  }

  // Real self-check: our transform assumes the map's CRS is Simple-style with
  // transformation (1,0,-1,0) and scale 2^z. If EMC changes the map's coordinate
  // system, these stop matching and we should refuse to draw rather than draw wrong.
  function transformLooksValid(map) {
    try {
      const crs = map.options.crs, t = crs && crs.transformation;
      if (!t) return false;
      const okT = t._a === 1 && t._b === 0 && t._c === -1 && t._d === 0;
      const okScale = crs.scale(0) === 1 && crs.scale(1) === 2 && crs.scale(2) === 4;
      return !!(okT && okScale);
    } catch (e) { return false; }
  }

  // Union outline of all range circles, via marching squares over a scalar field.
  // Returns an array of loops, each an array of [x, z] block-space points.
  // No clipping library; produces the outer curves only (internal arcs dropped).
  function unionOutline(circles) {
    if (!circles.length) return [];
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, smallR = Infinity;
    for (const c of circles) {
      minX = Math.min(minX, c.x - c.r); maxX = Math.max(maxX, c.x + c.r);
      minZ = Math.min(minZ, c.z - c.r); maxZ = Math.max(maxZ, c.z + c.r);
      smallR = Math.min(smallR, c.r);
    }
    const span = Math.max(maxX - minX, maxZ - minZ);
    // resolution: fine enough to round the smallest circle, capped for performance
    let cell = Math.max(16, Math.round(span / 320));
    cell = Math.min(cell, Math.max(8, Math.round(smallR / 6)));
    minX -= cell; maxX += cell; minZ -= cell; maxZ += cell;
    const nx = Math.max(2, Math.ceil((maxX - minX) / cell) + 1);
    const nz = Math.max(2, Math.ceil((maxZ - minZ) / cell) + 1);
    if (nx * nz > 600000) return null; // too big; caller falls back to circles

    const X = i => minX + i * cell, Z = j => minZ + j * cell;
    const F = new Float64Array(nx * nz);
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const x = X(i), z = Z(j);
        let best = -Infinity;
        for (const c of circles) {
          const dx = x - c.x, dz = z - c.z;
          const d = c.r - Math.sqrt(dx * dx + dz * dz);
          if (d > best) best = d;
        }
        F[j * nx + i] = best; // > 0 inside the union
      }
    }
    const f = (i, j) => F[j * nx + i];
    const interp = (x1, y1, v1, x2, y2, v2) => { const t = v1 / (v1 - v2); return [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t]; };

    const segs = [];
    for (let j = 0; j < nz - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const tl = f(i, j), tr = f(i + 1, j), br = f(i + 1, j + 1), bl = f(i, j + 1);
        let idx = 0;
        if (tl > 0) idx |= 8; if (tr > 0) idx |= 4; if (br > 0) idx |= 2; if (bl > 0) idx |= 1;
        if (idx === 0 || idx === 15) continue;
        const x0 = X(i), x1 = X(i + 1), z0 = Z(j), z1 = Z(j + 1);
        const top = () => interp(x0, z0, tl, x1, z0, tr);
        const right = () => interp(x1, z0, tr, x1, z1, br);
        const bottom = () => interp(x0, z1, bl, x1, z1, br);
        const left = () => interp(x0, z0, tl, x0, z1, bl);
        const add = (a, b) => segs.push([a, b]);
        switch (idx) {
          case 1: add(left(), bottom()); break;
          case 2: add(bottom(), right()); break;
          case 3: add(left(), right()); break;
          case 4: add(top(), right()); break;
          case 5: add(left(), top()); add(right(), bottom()); break;  // saddle
          case 6: add(top(), bottom()); break;
          case 7: add(left(), top()); break;
          case 8: add(top(), left()); break;
          case 9: add(top(), bottom()); break;
          case 10: add(top(), right()); add(left(), bottom()); break; // saddle
          case 11: add(top(), right()); break;
          case 12: add(left(), right()); break;
          case 13: add(right(), bottom()); break;
          case 14: add(bottom(), left()); break;
        }
      }
    }

    // stitch segments into loops (adjacent cells share identical edge-interp points)
    const key = p => p[0].toFixed(1) + ',' + p[1].toFixed(1);
    const adj = new Map();
    for (const [a, b] of segs) {
      const ka = key(a), kb = key(b);
      if (!adj.has(ka)) adj.set(ka, { p: a, links: [] });
      if (!adj.has(kb)) adj.set(kb, { p: b, links: [] });
      adj.get(ka).links.push(kb);
      adj.get(kb).links.push(ka);
    }
    const visited = new Set(), loops = [];
    for (const start of adj.keys()) {
      if (visited.has(start)) continue;
      let cur = start, prev = null;
      const loop = [];
      while (cur && !visited.has(cur)) {
        visited.add(cur);
        const node = adj.get(cur);
        loop.push(node.p);
        const nexts = node.links.filter(k => k !== prev);
        let nxt = nexts.find(k => !visited.has(k));
        if (nxt === undefined) nxt = nexts[0];
        prev = cur; cur = nxt;
      }
      if (loop.length >= 3) loops.push(loop);
    }
    return loops;
  }

  // Chain-risk analysis. Range is enforced for continued membership: a town stays
  // only if its home block is covered by the chain from the capital (capital covers
  // within 5000, each member covers within 1500). Removing a town and recomputing
  // reachability reveals which towns would cascade-fall with it.
  // Returns { cap, orphans:[i], lynch:[{idx,lost:[i],count}], vulnerable:[i] }.
  function chainRisk(towns) {
    const n = towns.length;
    let cap = towns.findIndex(t => t.isCapital);
    if (cap < 0) cap = 0;
    const rad = i => (i === cap || towns[i].isCapital) ? 5000 : 1500;

    // covers[i] = towns whose home block lies within i's reach radius
    const covers = Array.from({ length: n }, () => []);
    for (let i = 0; i < n; i++) {
      const r2 = rad(i) * rad(i), xi = towns[i].x, zi = towns[i].z;
      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        const dx = towns[j].x - xi, dz = towns[j].z - zi;
        if (dx * dx + dz * dz <= r2) covers[i].push(j);
      }
    }
    const reach = (excl) => {
      const seen = new Array(n).fill(false);
      if (excl === cap) return seen;
      seen[cap] = true;
      const stack = [cap];
      while (stack.length) {
        const u = stack.pop();
        for (const v of covers[u]) if (v !== excl && !seen[v]) { seen[v] = true; stack.push(v); }
      }
      return seen;
    };

    const base = reach(-1);
    const orphans = [];
    for (let i = 0; i < n; i++) if (i !== cap && !base[i]) orphans.push(i);

    const lynch = [];
    const vulnerable = new Set();
    for (let t = 0; t < n; t++) {
      if (t === cap || !base[t]) continue;
      const r = reach(t);
      const lost = [];
      for (let i = 0; i < n; i++) if (i !== t && base[i] && !r[i]) lost.push(i);
      if (lost.length) { lynch.push({ idx: t, lost, count: lost.length }); lost.forEach(i => vulnerable.add(i)); }
    }
    lynch.sort((a, b) => b.count - a.count);
    return { cap, orphans, lynch, vulnerable: [...vulnerable] };
  }

  window.__emcRange = { K, ACCENT, w2ll, ring, looksSane, transformLooksValid, unionOutline, chainRisk };
})();
