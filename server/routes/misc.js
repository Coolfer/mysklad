'use strict';
const path = require('path');
const fs = require('fs');
const express = require('express');
const multer = require('multer');
const { db, DATA_DIR, allSettings, putSetting, now } = require('../db');
const { rebuildIndex } = require('../search');

const router = express.Router();

// ─── Сводка для главного экрана ──────────────────────────────────────────────
router.get('/stats', (req, res) => {
  const one = (sql, ...p) => db.prepare(sql).get(...p);
  const stats = {
    locations: one('SELECT COUNT(*) n FROM locations').n,
    cells: one("SELECT COUNT(*) n FROM locations WHERE kind = 'cell'").n,
    items: one('SELECT COUNT(*) n FROM items WHERE archived = 0').n,
    categories: one('SELECT COUNT(*) n FROM categories').n,
    total_qty: one('SELECT COALESCE(SUM(qty), 0) n FROM stock').n,
    placed: one('SELECT COUNT(DISTINCT item_id) n FROM stock WHERE qty > 0').n,
    low: one(`SELECT COUNT(*) n FROM items i WHERE i.archived = 0 AND i.min_qty > 0
                AND (SELECT COALESCE(SUM(s.qty),0) FROM stock s WHERE s.item_id = i.id) < i.min_qty`).n,
    empty_cells: one(`SELECT COUNT(*) n FROM locations l WHERE l.kind = 'cell'
                        AND NOT EXISTS (SELECT 1 FROM stock s WHERE s.location_id = l.id AND s.qty > 0)`).n
  };
  stats.unplaced = stats.items - stats.placed;
  res.json(stats);
});

// ─── Разрешение кода из сканера или строки поиска ────────────────────────────
router.get('/resolve', (req, res) => {
  const raw = String(req.query.code || '').trim();
  if (!raw) return res.status(400).json({ error: 'Пустой код' });

  // из QR может прийти полная ссылка вида http://host/#/l/A-M1-C3
  const code = decodeURIComponent((raw.split('/').pop() || raw).replace(/^#/, '')).toUpperCase();

  const loc = db.prepare('SELECT id, code, name FROM locations WHERE UPPER(code) = ?').get(code);
  if (loc) return res.json({ type: 'location', id: loc.id, code: loc.code, name: loc.name });

  const item = db.prepare('SELECT id, sku, name FROM items WHERE UPPER(sku) = ?').get(code);
  if (item) return res.json({ type: 'item', id: item.id, code: item.sku, name: item.name });

  res.status(404).json({ error: 'Ничего не найдено по коду ' + code });
});

// ─── Настройки ───────────────────────────────────────────────────────────────
router.get('/settings', (req, res) => res.json(allSettings()));
router.put('/settings', (req, res) => {
  for (const [k, v] of Object.entries(req.body || {})) putSetting(k, v);
  res.json(allSettings());
});

// ─── Типовые конфигурации органайзеров ───────────────────────────────────────
const PRESETS = [
  { id: 'deko44', name: 'Органайзер 44 ящика (4×8 + 3×4)', grid_rows: [8, 8, 8, 8, 4, 4, 4] },
  { id: 'deko39', name: 'Органайзер 39 ящиков (4×8 + 2×3 + 1)', grid_rows: [8, 8, 8, 8, 3, 3, 1] },
  { id: 'deko30', name: 'Органайзер 30 ящиков (4×6 + 2×3)', grid_rows: [6, 6, 6, 6, 3, 3] },
  { id: 'deko24', name: 'Органайзер 24 ящика (6×4)', grid_rows: [4, 4, 4, 4, 4, 4] },
  { id: 'grid20', name: 'Кассетница 20 ячеек (5×4)', grid_rows: [4, 4, 4, 4, 4] },
  { id: 'grid12', name: 'Кассетница 12 ячеек (3×4)', grid_rows: [4, 4, 4] }
];
router.get('/presets', (req, res) => res.json(PRESETS));

// ─── Загрузка фото ───────────────────────────────────────────────────────────
const uploadDir = path.join(DATA_DIR, 'uploads');
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadDir),
    filename: (req, file, cb) => {
      const ext = (path.extname(file.originalname) || '.jpg').toLowerCase().slice(0, 5);
      cb(null, Date.now() + '-' + Math.random().toString(36).slice(2, 8) + ext);
    }
  }),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(null, /^image\//.test(file.mimetype))
});

router.post('/upload', upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Нужен файл-картинка (до 8 МБ)' });
  res.json({ url: '/uploads/' + req.file.filename });
});

// ─── Резервная копия ─────────────────────────────────────────────────────────
const TABLES = ['settings', 'locations', 'categories', 'items', 'stock', 'movements'];

