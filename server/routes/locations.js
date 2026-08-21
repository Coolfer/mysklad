'use strict';
const express = require('express');
const { db, now } = require('../db');
const { KINDS, normalizeSegment, cellSegment, suggestSegment, recomputeSubtree, ensureUniqueCode } = require('../codes');

const router = express.Router();

const LOC_COLUMNS = `
  l.*,
  (SELECT COUNT(*) FROM locations c WHERE c.parent_id = l.id)             AS children_count,
  (SELECT COUNT(*) FROM stock s WHERE s.location_id = l.id AND s.qty > 0) AS item_count,
  (SELECT COALESCE(SUM(s.qty), 0) FROM stock s
     JOIN locations d ON d.id = s.location_id
    WHERE d.path LIKE l.path || '%')                                      AS qty_deep,
  (SELECT COUNT(*) FROM stock s
     JOIN locations d ON d.id = s.location_id
    WHERE d.path LIKE l.path || '%' AND s.qty > 0)                        AS item_count_deep
`;

const selectAll = () =>
  db.prepare(`SELECT ${LOC_COLUMNS} FROM locations l ORDER BY l.depth, l.sort_order, l.segment`).all();
const selectOne = (id) => db.prepare(`SELECT ${LOC_COLUMNS} FROM locations l WHERE l.id = ?`).get(id);

function safeJson(s, fallback) {
  try {
    return JSON.parse(s);
  } catch {
    return fallback;
  }
}

function decorate(row) {
  if (!row) return row;
  return { ...row, grid_rows: row.grid_rows ? safeJson(row.grid_rows, null) : null };
}

function breadcrumbs(loc) {
  const ids = loc.path.split('/').filter(Boolean).map(Number).filter((i) => i !== loc.id);
  if (!ids.length) return [];
  const rows = db
    .prepare(`SELECT id, name, code, kind FROM locations WHERE id IN (${ids.map(() => '?').join(',')})`)
    .all(...ids);
  return ids.map((id) => rows.find((r) => r.id === id)).filter(Boolean);
}

/** Создать/пересобрать ячейки органайзера по конфигурации рядов. */
function buildCells(parentId, gridRows, naming) {
  const parent = db.prepare('SELECT * FROM locations WHERE id = ?').get(parentId);
  if (!parent) return;

  const existing = db.prepare("SELECT * FROM locations WHERE parent_id = ? AND kind = 'cell'").all(parentId);
  const byPos = new Map(existing.map((c) => [`${c.row_index}:${c.col_index}`, c]));

  // Код считаем сразу: recomputeSubtree всё равно пройдётся следом, но так в базе
  // не появляется пачка строк с одинаковым пустым кодом.
  const insert = db.prepare(`
    INSERT INTO locations (parent_id, kind, name, segment, code, path, depth, row_index, col_index, sort_order, created_at, updated_at)
    VALUES (@parent_id, 'cell', '', @segment, @code, '/', 0, @row_index, @col_index, @sort_order, @ts, @ts)`);
  const updateSeg = db.prepare('UPDATE locations SET segment = ?, sort_order = ? WHERE id = ?');

  const keep = new Set();
  let seq = 0;
  let order = 0;
  const ts = now();

  gridRows.forEach((cols, rowIndex) => {
    for (let colIndex = 0; colIndex < cols; colIndex++) {
      seq++;
      order++;
      const segment = cellSegment(naming, rowIndex, colIndex, seq);
      const found = byPos.get(`${rowIndex}:${colIndex}`);
      if (found) {
        keep.add(found.id);
        updateSeg.run(segment, order, found.id);
      } else {
        const info = insert.run({
          parent_id: parentId,
          segment,
          code: ensureUniqueCode(parent.code ? parent.code + '-' + segment : segment),
          row_index: rowIndex,
          col_index: colIndex,
          sort_order: order,
          ts
        });
        keep.add(Number(info.lastInsertRowid));
      }
    }
  });

  // Лишние ячейки удаляем только пустые — с содержимым оставляем, чтобы ничего не потерялось.
  for (const cell of existing) {
    if (keep.has(cell.id)) continue;
    const used = db.prepare('SELECT COUNT(*) n FROM stock WHERE location_id = ? AND qty > 0').get(cell.id).n;
    const kids = db.prepare('SELECT COUNT(*) n FROM locations WHERE parent_id = ?').get(cell.id).n;
    if (!used && !kids) db.prepare('DELETE FROM locations WHERE id = ?').run(cell.id);
  }
  recomputeSubtree(parentId);
}

