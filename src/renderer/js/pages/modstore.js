window.Pages = window.Pages || {};

function safeDescriptionUrl(value, kind = 'link') {
  try {
    const url = new URL(value, window.location.href);
    if (url.protocol !== 'https:' && !(kind === 'link' && url.protocol === 'http:')) return '';
    if (kind === 'frame' && !['www.youtube.com', 'youtube.com', 'www.youtube-nocookie.com', 'player.vimeo.com', 'streamable.com', 'www.streamable.com'].includes(url.hostname)) return '';
    return url.href;
  } catch (_) { return ''; }
}

function inlineProjectMarkdown(text) {
  let html = escapeHtml(text);
  html = html.replace(/!\[([^\]]*)\]\((https:\/\/[^\s)]+)(?:\s+"([^"]*)")?\)/g, (_, alt, url, title) => `<img src="${escapeHtml(url)}" alt="${alt}"${title ? ` title="${title}"` : ''} loading="lazy">`);
  html = html.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)(?:\s+"([^"]*)")?\)/g, (_, label, url, title) => `<a href="${escapeHtml(url)}" target="_blank" rel="noreferrer"${title ? ` title="${title}"` : ''}>${label}</a>`);
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_]+)__/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/_([^_]+)_/g, '<em>$1</em>')
    .replace(/~~([^~]+)~~/g, '<del>$1</del>');
  return html;
}

function markdownProjectText(text, blockMode) {
  if (!blockMode) return inlineProjectMarkdown(text).replace(/\n/g, '<br>');
  const lines = text.replace(/\r/g, '').split('\n');
  const output = [];
  let paragraph = [];
  let list = null;
  let inCode = false;
  let code = [];
  const closeList = () => { if (list) { output.push(`</${list}>`); list = null; } };
  const flushParagraph = () => { if (paragraph.length) { output.push(`<p>${paragraph.map(inlineProjectMarkdown).join('<br>')}</p>`); paragraph = []; } };
  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      if (inCode) { output.push(`<pre><code>${escapeHtml(code.join('\n'))}</code></pre>`); code = []; inCode = false; }
      else { flushParagraph(); closeList(); inCode = true; }
      continue;
    }
    if (inCode) { code.push(line); continue; }
    const heading = line.match(/^\s*(#{1,6})\s+(.+)$/);
    const bullet = line.match(/^\s*[-*+]\s+(.+)$/);
    const number = line.match(/^\s*\d+[.)]\s+(.+)$/);
    if (heading) { flushParagraph(); closeList(); const level = heading[1].length; output.push(`<h${level}>${inlineProjectMarkdown(heading[2])}</h${level}>`); }
    else if (bullet || number) { flushParagraph(); const type = bullet ? 'ul' : 'ol'; if (list !== type) { closeList(); list = type; output.push(`<${list}>`); } output.push(`<li>${inlineProjectMarkdown((bullet || number)[1])}</li>`); }
    else if (!line.trim()) { flushParagraph(); closeList(); }
    else { closeList(); paragraph.push(line); }
  }
  if (inCode) output.push(`<pre><code>${escapeHtml(code.join('\n'))}</code></pre>`);
  flushParagraph(); closeList();
  return output.join('');
}

