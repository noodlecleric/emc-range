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
  function buildGraph(towns) {
    const n = towns.length;
    let cap = towns.findIndex(t => t.isCapital);
    if (cap < 0) cap = 0;
    const rad = i => (i === cap || towns[i].isCapital) ? 5000 : 1500;
    const covers = Array.from({ length: n }, () => []);
    for (let i = 0; i < n; i++) {
      const r2 = rad(i) * rad(i), xi = towns[i].x, zi = towns[i].z;
      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        const dx = towns[j].x - xi, dz = towns[j].z - zi;
        if (dx * dx + dz * dz <= r2) covers[i].push(j);
      }
    }
    return { n, cap, rad, covers };
  }
  function reachSet(G, excl) {
    const seen = new Array(G.n).fill(false);
    if (excl === G.cap) return seen;
    seen[G.cap] = true;
    const stack = [G.cap];
    while (stack.length) { const u = stack.pop(); for (const v of G.covers[u]) if (v !== excl && !seen[v]) { seen[v] = true; stack.push(v); } }
    return seen;
  }

  function chainRisk(towns) {
    const G = buildGraph(towns);
    const base = reachSet(G, -1);
    const orphans = [];
    for (let i = 0; i < G.n; i++) if (i !== G.cap && !base[i]) orphans.push(i);
    const lynch = [];
    const vulnerable = new Set();
    for (let t = 0; t < G.n; t++) {
      if (t === G.cap || !base[t]) continue;
      const r = reachSet(G, t);
      const lost = [];
      for (let i = 0; i < G.n; i++) if (i !== t && base[i] && !r[i]) lost.push(i);
      if (lost.length) { lynch.push({ idx: t, lost, count: lost.length }); lost.forEach(i => vulnerable.add(i)); }
    }
    lynch.sort((a, b) => b.count - a.count);
    return { cap: G.cap, orphans, lynch, vulnerable: [...vulnerable] };
  }

  // Suggest where to found ONE redundancy town so lynchpin L stops being a single
  // point of failure. Geometric candidate generation, then CONFIRM by re-running
  // chainRisk with a synthetic town added (the geometry only proposes).
  function redundancy(towns, L) {
    const G = buildGraph(towns);
    if (L === G.cap) return { empty: true };
    const base = reachSet(G, -1);
    const M = reachSet(G, L);                         // reach WITHOUT the lynchpin
    const C = [];
    for (let i = 0; i < G.n; i++) if (i !== L && base[i] && !M[i]) C.push(i);
    if (!C.length) return { empty: true };

    let roots = C.filter(t => {
      const dx = towns[t].x - towns[L].x, dz = towns[t].z - towns[L].z;
      return dx * dx + dz * dz <= 1500 * 1500;        // orphans the lynchpin directly held
    });
    if (!roots.length) roots = C.slice();

    const Mmembers = [];
    for (let i = 0; i < G.n; i++) if (M[i]) Mmembers.push(i);
    const coveredByM = (px, pz) => {
      for (const j of Mmembers) {
        const r = (j === G.cap) ? 5000 : 1500;
        const dx = towns[j].x - px, dz = towns[j].z - pz;
        if (dx * dx + dz * dz <= r * r) return true;
      }
      return false;
    };
    const MTD2 = 100 * 100;                            // keep clear of existing town home blocks
    const tooClose = (px, pz) => {
      for (let i = 0; i < G.n; i++) { const dx = towns[i].x - px, dz = towns[i].z - pz; if (dx * dx + dz * dz < MTD2) return true; }
      return false;
    };

    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const r of roots) { minX = Math.min(minX, towns[r].x - 1500); maxX = Math.max(maxX, towns[r].x + 1500); minZ = Math.min(minZ, towns[r].z - 1500); maxZ = Math.max(maxZ, towns[r].z + 1500); }
    const cell = 160;
    const cells = [], scored = [];
    for (let x = minX; x <= maxX; x += cell) {
      for (let z = minZ; z <= maxZ; z += cell) {
        let cov = 0;
        for (const r of roots) { const dx = towns[r].x - x, dz = towns[r].z - z; if (dx * dx + dz * dz <= 1500 * 1500) cov++; }
        if (!cov || !coveredByM(x, z) || tooClose(x, z)) continue;
        let depth = -Infinity;
        for (const j of Mmembers) { const r = (j === G.cap) ? 5000 : 1500; const dx = towns[j].x - x, dz = towns[j].z - z; const d = r - Math.sqrt(dx * dx + dz * dz); if (d > depth) depth = d; }
        cells.push([x, z]);
        scored.push({ x, z, cov, depth });
      }
    }
    if (!scored.length) return { empty: true, needsChain: true, lostCount: C.length };

    scored.sort((a, b) => b.cov - a.cov || b.depth - a.depth);
    let best = null;
    for (let i = 0; i < Math.min(scored.length, 15); i++) {
      const s = scored[i];
      const after = chainRisk(towns.concat([{ x: s.x, z: s.z, isCapital: false, name: '(proposed)' }]));
      const still = after.lynch.find(l => l.idx === L);
      if (!still || still.count < C.length) { best = s; break; }
    }
    if (!best) best = scored[0];                       // geometric best, not fully confirmed
    return { cells, best, cell, lostCount: C.length };
  }

  window.__emcRange = { K, ACCENT, w2ll, ring, looksSane, transformLooksValid, unionOutline, chainRisk, redundancy };
})();
