// ─── Дерево мест хранения ───────────────────────────────────────────────────
import { el, mount, KIND_NAME } from '../util.js';
import { icon, kindIcon } from '../icons.js';
import { api } from '../api.js';
import { store } from '../store.js';
import { emptyState } from '../components.js';
import { openLocationEditor } from './location-editor.js';

const OPEN_KEY = 'mysklad.openNodes';
const readOpen = () => {
  try {
    return JSON.parse(localStorage.getItem(OPEN_KEY) || '[]');
  } catch {
    return [];
  }
};
const openSet = new Set(readOpen());
const persist = () => {
  try {
    localStorage.setItem(OPEN_KEY, JSON.stringify([...openSet]));
  } catch { /* приватный режим */ }
};

export default async function placesView({ go }) {
  const tree = await api.locations(true);

  // при первом заходе показываем два верхних уровня — иначе экран выглядит пустым
  if (!openSet.size) {
    for (const root of tree) {
      openSet.add(root.id);
      for (const child of root.children || []) {
        // органайзеры не раскрываем: их 44 ячейки завалили бы дерево,
        // для них есть наглядная сетка на странице места
        if (child.kind !== 'cell' && child.kind !== 'organizer') openSet.add(child.id);
      }
    }
    persist();
  }
  const filter = el('input', { class: 'input', placeholder: 'Фильтр по названию или коду…', autocomplete: 'off' });
  const treeBox = el('div', { class: 'card' });

  function matches(node, q) {
    if (!q) return true;
    const hit = (node.code + ' ' + (node.name || '')).toLowerCase().includes(q);
    return hit || (node.children || []).some((c) => matches(c, q));
  }

  function nodeRow(node, q) {
    const kids = (node.children || []).filter((c) => matches(c, q));
    const hasKids = kids.length > 0;
    const isOpen = q ? true : openSet.has(node.id);

    const toggle = el('span', { class: 'tree-toggle' + (isOpen ? ' open' : '') }, hasKids ? icon('chevron', { size: 13, stroke: 2.2 }) : null);
    const children = el('div', { class: 'tree-children', style: { display: isOpen ? '' : 'none' } });
    if (isOpen && hasKids) mount(children, ...kids.map((c) => nodeRow(c, q)));

    const row = el('div', { class: 'tree-row' },
      el('span', {
        style: { display: 'contents' },
        onclick: (e) => {
          if (!hasKids) return;
          e.stopPropagation();
          const nowOpen = children.style.display === 'none';
          children.style.display = nowOpen ? '' : 'none';
          toggle.classList.toggle('open', nowOpen);
          if (nowOpen) {
            openSet.add(node.id);
            if (!children.childElementCount) mount(children, ...kids.map((c) => nodeRow(c, q)));
          } else openSet.delete(node.id);
          persist();
        }
      }, toggle),
      el('span', { class: 'kind-ico' }, kindIcon(node.kind, { size: 18 })),
      el('span', { class: 'code-chip' }, node.code),
      el('span', { class: 'tree-name', onclick: () => go('/l/' + node.id) }, node.name || KIND_NAME[node.kind]),
      el('span', { class: 'tree-meta' },
        node.item_count_deep ? `${node.item_count_deep} позиц.` : node.children_count ? `${node.children_count} мест` : 'пусто'));

    row.addEventListener('click', (e) => {
      if (e.target.closest('.tree-toggle')) return;
      go('/l/' + node.id);
    });

    return el('div', { class: 'tree-node' }, row, children);
  }

  function draw() {
    const q = filter.value.trim().toLowerCase();
    const roots = tree.filter((n) => matches(n, q));
    if (!roots.length) {
      mount(treeBox, emptyState('organizer', q ? 'Ничего не нашлось' : 'Мест пока нет'));
      return;
    }
    mount(treeBox, ...roots.map((n) => nodeRow(n, q)));
  }

  filter.addEventListener('input', draw);
  draw();

  return el('div', {},
    el('div', { class: 'section-title', style: { marginTop: 0 } },
      el('div', {},
        el('h1', {}, 'Места хранения'),
        el('p', { class: 'muted small' }, `${store.locations.length} мест · коды присваиваются автоматически`)),
      el('button', { class: 'btn btn-primary', onclick: () => openLocationEditor({ onSaved: (loc) => go('/l/' + loc.id) }) }, '+ Место')),
    el('div', { class: 'field' }, filter),
    treeBox);
}