function sanitizeProjectDescription(source) {
  const raw = String(source || '').replace(/\r/g, '');
  const hasHtml = /<\/?[a-z][^>]*>/i.test(raw);
  const chunks = raw.split(/(<!--[\s\S]*?-->|<\/?[a-z][^>]*>)/gi).filter(Boolean);
  const converted = chunks.map(chunk => {
    if (chunk.startsWith('<!--')) return '';
    if (/^<\/?[a-z][^>]*>$/i.test(chunk)) return chunk;
    return markdownProjectText(chunk, !hasHtml);
  }).join('');
  const parsed = new DOMParser().parseFromString(`<body>${converted}</body>`, 'text/html');
  const allowed = new Set(['A','P','BR','HR','H1','H2','H3','H4','H5','H6','STRONG','B','EM','I','DEL','S','UL','OL','LI','BLOCKQUOTE','PRE','CODE','CENTER','DIV','SPAN','IMG','VIDEO','AUDIO','SOURCE','IFRAME','DETAILS','SUMMARY','TABLE','THEAD','TBODY','TR','TH','TD']);
  const blocked = new Set(['SCRIPT','STYLE','OBJECT','EMBED','FORM','INPUT','BUTTON','SVG','MATH']);
  const clean = node => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const tag = child.tagName;
      if (blocked.has(tag)) { child.remove(); continue; }
      if (!allowed.has(tag)) { child.replaceWith(...child.childNodes); continue; }
      const attrs = [...child.attributes];
      for (const attr of attrs) child.removeAttribute(attr.name);
      const copy = name => { const value = attrs.find(a => a.name.toLowerCase() === name)?.value; if (value != null) return value; return ''; };
      if (tag === 'A') {
        const href = safeDescriptionUrl(copy('href'));
        if (href) { child.setAttribute('href', href); child.setAttribute('target', '_blank'); child.setAttribute('rel', 'noreferrer'); }
      } else if (tag === 'IMG') {
        const src = safeDescriptionUrl(copy('src'), 'image');
        if (!src) { child.remove(); continue; }
        child.setAttribute('src', src); child.setAttribute('alt', copy('alt').slice(0, 300)); child.setAttribute('loading', 'lazy');
        const title = copy('title'); if (title) child.setAttribute('title', title.slice(0, 300));
      } else if (tag === 'VIDEO' || tag === 'AUDIO') {
        child.setAttribute('controls', ''); child.setAttribute('preload', 'metadata');
        const src = safeDescriptionUrl(copy('src'), 'image'); if (src) child.setAttribute('src', src);
        if (tag === 'VIDEO') { const poster = safeDescriptionUrl(copy('poster'), 'image'); if (poster) child.setAttribute('poster', poster); }
      } else if (tag === 'SOURCE') {
        const src = safeDescriptionUrl(copy('src'), 'image'); if (src) child.setAttribute('src', src); else { child.remove(); continue; }
        const type = copy('type'); if (/^video\/[a-z0-9.+-]+$/i.test(type)) child.setAttribute('type', type);
      } else if (tag === 'IFRAME') {
        const src = safeDescriptionUrl(copy('src'), 'frame');
        if (!src) { child.remove(); continue; }
        child.setAttribute('src', src); child.setAttribute('loading', 'lazy'); child.setAttribute('allowfullscreen', '');
        child.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
      } else if (['TH','TD'].includes(tag)) {
        for (const key of ['colspan','rowspan']) { const value = Number(copy(key)); if (Number.isInteger(value) && value > 0 && value <= 20) child.setAttribute(key, String(value)); }
      }
      clean(child);
    }
  };
  clean(parsed.body);
  return parsed.body.innerHTML;
}

