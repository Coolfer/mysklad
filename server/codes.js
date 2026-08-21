'use strict';
const { db, now } = require('./db');

// ─── Система нумерации ────────────────────────────────────────────────────────
// Полный код места = сегменты предков через дефис:   A-M1-C3
//   A   — зона (буква)
//   M1  — органайзер №1 внутри зоны
//   C3  — ячейка: ряд C, колонка 3
// Префикс сегмента зависит от типа места, номер выдаётся автоматически
// (первый свободный среди соседей), но его всегда можно поменять руками.

const KINDS = {
  zone:      { prefix: '',  label: 'Зона / комната',  icon: 'home',      container: true },
  rack:      { prefix: 'R', label: 'Стеллаж',          icon: 'rack',      container: true },
  shelf:     { prefix: 'S', label: 'Полка',            icon: 'shelf',     container: true },
  organizer: { prefix: 'M', label: 'Органайзер',       icon: 'organizer', container: true },
  cell:      { prefix: '',  label: 'Ячейка',           icon: 'cell',      container: true },
  box:       { prefix: 'B', label: 'Ящик / контейнер', icon: 'box',       container: true },
  bag:       { prefix: 'P', label: 'Пакет / коробочка',icon: 'bag',       container: true },
  other:     { prefix: 'X', label: 'Другое',           icon: 'box',       container: true }
};

const SEP = '-';

function normalizeSegment(raw) {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-ZА-Я0-9._]/gi, '')
    .slice(0, 12);
}

// 0 → A, 25 → Z, 26 → AA
function letters(i) {
  let s = '';
  i = Number(i);
  do {
    s = String.fromCharCode(65 + (i % 26)) + s;
    i = Math.floor(i / 26) - 1;
  } while (i >= 0);
  return s;
}

function joinCode(parentCode, segment) {
  return parentCode ? parentCode + SEP + segment : segment;
}

/** Сегмент ячейки сетки: A1/B2 либо сквозной номер. */
function cellSegment(naming, rowIndex, colIndex, seq) {
  return naming === 'seq' ? String(seq) : letters(rowIndex) + (colIndex + 1);
}

/** Предложить свободный сегмент для нового места указанного типа. */
function suggestSegment(parentId, kind) {
  const siblings = db
    .prepare('SELECT segment FROM locations WHERE parent_id IS ? ')
    .all(parentId ?? null)
    .map((r) => r.segment);
  const used = new Set(siblings);

  if (kind === 'zone' && !parentId) {
    for (let i = 0; i < 700; i++) {
      const s = letters(i);
      if (!used.has(s)) return s;
    }
  }
  const prefix = (KINDS[kind] || KINDS.other).prefix || 'X';
  for (let n = 1; n < 10000; n++) {
    const s = prefix + n;
    if (!used.has(s)) return s;
  }
  return prefix + Date.now().toString().slice(-5);
}

/** Уникальный код: если занят — добавляем суффикс. */
function ensureUniqueCode(code, ignoreId = null) {
  const stmt = db.prepare('SELECT id FROM locations WHERE code = ? AND id IS NOT ?');
  if (!stmt.get(code, ignoreId)) return code;
  for (let n = 2; n < 1000; n++) {
    const c = `${code}.${n}`;
    if (!stmt.get(c, ignoreId)) return c;
  }
  return `${code}.${Date.now().toString().slice(-4)}`;
}

/** Пересчитать code/path/depth для места и всего поддерева. */
function recomputeSubtree(id) {
  const node = db.prepare('SELECT * FROM locations WHERE id = ?').get(id);
  if (!node) return;
  const parent = node.parent_id
    ? db.prepare('SELECT code, path, depth FROM locations WHERE id = ?').get(node.parent_id)
    : null;

  const code = ensureUniqueCode(joinCode(parent ? parent.code : '', node.segment), node.id);
  const path = (parent ? parent.path : '/') + node.id + '/';
  const depth = parent ? parent.depth + 1 : 0;

  db.prepare('UPDATE locations SET code = ?, path = ?, depth = ?, updated_at = ? WHERE id = ?')
    .run(code, path, depth, now(), node.id);

  const kids = db.prepare('SELECT id FROM locations WHERE parent_id = ?').all(node.id);
  for (const k of kids) recomputeSubtree(k.id);
}

module.exports = { KINDS, SEP, normalizeSegment, letters, joinCode, cellSegment, suggestSegment, ensureUniqueCode, recomputeSubtree };