router.get('/backup', (req, res) => {
  const dump = { version: 2, exported_at: now(), tables: {} };
  for (const t of TABLES) dump.tables[t] = db.prepare(`SELECT * FROM ${t}`).all();
  res
    .set('Content-Disposition', `attachment; filename="mysklad-${new Date().toISOString().slice(0, 10)}.json"`)
    .json(dump);
});

router.post('/restore', (req, res) => {
  const dump = req.body;
  if (!dump || !dump.tables) return res.status(400).json({ error: 'Файл не похож на резервную копию' });

  const run = db.transaction(() => {
    // foreign_keys внутри транзакции переключать нельзя — откладываем проверку до COMMIT,
    // иначе вложенные места (parent_id) не вставятся, если родитель идёт позже в дампе
    db.pragma('defer_foreign_keys = ON');
    for (const t of [...TABLES].reverse()) db.prepare(`DELETE FROM ${t}`).run();
    for (const t of TABLES) {
      const rows = dump.tables[t] || [];
      if (!rows.length) continue;
      const cols = Object.keys(rows[0]);
      const stmt = db.prepare(
        `INSERT OR REPLACE INTO ${t} (${cols.join(',')}) VALUES (${cols.map((c) => '@' + c).join(',')})`
      );
      for (const r of rows) stmt.run(r);
    }
  });

  try {
    run();
    rebuildIndex();
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: 'Восстановление не удалось: ' + e.message });
  }
});

// ─── Экспорт остатков в CSV ──────────────────────────────────────────────────
router.get('/export.csv', (req, res) => {
  const rows = db
    .prepare(`
      SELECT i.sku, i.name, COALESCE(c.name,'') AS category, i.unit, i.min_qty, i.tags,
             COALESCE(l.code,'') AS location, COALESCE(s.qty,0) AS qty, i.description
        FROM items i
        LEFT JOIN categories c ON c.id = i.category_id
        LEFT JOIN stock s ON s.item_id = i.id AND s.qty > 0
        LEFT JOIN locations l ON l.id = s.location_id
       ORDER BY i.name COLLATE NOCASE`)
    .all();
  const cell = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
  const head = ['Артикул', 'Название', 'Категория', 'Ед.', 'Мин. остаток', 'Теги', 'Место', 'Количество', 'Описание'];
  const csv = [head.map(cell).join(';'), ...rows.map((r) => Object.values(r).map(cell).join(';'))].join('\r\n');
  res
    .set('Content-Disposition', 'attachment; filename="mysklad-stock.csv"')
    .type('text/csv; charset=utf-8')
    .send('﻿' + csv);
});

// ─── Массовый импорт из текста: «имя; количество» построчно ──────────────────
router.post('/bulk-add', (req, res) => {
  const { logMovement, applyStock, nextSku } = require('./items');
  const b = req.body || {};
  const locationId = b.location_id ? Number(b.location_id) : null;
  const categoryId = b.category_id ? Number(b.category_id) : null;
  const lines = String(b.text || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const created = [];
  const run = db.transaction(() => {
    for (const line of lines) {
      const m = /^(.*?)[\s;,|]+x?\s*(\d+(?:[.,]\d+)?)\s*$/i.exec(line);
      const name = (m ? m[1] : line).trim();
      const qty = m ? Number(String(m[2]).replace(',', '.')) : Number(b.default_qty) || 1;
      if (!name) continue;

      let item = db.prepare('SELECT * FROM items WHERE lower_u(name) = ?').get(name.toLowerCase());
      if (!item) {
        const ts = now();
        const info = db
          .prepare(`INSERT INTO items (sku, name, category_id, unit, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?)`)
          .run(nextSku(categoryId), name, categoryId, String(b.unit || 'шт'), ts, ts);
        item = db.prepare('SELECT * FROM items WHERE id = ?').get(info.lastInsertRowid);
      }
      if (locationId && qty > 0) {
        applyStock(item.id, locationId, { delta: qty });
        logMovement({ item_id: item.id, to_location_id: locationId, qty, kind: 'in', note: 'Массовое добавление' });
      }
      created.push({ id: item.id, name: item.name, qty });
    }
  });

  run();
  res.json({ ok: true, count: created.length, items: created });
});

// ─── Обслуживание ────────────────────────────────────────────────────────────
router.post('/reindex', (req, res) => {
  rebuildIndex();
  res.json({ ok: true });
});

router.get('/health', (req, res) => {
  res.json({ ok: true, data_dir: DATA_DIR, uploads: fs.existsSync(uploadDir) });
});

module.exports = router;
