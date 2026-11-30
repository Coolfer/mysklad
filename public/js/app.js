// Сброс старого Service Worker от v2, если он остался в браузере
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then((regs) => {
    regs.forEach((r) => r.unregister());
  });
}

const state = {
  tab: 'items', // 'items' | 'places'
  items: [],
  storages: [],
  facets: { locations: [], categories: [] },
  q: '',
  location: '',
  category: '',
  provider: 'opencode_go',
  view: localStorage.getItem('mysklad_view') || 'list',
  selectedFile: null,
  removePhoto: false,
  settings: null,
  // Привязка к стеллажу/органайзеру в форме позиции
  formStorageId: '',
  formCellLabel: '',
  // Выбранная ячейка на вкладке "Места"
  activeCell: null, // { storageId, cellLabel }
  // Пакетный ИИ-режим
  batchItems: [],
  batchStorageId: '',
  batchCellLabel: '',
  // Модалка стеллажа / органайзера
  storageType: 'rack',
  storagePresets: [],
  orgGridRows: [8, 8, 8, 8, 4, 4, 4],
  cellNaming: 'grid',
};

const $ = (id) => document.getElementById(id);

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function toast(msg, isError = false) {
  const el = document.createElement('div');
  el.className = `toast${isError ? ' error' : ''}`;
  el.textContent = msg;
  $('toastContainer').appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

async function api(url, options = {}) {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Ошибка ${res.status}`);
  return data;
}

// ─── Кастомные выпадающие списки ─────────────────────────────────────────────
function closeAllDropdowns(exceptId = null) {
  document.querySelectorAll('.dropdown.open').forEach((el) => {
    if (el.id === exceptId) return;
    el.classList.remove('open');
    el.querySelector('.dropdown-menu')?.classList.add('hidden');
    el.querySelector('.dropdown-trigger')?.setAttribute('aria-expanded', 'false');
  });
}

function renderDropdownOptions(dropdownId, items, currentValue, emptyLabel, onSelect) {
  const root = $(dropdownId);
  if (!root) return;
  const menu = root.querySelector('.dropdown-menu');
  const valEl = root.querySelector('.dropdown-value');

  const allItems = emptyLabel !== null ? [{ value: '', label: emptyLabel, count: null }, ...items] : items;
  const active = allItems.find((i) => String(i.value) === String(currentValue)) || allItems[0];
  if (active) valEl.textContent = active.label;

  menu.innerHTML = allItems
    .map(
      (opt) => `
      <button type="button" class="dropdown-item${String(opt.value) === String(currentValue) ? ' selected' : ''}" data-val="${escapeHtml(opt.value)}" role="option">
        <span>${escapeHtml(opt.label)}</span>
        ${opt.count !== null && opt.count !== undefined ? `<span class="dropdown-item-meta">${opt.count}</span>` : ''}
      </button>
    `
    )
    .join('');

  menu.onclick = (e) => {
    const btn = e.target.closest('.dropdown-item');
    if (!btn) return;
    closeAllDropdowns();
    onSelect(btn.dataset.val);
  };
}

function setupDropdownTrigger(dropdownId) {
  const root = $(dropdownId);
  if (!root) return;
  const trigger = root.querySelector('.dropdown-trigger');
  const menu = root.querySelector('.dropdown-menu');
  trigger.addEventListener('click', (e) => {
    e.stopPropagation();
    const isOpen = root.classList.contains('open');
    closeAllDropdowns(dropdownId);
    root.classList.toggle('open', !isOpen);
    menu.classList.toggle('hidden', isOpen);
    trigger.setAttribute('aria-expanded', String(!isOpen));
  });
}

// ─── Переключение вкладок (Склад / Места) ─────────────────────────────────────
function switchTab(tab) {
  state.tab = tab;
  $('tabItemsBtn').classList.toggle('active', tab === 'items');
  $('tabPlacesBtn').classList.toggle('active', tab === 'places');
  $('itemsView').classList.toggle('hidden', tab !== 'items');
  $('placesView').classList.toggle('hidden', tab !== 'places');
  $('filtersBar').classList.toggle('hidden', tab !== 'items');
  $('searchWrap').classList.toggle('hidden', tab !== 'items');
  $('viewSwitch').classList.toggle('hidden', tab !== 'items');

  if (tab === 'places') {
    loadStorages();
  } else {
    loadItems();
  }
}

// ─── Загрузка и рендер позиций ───────────────────────────────────────────────
async function loadItems() {
  const params = new URLSearchParams();
  if (state.q) params.set('q', state.q);
  if (state.location) params.set('location', state.location);
  if (state.category) params.set('category', state.category);

  const data = await api(`/api/items?${params.toString()}`);
  state.items = data.items || [];
  state.facets = data.facets || { locations: [], categories: [] };
  renderFacets();
  renderItems();
}

function renderFacets() {
  renderDropdownOptions(
    'locationDropdown',
    state.facets.locations.map((l) => ({ value: l.name, label: l.name, count: l.count })),
    state.location,
    'Все',
    (val) => {
      state.location = val;
      loadItems();
    }
  );

  renderDropdownOptions(
    'categoryDropdown',
    state.facets.categories.map((c) => ({ value: c.name, label: c.name, count: c.count })),
    state.category,
    'Все',
    (val) => {
      state.category = val;
      loadItems();
    }
  );

  const hasFilters = Boolean(state.q || state.location || state.category);
  $('resetFiltersBtn').classList.toggle('hidden', !hasFilters);

  $('locationsDatalist').innerHTML = state.facets.locations
    .map((l) => `<option value="${escapeHtml(l.name)}"></option>`)
    .join('');
  $('categoriesDatalist').innerHTML = state.facets.categories
    .map((c) => `<option value="${escapeHtml(c.name)}"></option>`)
    .join('');

  $('locationChips').innerHTML = state.facets.locations
    .slice(0, 6)
    .map((l) => `<button type="button" class="chip-btn" data-fill="itemLocation" data-val="${escapeHtml(l.name)}">${escapeHtml(l.name)}</button>`)
    .join('');
  $('categoryChips').innerHTML = state.facets.categories
    .slice(0, 6)
    .map((c) => `<button type="button" class="chip-btn" data-fill="itemCategory" data-val="${escapeHtml(c.name)}">${escapeHtml(c.name)}</button>`)
    .join('');
}

function renderItems() {
  $('totalCount').textContent = state.items.length;
  const container = $('itemsContainer');

  if (!state.items.length) {
    const filtered = Boolean(state.q || state.location || state.category);
    container.innerHTML = `
      <div class="empty-state">
        <h3>${filtered ? 'Ничего не найдено' : 'Склад пока пуст'}</h3>
        <p>${filtered ? 'Попробуйте изменить запрос или сбросить фильтры.' : 'Добавьте первую позицию — вручную или по фото через ИИ.'}</p>
        ${
          filtered
            ? '<button type="button" class="btn btn-secondary" id="emptyResetBtn">Сбросить фильтры</button>'
            : '<button type="button" class="btn btn-primary" id="emptyAddBtn">+ Добавить позицию</button>'
        }
      </div>
    `;
    $('emptyResetBtn')?.addEventListener('click', resetFilters);
    $('emptyAddBtn')?.addEventListener('click', () => openDrawer());
    return;
  }

  if (state.view === 'grid') {
    container.innerHTML = `
      <div class="items-grid">
        ${state.items
          .map(
            (item) => `
          <div class="grid-card" data-id="${item.id}">
            ${
              item.photo_path
                ? `<img class="grid-card-img" src="${escapeHtml(item.photo_path)}" alt="${escapeHtml(item.name)}" loading="lazy" />`
                : '<div class="grid-card-placeholder">📦</div>'
            }
            <div class="grid-card-body">
              <div>
                <div class="item-title">${escapeHtml(item.name)}</div>
                ${item.notes ? `<div class="item-sub">${escapeHtml(item.notes)}</div>` : ''}
              </div>
              ${item.location ? `<div><span class="pill pill-loc">${escapeHtml(item.location)}</span></div>` : ''}
              <div class="grid-card-meta">
                <span class="item-sub">${escapeHtml(item.category || 'Без категории')}</span>
                <div class="qty-control" data-qty-wrap>
                  <button type="button" class="qty-btn" data-delta="-1" data-id="${item.id}">−</button>
                  <span class="qty-val">${item.quantity} ${escapeHtml(item.unit)}</span>
                  <button type="button" class="qty-btn" data-delta="1" data-id="${item.id}">+</button>
                </div>
              </div>
            </div>
          </div>
        `
          )
          .join('')}
      </div>
    `;
  } else {
    container.innerHTML = `
      <div class="items-table-wrap">
        <table class="items-table">
          <thead>
            <tr>
              <th style="width:56px">Фото</th>
              <th>Позиция</th>
              <th>Где лежит</th>
              <th class="col-cat">Категория</th>
              <th style="width:140px">Остаток</th>
            </tr>
          </thead>
          <tbody>
            ${state.items
              .map(
                (item) => `
              <tr data-id="${item.id}">
                <td>
                  ${
                    item.photo_path
                      ? `<img class="thumb" src="${escapeHtml(item.photo_path)}" alt="" loading="lazy" data-zoom="${escapeHtml(item.photo_path)}" />`
                      : '<div class="thumb-empty">·</div>'
                  }
                </td>
                <td>
                  <div class="item-title">${escapeHtml(item.name)}</div>
                  ${
                    item.notes || item.tags
                      ? `<div class="item-sub">${escapeHtml([item.notes, item.tags].filter(Boolean).join(' · '))}</div>`
                      : ''
                  }
                </td>
                <td>${item.location ? `<span class="pill pill-loc">${escapeHtml(item.location)}</span>` : '<span class="item-sub">—</span>'}</td>
                <td class="col-cat">${item.category ? `<span class="pill">${escapeHtml(item.category)}</span>` : '<span class="item-sub">—</span>'}</td>
                <td>
                  <div class="qty-control" data-qty-wrap>
                    <button type="button" class="qty-btn" data-delta="-1" data-id="${item.id}">−</button>
                    <span class="qty-val">${item.quantity} ${escapeHtml(item.unit)}</span>
                    <button type="button" class="qty-btn" data-delta="1" data-id="${item.id}">+</button>
                  </div>
                </td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  }
}

function resetFilters() {
  state.q = '';
  state.location = '';
  state.category = '';
  $('searchInput').value = '';
  loadItems();
}

async function changeQuantity(id, delta) {
  try {
    const { item } = await api(`/api/items/${id}/quantity`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ delta }),
    });
    const idx = state.items.findIndex((x) => x.id === id);
    if (idx !== -1) state.items[idx] = item;
    renderItems();
  } catch (err) {
    toast(err.message, true);
  }
}

// ─── Стеллажи и органайзеры (вкладка «Места») ────────────────────────────────
async function loadStorages() {
  const data = await api('/api/storages');
  state.storages = data.storages || [];
  state.storagePresets = data.presets || [];
  renderStorages();
  if (state.activeCell) {
    const stillExists = state.storages.find((s) => s.id === state.activeCell.storageId);
    if (stillExists) {
      await showCellContents(state.activeCell.storageId, state.activeCell.cellLabel);
    } else {
      state.activeCell = null;
      $('cellDetailPanel').classList.add('hidden');
    }
  }
}

function renderStorages() {
  const container = $('storagesContainer');
  if (!state.storages.length) {
    container.innerHTML = `
      <div class="empty-state">
        <h3>Нет стеллажей и органайзеров</h3>
        <p>Создайте первый стеллаж с полками или органайзер с ячейками, чтобы раскладывать туда детали.</p>
        <button type="button" class="btn btn-primary" id="emptyAddStorageBtn">+ Стеллаж / органайзер</button>
      </div>
    `;
    $('emptyAddStorageBtn')?.addEventListener('click', () => openStorageModal());
    return;
  }

  container.innerHTML = `
    <div class="storages-grid">
      ${state.storages
        .map((st) => {
          const isOrg = st.type === 'organizer';
          const renderCellBtn = (cell) => {
            const cnt = st.cellCounts?.[cell] || 0;
            const isActive = state.activeCell && state.activeCell.storageId === st.id && state.activeCell.cellLabel === cell;
            return `
              <button type="button" class="cell-btn${isActive ? ' active' : ''}" data-storage-id="${st.id}" data-cell="${escapeHtml(cell)}">
                <span>${escapeHtml(cell)}</span>
                ${cnt > 0 ? `<span class="cell-count">${cnt}</span>` : ''}
              </button>
            `;
          };

          let bodyHtml = '';
          if (isOrg && Array.isArray(st.grid_rows) && st.grid_rows.length) {
            let offset = 0;
            const rowsHtml = st.grid_rows
              .map((rowLen) => {
                const slice = st.cells.slice(offset, offset + rowLen);
                offset += rowLen;
                return `<div class="org-row-line" style="grid-template-columns: repeat(${Math.max(1, slice.length)}, minmax(0, 1fr))">${slice.map(renderCellBtn).join('')}</div>`;
              })
              .join('');
            bodyHtml = `<div class="org-rows-wrap">${rowsHtml}</div>`;
          } else {
            bodyHtml = `<div class="rack-shelves">${st.cells.map(renderCellBtn).join('')}</div>`;
          }

          const metaText = isOrg
            ? `Органайзер · ${st.cells.length} яч.`
            : `Стеллаж · ${st.cells.length} пол.`;

          return `
            <div class="storage-card">
              <div class="storage-card-head">
                <div>
                  <div class="storage-name">${escapeHtml(st.name)}</div>
                  <div class="storage-meta">${metaText}${st.notes ? ` · ${escapeHtml(st.notes)}` : ''}</div>
                </div>
                <button type="button" class="btn-link" data-edit-storage="${st.id}">Изм.</button>
              </div>
              ${bodyHtml}
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

async function showCellContents(storageId, cellLabel) {
  state.activeCell = { storageId, cellLabel };
  renderStorages();
  const st = state.storages.find((s) => s.id === storageId);
  if (!st) return;

  const params = new URLSearchParams({ storage_id: String(storageId), cell_label: cellLabel });
  const { items } = await api(`/api/items?${params.toString()}`);

  const panel = $('cellDetailPanel');
  panel.classList.remove('hidden');
  panel.innerHTML = `
    <div class="cell-detail-head">
      <h3>${escapeHtml(st.name)} · ${escapeHtml(cellLabel)} (${items.length})</h3>
      <button type="button" class="btn btn-primary btn-sm" id="addToCellBtn">+ Добавить сюда</button>
    </div>
    ${
      items.length
        ? `<div class="items-table-wrap">
            <table class="items-table">
              <tbody>
                ${items
                  .map(
                    (it) => `
                  <tr data-cell-item-id="${it.id}">
                    <td style="width:50px">
                      ${it.photo_path ? `<img class="thumb" src="${escapeHtml(it.photo_path)}" alt="" />` : '<div class="thumb-empty">·</div>'}
                    </td>
                    <td>
                      <div class="item-title">${escapeHtml(it.name)}</div>
                      ${it.notes ? `<div class="item-sub">${escapeHtml(it.notes)}</div>` : ''}
                    </td>
                    <td>${it.category ? `<span class="pill">${escapeHtml(it.category)}</span>` : ''}</td>
                    <td style="width:100px;text-align:right;font-weight:500">${it.quantity} ${escapeHtml(it.unit)}</td>
                  </tr>
                `
                  )
                  .join('')}
              </tbody>
            </table>
          </div>`
        : '<p class="section-sub">В этой ячейке пока пусто.</p>'
    }
  `;

  $('addToCellBtn').addEventListener('click', () => {
    openDrawer(null, { storageId, cellLabel });
  });

  panel.querySelectorAll('[data-cell-item-id]').forEach((row) => {
    row.addEventListener('click', async () => {
      const found = items.find((x) => x.id === Number(row.dataset.cellItemId));
      if (found) openDrawer(found);
    });
  });
}

// Модалка стеллажа / органайзера
function renderOrgBuilder() {
  const total = state.orgGridRows.reduce((a, b) => a + b, 0);
  $('orgTotalCellsHint').textContent = `Всего ячеек: ${total}`;

  $('orgRowsList').innerHTML = state.orgGridRows
    .map((count, i) => {
      const letter = String.fromCharCode(65 + i);
      const minis = Array.from({ length: count }, () => '<span class="org-mini-cell"></span>').join('');
      return `
        <div class="org-row-item" data-ridx="${i}">
          <span class="org-row-letter">${letter}</span>
          <button type="button" class="qty-btn" data-org-act="dec">−</button>
          <span class="org-row-count">${count} шт</span>
          <button type="button" class="qty-btn" data-org-act="inc">+</button>
          <div class="org-mini-cells">${minis}</div>
          ${state.orgGridRows.length > 1 ? '<button type="button" class="btn-link" data-org-act="del" title="Удалить ряд">×</button>' : ''}
        </div>
      `;
    })
    .join('');
}

function setCellNamingUI(naming) {
  state.cellNaming = naming === 'seq' ? 'seq' : 'grid';
  $('cellNamingControl').querySelectorAll('.seg-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.naming === state.cellNaming);
  });
}

function renderPresetDropdown() {
  const opts = state.storagePresets.map((p) => ({ value: p.id, label: p.name }));
  renderDropdownOptions('storagePresetDropdown', opts, '', '— выбрать шаблон —', (val) => {
    const p = state.storagePresets.find((x) => x.id === val);
    if (!p) return;
    state.orgGridRows = [...p.grid_rows];
    if (!$('storageName').value.trim()) $('storageName').value = p.name.split('(')[0].trim();
    renderOrgBuilder();
  });
}

function setStorageTypeUI(type) {
  state.storageType = type;
  $('storageTypeControl').querySelectorAll('.seg-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.type === type);
  });
  const isOrg = type === 'organizer';
  $('rackDimsRow').classList.toggle('hidden', isOrg);
  $('organizerBuilderWrap').classList.toggle('hidden', !isOrg);
  if (isOrg) {
    renderPresetDropdown();
    renderOrgBuilder();
    setCellNamingUI(state.cellNaming);
  }
}

function openStorageModal(storage = null) {
  if (storage) {
    $('storageModalTitle').textContent = 'Редактировать место';
    $('storageEditId').value = storage.id;
    $('storageName').value = storage.name;
    $('storageRows').value = storage.rows || 4;
    $('storageNotes').value = storage.notes || '';
    state.orgGridRows =
      Array.isArray(storage.grid_rows) && storage.grid_rows.length
        ? [...storage.grid_rows]
        : [8, 8, 8, 8, 4, 4, 4];
    state.cellNaming = storage.cell_naming || 'grid';
    $('storageTypeControl').classList.add('hidden');
    $('deleteStorageBtn').classList.remove('hidden');
    setStorageTypeUI(storage.type || 'rack');
  } else {
    $('storageModalTitle').textContent = 'Новый стеллаж / органайзер';
    $('storageEditId').value = '';
    $('storageForm').reset();
    $('storageRows').value = 4;
    state.orgGridRows = [8, 8, 8, 8, 4, 4, 4];
    state.cellNaming = 'grid';
    $('storageTypeControl').classList.remove('hidden');
    $('deleteStorageBtn').classList.add('hidden');
    setStorageTypeUI('rack');
  }
  $('storageModalBackdrop').classList.remove('hidden');
  setTimeout(() => $('storageName').focus(), 40);
}

function closeStorageModal() {
  $('storageModalBackdrop').classList.add('hidden');
}

async function saveStorage(e) {
  e.preventDefault();
  const id = $('storageEditId').value;
  const isOrg = state.storageType === 'organizer';
  const payload = {
    name: $('storageName').value.trim(),
    type: state.storageType,
    rows: isOrg ? state.orgGridRows.length : Number($('storageRows').value) || 4,
    grid_rows: isOrg ? state.orgGridRows : undefined,
    cell_naming: isOrg ? state.cellNaming : 'grid',
    notes: $('storageNotes').value.trim(),
  };

  try {
    if (id) {
      await api(`/api/storages/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      toast('Сохранено');
    } else {
      await api('/api/storages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      toast('Место хранения создано');
    }
    closeStorageModal();
    await loadStorages();
  } catch (err) {
    toast(err.message, true);
  }
}

async function deleteStorage() {
  const id = $('storageEditId').value;
  if (!id || !confirm('Удалить стеллаж/органайзер? Позиции останутся на складе, но отвяжутся от него.')) return;
  try {
    await api(`/api/storages/${id}`, { method: 'DELETE' });
    toast('Удалено');
    closeStorageModal();
    await loadStorages();
  } catch (err) {
    toast(err.message, true);
  }
}

// ─── Выбор стеллажа и ячейки внутри формы позиции ───────────────────────────
function renderFormStorageControls() {
  const options = state.storages.map((s) => ({
    value: String(s.id),
    label: `${s.name} (${s.type === 'organizer' ? 'органайзер' : 'стеллаж'})`,
    count: s.totalItems || null,
  }));

  renderDropdownOptions('itemStorageDropdown', options, state.formStorageId, 'Вручную (текстом)', (val) => {
    state.formStorageId = val;
    const st = state.storages.find((s) => String(s.id) === String(val));
    state.formCellLabel = st?.cells?.[0] || '';
    renderFormStorageControls();
  });

  const st = state.storages.find((s) => String(s.id) === String(state.formStorageId));
  if (st) {
    $('itemManualLocationWrap').classList.add('hidden');
    $('itemCellPickerWrap').classList.remove('hidden');
    $('itemCellPicker').innerHTML = st.cells
      .map(
        (c) =>
          `<button type="button" class="cell-pick-btn${c === state.formCellLabel ? ' active' : ''}" data-pick-cell="${escapeHtml(c)}">${escapeHtml(c)}</button>`
      )
      .join('');
  } else {
    $('itemManualLocationWrap').classList.remove('hidden');
    $('itemCellPickerWrap').classList.add('hidden');
  }
}

// ─── Дровер создания / редактирования и пакетный режим ИИ ────────────────────
function showSingleFormMode() {
  $('itemForm').classList.remove('hidden');
  $('aiBatchPanel').classList.add('hidden');
}

function renderBatchStorageControls() {
  const options = state.storages.map((s) => ({
    value: String(s.id),
    label: `${s.name} (${s.type === 'organizer' ? 'органайзер' : 'стеллаж'})`,
    count: s.totalItems || null,
  }));

  renderDropdownOptions('batchStorageDropdown', options, state.batchStorageId, 'Вручную (текстом)', (val) => {
    state.batchStorageId = val;
    const st = state.storages.find((s) => String(s.id) === String(val));
    state.batchCellLabel = st?.cells?.[0] || '';
    if (st) {
      state.batchItems.forEach((it) => {
        it.storage_id = st.id;
        it.cell_label = state.batchCellLabel;
        it.location = state.batchCellLabel ? `${st.name} · ${state.batchCellLabel}` : st.name;
      });
      renderBatchList();
    }
    renderBatchStorageControls();
  });

  const st = state.storages.find((s) => String(s.id) === String(state.batchStorageId));
  if (st) {
    $('batchManualLocationWrap').classList.add('hidden');
    $('batchCellPickerWrap').classList.remove('hidden');
    $('batchCellPicker').innerHTML = st.cells
      .map(
        (c) =>
          `<button type="button" class="cell-pick-btn${c === state.batchCellLabel ? ' active' : ''}" data-batch-cell="${escapeHtml(c)}">${escapeHtml(c)}</button>`
      )
      .join('');
  } else {
    $('batchManualLocationWrap').classList.remove('hidden');
    $('batchCellPickerWrap').classList.add('hidden');
  }
}

function showBatchMode(items) {
  state.batchStorageId = state.formStorageId || '';
  state.batchCellLabel = state.formCellLabel || '';

  state.batchItems = items.map((it) => ({
    checked: true,
    name: it.name || '',
    category: it.category || '',
    quantity: it.quantity || 1,
    unit: it.unit || 'шт',
    tags: it.tags || '',
    notes: it.notes || '',
    location: state.batchStorageId
      ? (() => {
          const st = state.storages.find((s) => String(s.id) === String(state.batchStorageId));
          return st ? (state.batchCellLabel ? `${st.name} · ${state.batchCellLabel}` : st.name) : '';
        })()
      : $('itemLocation').value.trim(),
    storage_id: state.batchStorageId || null,
    cell_label: state.batchCellLabel || '',
  }));

  $('itemForm').classList.add('hidden');
  $('aiBatchPanel').classList.remove('hidden');
  renderBatchStorageControls();
  renderBatchList();
}

function renderBatchList() {
  const checkedCount = state.batchItems.filter((x) => x.checked && x.name.trim()).length;
  $('batchTitle').textContent = `Найдено позиций: ${state.batchItems.length}`;
  $('saveBatchBtn').textContent = `Создать выбранные (${checkedCount})`;
  $('saveBatchBtn').disabled = checkedCount === 0;

  $('batchCardsList').innerHTML = state.batchItems
    .map(
      (it, idx) => `
      <div class="batch-card${it.checked ? '' : ' unchecked'}" data-bidx="${idx}">
        <div class="batch-card-top">
          <input type="checkbox" data-bfield="checked" ${it.checked ? 'checked' : ''} />
          <input type="text" data-bfield="name" value="${escapeHtml(it.name)}" placeholder="Название" />
        </div>
        <div class="batch-card-grid">
          <input type="number" min="0" step="any" data-bfield="quantity" value="${it.quantity}" title="Количество" />
          <input type="text" data-bfield="unit" value="${escapeHtml(it.unit)}" placeholder="шт" title="Единица" />
          <input type="text" data-bfield="category" value="${escapeHtml(it.category)}" list="categoriesDatalist" placeholder="Категория" />
          <input type="text" data-bfield="location" value="${escapeHtml(it.location)}" list="locationsDatalist" placeholder="Где лежит" />
        </div>
        <input class="batch-card-notes" type="text" data-bfield="notes" value="${escapeHtml(it.notes)}" placeholder="Заметки / характеристики" />
      </div>
    `
    )
    .join('');
}

async function openDrawer(item = null, presetStorage = null) {
  if (!state.storages.length) {
    try {
      const d = await api('/api/storages');
      state.storages = d.storages || [];
    } catch {
      // ignore
    }
  }

  state.selectedFile = null;
  state.removePhoto = false;
  $('aiStatus').classList.add('hidden');
  $('aiStatus').classList.remove('error');
  $('photoInput').value = '';
  showSingleFormMode();

  if (item) {
    $('drawerTitle').textContent = 'Редактировать позицию';
    $('itemId').value = item.id;
    $('itemName').value = item.name || '';
    $('itemLocation').value = item.location || '';
    $('itemCategory').value = item.category || '';
    $('itemQuantity').value = item.quantity ?? 1;
    $('itemUnit').value = item.unit || 'шт';
    $('itemTags').value = item.tags || '';
    $('itemNotes').value = item.notes || '';
    state.formStorageId = item.storage_id ? String(item.storage_id) : '';
    state.formCellLabel = item.cell_label || '';
    $('deleteItemBtn').classList.remove('hidden');

    if (item.photo_path) {
      setPhotoPreview(item.photo_path, true);
    } else {
      clearPhotoPreview();
    }
  } else {
    $('drawerTitle').textContent = 'Новая позиция';
    $('itemId').value = '';
    $('itemForm').reset();
    $('itemQuantity').value = 1;
    $('itemUnit').value = 'шт';
    state.formStorageId = presetStorage?.storageId ? String(presetStorage.storageId) : '';
    state.formCellLabel = presetStorage?.cellLabel || '';
    $('deleteItemBtn').classList.add('hidden');
    clearPhotoPreview();
  }

  renderFormStorageControls();
  $('itemDrawerBackdrop').classList.remove('hidden');
  setTimeout(() => $('itemName').focus(), 40);
}

function closeDrawer() {
  $('itemDrawerBackdrop').classList.add('hidden');
}

function setPhotoPreview(src, fromServer = false) {
  $('photoPreview').src = src;
  $('photoPreview').classList.remove('hidden');
  $('photoPlaceholder').classList.add('hidden');
  $('removePhotoBtn').classList.remove('hidden');
  $('recognizeBtn').disabled = false;
  if (!fromServer) state.removePhoto = false;
}

function clearPhotoPreview() {
  state.selectedFile = null;
  $('photoPreview').src = '';
  $('photoPreview').classList.add('hidden');
  $('photoPlaceholder').classList.remove('hidden');
  $('removePhotoBtn').classList.add('hidden');
  $('recognizeBtn').disabled = true;
}

function handleChosenFile(file) {
  if (!file || !file.type.startsWith('image/')) {
    toast('Выберите файл изображения', true);
    return;
  }
  state.selectedFile = file;
  state.removePhoto = false;
  const reader = new FileReader();
  reader.onload = () => setPhotoPreview(reader.result);
  reader.readAsDataURL(file);
}

function compressImageForAi(srcUrl, maxSide = 1600) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL('image/jpeg', 0.9));
    };
    img.onerror = () => reject(new Error('Не удалось прочитать изображение'));
    img.src = srcUrl;
  });
}

