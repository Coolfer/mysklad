// ─── Обёртка над REST API ───────────────────────────────────────────────────
import { toast } from './util.js';

async function request(method, url, body) {
  const opts = { method, headers: {} };
  if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(url, opts);
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { error: text };
  }
  if (!res.ok) {
    const err = new Error((data && data.error) || `Ошибка ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

const qs = (params = {}) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '' && v !== false) p.set(k, v);
  }
  const s = p.toString();
  return s ? '?' + s : '';
};

export const api = {
  get: (url) => request('GET', url),
  post: (url, body) => request('POST', url, body),
  put: (url, body) => request('PUT', url, body),
  del: (url) => request('DELETE', url),

  // места
  locations: (tree = false) => request('GET', '/api/locations' + qs({ tree: tree ? 1 : '' })),
  location: (id) => request('GET', '/api/locations/' + id),
  locationByCode: (code) => request('GET', '/api/locations/by-code/' + encodeURIComponent(code)),
  createLocation: (data) => request('POST', '/api/locations', data),
  updateLocation: (id, data) => request('PUT', '/api/locations/' + id, data),
  deleteLocation: (id, force) => request('DELETE', '/api/locations/' + id + (force ? '?force=1' : '')),
  rebuildCells: (id, data) => request('POST', `/api/locations/${id}/cells`, data),
  suggestSegment: (parentId, kind) => request('GET', `/api/locations/${parentId || 0}/suggest/${kind}`),

  // позиции
  items: (params) => request('GET', '/api/items' + qs(params)),
  item: (id) => request('GET', '/api/items/' + id),
  suggestItems: (q) => request('GET', '/api/items/suggest' + qs({ q })),
  createItem: (data) => request('POST', '/api/items', data),
  updateItem: (id, data) => request('PUT', '/api/items/' + id, data),
  deleteItem: (id) => request('DELETE', '/api/items/' + id),

  // остатки
  adjust: (data) => request('POST', '/api/stock/adjust', data),
  move: (data) => request('POST', '/api/stock/move', data),
  countStock: (data) => request('POST', '/api/stock/count', data),
  movements: (params) => request('GET', '/api/stock/movements' + qs(params)),

  // справочники и сервис
  categories: () => request('GET', '/api/categories'),
  createCategory: (data) => request('POST', '/api/categories', data),
  updateCategory: (id, data) => request('PUT', '/api/categories/' + id, data),
  deleteCategory: (id, force) => request('DELETE', '/api/categories/' + id + (force ? '?force=1' : '')),
  stats: () => request('GET', '/api/stats'),
  presets: () => request('GET', '/api/presets'),
  resolve: (code) => request('GET', '/api/resolve' + qs({ code })),
  settings: () => request('GET', '/api/settings'),
  saveSettings: (data) => request('PUT', '/api/settings', data),
  restore: (dump) => request('POST', '/api/restore', dump),
  kinds: () => request('GET', '/api/locations/kinds')
};

/** Загрузка фото: multipart, поэтому мимо обычной JSON-обёртки. */
export async function uploadPhoto(file) {
  const form = new FormData();
  form.append('file', file);
  const res = await fetch('/api/upload', { method: 'POST', body: form });
  let data = null;
  try {
    data = await res.json();
  } catch { /* тело может быть пустым */ }
  if (!res.ok) throw new Error((data && data.error) || 'Не удалось загрузить фото');
  return data.url;
}

/** Выполнить запрос, показав ошибку пользователю вместо падения. */
export async function guard(promise, message) {
  try {
    return await promise;
  } catch (e) {
    toast(message ? `${message}: ${e.message}` : e.message, 'err', 4000);
    throw e;
  }
}
