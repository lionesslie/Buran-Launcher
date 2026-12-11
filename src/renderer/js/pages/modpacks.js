window.Pages = window.Pages || {};

window.Pages.modpacks = {
  _scrollHandler: null,
  _searchState: null,

  async render() {
    const el = document.getElementById('page-modpacks');
    el.innerHTML = `
      <h1 class="page-title">${t('modpacks.title')}</h1>
      <div class="toolbar">
        <input type="search" id="mp-query" placeholder="${t('modpacks.searchPlaceholder')}" style="width:280px;" />
        <button class="btn secondary" id="mp-install-file">.mrpack ${t('modpacks.install')}</button>
      </div>
      <div id="mp-progress" class="card" style="display:none; margin-bottom:16px;">
        <div id="mp-progress-text" class="sr-only" style="margin-bottom:8px;"></div>
        <div class="progress-bar"><div class="progress-bar-fill" id="mp-progress-fill" style="width:0%;"></div></div>
      </div>
      <div class="grid" id="mp-results"></div>
    `;

    const queryInput = el.querySelector('#mp-query');
    const doSearch = debounce(() => this.freshSearch(), 350);
    queryInput.oninput = doSearch;

    const contentEl = document.querySelector('.content');
    if (this._scrollHandler) contentEl.removeEventListener('scroll', this._scrollHandler);
    this._scrollHandler = debounce(() => {
      if (!document.getElementById('page-modpacks').classList.contains('active')) return;
      const nearBottom = contentEl.scrollTop + contentEl.clientHeight >= contentEl.scrollHeight - 900;
      if (nearBottom) this.loadMore();
    }, 80);
    contentEl.addEventListener('scroll', this._scrollHandler);

    this.freshSearch();

    el.querySelector('#mp-install-file').onclick = () => {
      this.runInstall(() => window.buran.modrinth.installModpackFile());
    };
  },

  async freshSearch() {
    const generation = (this._searchGeneration || 0) + 1;
    this._searchGeneration = generation;
    const el = document.getElementById('page-modpacks');
    const query = el.querySelector('#mp-query').value;
    const results = el.querySelector('#mp-results');
    const state = { query, offset: 0, limit: 40, hasMore: true, loading: false };
    this._searchState = state;
    results.innerHTML = loadingHTML();
    try {
      const data = await window.buran.modrinth.searchModpacks({ query, offset: 0, limit: state.limit });
      if (generation !== this._searchGeneration || state !== this._searchState) return;
      results.innerHTML = '';
      this.appendResults(results, data.hits || []);
      state.offset = (data.hits || []).length;
      state.hasMore = state.offset >= state.limit;
      this.prefetchIfNearBottom(state);
    } catch (err) {
      if (generation !== this._searchGeneration) return;
      results.innerHTML = `<p class="subtle">${t('toast.genericError', { error: err.message })}</p>`;
      state.hasMore = false;
    }
  },

  async loadMore() {
    const state = this._searchState;
    if (!state || state.loading || !state.hasMore) return;
    state.loading = true;
    try {
      const data = await window.buran.modrinth.searchModpacks({ query: state.query, offset: state.offset, limit: state.limit });
      if (state !== this._searchState) return;
      const results = document.getElementById('mp-results');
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
      const page = document.getElementById('page-modpacks');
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
    const frag = document.createElement('div');
    frag.innerHTML = hits.map((h, i) => {
      const projectId = h.project_id || h.slug;
      return `
      <div class="card" style="animation-delay:${Math.min(i * 35, 350)}ms">
        <img class="mod-card-icon clickable-project-cover" data-project-detail="${projectId}" data-project-title="${escapeHtml(h.title)}" src="${h.icon_url || ''}" onerror="this.style.display='none'" />
        <div class="instance-card-name">${escapeHtml(h.title)}</div>
        <div class="instance-card-meta">${(h.downloads || 0).toLocaleString()} ${t('modstore.downloads')}</div>
        <div class="mod-row-desc" style="white-space:normal; margin:8px 0;">${escapeHtml(h.description || '')}</div>
        <button class="btn" data-install-modpack="${projectId}" data-title="${escapeHtml(h.title)}">${t('modstore.install')}</button>
      </div>
    `;
    }).join('');
    const addedCards = [...frag.children];
    container.append(...addedCards);

    addedCards.forEach(card => card.querySelectorAll('[data-project-detail]').forEach(image => image.addEventListener('click', () => window.Pages.modstore.openProjectDetails(image.dataset.projectDetail, image.dataset.projectTitle))));
    addedCards.forEach(card => card.querySelectorAll('[data-install-modpack]').forEach(btn => {
      btn.onclick = () => this.openVersionModal(btn.getAttribute('data-install-modpack'), btn.getAttribute('data-title'));
    }));
  },

  /**
   * Seçilen modpack için sürüm listesini çeker ve bir seçim penceresi açar.
   * En güncel sürüm otomatik seçili gelir, ama kullanıcı dropdown'dan
   * dilediği (örn. eski bir Minecraft sürümüne ait) sürümü seçebilir.
   */
  async openVersionModal(projectId, title) {
    const box = openModal(`
      <h2>${escapeHtml(title)}</h2>
      ${loadingHTML()}
    `);

    let versions;
    try {
      versions = await window.buran.modrinth.getModpackVersions(projectId);
    } catch (err) {
      box.innerHTML = `
        <h2>${escapeHtml(title)}</h2>
        <p class="subtle">${t('toast.genericError', { error: err.message })}</p>
        <div class="modal-actions"><button class="btn secondary" id="mpv-close">${t('common.close')}</button></div>
      `;
      box.querySelector('#mpv-close').onclick = closeModal;
      return;
    }

    if (!versions.length) {
      box.innerHTML = `
        <h2>${escapeHtml(title)}</h2>
        <p class="subtle">${t('modpacks.noVersions')}</p>
        <div class="modal-actions"><button class="btn secondary" id="mpv-close">${t('common.close')}</button></div>
      `;
      box.querySelector('#mpv-close').onclick = closeModal;
      return;
    }

    box.innerHTML = `
      <h2>${escapeHtml(title)}</h2>
      <div class="field">
        <label>${t('modpacks.versionLabel')}</label>
        <select id="mpv-select" style="width:100%;">
          ${versions.map((v, i) => `
            <option value="${v.id}" ${i === 0 ? 'selected' : ''}>
              ${escapeHtml(v.version_number)} — Minecraft ${(v.game_versions || []).join(', ')}
            </option>
          `).join('')}
        </select>
        <p class="subtle" style="margin-top:8px;">${t('resources.autoVersionHint')}</p>
      </div>
      <div class="modal-actions">
        <button class="btn secondary" id="mpv-cancel">${t('profiles.cancel')}</button>
        <button class="btn" id="mpv-confirm">${t('modpacks.install')}</button>
      </div>
    `;

    box.querySelector('#mpv-cancel').onclick = closeModal;
    box.querySelector('#mpv-confirm').onclick = () => {
      const versionId = box.querySelector('#mpv-select').value;
      closeModal();
      this.runInstall(() => window.buran.modrinth.installModpackFromProject(projectId, versionId), title);
    };
  },

  /**
   * İlerleme kartını gösterip verilen kurulum fonksiyonunu çalıştırır.
   * Hem ".mrpack dosyasından kur" hem "Modrinth projesinden kur" akışları
   * bu ortak fonksiyonu kullanır.
   */
  runInstall(installFn, downloadName = 'Modpack') {
    const progressCard = document.getElementById('mp-progress');
    const progressText = document.getElementById('mp-progress-text');
    const progressFill = document.getElementById('mp-progress-fill');
    progressCard.style.display = 'block';
    progressText.textContent = t('modpacks.step.manifest');
    progressFill.style.width = '5%';

    const downloadId = window.DownloadQueue?.start({ name: downloadName, kind: 'modpack' });
    const offProgress = (p) => {
      window.DownloadQueue?.progress(p, 'modpack', downloadId);
      const label = p.stage === 'manifest' ? t('modpacks.step.manifest')
        : p.stage === 'downloadingMods' ? t('modpacks.step.downloadingMods', { current: p.current, total: p.total })
        : p.stage === 'creatingInstance' ? t('modpacks.step.creatingInstance')
        : t('modpacks.step.done');
      progressText.textContent = label;
      const pct = p.total ? Math.round((p.current / p.total) * 100) : (p.stage === 'done' ? 100 : 10);
      progressFill.style.width = pct + '%';
    };
    window.buran.modrinth.onModpackProgress(offProgress);

    (async () => {
      try {
        const instance = await installFn();
        if (instance) { window.rememberSelectedProfile?.(instance.id); showToast(t('toast.profileCreated'), 'success'); }
        window.DownloadQueue?.finish(downloadId, 'done');
      } catch (err) {
        window.DownloadQueue?.finish(downloadId, 'error');
        showToast(t('toast.downloadError', { error: err.message }), 'error');
      } finally {
        setTimeout(() => { progressCard.style.display = 'none'; }, 1200);
      }
    })();
  }
};

function debounce(fn, ms) {
  let timer;
  return (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), ms); };
}
