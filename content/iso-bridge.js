// EMC Range — ISOLATED world. Has chrome.* and does the EarthMC API fetch, then
// hands plain coordinate data to the MAIN-world drawer via window.postMessage.
// (Fetch lives here so host_permissions exempts it from the page's CSP.)

(() => {
  const NS = 'emc-range';
  const API = 'https://api.earthmc.net/v4';
  const TTL = 60 * 60 * 1000; // 1h cache for resolved coords

  // POST with text/plain to skip the CORS preflight (EMC's OPTIONS returns 404).
  async function apiPost(path, query) {
    const res = await fetch(API + path, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ query })
    });
    if (!res.ok) throw new Error('EMC API ' + path + ' ' + res.status);
    return res.json();
  }

  function cacheGet(nation) {
    try {
      const r = JSON.parse(localStorage.getItem(NS + ':coords:' + nation.toLowerCase()));
      if (r && (Date.now() - r.ts) < TTL) return r.data;
    } catch (e) {}
    return null;
  }
  function cacheSet(nation, data) {
    try { localStorage.setItem(NS + ':coords:' + nation.toLowerCase(), JSON.stringify({ ts: Date.now(), data })); } catch (e) {}
  }

  async function resolveNation(nation) {
    const cached = cacheGet(nation);
    if (cached) return cached;

    const na = await apiPost('/nations', [nation]);
    if (!Array.isArray(na) || !na.length) throw new Error('Nation not found: ' + nation);
    const n = na[0];
    const capName = n.capital && n.capital.name;
    const ids = (n.towns || []).map(t => t.name).filter(Boolean);

    const chunks = [];
    for (let i = 0; i < ids.length; i += 100) chunks.push(ids.slice(i, i + 100));
    const results = await Promise.all(chunks.map(c =>
      apiPost('/towns', c).catch(e => { console.warn('[emc-range] town chunk failed', e); return []; })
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
    const data = { nation: n.name || nation, towns };
    cacheSet(nation, data);
    return data;
  }

  function postRender(data) {
    window.postMessage({ src: NS, kind: 'RENDER', payload: data }, location.origin);
  }
  function postClear() {
    window.postMessage({ src: NS, kind: 'CLEAR' }, location.origin);
  }

  async function showNation(nation) {
    const data = await resolveNation(nation);
    localStorage.setItem(NS + ':last', nation);
    localStorage.removeItem(NS + ':off');
    postRender(data);
    return { ok: true, nation: data.nation, towns: data.towns.length };
  }

  // Popup commands.
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg) return;
    if (msg.kind === 'SET_NATION') {
      showNation(msg.nation).then(sendResponse).catch(e => sendResponse({ ok: false, error: String(e.message || e) }));
      return true; // async
    }
    if (msg.kind === 'CLEAR') {
      localStorage.setItem(NS + ':off', '1');
      postClear();
      sendResponse({ ok: true });
      return true;
    }
    if (msg.kind === 'GET_STATE') {
      sendResponse({ ok: true, last: localStorage.getItem(NS + ':last') || 'Aba', off: localStorage.getItem(NS + ':off') === '1' });
      return true;
    }
  });

  // Auto-draw the last nation (default Aba) on load, unless toggled off.
  (function autoload() {
    if (localStorage.getItem(NS + ':off') === '1') return;
    const last = localStorage.getItem(NS + ':last') || 'Aba';
    showNation(last).catch(e => console.warn('[emc-range] autoload failed', e));
  })();
})();
