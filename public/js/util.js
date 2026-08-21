// ─── Мелкие помощники: DOM, уведомления, модалки ────────────────────────────
import { icon } from './icons.js';

/**
 * el('div', { class: 'card', onclick }, 'текст', el('b', {}, '!'))
 * Значения-«ничто» (null/false) в детях пропускаются — удобно для условий.
 */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
    else if (k === 'dataset') Object.assign(node.dataset, v);
    else if (k === 'html') node.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else if (k === 'value') node.value = v;
    else if (k === 'checked' || k === 'disabled' || k === 'selected') node[k] = !!v;
    else node.setAttribute(k, v);
  }
  add(node, children);
  return node;
}

function add(parent, children) {
  for (const c of children.flat(4)) {
    if (c == null || c === false || c === true) continue;
    parent.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
  return node;
}

export function mount(node, ...children) {
  clear(node);
  add(node, children);
  return node;
}

// ─── Уведомления ─────────────────────────────────────────────────────────────
export function toast(message, kind = 'ok', ms = 2600) {
  const box = document.getElementById('toasts');
  const t = el('div', { class: 'toast ' + kind }, message);
  box.append(t);
  setTimeout(() => {
    t.style.transition = 'opacity .25s ease';
    t.style.opacity = '0';
    setTimeout(() => t.remove(), 260);
  }, ms);
}

// ─── Модальные окна ──────────────────────────────────────────────────────────
/**
 * openModal({ title, body, actions, wide }) → { close }
 * body/actions — узлы или функция(close) → узел.
 */
export function openModal({ title, body, actions = [], wide = false, onClose }) {
  const back = el('div', { class: 'modal-back' });
  const close = () => {
    back.remove();
    document.removeEventListener('keydown', onKey);
    if (onClose) onClose();
  };
  const onKey = (e) => {
    if (e.key === 'Escape') close();
  };

  const content = typeof body === 'function' ? body(close) : body;
  const acts = (typeof actions === 'function' ? actions(close) : actions).filter(Boolean);

  const modal = el(
    'div',
    { class: 'modal' + (wide ? ' modal-lg' : ''), onclick: (e) => e.stopPropagation() },
    el('div', { class: 'modal-head' },
      el('h2', {}, title || ''),
      el('button', { class: 'btn btn-ghost btn-icon', onclick: close, title: 'Закрыть' }, icon('close', { size: 16 }))
    ),
    content,
    acts.length ? el('div', { class: 'modal-actions' }, ...acts) : null
  );

  back.addEventListener('click', close);
  back.append(modal);
  document.body.append(back);
  document.addEventListener('keydown', onKey);

  const focusable = modal.querySelector('input, textarea, select');
  if (focusable) setTimeout(() => focusable.focus(), 40);

  return { close, modal };
}

export function confirmDialog(question, { danger = true, okText = 'Удалить' } = {}) {
  return new Promise((resolve) => {
    // ответ фиксируем до закрытия: onClose тоже резолвит промис, и первый вызов побеждает
    const answer = (value, done) => {
      resolve(value);
      done();
    };
    openModal({
      title: 'Подтверждение',
      body: el('p', { class: 'small muted' }, question),
      actions: (done) => [
        el('button', { class: 'btn btn-ghost', onclick: () => answer(false, done) }, 'Отмена'),
        el('button', {
          class: 'btn ' + (danger ? 'btn-danger' : 'btn-primary'),
          onclick: () => answer(true, done)
        }, okText)
      ],
      onClose: () => resolve(false)
    });
  });
}

// ─── Форматирование ──────────────────────────────────────────────────────────
export const fmtQty = (q) => (Number.isInteger(Number(q)) ? String(Number(q)) : String(Number(q).toFixed(2)).replace(/\.?0+$/, ''));

export function fmtDate(s) {
  if (!s) return '';
  const d = new Date(String(s).replace(' ', 'T'));
  if (isNaN(d)) return String(s);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  const time = d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  return sameDay ? 'сегодня ' + time : d.toLocaleDateString('ru-RU', { day: '2-digit', month: 'short' }) + ' ' + time;
}

export const debounce = (fn, ms = 220) => {
  let id;
  return (...args) => {
    clearTimeout(id);
    id = setTimeout(() => fn(...args), ms);
  };
};

export const KIND_NAME = {
  zone: 'Зона', rack: 'Стеллаж', shelf: 'Полка', organizer: 'Органайзер',
  cell: 'Ячейка', box: 'Ящик', bag: 'Пакет', other: 'Место'
};