async function recognizeCurrentPhoto() {
  const src = $('photoPreview').src;
  if (!src) return;

  const statusEl = $('aiStatus');
  const btn = $('recognizeBtn');
  btn.disabled = true;
  $('recognizeBtnText').textContent = 'Распознаю…';
  statusEl.className = 'ai-status';
  statusEl.textContent = 'Отправляю фото в ИИ…';
  statusEl.classList.remove('hidden');

  try {
    const imageBase64 = await compressImageForAi(src);
    const hint = $('itemName').value.trim();
    const res = await api('/api/ai/recognize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64, hint }),
    });

    const items = Array.isArray(res.items) && res.items.length ? res.items : [res.suggestion].filter(Boolean);
    if (items.length > 1 && !$('itemId').value) {
      statusEl.textContent = `Распознано позиций: ${items.length}. Проверьте карточки ниже.`;
      showBatchMode(items);
    } else if (items[0]) {
      const s = items[0];
      showSingleFormMode();
      if (s.name) $('itemName').value = s.name;
      if (s.category) $('itemCategory').value = s.category;
      if (s.quantity) $('itemQuantity').value = s.quantity;
      if (s.unit) $('itemUnit').value = s.unit;
      if (s.tags) $('itemTags').value = s.tags;
      if (s.notes) $('itemNotes').value = s.notes;
      statusEl.textContent = 'Готово! Проверьте поля и выберите место.';
    }
  } catch (err) {
    statusEl.className = 'ai-status error';
    statusEl.textContent = err.message;
  } finally {
    btn.disabled = false;
    $('recognizeBtnText').textContent = 'Распознать ИИ';
  }
}

