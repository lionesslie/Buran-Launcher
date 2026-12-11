window.Pages = window.Pages || {};

window.Pages.resources = {
  selectedInstanceId: null,
  activeType: 'resourcepack', // 'resourcepack' | 'shader'
  _scrollHandler: null,
  _searchState: null,

  async render() {
    const el = document.getElementById('page-resources');
    const instances = await window.buran.instances.list();
    this.selectedInstanceId = window.resolveSelectedProfile?.(instances, this.selectedInstanceId) || null;

    el.innerHTML = `
      <h1 class="page-title">${t('resources.title')}</h1>
      <div class="toolbar">
        <div class="toolbar-left">
          <div class="type-switch">
            <button class="type-switch-btn ${this.activeType === 'resourcepack' ? 'active' : ''}" data-type="resourcepack">${t('resources.typeResourcepack')}</button>
            <button class="type-switch-btn ${this.activeType === 'shader' ? 'active' : ''}" data-type="shader">${t('resources.typeShader')}</button>
          </div>
          <input type="search" id="rs-query" placeholder="${t('resources.searchPlaceholder')}" style="width:240px;" />
          <button class="btn secondary" id="rs-installed">${t('resources.manageInstalled')}</button>
        </div>
        <div class="toolbar-right">
          <select id="rs-instance">
            <option value="">${t('modstore.selectProfile')}</option>
            ${instances.map(i => `<option value="${i.id}">${escapeHtml(i.name)}</option>`).join('')}
          </select>
        </div>
      </div>
      <p class="subtle" style="margin:-8px 0 16px;">${t('resources.autoVersionHint')}</p>
      <div id="rs-results"></div>
    `;

    this.showInstalled = false;
    const installedButton = el.querySelector('#rs-installed');
    installedButton.onclick = () => { this.showInstalled = !this.showInstalled; installedButton.textContent = this.showInstalled ? t('resources.backToStore') : t('resources.manageInstalled'); this.showInstalled ? this.renderInstalled() : this.freshSearch(); };
    const queryInput = el.querySelector('#rs-query');
    const instanceSelect = el.querySelector('#rs-instance');
    instanceSelect.value = this.selectedInstanceId || '';
    instanceSelect.onchange = () => { this.selectedInstanceId = instanceSelect.value || null; window.rememberSelectedProfile?.(this.selectedInstanceId); this.freshSearch(); };

    el.querySelectorAll('.type-switch-btn').forEach(btn => {
      btn.onclick = () => {
        this.activeType = btn.getAttribute('data-type');
        el.querySelectorAll('.type-switch-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.freshSearch();
      };
    });

    const doSearch = debounce(() => this.freshSearch(), 350);
    queryInput.oninput = doSearch;

    const contentEl = document.querySelector('.content');
    if (this._scrollHandler) contentEl.removeEventListener('scroll', this._scrollHandler);
    this._scrollHandler = debounce(() => {
      if (!document.getElementById('page-resources').classList.contains('active')) return;
      const nearBottom = contentEl.scrollTop + contentEl.clientHeight >= contentEl.scrollHeight - 900;
      if (nearBottom) this.loadMore();
    }, 80);
    contentEl.addEventListener('scroll', this._scrollHandler);

    this.freshSearch();
  },

  async freshSearch() {
    const generation = (this._searchGeneration || 0) + 1;
    this._searchGeneration = generation;
    if (this.showInstalled) return this.renderInstalled();
    const el = document.getElementById('page-resources');
    const query = el.querySelector('#rs-query').value;
    const results = el.querySelector('#rs-results');
    const projectType = this.activeType;
    try {
      const instances = await window.buran.instances.list();
      if (generation !== this._searchGeneration) return;
      const instance = instances.find(i => i.id === this.selectedInstanceId);
      const installedProjectIds = instance
        ? new Set((await window.buran.modrinth.listInstalledContent(instance.id, projectType)).map(m => m.projectId).filter(Boolean))
        : new Set();
      if (generation !== this._searchGeneration) return;
      const state = {
        query,
        projectType,
        gameVersion: instance ? instance.version : null,
        offset: 0,
        limit: 40,
        hasMore: true,
        loading: false,
        installedProjectIds
      };
      this._searchState = state;
      results.innerHTML = loadingHTML();
      const data = await window.buran.modrinth.searchContent({ ...state });
      if (generation !== this._searchGeneration || state !== this._searchState) return;
      results.innerHTML = '';
      this.appendResults(results, data.hits || []);
      state.offset = (data.hits || []).length;
      state.hasMore = state.offset >= state.limit;
      this.prefetchIfNearBottom(state);
    } catch (err) {
      if (generation !== this._searchGeneration) return;
      results.innerHTML = `<p class="subtle">${t('toast.genericError', { error: err.message })}</p>`;
      if (this._searchState) this._searchState.hasMore = false;
    }
  },

  async renderInstalled() {
    const el = document.getElementById('page-resources');
    const results = el.querySelector('#rs-results');
    if (!this.selectedInstanceId) { results.innerHTML = `<p class="subtle">${t('modstore.selectInstanceFirst')}</p>`; return; }
    results.innerHTML = loadingHTML();
    try {
      const content = await window.buran.modrinth.listInstalledContent(this.selectedInstanceId, this.activeType);
      if (!content.length) { results.innerHTML = `<p class="subtle">${t('resources.noInstalled')}</p>`; return; }
      results.innerHTML = content.map(item => `<div class="mod-row"><div class="mod-row-info"><div class="mod-row-title">${escapeHtml(item.title || item.filename)}</div><div class="mod-row-desc">${escapeHtml(item.versionNumber || item.filename || '')}</div></div><button class="btn secondary" data-toggle-content="${escapeHtml(item.filename)}" data-enabled="${item.enabled !== false}">${item.enabled === false ? t('modstore.enable') : t('modstore.disable')}</button><button class="btn danger" data-remove-content="${escapeHtml(item.filename)}">${t('modstore.remove')}</button></div>`).join('');
      results.querySelectorAll('[data-toggle-content]').forEach(button => button.onclick = async () => {
        try { await window.buran.modrinth.toggleContent(this.selectedInstanceId, this.activeType, button.dataset.toggleContent, button.dataset.enabled !== 'true'); await this.renderInstalled(); }
        catch (err) { showToast(t('toast.genericError', { error: err.message }), 'error'); }
      });
      results.querySelectorAll('[data-remove-content]').forEach(button => button.onclick = async () => {
        try { await window.buran.modrinth.removeContent(this.selectedInstanceId, this.activeType, button.dataset.removeContent); await this.renderInstalled(); }
        catch (err) { showToast(t('toast.genericError', { error: err.message }), 'error'); }
      });
    } catch (err) { results.innerHTML = `<p class="subtle">${escapeHtml(err.message)}</p>`; }
  },

  async loadMore() {
    const state = this._searchState;
    if (!state || state.loading || !state.hasMore) return;
    state.loading = true;
    try {
      const data = await window.buran.modrinth.searchContent({ ...state });
      if (state !== this._searchState) return;
      const results = document.getElementById('rs-results');
      this.appendResults(results, data.hits || []);
      state.offset += (data.hits || []).length;
      state.hasMore = (data.hits || []).length >= state.limit;
    } catch (err) {
      state.hasMore = false;
    } finally {
      state.loading = false;
      this.prefetchIfNearBottom(state);
    }
  },

  prefetchIfNearBottom(state) {
    if (!state?.hasMore || state !== this._searchState) return;
    requestAnimationFrame(() => {
      const page = document.getElementById('page-resources');
      const content = document.querySelector('.content');
      if (!page?.classList.contains('active') || !content || state.loading) return;
      if (content.scrollTop + content.clientHeight >= content.scrollHeight - 900) this.loadMore();
    });
  },

  appendResults(container, hits) {
    if (!hits.length && !container.children.length) {
      container.innerHTML = `<p class="subtle">${t('modstore.noResults')}</p>`;
      return;
    }
    const installedIds = (this._searchState && this._searchState.installedProjectIds) || new Set();
    const frag = document.createElement('div');
    frag.innerHTML = hits.map((h, i) => {
      const projectId = h.project_id || h.slug;
      const isInstalled = installedIds.has(projectId);
      return `
      <div class="mod-row" style="animation-delay:${Math.min(i * 30, 300)}ms">
        <img class="mod-row-icon" src="${h.icon_url || ''}" onerror="this.style.visibility='hidden'" />
        <div class="mod-row-info">
          <div class="mod-row-title">${escapeHtml(h.title)}</div>
          <div class="mod-row-desc">${escapeHtml(h.description || '')}</div>
        </div>
        <span class="badge">${h.downloads ? h.downloads.toLocaleString() : 0} ${t('modstore.downloads')}</span>
        ${isInstalled
          ? `<span class="badge success">${t('modstore.installed')}</span>`
          : `<button class="btn" data-install="${projectId}">${t('modstore.install')}</button>`}
      </div>
    `;
    }).join('');

    const addedRows = [...frag.children];
    container.append(...addedRows);

    addedRows.forEach(row => row.querySelectorAll('[data-install]').forEach(btn => {
      btn.onclick = async () => {
        if (!this.selectedInstanceId) { showToast(t('modstore.selectInstanceFirst'), 'error'); return; }
        const projectId = btn.getAttribute('data-install');
        btn.disabled = true;
        btn.textContent = '...';
        try {
          // Sürüm seçimi tamamen otomatik: backend her zaman profilin
          // Minecraft sürümüyle uyumlu EN GÜNCEL sürümü seçer.
          window.DownloadQueue?.start({ key: `${projectId}:${this.selectedInstanceId}`, name: btn.closest('.mod-row').querySelector('.mod-row-title').textContent, kind: this.activeType });
          await window.buran.modrinth.installContent(projectId, this.selectedInstanceId, this.activeType);
          btn.textContent = t('modstore.installed');
          btn.classList.add('secondary');
          if (this._searchState) this._searchState.installedProjectIds.add(projectId);
          showToast(t('toast.modInstalled'), 'success');
        } catch (err) {
          btn.disabled = false;
          btn.textContent = t('modstore.install');
          showToast(t('toast.downloadError', { error: err.message }), 'error');
        }
      };
    }));
  }
};

function debounce(fn, ms) {
  let timer;
  return (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), ms); };
}
