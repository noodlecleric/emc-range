// EMC Range — popup. Talks to the isolated content script on the active tab.

const nationInput = document.getElementById('nation');
const form = document.getElementById('form');
const clearBtn = document.getElementById('clear');
const statusEl = document.getElementById('status');

function setStatus(text, kind) {
  statusEl.textContent = text || '';
  statusEl.className = 'status' + (kind ? ' ' + kind : '');
}

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function send(msg) {
  const tab = await activeTab();
  if (!tab) throw new Error('No active tab');
  try {
    return await chrome.tabs.sendMessage(tab.id, msg);
  } catch (e) {
    throw new Error('Open map.earthmc.net first');
  }
}

// Prefill from the page's saved state.
(async () => {
  try {
    const state = await send({ kind: 'GET_STATE' });
    nationInput.value = (state && state.last) || 'Aba';
  } catch (e) {
    nationInput.value = 'Aba';
    setStatus(e.message, 'err');
  }
  nationInput.select();
})();

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const nation = nationInput.value.trim();
  if (!nation) return;
  setStatus('Loading ' + nation + '…');
  try {
    const r = await send({ kind: 'SET_NATION', nation });
    if (r && r.ok) setStatus('Showing ' + r.nation + ' (' + r.towns + ' towns)', 'ok');
    else setStatus((r && r.error) || 'Failed', 'err');
  } catch (e) {
    setStatus(e.message, 'err');
  }
});

clearBtn.addEventListener('click', async () => {
  try {
    await send({ kind: 'CLEAR' });
    setStatus('Range hidden');
  } catch (e) {
    setStatus(e.message, 'err');
  }
});