window.Pages.modstore = {
  selectedInstanceId: null,
  _scrollHandler: null,
  _searchState: null,
  _versionCache: new Map(),

  async render() {
    const el = document.getElementById('page-modstore');
    const instances = await window.buran.instances.list();
    this.selectedInstanceId = window.resolveSelectedProfile?.(instances, this.selectedInstanceId) || null;

    el.innerHTML = `
      <div class="toolbar"><h1 class="page-title" style="margin:0;">${t('modstore.title')}</h1></div>
      <div class="toolbar">
        <div class="toolbar-left">
          <input type="search" id="ms-query" placeholder="${t('modstore.searchPlaceholder')}" style="width:260px;" />
          <select id="ms-sort">
            <option value="relevance">${t('modstore.sort.relevance')}</option>
            <option value="downloads">${t('modstore.sort.downloads')}</option>
            <option value="newest">${t('modstore.sort.newest')}</option>
            <option value="updated">${t('modstore.sort.updated')}</option>
          </select>
          <button class="btn secondary" id="ms-installed">${t('modstore.manageInstalled')}</button>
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

    el.querySelector('#ms-installed').onclick = () => switchPage('installedmods');
    const results = el.querySelector('#ms-results');
    const queryInput = el.querySelector('#ms-query');
    const sortSelect = el.querySelector('#ms-sort');
    const instanceSelect = el.querySelector('#ms-instance');
    instanceSelect.value = this.selectedInstanceId || '';
    instanceSelect.onchange = () => { this.selectedInstanceId = instanceSelect.value || null; window.rememberSelectedProfile?.(this.selectedInstanceId); this.freshSearch(); };

    const doSearch = debounce(() => this.freshSearch(), 350);
    queryInput.oninput = doSearch;
    sortSelect.onchange = doSearch;

    // Sınırsız kaydırma: ana içerik alanı kaydırıldıkça alt sınıra yaklaşınca sonraki sayfa yüklenir
    const contentEl = document.querySelector('.content');
    if (this._scrollHandler) contentEl.removeEventListener('scroll', this._scrollHandler);
    this._scrollHandler = debounce(() => {
      if (!document.getElementById('page-modstore').classList.contains('active')) return;
      const nearBottom = contentEl.scrollTop + contentEl.clientHeight >= contentEl.scrollHeight - 900;
      if (nearBottom) this.loadMore();
    }, 80);
    contentEl.addEventListener('scroll', this._scrollHandler);

    this.freshSearch();
  },

  async freshSearch() {
    const generation = (this._searchGeneration || 0) + 1;
    this._searchGeneration = generation;
    const el = document.getElementById('page-modstore');
    const queryInput = el.querySelector('#ms-query');
    const sortSelect = el.querySelector('#ms-sort');
    const results = el.querySelector('#ms-results');
    const query = queryInput.value;
    const sort = sortSelect.value;
    try {
      const instances = await window.buran.instances.list();
      if (generation !== this._searchGeneration) return;
      const instance = instances.find(i => i.id === this.selectedInstanceId);
      const installedProjectIds = instance
        ? new Set((await window.buran.modrinth.listInstalled(instance.id)).map(m => m.projectId).filter(Boolean))
        : new Set();
      if (generation !== this._searchGeneration) return;
      const state = {
        query,
        sort,
        loader: instance && instance.loader !== 'vanilla' ? instance.loader : null,
        gameVersion: instance ? instance.version : null,
        offset: 0,
        limit: 40,
        hasMore: true,
        loading: false,
        installedProjectIds
      };
      this._searchState = state;
      results.innerHTML = loadingHTML();
      const data = await window.buran.modrinth.search({ ...state, offset: 0 });
      if (generation !== this._searchGeneration || state !== this._searchState) return;
      results.innerHTML = '';
      this.appendResults(results, data.hits || []);
      state.offset = (data.hits || []).length;
      state.hasMore = state.offset >= state.limit;
      this.prefetchIfNearBottom(state, 'page-modstore');
    } catch (err) {
      if (generation !== this._searchGeneration) return;
      results.innerHTML = `<p class="subtle">${t('toast.genericError', { error: err.message })}</p>`;
      if (this._searchState) this._searchState.hasMore = false;
    }
  },

  async loadMore() {
    const state = this._searchState;
    if (!state || state.loading || !state.hasMore) return;
    state.loading = true;
    try {
      const data = await window.buran.modrinth.search({ ...state, offset: state.offset });
      if (state !== this._searchState) return;
      const results = document.getElementById('ms-results');
      this.appendResults(results, data.hits || []);
      state.offset += (data.hits || []).length;
      state.hasMore = (data.hits || []).length >= state.limit;
    } catch (err) {
      state.hasMore = false;
    } finally {
      state.loading = false;
      this.prefetchIfNearBottom(state, 'page-modstore');
    }
  },

  prefetchIfNearBottom(state, pageId) {
    if (!state?.hasMore || state !== this._searchState) return;
    requestAnimationFrame(() => {
      const page = document.getElementById(pageId);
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
        <img class="mod-row-icon clickable-project-cover" data-project-detail="${projectId}" data-project-title="${escapeHtml(h.title)}" src="${h.icon_url || ''}" onerror="this.style.visibility='hidden'" />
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

    const addedRows = [...frag.children];
    container.append(...addedRows);

    addedRows.forEach(row => row.querySelectorAll('[data-project-detail]').forEach(image => image.addEventListener('click', () => this.openProjectDetails(image.dataset.projectDetail, image.dataset.projectTitle))));

    const newVersionSelects = addedRows.flatMap(row => [...row.querySelectorAll('[data-version-for]')]);
    newVersionSelects.forEach(select => {
      select.onfocus = () => this.loadVersionsForProject(select, select.getAttribute('data-version-for'));
    });

    if (this.selectedInstanceId) void this.preloadVersions(newVersionSelects);

    addedRows.forEach(row => row.querySelectorAll('[data-install]').forEach(btn => {
      btn.onclick = async () => {
        if (!this.selectedInstanceId) { showToast(t('modstore.selectInstanceFirst'), 'error'); return; }
        const projectId = btn.getAttribute('data-install');
        const versionSelect = btn.closest('.mod-row').querySelector('[data-version-for]');
        const versionId = versionSelect && versionSelect.value ? versionSelect.value : null;
        btn.disabled = true;
        btn.textContent = '...';
        if (versionSelect) versionSelect.disabled = true;
        let downloadId = null;
        try {
          downloadId = window.DownloadQueue?.start({ key: `${projectId}:${this.selectedInstanceId}`, name: btn.closest('.mod-row').querySelector('.mod-row-title').textContent, kind: 'mod' });
          await window.buran.modrinth.installMod(projectId, this.selectedInstanceId, versionId);
          window.DownloadQueue?.finish(downloadId, 'done');
          btn.textContent = t('modstore.installed');
          btn.classList.add('secondary');
          if (this._searchState) this._searchState.installedProjectIds.add(projectId);
          showToast(t('toast.modInstalled'), 'success');
        } catch (err) {
          window.DownloadQueue?.finish(downloadId, 'error');
          btn.disabled = false;
          btn.textContent = t('modstore.install');
          if (versionSelect) versionSelect.disabled = false;
          showToast(t('toast.downloadError', { error: err.message }), 'error');
        }
      };
    }));
  },

  async openProjectDetails(projectId, fallbackTitle) {
    const box = openModal(`<h2>${escapeHtml(fallbackTitle)}</h2>${loadingHTML()}`);
    try {
      const p = await window.buran.modrinth.getProject(projectId);
      const links = [['source_url','Source'],['wiki_url','Wiki'],['issues_url','Issues']].filter(([key]) => p[key]);
      const iconUrl = safeDescriptionUrl(p.icon_url || '', 'image');
      box.innerHTML = `<div class="project-details-head">${iconUrl ? `<img src="${escapeHtml(iconUrl)}" alt="" />` : ''}<div><h2>${escapeHtml(p.title || fallbackTitle)}</h2><p class="subtle">${escapeHtml(p.project_type || '')} · ${(p.downloads || 0).toLocaleString()} ${t('modstore.downloads')}</p></div></div><div class="project-details-body">${sanitizeProjectDescription(p.body || p.description || t('modstore.noDescription'))}</div><div class="project-detail-links">${links.map(([key,label]) => { const href = safeDescriptionUrl(p[key]); return href ? `<a class="btn secondary" href="${escapeHtml(href)}" target="_blank" rel="noreferrer">${label}</a>` : ''; }).join(' ')}</div><div class="modal-actions"><button class="btn secondary" id="project-detail-close">${t('common.close')}</button></div>`;
      box.querySelector('#project-detail-close').onclick = closeModal;
    } catch (err) {
      box.innerHTML = `<h2>${escapeHtml(fallbackTitle)}</h2><p class="subtle">${escapeHtml(err.message)}</p><div class="modal-actions"><button class="btn secondary" id="project-detail-close">${t('common.close')}</button></div>`;
      box.querySelector('#project-detail-close').onclick = closeModal;
    }
  },

  async preloadVersions(selects) {
    const pending = Array.from(selects).filter(select => select.dataset.loaded !== 'true');
    await Promise.all(pending.slice(0, 8).map(select =>
      this.loadVersionsForProject(select, select.getAttribute('data-version-for'))
    ));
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
