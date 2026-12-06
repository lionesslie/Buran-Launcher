window.Pages = window.Pages || {};

window.Pages.modstore = {
  selectedInstanceId: null,
  _scrollHandler: null,
  _searchState: null,
  _versionCache: new Map(),

  async render() {
    const el = document.getElementById('page-modstore');
    const instances = await window.buran.instances.list();

    el.innerHTML = `
      <h1 class="page-title">${t('modstore.title')}</h1>
      <div class="toolbar">
        <div class="toolbar-left">
          <input type="search" id="ms-query" placeholder="${t('modstore.searchPlaceholder')}" style="width:260px;" />
          <select id="ms-sort">
            <option value="relevance">${t('modstore.sort.relevance')}</option>
            <option value="downloads">${t('modstore.sort.downloads')}</option>
            <option value="newest">${t('modstore.sort.newest')}</option>
            <option value="updated">${t('modstore.sort.updated')}</option>
          </select>
        </div>
        <div class="toolbar-right">
          <select id="ms-instance">
            <option value="">${t('modstore.selectProfile')}</option>
            ${instances.map(i => `<option value="${i.id}">${escapeHtml(i.name)}</option>`).join('')}
          </select>
        </div>
      </div>
      <div id="ms-results"></div>
    `;

    const results = el.querySelector('#ms-results');
    const queryInput = el.querySelector('#ms-query');
    const sortSelect = el.querySelector('#ms-sort');
    const instanceSelect = el.querySelector('#ms-instance');
    instanceSelect.value = this.selectedInstanceId || '';
    instanceSelect.onchange = () => { this.selectedInstanceId = instanceSelect.value || null; this.freshSearch(); };

    const doSearch = debounce(() => this.freshSearch(), 350);
    queryInput.oninput = doSearch;
    sortSelect.onchange = doSearch;

    // Sınırsız kaydırma: ana içerik alanı kaydırıldıkça alt sınıra yaklaşınca sonraki sayfa yüklenir
    const contentEl = document.querySelector('.content');
    if (this._scrollHandler) contentEl.removeEventListener('scroll', this._scrollHandler);
    this._scrollHandler = debounce(() => {
      if (!document.getElementById('page-modstore').classList.contains('active')) return;
      const nearBottom = contentEl.scrollTop + contentEl.clientHeight >= contentEl.scrollHeight - 300;
      if (nearBottom) this.loadMore();
    }, 150);
    contentEl.addEventListener('scroll', this._scrollHandler);

    this.freshSearch();
  },

  async freshSearch() {
    const el = document.getElementById('page-modstore');
    const queryInput = el.querySelector('#ms-query');
    const sortSelect = el.querySelector('#ms-sort');
    const results = el.querySelector('#ms-results');
    const instances = await window.buran.instances.list();
    const instance = instances.find(i => i.id === this.selectedInstanceId);

    this._searchState = {
      query: queryInput.value,
      sort: sortSelect.value,
      loader: instance && instance.loader !== 'vanilla' ? instance.loader : null,
      gameVersion: instance ? instance.version : null,
      offset: 0,
      limit: 20,
      hasMore: true,
      loading: false,
      installedProjectIds: instance ? new Set((await window.buran.modrinth.listInstalled(instance.id)).map(m => m.projectId).filter(Boolean)) : new Set()
    };

    results.innerHTML = loadingHTML();
    try {
      const data = await window.buran.modrinth.search({ ...this._searchState, limit: this._searchState.limit, offset: 0 });
      results.innerHTML = '';
      this.appendResults(results, data.hits || []);
      this._searchState.offset = (data.hits || []).length;
      this._searchState.hasMore = (data.hits || []).length >= this._searchState.limit;
    } catch (err) {
      results.innerHTML = `<p class="subtle">${t('toast.genericError', { error: err.message })}</p>`;
      this._searchState.hasMore = false;
    }
  },

  async loadMore() {
    const state = this._searchState;
    if (!state || state.loading || !state.hasMore) return;
    state.loading = true;
    try {
      const data = await window.buran.modrinth.search({ ...state, offset: state.offset });
      const results = document.getElementById('ms-results');
      this.appendResults(results, data.hits || []);
      state.offset += (data.hits || []).length;
      state.hasMore = (data.hits || []).length >= state.limit;
    } catch (err) {
      state.hasMore = false;
    } finally {
      state.loading = false;
    }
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
          : `<div class="mod-install-actions">
              <select class="mod-version-select" data-version-for="${projectId}" aria-label="${t('modstore.selectVersion')}" title="${t('modstore.selectVersion')}">
                <option value="">${t('modstore.recommendedVersion')}</option>
              </select>
              <button class="btn" data-install="${projectId}">${t('modstore.install')}</button>
            </div>`}
      </div>
    `;
    }).join('');

    while (frag.firstChild) container.appendChild(frag.firstChild);

    container.querySelectorAll('[data-version-for]').forEach(select => {
      select.onfocus = () => this.loadVersionsForProject(select, select.getAttribute('data-version-for'));
    });

    if (this.selectedInstanceId) void this.preloadVersions(container);

    container.querySelectorAll('[data-install]').forEach(btn => {
      btn.onclick = async () => {
        if (!this.selectedInstanceId) { showToast(t('modstore.selectInstanceFirst'), 'error'); return; }
        const projectId = btn.getAttribute('data-install');
        const versionSelect = btn.closest('.mod-row').querySelector('[data-version-for]');
        const versionId = versionSelect && versionSelect.value ? versionSelect.value : null;
        btn.disabled = true;
        btn.textContent = '...';
        if (versionSelect) versionSelect.disabled = true;
        try {
          await window.buran.modrinth.installMod(projectId, this.selectedInstanceId, versionId);
          btn.textContent = t('modstore.installed');
          btn.classList.add('secondary');
          if (this._searchState) this._searchState.installedProjectIds.add(projectId);
          showToast(t('toast.modInstalled'), 'success');
        } catch (err) {
          btn.disabled = false;
          btn.textContent = t('modstore.install');
          if (versionSelect) versionSelect.disabled = false;
          showToast(t('toast.downloadError', { error: err.message }), 'error');
        }
      };
    });
  },

  async preloadVersions(container) {
    const selects = Array.from(container.querySelectorAll('[data-version-for]'))
      .filter(select => select.dataset.loaded !== 'true');
    for (let i = 0; i < selects.length; i += 4) {
      await Promise.all(selects.slice(i, i + 4).map(select =>
        this.loadVersionsForProject(select, select.getAttribute('data-version-for'))
      ));
    }
  },

  async loadVersionsForProject(select, projectId) {
    if (select.dataset.loaded === 'true' || select.dataset.loading === 'true') return;
    const state = this._searchState || {};
    const cacheKey = `${projectId}:${state.loader || ''}:${state.gameVersion || ''}`;
    select.dataset.loading = 'true';
    select.disabled = true;
    select.innerHTML = `<option value="">…</option>`;
    try {
      let versions = this._versionCache.get(cacheKey);
      if (!versions) {
        versions = await window.buran.modrinth.getVersions(projectId, {
          loader: state.loader || undefined,
          gameVersion: state.gameVersion || undefined
        });
        if (!Array.isArray(versions)) versions = [];
        this._versionCache.set(cacheKey, versions);
      }
      const options = versions.map(version => {
        const id = version.id;
        if (!id) return '';
        const label = version.version_number || version.name || id;
        const gameVersions = Array.isArray(version.game_versions) ? version.game_versions.join(', ') : '';
        return `<option value="${escapeHtml(id)}">${escapeHtml(label)}${gameVersions ? ` · ${escapeHtml(gameVersions)}` : ''}</option>`;
      }).filter(Boolean);
      select.innerHTML = `<option value="">${t('modstore.recommendedVersion')}</option>${options.join('')}`;
      select.dataset.loaded = 'true';
    } catch (err) {
      select.innerHTML = `<option value="">${t('modstore.versionLoadFailed')}</option>`;
      select.dataset.loaded = 'false';
    } finally {
      select.disabled = false;
      delete select.dataset.loading;
    }
  },
 };

function debounce(fn, ms) {
  let timer;
  return (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), ms); };
}