// ─── Справочник типов мест ────────────────────────────────────────────────────
router.get('/kinds', (req, res) => {
  res.json(Object.entries(KINDS).map(([key, v]) => ({ key, ...v })));
});

// ─── Список / дерево ──────────────────────────────────────────────────────────
router.get('/', (req, res) => {
  const rows = selectAll().map(decorate);
  if (req.query.tree === '1') {
    const byId = new Map(rows.map((r) => [r.id, { ...r, children: [] }]));
    const roots = [];
    for (const node of byId.values()) {
      const parent = node.parent_id ? byId.get(node.parent_id) : null;
      if (parent) parent.children.push(node);
      else roots.push(node);
    }
    return res.json(roots);
  }
  res.json(rows);
});

router.get('/by-code/:code', (req, res) => {
  const code = String(req.params.code || '').toUpperCase();
  const row = db.prepare('SELECT id FROM locations WHERE UPPER(code) = ?').get(code);
  if (!row) return res.status(404).json({ error: 'Место с кодом ' + code + ' не найдено' });
  res.json({ id: row.id });
});

router.get('/:id', (req, res) => {
  const loc = decorate(selectOne(req.params.id));
  if (!loc) return res.status(404).json({ error: 'Место не найдено' });

  const children = db
    .prepare(`SELECT ${LOC_COLUMNS} FROM locations l WHERE l.parent_id = ? ORDER BY l.sort_order, l.segment`)
    .all(loc.id)
    .map(decorate);

  const stock = db
    .prepare(`
      SELECT s.id AS stock_id, s.qty, i.*, c.name AS category_name, c.color AS category_color, c.icon AS category_icon
        FROM stock s
        JOIN items i ON i.id = s.item_id
        LEFT JOIN categories c ON c.id = i.category_id
       WHERE s.location_id = ? AND s.qty > 0
       ORDER BY i.name COLLATE NOCASE`)
    .all(loc.id)
    .map((r) => ({ ...r, attrs: safeJson(r.attrs, {}) }));

  res.json({ ...loc, breadcrumbs: breadcrumbs(loc), children, stock });
});

// ─── Создание ────────────────────────────────────────────────────────────────
router.post('/', (req, res) => {
  const b = req.body || {};
  const kind = KINDS[b.kind] ? b.kind : 'box';
  const parentId = b.parent_id ? Number(b.parent_id) : null;
  if (parentId && !db.prepare('SELECT id FROM locations WHERE id = ?').get(parentId)) {
    return res.status(400).json({ error: 'Родительское место не найдено' });
  }
  const segment = normalizeSegment(b.segment) || suggestSegment(parentId, kind);
  const gridRows = Array.isArray(b.grid_rows) && b.grid_rows.length
    ? b.grid_rows.map((n) => Math.max(1, Math.min(24, Number(n) || 1)))
    : null;
  const naming = b.cell_naming === 'seq' ? 'seq' : 'grid';
  const ts = now();

  const info = db
    .prepare(`
      INSERT INTO locations (parent_id, kind, name, segment, code, path, depth, grid_rows, cell_naming, color, notes, sort_order, created_at, updated_at)
      VALUES (@parent_id, @kind, @name, @segment, '', '/', 0, @grid_rows, @cell_naming, @color, @notes, @sort_order, @ts, @ts)`)
    .run({
      parent_id: parentId,
      kind,
      name: String(b.name || '').trim(),
      segment,
      grid_rows: gridRows ? JSON.stringify(gridRows) : null,
      cell_naming: naming,
      color: b.color || null,
      notes: String(b.notes || ''),
      sort_order: Number(b.sort_order) || 0,
      ts
    });

  const id = Number(info.lastInsertRowid);
  recomputeSubtree(id);
  if (gridRows) buildCells(id, gridRows, naming);
  res.status(201).json(decorate(selectOne(id)));
});