async function saveItem(e) {
  e.preventDefault();
  const id = $('itemId').value;
  const formData = new FormData();
  formData.append('name', $('itemName').value.trim());
  formData.append('location', $('itemLocation').value.trim());
  formData.append('storage_id', state.formStorageId || '');
  formData.append('cell_label', state.formStorageId ? state.formCellLabel || '' : '');
  formData.append('category', $('itemCategory').value.trim());
  formData.append('quantity', $('itemQuantity').value || '1');
  formData.append('unit', $('itemUnit').value.trim() || 'шт');
  formData.append('tags', $('itemTags').value.trim());
  formData.append('notes', $('itemNotes').value.trim());

  if (state.selectedFile) {
    formData.append('photo', state.selectedFile);
  } else if (state.removePhoto) {
    formData.append('remove_photo', '1');
  }

  try {
    $('saveItemBtn').disabled = true;
    if (id) {
      await api(`/api/items/${id}`, { method: 'PATCH', body: formData });
      toast('Позиция обновлена');
    } else {
      await api('/api/items', { method: 'POST', body: formData });
      toast('Позиция добавлена');
    }
    closeDrawer();
    if (state.tab === 'places') await loadStorages();
    else await loadItems();
  } catch (err) {
    toast(err.message, true);
  } finally {
    $('saveItemBtn').disabled = false;
  }
}

