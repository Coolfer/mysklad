// ─── Icon System (Lucide SVGs) ──────────────────────────────────────────────────
const ICON_PATHS = {
  box: '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line>',
  search: '<circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line>',
  tag: '<path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"></path><line x1="7" y1="7" x2="7.01" y2="7"></line>',
  plus: '<line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line>',
  settings: '<circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path>',
  pencil: '<path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"></path><path d="m15 5 4 4"></path>',
  printer: '<polyline points="6 9 6 2 18 2 18 9"></polyline><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path><rect x="6" y="14" width="12" height="8"></rect>',
  trash: '<polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line>',
  mapPin: '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle>',
  x: '<line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line>',
  logOut: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line>',
  check: '<polyline points="20 6 9 17 4 12"></polyline>',
  arrowLeft: '<line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline>',
  chevronDown: '<polyline points="6 9 12 15 18 9"></polyline>',
  sparkles: '<path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"></path>',
  alertCircle: '<circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line>',
  qrCode: '<rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect><line x1="7" y1="7" x2="7.01" y2="7"></line><line x1="17" y1="7" x2="17.01" y2="7"></line><line x1="17" y1="17" x2="17.01" y2="17"></line><line x1="7" y1="17" x2="7.01" y2="17"></line>',
  undo: '<path d="M3 7v6h6"></path><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"></path>',
  // Dynamic category SVGs
  zap: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon>',
  lightbulb: '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .6 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"></path><line x1="9" y1="18" x2="15" y2="18"></line><line x1="10" y1="22" x2="14" y2="22"></line>',
  plug: '<path d="M12 2v5M9 22.5c0-1.7 1.3-3 3-3s3 1.3 3 3M10 7h4v4c0 1.7-1.3 3-3 3s-3-1.3-3-3V7Z"></path><path d="M19 8v2a7 7 0 0 1-14 0V8"></path>',
  puzzle: '<path d="M12 22v-4h3c1.65 0 3-1.35 3-3V12h4v-3h-4V6c0-1.65-1.35-3-3-3H12V0H9v3H6c-1.65 0-3 1.35-3 3v3H0v3h3v3c0 1.65 1.35 3 3 3h3v4h3z"></path>',
  activity: '<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"></polyline>',
  palette: '<path d="M12 22C17.52 22 22 17.52 22 12C22 6.47 17.52 2 12 2C6.47 2 2 6.47 2 12C2 14.72 3.09 17.19 4.85 19c.49.5.39 1.3-.13 1.73-.57.47-1.33.73-2.13.73-.33 0-.6.27-.6.6 0 0 .01-.05 10-.05Z"></path><circle cx="7.5" cy="10.5" r="1.5"></circle><circle cx="11.5" cy="7.5" r="1.5"></circle><circle cx="16.5" cy="9.5" r="1.5"></circle>',
  brush: '<path d="m12 22 1-1c1.4-1.4 2.4-3.2 3-5.2L18 9l-5-5-6.8 2C4.2 7 2.5 8.7 1.1 10.7L1 11M18 9l3-3-5-5-3 3"></path>',
  wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"></path>',
  nut: '<path d="M12 2 2 7v10l10 5 10-5V7L12 2zm0 14a4 4 0 1 1 0-8 4 4 0 0 1 0 8z"></path>',
  bucket: '<path d="M12 22a7 7 0 0 0 7-7V9H5v6a7 7 0 0 0 7 7zM5 9V7a3 3 0 0 1 6 0v2M13 7a3 3 0 0 1 6 0v2"></path>',
  spiral: '<path d="M12 2a10 10 0 1 0 10 10H12a2 2 0 1 1 2 2h3a5 5 0 1 0-5-5"></path>',
  resistor: '<rect x="2" y="9" width="20" height="6" rx="2"></rect><path d="M9 9v6M15 9v6M2 12H0M22 12h2"></path>',
  wifi: '<path d="M5 12.55a11 11 0 0 1 14.08 0M1.42 9a16 16 0 0 1 21.16 0M8.59 16.11a6 6 0 0 1 6.82 0M12 20h.01"></path>',
  triangle: '<polygon points="12 2 22 22 2 22 12 2"></polygon>'
};