// ─── Изменение ───────────────────────────────────────────────────────────────
router.put('/:id', (req, res) => {
  const id = Number(req.params.id);
  const cur = db.prepare('SELECT * FROM locations WHERE id = ?').get(id);
  if (!cur) return res.status(404).json({ error: 'Место не найдено' });
  const b = req.body || {};

  let parentId = cur.parent_id;
  if ('parent_id' in b) {
    parentId = b.parent_id ? Number(b.parent_id) : null;
    if (parentId === id) return res.status(400).json({ error: 'Место не может лежать само в себе' });
    if (parentId) {
      const target = db.prepare('SELECT path FROM locations WHERE id = ?').get(parentId);
      if (!target) return res.status(400).json({ error: 'Родительское место не найдено' });
      if (target.path.includes('/' + id + '/')) {
        return res.status(400).json({ error: 'Нельзя переместить место внутрь самого себя' });
      }
    }
  }

  const kind = KINDS[b.kind] ? b.kind : cur.kind;
  const segment = 'segment' in b ? normalizeSegment(b.segment) || cur.segment : cur.segment;
  const naming = b.cell_naming === 'seq' ? 'seq' : b.cell_naming === 'grid' ? 'grid' : cur.cell_naming;
  const gridRows = Array.isArray(b.grid_rows)
    ? b.grid_rows.map((n) => Math.max(1, Math.min(24, Number(n) || 1)))
    : cur.grid_rows
      ? safeJson(cur.grid_rows, null)
      : null;

  db.prepare(`
    UPDATE locations SET parent_id = @parent_id, kind = @kind, name = @name, segment = @segment,
           grid_rows = @grid_rows, cell_naming = @cell_naming, color = @color, notes = @notes,
           sort_order = @sort_order, updated_at = @ts
     WHERE id = @id`)
    .run({
      id,
      parent_id: parentId,
      kind,
      name: 'name' in b ? String(b.name || '').trim() : cur.name,
      segment,
      grid_rows: gridRows ? JSON.stringify(gridRows) : null,
      cell_naming: naming,
      color: 'color' in b ? b.color || null : cur.color,
      notes: 'notes' in b ? String(b.notes || '') : cur.notes,
      sort_order: 'sort_order' in b ? Number(b.sort_order) || 0 : cur.sort_order,
      ts: now()
    });

  recomputeSubtree(id);
  if (gridRows && (Array.isArray(b.grid_rows) || naming !== cur.cell_naming)) buildCells(id, gridRows, naming);
  res.json(decorate(selectOne(id)));
});

// ─── Удаление ────────────────────────────────────────────────────────────────
router.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  const loc = db.prepare('SELECT * FROM locations WHERE id = ?').get(id);
  if (!loc) return res.status(404).json({ error: 'Место не найдено' });

  const inside = db
    .prepare(`SELECT COUNT(*) n FROM stock s JOIN locations d ON d.id = s.location_id
              WHERE d.path LIKE ? AND s.qty > 0`)
    .get(loc.path + '%').n;

  if (inside && req.query.force !== '1') {
    return res.status(409).json({
      error: `Внутри лежит позиций: ${inside}. Сначала переместите содержимое или удаляйте принудительно.`,
      items_inside: inside
    });
  }
  db.prepare('DELETE FROM locations WHERE id = ?').run(id);
  res.json({ ok: true });
});

// ─── Пересборка сетки ячеек ──────────────────────────────────────────────────
router.post('/:id/cells', (req, res) => {
  const id = Number(req.params.id);
  const loc = db.prepare('SELECT * FROM locations WHERE id = ?').get(id);
  if (!loc) return res.status(404).json({ error: 'Место не найдено' });
  const rows = Array.isArray(req.body && req.body.grid_rows)
    ? req.body.grid_rows.map((n) => Math.max(1, Math.min(24, Number(n) || 1)))
    : [];
  if (!rows.length) return res.status(400).json({ error: 'Нужна конфигурация рядов' });
  const naming = req.body.cell_naming === 'seq' ? 'seq' : req.body.cell_naming === 'grid' ? 'grid' : loc.cell_naming;
  db.prepare('UPDATE locations SET grid_rows = ?, cell_naming = ?, updated_at = ? WHERE id = ?')
    .run(JSON.stringify(rows), naming, now(), id);
  buildCells(id, rows, naming);
  res.json(decorate(selectOne(id)));
});

// ─── Подсказка следующего свободного кода ────────────────────────────────────
router.get('/:parentId/suggest/:kind', (req, res) => {
  const parentId = req.params.parentId === '0' ? null : Number(req.params.parentId);
  res.json({ segment: suggestSegment(parentId, req.params.kind) });
});

module.exports = { router, buildCells };