async function saveBatchItems() {
  const selected = state.batchItems.filter((x) => x.checked && x.name.trim());
  if (!selected.length) return;

  const formData = new FormData();
  formData.append('items', JSON.stringify(selected));
  formData.append('attach_photo', $('batchAttachPhoto').checked ? '1' : '0');
  if (state.selectedFile && $('batchAttachPhoto').checked) {
    formData.append('photo', state.selectedFile);
  }

  try {
    $('saveBatchBtn').disabled = true;
    const { items } = await api('/api/items/batch', { method: 'POST', body: formData });
    toast(`Создано карточек: ${items.length}`);
    closeDrawer();
    if (state.tab === 'places') await loadStorages();
    else await loadItems();
  } catch (err) {
    toast(err.message, true);
  } finally {
    $('saveBatchBtn').disabled = false;
  }
}

async function deleteCurrentItem() {
  const id = $('itemId').value;
  if (!id || !confirm('Удалить эту позицию?')) return;
  try {
    await api(`/api/items/${id}`, { method: 'DELETE' });
    toast('Удалено');
    closeDrawer();
    if (state.tab === 'places') await loadStorages();
    else await loadItems();
  } catch (err) {
    toast(err.message, true);
  }
}

// ─── Настройки ИИ ────────────────────────────────────────────────────────────
const PROVIDER_OPTIONS = [
  { value: 'opencode_go', label: 'OpenCode Go (opencode.ai/zen/go/v1)' },
  { value: 'polza', label: 'Polza.ai (polza.ai/api/v1)' },
  { value: 'custom', label: 'Другой (OpenAI-compatible)' },
];

