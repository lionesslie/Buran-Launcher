window.Pages = window.Pages || {};

window.Pages.installedmods = {
  selectedInstanceId: null,
  allMods: [],
  updateMap: {},

  async render() {
    const el = document.getElementById('page-installedmods');
    const instances = await window.buran.instances.list();
    this.selectedInstanceId = window.resolveSelectedProfile?.(instances, this.selectedInstanceId) || null;

    el.innerHTML = `
      <div class="toolbar"><h1 class="page-title" style="margin:0;">${t('installedMods.title')}</h1><button class="btn secondary" id="im-back">${t('installedMods.backToStore')}</button></div>
      <div class="toolbar">
        <div class="toolbar-left">
          <input type="search" id="im-search" placeholder="${t('installedMods.searchPlaceholder')}" style="width:240px;" />
          <select id="im-instance" style="min-width:220px;">
            <option value="">${t('modstore.selectProfile')}</option>
            ${instances.map(i => `<option value="${i.id}">${escapeHtml(i.name)}</option>`).join('')}
          </select>
        </div>
        <div class="toolbar-right">
          <button class="btn secondary" id="im-check-updates" disabled>${t('modstore.checkUpdates')}</button>
        </div>
      </div>
      <div id="im-list"></div>
    `;

    el.querySelector('#im-back').onclick = () => switchPage('modstore');
    const instanceSelect = el.querySelector('#im-instance');
    const checkBtn = el.querySelector('#im-check-updates');
    const searchInput = el.querySelector('#im-search');
    searchInput.oninput = () => this.draw(this.allMods, this.updateMap);
    instanceSelect.value = this.selectedInstanceId || '';

    const load = async () => {
      this.selectedInstanceId = instanceSelect.value || null;
      checkBtn.disabled = !this.selectedInstanceId;
      if (!this.selectedInstanceId) {
        this.allMods = [];
        this.updateMap = {};
        document.getElementById('im-list').innerHTML = `<p class="subtle">${t('modstore.selectInstanceFirst')}</p>`;
        return;
      }
      try {
        this.allMods = await window.buran.modrinth.listInstalled(this.selectedInstanceId);
        this.updateMap = {};
        this.draw(this.allMods, this.updateMap);
      } catch (err) {
        document.getElementById('im-list').innerHTML = '';
        showToast(t('toast.genericError', { error: err.message }), 'error');
      }
    };

    instanceSelect.onchange = () => { this.selectedInstanceId = instanceSelect.value || null; window.rememberSelectedProfile?.(this.selectedInstanceId); load(); };
    checkBtn.onclick = async () => {
      const list = document.getElementById('im-list');
      list.innerHTML = loadingHTML();
      try {
        const mods = await window.buran.modrinth.listInstalled(this.selectedInstanceId);
        const updates = await window.buran.modrinth.checkUpdates(this.selectedInstanceId);
        const updateMap = {};
        updates.forEach(u => { updateMap[u.projectId] = u; });
        this.allMods = mods;
        this.updateMap = updateMap;
        this.draw(this.allMods, this.updateMap);
        if (!updates.length) showToast(t('modstore.upToDate'), 'success');
      } catch (err) {
        showToast(t('toast.genericError', { error: err.message }), 'error');
      }
    };

    await load();
  },

  draw(mods, updateMap) {
    const list = document.getElementById('im-list');
    if (!mods.length) {
      list.innerHTML = `<p class="subtle">${t('modstore.noResults')}</p>`;
      return;
    }
    const query = document.getElementById('im-search')?.value.trim().toLocaleLowerCase() || '';
    const visibleMods = query ? mods.filter(mod =>
      [mod.title, mod.versionNumber, mod.filename].some(value => String(value || '').toLocaleLowerCase().includes(query))
    ) : mods;
    if (!visibleMods.length) {
      list.innerHTML = `<p class="subtle">${t('modstore.noResults')}</p>`;
      return;
    }
    list.innerHTML = visibleMods.map((m, i) => {
      const update = m.projectId ? updateMap[m.projectId] : null;
      return `
        <div class="mod-row" style="animation-delay:${Math.min(i * 30, 300)}ms">
          <div class="mod-row-info">
            <div class="mod-row-title">${escapeHtml(m.title)}</div>
            <div class="mod-row-desc">${m.versionNumber ? m.versionNumber : m.filename}</div>
          </div>
          ${update ? `<span class="badge">${t('modstore.updateAvailable', { version: update.latestVersionNumber })}</span>` : ''}
          ${update ? `<button class="btn" data-update="${m.projectId}">${t('modstore.update')}</button>` : ''}
          <button class="btn secondary" data-toggle="${m.filename}" data-enabled="${m.enabled}">${m.enabled ? t('modstore.disable') : t('modstore.enable')}</button>
          <button class="btn danger" data-remove="${m.filename}">${t('modstore.remove')}</button>
        </div>
      `;
    }).join('');

    list.querySelectorAll('[data-update]').forEach(btn => {
      btn.onclick = async () => {
        btn.disabled = true;
        try {
          await window.buran.modrinth.updateMod(window.Pages.installedmods.selectedInstanceId, btn.getAttribute('data-update'));
          showToast(t('toast.modUpdated'), 'success');
          const page = window.Pages.installedmods;
          page.allMods = await window.buran.modrinth.listInstalled(page.selectedInstanceId);
          page.draw(page.allMods, page.updateMap);
        } catch (err) {
          btn.disabled = false;
          showToast(t('toast.downloadError', { error: err.message }), 'error');
        }
      };
    });
    list.querySelectorAll('[data-toggle]').forEach(btn => {
      btn.onclick = async () => {
        const enabled = btn.getAttribute('data-enabled') === 'true';
        try {
          await window.buran.modrinth.toggleMod(window.Pages.installedmods.selectedInstanceId, btn.getAttribute('data-toggle'), !enabled);
          const page = window.Pages.installedmods;
          page.allMods = await window.buran.modrinth.listInstalled(page.selectedInstanceId);
          page.draw(page.allMods, page.updateMap);
        } catch (err) {
          showToast(t('toast.genericError', { error: err.message }), 'error');
        }
      };
    });
    list.querySelectorAll('[data-remove]').forEach(btn => {
      btn.onclick = async () => {
        try {
          await window.buran.modrinth.removeMod(window.Pages.installedmods.selectedInstanceId, btn.getAttribute('data-remove'));
          showToast(t('toast.modRemoved'), 'success');
          const page = window.Pages.installedmods;
          page.allMods = await window.buran.modrinth.listInstalled(page.selectedInstanceId);
          page.draw(page.allMods, page.updateMap);
        } catch (err) {
          showToast(t('toast.genericError', { error: err.message }), 'error');
        }
      };
    });
  }
};
