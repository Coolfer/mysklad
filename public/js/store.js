// ─── Кэш справочников: категории и места ────────────────────────────────────
import { api } from './api.js';

const LS = {
  get: (k, def = null) => {
    try {
      const v = localStorage.getItem('mysklad.' + k);
      return v === null ? def : JSON.parse(v);
    } catch {
      return def;
    }
  },
  set: (k, v) => {
    try {
      localStorage.setItem('mysklad.' + k, JSON.stringify(v));
    } catch { /* приватный режим — просто игнорируем */ }
  }
};

export const store = {
  categories: [],
  locations: [],
  loaded: false,

  async load(force = false) {
    if (this.loaded && !force) return this;
    const [categories, locations] = await Promise.all([api.categories(), api.locations()]);
    this.categories = categories;
    this.locations = locations;
    this.loaded = true;
    return this;
  },

  invalidate() {
    this.loaded = false;
  },

  cat(id) {
    return this.categories.find((c) => c.id === Number(id)) || null;
  },

  loc(id) {
    return this.locations.find((l) => l.id === Number(id)) || null;
  },

  locByCode(code) {
    const c = String(code || '').toUpperCase();
    return this.locations.find((l) => l.code.toUpperCase() === c) || null;
  },

  /** Плоский список мест в порядке дерева — для выпадающих списков. */
  locationOptions({ onlyContainers = false } = {}) {
    const byParent = new Map();
    for (const l of this.locations) {
      const key = l.parent_id || 0;
      if (!byParent.has(key)) byParent.set(key, []);
      byParent.get(key).push(l);
    }
    for (const list of byParent.values()) {
      list.sort((a, b) => a.sort_order - b.sort_order || a.segment.localeCompare(b.segment, 'ru'));
    }
    const out = [];
    const walk = (parentId, depth) => {
      for (const l of byParent.get(parentId) || []) {
        if (!onlyContainers || l.kind !== 'zone') {
          out.push({ ...l, depth, indent: '  '.repeat(depth) });
        }
        walk(l.id, depth + 1);
      }
    };
    walk(0, 0);
    return out;
  },

  /** Человекочитаемое имя места: «M1-C3 · Резисторы 0805». */
  locTitle(l) {
    if (!l) return '';
    return l.name ? `${l.code} · ${l.name}` : l.code;
  },

  // Последние использованные значения — чтобы быстрый ввод не спрашивал одно и то же
  get lastLocationId() {
    return LS.get('lastLocationId', null);
  },
  set lastLocationId(v) {
    LS.set('lastLocationId', v);
  },
  get lastCategoryId() {
    return LS.get('lastCategoryId', null);
  },
  set lastCategoryId(v) {
    LS.set('lastCategoryId', v);
  },
  get theme() {
    return LS.get('theme', 'dark');
  },
  set theme(v) {
    LS.set('theme', v);
    document.documentElement.dataset.theme = v;
  },
  get labelSize() {
    return LS.get('labelSize', { w: 50, h: 20 });
  },
  set labelSize(v) {
    LS.set('labelSize', v);
  }
};