function renderProviderDropdown() {
  renderDropdownOptions('providerDropdown', PROVIDER_OPTIONS, state.provider, null, (val) => {
    state.provider = val;
    renderProviderDropdown();
    onProviderChange();
  });
}

async function openSettingsModal() {
  try {
    const s = await api('/api/settings');
    state.settings = s;
    state.provider = s.provider || 'opencode_go';
    renderProviderDropdown();
    $('aiBaseUrl').value = s.baseUrl || '';
    $('aiModel').value = s.model || '';
    $('aiApiKey').value = '';
    $('aiKeyBadge').textContent = s.hasApiKey ? `сохранён (${s.apiKeyMasked})` : '';
    $('clearKeyBtn').classList.toggle('hidden', !s.hasApiKey);
    $('modelsStatus').textContent = '';
    $('settingsModalBackdrop').classList.remove('hidden');
  } catch (err) {
    toast(err.message, true);
  }
}

function closeSettingsModal() {
  $('settingsModalBackdrop').classList.add('hidden');
}

function onProviderChange() {
  const presets = state.settings?.presets || {};
  const p = presets[state.provider];
  if (p) {
    if (p.baseUrl) $('aiBaseUrl').value = p.baseUrl;
    if (p.defaultModel) $('aiModel').value = p.defaultModel;
  }
}

