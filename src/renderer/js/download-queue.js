(() => {
  const items = (() => { try { const saved = JSON.parse(localStorage.getItem('buran.downloadHistory') || '[]'); return Array.isArray(saved) ? saved.slice(0, 12) : []; } catch (_) { return []; } })();
  const active = new Map();
  let sequence = 0;
  const keyFor = p => p?.projectId ? `${p.projectId}:${p.instanceId || ''}` : '';
  function persistHistory() {
    try { localStorage.setItem('buran.downloadHistory', JSON.stringify(items.filter(item => item.state !== 'downloading').slice(0, 12))); } catch (_) {}
  }
  function draw() {
    const current = document.getElementById('download-current');
    const history = document.getElementById('download-history');
    const count = document.getElementById('download-count');
    if (!current || !history) return;
    const running = items.filter(item => item.state === 'downloading');
    count.textContent = running.length > 99 ? '99+' : String(running.length);
    const toggle = document.getElementById('download-toggle');
    toggle?.classList.toggle('has-active', running.length > 0);
    current.innerHTML = running.map(item => `
      <div class="download-entry"><div class="download-entry-top"><span>${escapeHtml(item.name)}</span><span>${item.percent == null ? '…' : `${item.percent}%`}</span></div>
      <div class="download-track ${item.percent == null ? 'indeterminate' : ''}"><div style="width:${item.percent == null ? 28 : item.percent}%"></div></div>
      <small>${escapeHtml(item.detail || item.kind)}</small></div>`).join('') || `<p class="subtle download-empty">${t('downloads.idle')}</p>`;
    history.innerHTML = items.filter(item => item.state !== 'downloading').slice(0, 12).map(item => `
      <div class="download-history-entry"><span class="download-result ${item.state}">${item.state === 'done' ? '✓' : '!'}</span><span>${escapeHtml(item.name)}</span><small>${item.state === 'done' ? t('downloads.done') : t('downloads.error')}</small></div>`).join('') || `<p class="subtle download-empty">${t('downloads.empty')}</p>`;
  }
  function start({ name, kind = 'mod', key = '' }) {
    const item = { id: ++sequence, key, name: name || t('downloads.unknown'), kind, state: 'downloading', percent: null, detail: '' };
    items.unshift(item);
    if (key) active.set(key, item);
    else active.set(`anonymous:${item.id}`, item);
    draw();
    return item.id;
  }
  function find(payload) {
    const key = keyFor(payload);
    return (key && active.get(key)) || items.find(item => item.state === 'downloading') || null;
  }
  function finish(id, state = 'done') {
    const item = items.find(entry => entry.id === id);
    if (!item) return;
    item.state = state;
    if (state === 'done') item.percent = 100;
    if (item.key) active.delete(item.key);
    persistHistory();
    draw();
  }
  function progress(payload, kind, itemId = null) {
    if (!payload) return;
    let item = itemId ? items.find(entry => entry.id === itemId) : find(payload);
    if (!item && ['downloading','downloadingMods','manifest','creatingInstance'].includes(payload.stage)) {
      const key = keyFor(payload);
      item = { id: ++sequence, key, name: payload.name || t('downloads.unknown'), kind: kind || 'download', state: 'downloading', percent: null, detail: '' };
      items.unshift(item);
      if (key) active.set(key, item);
    }
    if (!item) return;
    if (payload.name && item.name === t('downloads.unknown')) item.name = payload.name;
    item.kind = kind || item.kind;
    if (Number(payload.totalBytes) > 0) item.percent = Math.min(99, Math.round(Number(payload.currentBytes) * 100 / Number(payload.totalBytes)));
    else if (Number(payload.total) > 0 && Number.isFinite(Number(payload.current))) item.percent = Math.min(99, Math.round(Number(payload.current) * 100 / Number(payload.total)));
    item.detail = payload.name || payload.stage || '';
    if (payload.stage === 'done') { item.state = 'done'; item.percent = 100; if (item.key) active.delete(item.key); }
    if (payload.stage === 'error') { item.state = 'error'; if (item.key) active.delete(item.key); }
    if (item.state !== 'downloading') persistHistory();
    draw();
  }
  window.DownloadQueue = { start, progress, finish, draw };
  document.addEventListener('langchange', draw);
  document.addEventListener('DOMContentLoaded', () => {
    const panel = document.getElementById('download-panel');
    const toggle = document.getElementById('download-toggle');
    const close = document.getElementById('download-close');
    const setOpen = open => { panel.classList.toggle('open', open); panel.setAttribute('aria-hidden', String(!open)); toggle.setAttribute('aria-expanded', String(open)); toggle.classList.toggle('is-open', open); };
    toggle?.addEventListener('click', () => setOpen(!panel.classList.contains('open')));
    close?.addEventListener('click', () => setOpen(false));
    draw();
  });
})();
