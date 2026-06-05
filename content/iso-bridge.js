// EMC Range — ISOLATED world. Has chrome.* and does the EarthMC API fetch, then
// hands plain coordinate data to the MAIN-world drawer via window.postMessage.
// Serves both the toolbar popup (chrome.runtime) and the on-map panel (window CMD).

(() => {
  const NS = 'emc-range';
  const API = 'https://api.earthmc.net/v4';
  const GRAY = '#d0d7de';                 // fixed default overlay colour
  const TTL = 60 * 60 * 1000;             // 1h for resolved nation coords
  const NATIONS_TTL = 24 * 60 * 60 * 1000; // 24h for the full nations list

  // POST with text/plain to skip the CORS preflight (EMC's OPTIONS returns 404).
  // 20s timeout + an optional external signal (so a new lookup cancels the old one).
  async function apiPost(path, query, extSignal) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 20000);
    const onAbort = () => ctrl.abort();
    if (extSignal) { if (extSignal.aborted) ctrl.abort(); else extSignal.addEventListener('abort', onAbort); }
    try {
      const res = await fetch(API + path, {
        method: 'POST', headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({ query }), signal: ctrl.signal
      });
      if (!res.ok) throw new Error('EMC API ' + path + ' ' + res.status);
      return res.json();
    } finally {
      clearTimeout(t);
      if (extSignal) extSignal.removeEventListener('abort', onAbort);
    }
  }

  function normColor(c) {
    if (!c) return null;
    c = String(c).trim();
    if (/^#?[0-9a-fA-F]{6}$/.test(c)) return c[0] === '#' ? c : '#' + c;
    return null;
  }

  // Treat localStorage (page origin) as untrusted: validate shape on read.
  function validData(d) {
    return d && Array.isArray(d.towns) && d.towns.length &&
      d.towns.every(t => t && typeof t.x === 'number' && typeof t.z === 'number');
  }
  function cacheGet(nation) {
    try {
      const r = JSON.parse(localStorage.getItem(NS + ':coords:' + nation.toLowerCase()));
      if (r && (Date.now() - r.ts) < TTL && validData(r.data)) return r.data;
    } catch (e) {}
    return null;
  }
  function cacheSet(nation, data) {
    try { localStorage.setItem(NS + ':coords:' + nation.toLowerCase(), JSON.stringify({ ts: Date.now(), data })); } catch (e) {}
  }

  async function resolveNation(nation, signal) {
    const cached = cacheGet(nation);
    if (cached) return cached;

    const na = await apiPost('/nations', [nation], signal);
    if (!Array.isArray(na) || !na.length) throw new Error('Nation not found: ' + nation);
    const n = na[0];
    const capName = n.capital && n.capital.name;
    const ids = (n.towns || []).map(t => t.name).filter(Boolean);

    const chunks = [];
    for (let i = 0; i < ids.length; i += 100) chunks.push(ids.slice(i, i + 100));
    const results = await Promise.all(chunks.map(c =>
      apiPost('/towns', c, signal).catch(e => { if (e && e.name === 'AbortError') throw e; console.warn('[emc-range] town chunk failed', e); return []; })
    ));

    const towns = [];
    for (const res of results) {
      for (const t of (res || [])) {
        const sp = t.coordinates && t.coordinates.spawn;
        if (!sp || typeof sp.x !== 'number' || typeof sp.z !== 'number') continue;
        const isCapital = (t.status && t.status.isCapital) || (capName && t.name === capName);
        towns.push({ x: sp.x, z: sp.z, isCapital: !!isCapital, name: t.name });
      }
    }
    const data = { nation: n.name || nation, nationColor: normColor(n.dynmapColour), towns };
    cacheSet(nation, data);
    return data;
  }

  // Full nations list (names) for the dropdowns, cached 24h.
  async function nationsList() {
    try {
      const r = JSON.parse(localStorage.getItem(NS + ':nationsList'));
      if (r && (Date.now() - r.ts) < NATIONS_TTL && Array.isArray(r.names)) return r.names;
    } catch (e) {}
    const res = await fetch(API + '/nations');
    if (!res.ok) throw new Error('nations list ' + res.status);
    const arr = await res.json();
    const names = (arr || []).map(n => n.name).filter(Boolean).sort((a, b) => a.localeCompare(b));
    try { localStorage.setItem(NS + ':nationsList', JSON.stringify({ ts: Date.now(), names })); } catch (e) {}
    return names;
  }

  const getMode = () => { const m = localStorage.getItem(NS + ':mode'); return (m === 'union' || m === 'risk') ? m : 'circles'; };
  const getUseColor = () => localStorage.getItem(NS + ':usecolor') === '1';

  function postRender(data) {
    const color = (getUseColor() && data.nationColor) ? data.nationColor : GRAY;
    window.postMessage({ src: NS, kind: 'RENDER', payload: { nation: data.nation, color, mode: getMode(), towns: data.towns } }, location.origin);
  }
  function postClear() { window.postMessage({ src: NS, kind: 'CLEAR' }, location.origin); }
  function postStatus(text) { window.postMessage({ src: NS, kind: 'STATUS', text }, location.origin); }

  let activeAC = null;
  async function doShow(nation, opts) {
    opts = opts || {};
    if (opts.mode === 'union' || opts.mode === 'circles' || opts.mode === 'risk') localStorage.setItem(NS + ':mode', opts.mode);
    if (typeof opts.useColor === 'boolean') localStorage.setItem(NS + ':usecolor', opts.useColor ? '1' : '0');

    if (activeAC) activeAC.abort();      // clear any in-flight lookup before starting a new one
    const ac = new AbortController();
    activeAC = ac;
    try {
      const data = await resolveNation(nation, ac.signal);
      localStorage.setItem(NS + ':last', nation);
      localStorage.removeItem(NS + ':off');
      postRender(data);
      return { ok: true, nation: data.nation, towns: data.towns.length };
    } catch (e) {
      if (e && e.name === 'AbortError') {
        if (ac !== activeAC) { const s = new Error('superseded'); s.superseded = true; throw s; }
        throw new Error('Timed out — the EMC API may be rate-limiting. Wait ~30s and retry.');
      }
      throw e;
    }
  }
  function doHide() {
    localStorage.setItem(NS + ':off', '1');
    postClear();
  }

  // Toolbar popup (chrome.runtime).
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg) return;
    if (msg.kind === 'SET_NATION') {
      doShow(msg.nation, { mode: msg.mode, useColor: msg.useColor }).then(sendResponse).catch(e => sendResponse({ ok: false, error: String(e.message || e) }));
      return true;
    }
    if (msg.kind === 'CLEAR') { doHide(); sendResponse({ ok: true }); return true; }
    if (msg.kind === 'GET_STATE') {
      sendResponse({ ok: true, last: localStorage.getItem(NS + ':last') || 'Aba', off: localStorage.getItem(NS + ':off') === '1', mode: getMode(), useColor: getUseColor() });
      return true;
    }
    if (msg.kind === 'GET_NATIONS') {
      nationsList().then(names => sendResponse({ ok: true, names })).catch(e => sendResponse({ ok: false, error: String(e.message || e) }));
      return true;
    }
  });

  // On-map panel (window postMessage, kind:'CMD').
  window.addEventListener('message', (e) => {
    if (e.source !== window) return;
    const m = e.data;
    if (!m || m.src !== NS || m.kind !== 'CMD') return;
    if (m.cmd === 'show') {
      doShow(m.nation, { mode: m.mode, useColor: m.useColor })
        .then(r => postStatus('Showing ' + r.nation + ' (' + r.towns + ' towns)'))
        .catch(err => { if (!err.superseded) postStatus(String(err.message || err)); });
    } else if (m.cmd === 'hide') {
      doHide();
    } else if (m.cmd === 'nations') {
      nationsList().then(names => window.postMessage({ src: NS, kind: 'NATIONS', names }, location.origin)).catch(() => {});
    }
  });

  // Auto-draw the last nation (default Aba) on load, unless toggled off.
  (function autoload() {
    if (localStorage.getItem(NS + ':off') === '1') return;
    doShow(localStorage.getItem(NS + ':last') || 'Aba').catch(e => console.warn('[emc-range] autoload failed', e));
  })();
})();