const EMOJI_ICON_MAP = {
  '🔧': 'wrench',
  '🪣': 'bucket',
  '🖌️': 'brush',
  '🎨': 'palette',
  '📦': 'box',
  '📡': 'wifi',
  '▱': 'resistor',
  '⚡': 'zap',
  '💡': 'lightbulb',
  '🔺': 'triangle',
  '🔌': 'plug',
  '🧩': 'puzzle',
  '〰️': 'activity',
  '🌀': 'spiral',
  '⚙️': 'settings',
  '🔩': 'nut',
  '🖨️': 'printer'
};

function getIconSvg(name, extraClasses = '') {
  const mappedName = EMOJI_ICON_MAP[name] || name;
  const paths = ICON_PATHS[mappedName];
  if (!paths) {
    // If name is not a known Lucide key, render it as fallback text/emoji
    return `<span class="emoji-fallback ${extraClasses}">${name || ''}</span>`;
  }
  return `<svg class="lucide lucide-${mappedName} ${extraClasses}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
}

// ─── Shared Utilities ─────────────────────────────────────────────────────────

function escHtml(str) {
  if (!str) return '';
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function pluralize(n, one, few, many) {
  const abs = Math.abs(n) % 100, last = abs % 10;
  if (abs >= 11 && abs <= 19) return many;
  if (last === 1) return one;
  if (last >= 2 && last <= 4) return few;
  return many;
}

function showToast(msg, type = 'success') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = msg;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 3100);
}

// ─── Custom Select ─────────────────────────────────────────────────────────────
/**
 * Fully styled dropdown replacing native <select>.
 * @param {string|Element} containerOrId - wrapper element or its id
 * @param {Array<{value, label, icon?}>} options
 * @param {string} selectedValue
 * @param {Function} onChange  called with (value, option)
 * @param {string} placeholder
 */
class CustomSelect {
  constructor(containerOrId, options, selectedValue, onChange, placeholder = '— выбрать —') {
    this.el = typeof containerOrId === 'string'
      ? document.getElementById(containerOrId) : containerOrId;
    this.options = options;
    this.value = selectedValue;
    this.onChange = onChange;
    this.placeholder = placeholder;
    this.isOpen = false;
    this._outsideClick = (e) => { if (!this.el.contains(e.target)) this.close(); };
    document.addEventListener('mousedown', this._outsideClick);
    this.render();
  }

  getValue() { return this.value; }

  setValue(val, silent = false) {
    this.value = val;
    this.isOpen = false;
    this.render();
    if (!silent && this.onChange) this.onChange(val, this.options.find(o => String(o.value) === String(val)));
  }

  setOptions(options, newValue) {
    this.options = options;
    if (newValue !== undefined) this.value = newValue;
    this.render();
  }

  open()  { this.isOpen = true;  this.render(); }
  close() { this.isOpen = false; this.render(); }

  destroy() {
    document.removeEventListener('mousedown', this._outsideClick);
    if (this.el) this.el.innerHTML = '';
  }

  render() {
    const sel = this.options.find(o => String(o.value) === String(this.value));
    const triggerInner = sel
      ? `<span style="display:flex;align-items:center;gap:7px;">${sel.icon ? `<span>${getIconSvg(sel.icon)}</span>` : ''}<span>${escHtml(sel.label)}</span></span>`
      : `<span class="cst-placeholder">${escHtml(this.placeholder)}</span>`;

    const wrapper = document.createElement('div');
    wrapper.className = `custom-select-wrapper${this.isOpen ? ' open' : ''}`;

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'custom-select-trigger';
    trigger.innerHTML = triggerInner + getIconSvg('chevronDown', 'cst-arrow');
    trigger.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.isOpen ? this.close() : this.open();
    });
    wrapper.appendChild(trigger);

    if (this.isOpen) {
      const dropdown = document.createElement('div');
      dropdown.className = 'custom-select-dropdown';
      this.options.forEach(opt => {
        const row = document.createElement('div');
        row.className = `custom-select-option${String(opt.value) === String(this.value) ? ' selected' : ''}`;
        row.innerHTML = `${opt.icon ? `<span>${getIconSvg(opt.icon)}</span>` : ''}<span>${escHtml(opt.label)}</span>`;
        if (String(opt.value) === String(this.value)) {
          row.innerHTML += getIconSvg('check', 'cst-check-icon');
        }
        row.addEventListener('mousedown', (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.value = opt.value;
          this.isOpen = false;
          this.render();
          this.onChange && this.onChange(opt.value, opt);
        });
        dropdown.appendChild(row);
      });
      wrapper.appendChild(dropdown);
    }

    this.el.innerHTML = '';
    this.el.appendChild(wrapper);
  }
}



// ─── Category field rendering ──────────────────────────────────────────────────

/**
 * Render form fields for a category
 * @param {Array} fields - category.fields
 * @param {Object} values - current values
 * @param {string} prefix - id prefix
 */
function renderCategoryFields(fields, values = {}, prefix = 'field') {
  if (!fields || fields.length === 0) return '<p style="color:var(--text-muted);font-size:0.85rem;">Нет полей в категории</p>';
  return fields.map(f => {
    const val = values[f.key] ?? (f.default ?? '');
    const id = `${prefix}-${f.key}`;
    let input = '';
    switch (f.type) {
      case 'textarea':
        input = `<textarea class="form-textarea" id="${id}" name="${f.key}" rows="3">${escHtml(val)}</textarea>`;
        break;
      case 'select':
        const opts = (f.options || []).map(o =>
          `<option value="${escHtml(o)}" ${o == val ? 'selected' : ''}>${escHtml(o)}</option>`).join('');
        input = `<select class="form-input" id="${id}" name="${f.key}"><option value="">— выбрать —</option>${opts}</select>`;
        break;
      case 'checkbox':
        input = `<label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
          <input type="checkbox" id="${id}" name="${f.key}" ${val ? 'checked' : ''} style="width:16px;height:16px;accent-color:var(--accent);" />
          <span style="font-size:0.9rem;">${escHtml(f.label)}</span></label>`;
        return `<div class="form-group">${input}</div>`;
      case 'number':
        input = `<input class="form-input" type="number" id="${id}" name="${f.key}" value="${escHtml(String(val))}" />`;
        break;
      default:
        input = `<input class="form-input" type="text" id="${id}" name="${f.key}" value="${escHtml(String(val))}" placeholder="${escHtml(f.label)}" autocomplete="off" />`;
    }
    return `<div class="form-group">
      <label class="form-label" for="${id}">${escHtml(f.label)}${f.required ? ' <span style="color:var(--accent)">*</span>' : ''}</label>
      ${input}
    </div>`;
  }).join('');
}

/**
 * Read field values from rendered form
 */
function readCategoryFieldValues(fields, prefix = 'field') {
  const values = {};
  (fields || []).forEach(f => {
    const el = document.getElementById(`${prefix}-${f.key}`);
    if (!el) return;
    if (f.type === 'checkbox') values[f.key] = el.checked;
    else if (f.type === 'number') values[f.key] = el.value ? parseFloat(el.value) : '';
    else values[f.key] = el.value;
  });
  return values;
}

/**
 * Render item summary chips (key fields)
 */
function renderItemChips(item, category) {
  if (!category || !category.fields || !item.fields) return '';
  const chips = category.fields
    .filter(f => item.fields[f.key] && f.type !== 'textarea')
    .slice(0, 4)
    .map(f => `<span class="item-chip">${escHtml(String(item.fields[f.key]))}</span>`)
    .join('');
  return chips ? `<div class="item-chips">${chips}</div>` : '';
}

/**
 * Get category color or fallback
 */
function catColor(category) {
  return category?.color || '#6b7280';
}

/**
 * Build location badge HTML
 */
function renderLocationBadge(location) {
  if (!location) return `<span class="badge badge-muted">${getIconSvg('alertCircle')} Не размещён</span>`;
  return `<span class="badge badge-location">${getIconSvg('mapPin')} ${escHtml(location.module_name)} · ${escHtml(location.cell_name)}</span>`;
}

// ─── SVG Icon Custom Element ───────────────────────────────────────────────────
class SvgIcon extends HTMLElement {
  connectedCallback() {
    const name = this.getAttribute('name');
    this.innerHTML = getIconSvg(name);
  }
}
customElements.define('svg-icon', SvgIcon);

// ─── Service Worker Registration ───────────────────────────────────────────────
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js')
      .then(reg => console.log('Service Worker registered', reg))
      .catch(err => console.error('Service Worker registration failed', err));
  });
}

