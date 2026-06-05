// EMC Range — MAIN world. On-map control panel (a Leaflet control) with a custom
// nation autocomplete. Commands go to the isolated bridge via window.postMessage
// (kind:'CMD'); the bridge replies with NATIONS / STATUS messages.

(() => {
  const NS = 'emc-range';

  function post(cmd, extra) {
    window.postMessage(Object.assign({ src: NS, kind: 'CMD', cmd }, extra || {}), location.origin);
  }
  function ls(k, d) { try { const v = localStorage.getItem(NS + ':' + k); return v == null ? d : v; } catch (e) { return d; } }

  function injectCss() {
    if (document.getElementById(NS + '-ui-style')) return;
    const s = document.createElement('style');
    s.id = NS + '-ui-style';
    const p = '.' + NS + '-ctrl';
    s.textContent =
      p + '{font:12px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:#14161a;color:#e7ecef;border:1px solid #2a2f36;border-radius:8px;box-shadow:0 2px 10px rgba(0,0,0,.45);overflow:visible;width:210px;}' +
      p + ' .emcr-tgl{display:flex;align-items:center;gap:6px;width:100%;padding:8px 10px;background:#1c2026;color:#e7ecef;border:0;border-radius:8px;font-weight:600;cursor:pointer;text-align:left;}' +
      p + '.emcr-open .emcr-tgl{border-radius:8px 8px 0 0;}' +
      p + '.emcr-collapsed .emcr-body{display:none;}' +
      p + ' .emcr-body{padding:10px;display:flex;flex-direction:column;gap:8px;border-top:1px solid #2a2f36;}' +
      p + ' .emcr-field{position:relative;}' +
      p + ' input.emcr-nation{width:100%;box-sizing:border-box;padding:6px 8px;background:#1c2026;border:1px solid #2a2f36;border-radius:6px;color:#e7ecef;font-size:13px;}' +
      p + ' input.emcr-nation:focus{outline:none;border-color:#19d3da;}' +
      p + ' .emcr-list{position:absolute;left:0;top:calc(100% + 2px);width:100%;max-height:196px;overflow-y:auto;background:#1c2026;border:1px solid #2a2f36;border-radius:6px;box-shadow:0 4px 12px rgba(0,0,0,.5);z-index:1000;}' +
      p + ' .emcr-opt{height:28px;padding:4px 8px;box-sizing:border-box;font-size:13px;color:#e7ecef;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}' +
      p + ' .emcr-opt.sel{background:rgba(25,211,218,.15);}' +
      p + ' .emcr-opt.dim{color:#8a949c;cursor:default;}' +
      p + ' .emcr-chk{display:flex;align-items:center;gap:6px;color:#8a949c;cursor:pointer;}' +
      p + ' .emcr-chk input{accent-color:#19d3da;cursor:pointer;}' +
      p + ' .emcr-row{display:flex;gap:6px;}' +
      p + ' .emcr-row button{flex:1;padding:6px;border-radius:6px;border:0;font-weight:600;cursor:pointer;}' +
      p + ' .emcr-show{background:#19d3da;color:#04181a;}' +
      p + ' .emcr-hide{background:transparent;color:#e7ecef;border:1px solid #2a2f36;}' +
      p + ' .emcr-status{min-height:14px;color:#8a949c;font-size:11px;}';
    (document.head || document.documentElement).appendChild(s);
  }

  function wire(d) {
    const q = s => d.querySelector(s);
    const tgl = q('.emcr-tgl'), input = q('.emcr-nation'), list = q('.emcr-list'),
      union = q('.emcr-union'), risk = q('.emcr-risk'), color = q('.emcr-color'), show = q('.emcr-show'),
      hide = q('.emcr-hide'), status = q('.emcr-status');

    let allNames = null;   // null = not loaded yet
    let matches = [];
    let hi = 0;

    const m0 = ls('mode', 'circles');
    input.value = ls('last', 'Aba');
    union.checked = m0 === 'union';
    risk.checked = m0 === 'risk';
    color.checked = ls('usecolor', '0') === '1';
    if (ls('ui-collapsed', '0') === '1') d.classList.add('emcr-collapsed');

    try { const r = JSON.parse(localStorage.getItem(NS + ':nationsList')); if (r && Array.isArray(r.names)) allNames = r.names; } catch (e) {}
    post('nations');

    function filter(qstr) {
      const s = qstr.toLowerCase();
      const pre = [], sub = [];
      for (const n of allNames) {
        const l = n.toLowerCase();
        if (l.startsWith(s)) pre.push(n);
        else if (l.includes(s)) sub.push(n);
      }
      return pre.concat(sub).slice(0, 8);
    }

    function closeList() { list.style.display = 'none'; }

    function renderList() {
      const qstr = input.value.trim();
      if (!qstr) { closeList(); return; }
      if (allNames === null) {
        list.innerHTML = '<div class="emcr-opt dim">Loading nations…</div>';
        list.style.display = 'block'; return;
      }
      matches = filter(qstr);
      if (!matches.length) {
        list.innerHTML = '<div class="emcr-opt dim">No match</div>';
        list.style.display = 'block'; return;
      }
      if (hi >= matches.length) hi = 0;
      list.replaceChildren(...matches.map((n, i) => {
        const o = document.createElement('div');
        o.className = 'emcr-opt' + (i === hi ? ' sel' : '');
        o.textContent = n;
        o.addEventListener('mousedown', (e) => { e.preventDefault(); choose(n); });
        o.addEventListener('mouseover', () => { hi = i; paintHL(); });
        return o;
      }));
      list.style.display = 'block';
    }

    function paintHL() {
      const opts = list.querySelectorAll('.emcr-opt');
      opts.forEach((o, i) => o.classList.toggle('sel', i === hi));
    }

    function choose(name) { input.value = name; closeList(); doShow(); }

    function doShow() {
      const n = input.value.trim();
      if (!n) return;
      status.textContent = 'Loading ' + n + '…';
      const mode = risk.checked ? 'risk' : (union.checked ? 'union' : 'circles');
      post('show', { nation: n, mode, useColor: color.checked });
    }

    input.addEventListener('input', () => { hi = 0; renderList(); });
    input.addEventListener('focus', renderList);
    input.addEventListener('keydown', (e) => {
      const open = list.style.display !== 'none' && matches.length;
      if (e.key === 'ArrowDown') { if (open) { hi = (hi + 1) % matches.length; paintHL(); e.preventDefault(); } }
      else if (e.key === 'ArrowUp') { if (open) { hi = (hi - 1 + matches.length) % matches.length; paintHL(); e.preventDefault(); } }
      else if (e.key === 'Enter') { e.preventDefault(); if (open) choose(matches[hi]); else { closeList(); doShow(); } }
      else if (e.key === 'Escape') { closeList(); }
    });

    tgl.addEventListener('click', () => {
      d.classList.toggle('emcr-collapsed');
      try { localStorage.setItem(NS + ':ui-collapsed', d.classList.contains('emcr-collapsed') ? '1' : '0'); } catch (e) {}
    });
    show.addEventListener('click', doShow);
    union.addEventListener('change', () => { if (union.checked) risk.checked = false; if (input.value.trim()) doShow(); });
    risk.addEventListener('change', () => { if (risk.checked) union.checked = false; if (input.value.trim()) doShow(); });
    color.addEventListener('change', () => { if (input.value.trim()) doShow(); });
    hide.addEventListener('click', () => { post('hide'); status.textContent = 'Range hidden'; });

    // close the dropdown when clicking outside the field
    document.addEventListener('mousedown', (e) => { if (!d.contains(e.target)) closeList(); });

    window.addEventListener('message', (e) => {
      if (e.source !== window) return;
      const m = e.data;
      if (!m || m.src !== NS) return;
      if (m.kind === 'NATIONS' && Array.isArray(m.names)) { allNames = m.names; if (document.activeElement === input) renderList(); }
      else if (m.kind === 'STATUS') status.textContent = m.text || '';
    });
  }

  function build(map) {
    if (build.done) return;
    build.done = true;
    injectCss();
    const ctrl = L.control({ position: 'topright' });
    ctrl.onAdd = function () {
      const d = L.DomUtil.create('div', NS + '-ctrl');
      d.innerHTML =
        '<button type="button" class="emcr-tgl">◎ EMC Range</button>' +
        '<div class="emcr-body">' +
        '<div class="emcr-field">' +
        '<input class="emcr-nation" placeholder="Nation" autocomplete="off" spellcheck="false">' +
        '<div class="emcr-list" style="display:none"></div>' +
        '</div>' +
        '<label class="emcr-chk"><input type="checkbox" class="emcr-union"> Union outline</label>' +
        '<label class="emcr-chk"><input type="checkbox" class="emcr-risk"> Chain risk (lynchpins)</label>' +
        '<label class="emcr-chk"><input type="checkbox" class="emcr-color"> Nation colour</label>' +
        '<div class="emcr-row"><button type="button" class="emcr-show">Show</button><button type="button" class="emcr-hide">Hide</button></div>' +
        '<div class="emcr-status"></div>' +
        '</div>';
      L.DomEvent.disableClickPropagation(d);
      L.DomEvent.disableScrollPropagation(d);
      wire(d);
      return d;
    };
    ctrl.addTo(map);
  }

  if (window.__emcRangeMap) build(window.__emcRangeMap);
  else window.addEventListener('emc-range:map-ready', () => { if (window.__emcRangeMap) build(window.__emcRangeMap); }, { once: true });
})();