async function loadAiModels() {
  const status = $('modelsStatus');
  status.textContent = 'Загрузка списка моделей…';
  try {
    const { models } = await api('/api/ai/models', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        baseUrl: $('aiBaseUrl').value.trim(),
        apiKey: $('aiApiKey').value.trim(),
      }),
    });
    $('aiModelsDatalist').innerHTML = models.map((m) => `<option value="${escapeHtml(m)}"></option>`).join('');
    status.textContent = models.length ? `Загружено моделей: ${models.length} (выберите из списка в поле)` : 'Список пуст';
  } catch (err) {
    status.textContent = err.message;
  }
}

async function saveSettings(e) {
  e.preventDefault();
  try {
    const payload = {
      provider: state.provider,
      baseUrl: $('aiBaseUrl').value.trim(),
      model: $('aiModel').value.trim(),
      apiKey: $('aiApiKey').value.trim(),
    };
    await api('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    toast('Настройки ИИ сохранены');
    closeSettingsModal();
  } catch (err) {
    toast(err.message, true);
  }
}

async function clearApiKey() {
  try {
    await api('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clearApiKey: true }),
    });
    $('aiKeyBadge').textContent = '';
    $('clearKeyBtn').classList.add('hidden');
    toast('API-ключ удалён');
  } catch (err) {
    toast(err.message, true);
  }
}

// ─── События ─────────────────────────────────────────────────────────────────
function bindEvents() {
  $('tabItemsBtn').addEventListener('click', () => switchTab('items'));
  $('tabPlacesBtn').addEventListener('click', () => switchTab('places'));

  let searchTimer;
  $('searchInput').addEventListener('input', (e) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.q = e.target.value.trim();
      loadItems();
    }, 150);
  });

  setupDropdownTrigger('locationDropdown');
  setupDropdownTrigger('categoryDropdown');
  setupDropdownTrigger('providerDropdown');
  setupDropdownTrigger('itemStorageDropdown');
  setupDropdownTrigger('batchStorageDropdown');
  setupDropdownTrigger('storagePresetDropdown');
  document.addEventListener('click', () => closeAllDropdowns());

  $('resetFiltersBtn').addEventListener('click', resetFilters);

  const updateViewButtons = () => {
    $('viewListBtn').classList.toggle('active', state.view === 'list');
    $('viewGridBtn').classList.toggle('active', state.view === 'grid');
  };
  updateViewButtons();

  $('viewListBtn').addEventListener('click', () => {
    state.view = 'list';
    localStorage.setItem('mysklad_view', 'list');
    updateViewButtons();
    renderItems();
  });

  $('viewGridBtn').addEventListener('click', () => {
    state.view = 'grid';
    localStorage.setItem('mysklad_view', 'grid');
    updateViewButtons();
    renderItems();
  });

  // Клики по таблице / сетке позиций
  $('itemsContainer').addEventListener('click', (e) => {
    const zoomImg = e.target.closest('[data-zoom]');
    if (zoomImg) {
      e.stopPropagation();
      $('lightboxImg').src = zoomImg.dataset.zoom;
      $('lightbox').classList.remove('hidden');
      return;
    }

    const qtyBtn = e.target.closest('.qty-btn');
    if (qtyBtn) {
      e.stopPropagation();
      changeQuantity(Number(qtyBtn.dataset.id), Number(qtyBtn.dataset.delta));
      return;
    }

    const row = e.target.closest('[data-id]');
    if (row && !e.target.closest('[data-qty-wrap]')) {
      const item = state.items.find((x) => x.id === Number(row.dataset.id));
      if (item) openDrawer(item);
    }
  });

  // Клики по вкладке Места
  $('addStorageBtn').addEventListener('click', () => openStorageModal());
  $('storagesContainer').addEventListener('click', (e) => {
    const editBtn = e.target.closest('[data-edit-storage]');
    if (editBtn) {
      const st = state.storages.find((s) => s.id === Number(editBtn.dataset.editStorage));
      if (st) openStorageModal(st);
      return;
    }
    const cellBtn = e.target.closest('[data-cell]');
    if (cellBtn) {
      showCellContents(Number(cellBtn.dataset.storageId), cellBtn.dataset.cell);
    }
  });

  // Модалка стеллажа / органайзера
  $('storageTypeControl').addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (btn) setStorageTypeUI(btn.dataset.type);
  });
  $('cellNamingControl').addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (btn) setCellNamingUI(btn.dataset.naming);
  });
  $('addOrgRowBtn').addEventListener('click', () => {
    if (state.orgGridRows.length >= 26) return;
    state.orgGridRows.push(4);
    renderOrgBuilder();
  });
  $('orgRowsList').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-org-act]');
    const row = e.target.closest('[data-ridx]');
    if (!btn || !row) return;
    const idx = Number(row.dataset.ridx);
    const act = btn.dataset.orgAct;
    if (act === 'dec') state.orgGridRows[idx] = Math.max(1, state.orgGridRows[idx] - 1);
    else if (act === 'inc') state.orgGridRows[idx] = Math.min(24, state.orgGridRows[idx] + 1);
    else if (act === 'del' && state.orgGridRows.length > 1) state.orgGridRows.splice(idx, 1);
    renderOrgBuilder();
  });
  $('closeStorageModalBtn').addEventListener('click', closeStorageModal);
  $('cancelStorageBtn').addEventListener('click', closeStorageModal);
  $('storageModalBackdrop').addEventListener('click', (e) => {
    if (e.target === $('storageModalBackdrop')) closeStorageModal();
  });
  $('storageForm').addEventListener('submit', saveStorage);
  $('deleteStorageBtn').addEventListener('click', deleteStorage);

  // Дровер позиции
  $('addBtn').addEventListener('click', () => {
    if (state.tab === 'places' && state.activeCell) {
      openDrawer(null, state.activeCell);
    } else {
      openDrawer();
    }
  });
  $('closeDrawerBtn').addEventListener('click', closeDrawer);
  $('cancelDrawerBtn').addEventListener('click', closeDrawer);
  $('itemDrawerBackdrop').addEventListener('click', (e) => {
    if (e.target === $('itemDrawerBackdrop')) closeDrawer();
  });
  $('itemForm').addEventListener('submit', saveItem);
  $('deleteItemBtn').addEventListener('click', deleteCurrentItem);

  $('itemCellPicker').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-pick-cell]');
    if (btn) {
      state.formCellLabel = btn.dataset.pickCell;
      renderFormStorageControls();
    }
  });

  $('itemForm').addEventListener('click', (e) => {
    const chip = e.target.closest('[data-fill]');
    if (chip) {
      $(chip.dataset.fill).value = chip.dataset.val;
    }
  });

  // Пакетный режим ИИ
  $('batchBackBtn').addEventListener('click', showSingleFormMode);
  $('cancelBatchBtn').addEventListener('click', closeDrawer);
  $('saveBatchBtn').addEventListener('click', saveBatchItems);
  $('batchCellPicker').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-batch-cell]');
    if (!btn) return;
    const cell = btn.dataset.batchCell;
    state.batchCellLabel = cell;
    const st = state.storages.find((s) => String(s.id) === String(state.batchStorageId));
    if (st) {
      state.batchItems.forEach((it) => {
        it.storage_id = st.id;
        it.cell_label = cell;
        it.location = `${st.name} · ${cell}`;
      });
      renderBatchList();
    }
    renderBatchStorageControls();
  });
  $('applyGlobalLocBtn').addEventListener('click', () => {
    const loc = $('batchGlobalLocation').value.trim();
    state.batchItems.forEach((it) => {
      it.location = loc;
      it.storage_id = null;
      it.cell_label = '';
    });
    renderBatchList();
  });

  $('batchCardsList').addEventListener('input', (e) => {
    const card = e.target.closest('[data-bidx]');
    if (!card) return;
    const idx = Number(card.dataset.bidx);
    const field = e.target.dataset.bfield;
    if (!field || !state.batchItems[idx]) return;
    if (field === 'checked') {
      state.batchItems[idx].checked = e.target.checked;
      renderBatchList();
    } else if (field === 'quantity') {
      state.batchItems[idx].quantity = Number(e.target.value) || 0;
    } else {
      state.batchItems[idx][field] = e.target.value;
      if (field === 'location') {
        state.batchItems[idx].storage_id = null;
        state.batchItems[idx].cell_label = '';
      }
      if (field === 'name') {
        const cnt = state.batchItems.filter((x) => x.checked && x.name.trim()).length;
        $('saveBatchBtn').textContent = `Создать выбранные (${cnt})`;
        $('saveBatchBtn').disabled = cnt === 0;
      }
    }
  });

  // Фото
  $('photoDropzone').addEventListener('click', () => $('photoInput').click());
  $('pickPhotoBtn').addEventListener('click', () => $('photoInput').click());
  $('photoInput').addEventListener('change', (e) => {
    if (e.target.files?.[0]) handleChosenFile(e.target.files[0]);
  });
  $('removePhotoBtn').addEventListener('click', () => {
    state.removePhoto = true;
    clearPhotoPreview();
  });
  $('recognizeBtn').addEventListener('click', recognizeCurrentPhoto);

  const dz = $('photoDropzone');
  dz.addEventListener('dragover', (e) => {
    e.preventDefault();
    dz.classList.add('dragover');
  });
  dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
  dz.addEventListener('drop', (e) => {
    e.preventDefault();
    dz.classList.remove('dragover');
    if (e.dataTransfer?.files?.[0]) handleChosenFile(e.dataTransfer.files[0]);
  });

  document.addEventListener('paste', (e) => {
    if ($('itemDrawerBackdrop').classList.contains('hidden')) return;
    const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'));
    if (item) {
      e.preventDefault();
      handleChosenFile(item.getAsFile());
    }
  });

  // Настройки
  $('settingsBtn').addEventListener('click', openSettingsModal);
  $('closeSettingsBtn').addEventListener('click', closeSettingsModal);
  $('cancelSettingsBtn').addEventListener('click', closeSettingsModal);
  $('settingsModalBackdrop').addEventListener('click', (e) => {
    if (e.target === $('settingsModalBackdrop')) closeSettingsModal();
  });
  $('loadModelsBtn').addEventListener('click', loadAiModels);
  $('settingsForm').addEventListener('submit', saveSettings);
  $('clearKeyBtn').addEventListener('click', clearApiKey);

  $('lightbox').addEventListener('click', () => $('lightbox').classList.add('hidden'));

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeAllDropdowns();
      $('lightbox').classList.add('hidden');
      closeDrawer();
      closeSettingsModal();
      closeStorageModal();
      return;
    }
    const tag = document.activeElement?.tagName;
    if (e.key === '/' && state.tab === 'items' && tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
      e.preventDefault();
      $('searchInput').focus();
    }
  });
}

bindEvents();
loadItems().catch((err) => toast(err.message, true));
