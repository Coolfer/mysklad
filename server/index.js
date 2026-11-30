const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const multer = require('multer');
const { initDb } = require('./db');
const {
  getEffectiveAiConfig,
  getPublicAiSettings,
  saveAiSettings,
  fetchAvailableModels,
  recognizeItemFromImage,
} = require('./ai');

const DEFAULT_DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

function safeUnlink(db, uploadsDir, photoPath) {
  if (!photoPath) return;
  const ref = db.prepare('SELECT COUNT(*) AS cnt FROM items WHERE photo_path = ?').get(photoPath);
  if (ref && ref.cnt > 0) return;
  const filename = path.basename(photoPath);
  const full = path.join(uploadsDir, filename);
  if (full.startsWith(uploadsDir) && fs.existsSync(full)) {
    fs.unlinkSync(full);
  }
}

function getFacets(db) {
  const locations = db
    .prepare(
      `SELECT location AS name, COUNT(*) AS count
       FROM items
       WHERE TRIM(location) != ''
       GROUP BY location
       ORDER BY count DESC, location COLLATE NOCASE ASC`
    )
    .all();

  const categories = db
    .prepare(
      `SELECT category AS name, COUNT(*) AS count
       FROM items
       WHERE TRIM(category) != ''
       GROUP BY category
       ORDER BY count DESC, category COLLATE NOCASE ASC`
    )
    .all();

  return { locations, categories };
}

function parseQuantity(val, fallback = 1) {
  if (val === undefined || val === null || val === '') return fallback;
  const num = Number(val);
  return Number.isFinite(num) && num >= 0 ? num : fallback;
}

const ORGANIZER_PRESETS = [
  { id: 'cassette_44', name: 'Кассетница 44 ящика (8×4 + 4×3)', grid_rows: [8, 8, 8, 8, 4, 4, 4] },
  { id: 'cassette_39', name: 'Кассетница 39 ящиков (8×4 + 3 + 2 + 2)', grid_rows: [8, 8, 8, 8, 3, 2, 2] },
  { id: 'cassette_60', name: 'Кассетница 60 ящиков (10×6)', grid_rows: [10, 10, 10, 10, 10, 10] },
  { id: 'case_24', name: 'Кейс 24 ячейки (6×4)', grid_rows: [6, 6, 6, 6] },
  { id: 'case_12', name: 'Кейс 12 ячеек (4×3)', grid_rows: [4, 4, 4] },
];

function generateDefaultCells(type, gridRows, naming = 'grid', rows = 4, cols = 1) {
  if (type === 'rack') {
    const rCount = Math.max(1, Math.min(26, Number(rows) || 4));
    return Array.from({ length: rCount }, (_, i) => `Полка ${i + 1}`);
  }

  const normalizedRows =
    Array.isArray(gridRows) && gridRows.length
      ? gridRows.map((n) => Math.max(1, Math.min(24, Number(n) || 1)))
      : Array.from({ length: Math.max(1, Math.min(26, Number(rows) || 3)) }, () =>
          Math.max(1, Math.min(24, Number(cols) || 4))
        );

  const cells = [];
  let seq = 1;
  for (let r = 0; r < normalizedRows.length; r++) {
    const rowChar = String.fromCharCode(65 + r);
    for (let c = 1; c <= normalizedRows[r]; c++) {
      cells.push(naming === 'seq' ? String(seq++) : `${rowChar}${c}`);
    }
  }
  return cells;
}

function getStoragesWithCounts(db) {
  const storages = db.prepare('SELECT * FROM storages ORDER BY id ASC').all();
  const countRows = db
    .prepare(
      `SELECT storage_id, cell_label, COUNT(*) AS cnt
       FROM items
       WHERE storage_id IS NOT NULL
       GROUP BY storage_id, cell_label`
    )
    .all();

  const countsMap = new Map();
  for (const row of countRows) {
    if (!countsMap.has(row.storage_id)) countsMap.set(row.storage_id, {});
    countsMap.get(row.storage_id)[row.cell_label || ''] = row.cnt;
  }

  return storages.map((s) => {
    let cells = [];
    let gridRows = [];
    try {
      cells = JSON.parse(s.cells_json || '[]');
    } catch {
      cells = [];
    }
    try {
      gridRows = JSON.parse(s.grid_rows || '[]');
    } catch {
      gridRows = [];
    }
    if (s.type === 'organizer' && !gridRows.length && s.rows && s.cols) {
      gridRows = Array.from({ length: s.rows }, () => s.cols);
    }
    const cellCounts = countsMap.get(s.id) || {};
    const totalItems = Object.values(cellCounts).reduce((a, b) => a + b, 0);
    return {
      ...s,
      cells,
      grid_rows: gridRows,
      cell_naming: s.cell_naming || 'grid',
      cellCounts,
      totalItems,
    };
  });
}

function resolveStorageAndLocation(db, rawStorageId, rawCellLabel, rawLocation) {
  const storageId = rawStorageId ? Number(rawStorageId) : null;
  const cellLabel = String(rawCellLabel || '').trim();
  let location = String(rawLocation || '').trim();

  if (storageId && Number.isFinite(storageId)) {
    const st = db.prepare('SELECT id, name FROM storages WHERE id = ?').get(storageId);
    if (st) {
      location = cellLabel ? `${st.name} · ${cellLabel}` : st.name;
      return { storageId: st.id, cellLabel, location };
    }
  }
  return { storageId: null, cellLabel: '', location };
}

function createApp(options = {}) {
  const dataDir = options.dataDir || DEFAULT_DATA_DIR;
  const aiImpl = options.aiImpl || {
    fetchAvailableModels,
    recognizeItemFromImage,
  };

  const { db, uploadsDir } = initDb(dataDir);

  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadsDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase() || '.jpg';
      const safeExt = /^\.[a-z0-9]{1,6}$/.test(ext) ? ext : '.jpg';
      cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${safeExt}`);
    },
  });

  const upload = multer({
    storage,
    limits: { fileSize: 15 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      if (file.mimetype && file.mimetype.startsWith('image/')) return cb(null, true);
      cb(new Error('Разрешены только изображения'));
    },
  });

  const memoryUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 15 * 1024 * 1024 },
  });

  const app = express();
  app.use(express.json({ limit: '12mb' }));
  app.use('/uploads', express.static(uploadsDir, { maxAge: '7d' }));
  app.use(express.static(PUBLIC_DIR));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // ─── Стеллажи и органайзеры ────────────────────────────────────────────────
  app.get('/api/storages', (_req, res) => {
    res.json({ storages: getStoragesWithCounts(db), presets: ORGANIZER_PRESETS });
  });

  app.post('/api/storages', (req, res) => {
    const body = req.body || {};
    const name = String(body.name || '').trim();
    if (!name) return res.status(400).json({ error: 'Название обязательно' });

    const type = body.type === 'organizer' ? 'organizer' : 'rack';
    const naming = body.cell_naming === 'seq' ? 'seq' : 'grid';
    const gridRows =
      type === 'organizer' && Array.isArray(body.grid_rows) && body.grid_rows.length
        ? body.grid_rows.map((n) => Math.max(1, Math.min(24, Number(n) || 1)))
        : type === 'organizer'
          ? Array.from({ length: Math.max(1, Math.min(26, Number(body.rows) || 3)) }, () =>
              Math.max(1, Math.min(24, Number(body.cols) || 4))
            )
          : [];

    const rows = type === 'organizer' ? gridRows.length : Math.max(1, Math.min(26, Number(body.rows) || 4));
    const cols = type === 'organizer' ? Math.max(...gridRows) : 1;

    let cells = Array.isArray(body.cells)
      ? body.cells.map((c) => String(c).trim()).filter(Boolean)
      : [];
    if (!cells.length) {
      cells = generateDefaultCells(type, gridRows, naming, rows, cols);
    }

    const info = db
      .prepare(
        `INSERT INTO storages (name, type, rows, cols, grid_rows, cell_naming, cells_json, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        name,
        type,
        rows,
        cols,
        JSON.stringify(gridRows),
        naming,
        JSON.stringify(cells),
        String(body.notes || '').trim()
      );

    const created = getStoragesWithCounts(db).find((s) => s.id === Number(info.lastInsertRowid));
    res.status(201).json({ storage: created });
  });

  app.patch('/api/storages/:id', (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM storages WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Место хранения не найдено' });

    const body = req.body || {};
    const name = body.name !== undefined ? String(body.name).trim() : existing.name;
    if (!name) return res.status(400).json({ error: 'Название не может быть пустым' });

    const type = existing.type;
    const naming = body.cell_naming === 'seq' ? 'seq' : body.cell_naming === 'grid' ? 'grid' : existing.cell_naming || 'grid';

    let gridRows = [];
    try {
      gridRows = JSON.parse(existing.grid_rows || '[]');
    } catch {
      gridRows = [];
    }
    const gridChanged = Array.isArray(body.grid_rows) && body.grid_rows.length > 0;
    if (gridChanged) {
      gridRows = body.grid_rows.map((n) => Math.max(1, Math.min(24, Number(n) || 1)));
    }

    const rows =
      type === 'organizer' && gridRows.length
        ? gridRows.length
        : body.rows !== undefined
          ? Math.max(1, Math.min(26, Number(body.rows) || 1))
          : existing.rows;
    const cols = type === 'organizer' && gridRows.length ? Math.max(...gridRows) : existing.cols;

    let cellsJson = existing.cells_json;
    if (Array.isArray(body.cells)) {
      cellsJson = JSON.stringify(body.cells.map((c) => String(c).trim()).filter(Boolean));
    } else if (gridChanged || body.cell_naming !== undefined || (type === 'rack' && body.rows !== undefined)) {
      cellsJson = JSON.stringify(generateDefaultCells(type, gridRows, naming, rows, cols));
    }

    const notes = body.notes !== undefined ? String(body.notes).trim() : existing.notes;

    const tx = db.transaction(() => {
      db.prepare(
        'UPDATE storages SET name = ?, rows = ?, cols = ?, grid_rows = ?, cell_naming = ?, cells_json = ?, notes = ? WHERE id = ?'
      ).run(name, rows, cols, JSON.stringify(gridRows), naming, cellsJson, notes, id);

      if (name !== existing.name) {
        const linked = db.prepare('SELECT id, cell_label FROM items WHERE storage_id = ?').all(id);
        const updItem = db.prepare('UPDATE items SET location = ? WHERE id = ?');
        for (const it of linked) {
          updItem.run(it.cell_label ? `${name} · ${it.cell_label}` : name, it.id);
        }
      }
    });
    tx();

    const updated = getStoragesWithCounts(db).find((s) => s.id === id);
    res.json({ storage: updated });
  });

  app.delete('/api/storages/:id', (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM storages WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Место хранения не найдено' });

    const tx = db.transaction(() => {
      db.prepare("UPDATE items SET storage_id = NULL, cell_label = '' WHERE storage_id = ?").run(id);
      db.prepare('DELETE FROM storages WHERE id = ?').run(id);
    });
    tx();

    res.json({ ok: true });
  });

  // ─── Позиции склада ────────────────────────────────────────────────────────
  app.get('/api/items', (req, res) => {
    const q = String(req.query.q || '').trim();
    const location = String(req.query.location || '').trim();
    const category = String(req.query.category || '').trim();
    const storageId = req.query.storage_id ? Number(req.query.storage_id) : null;
    const cellLabel = req.query.cell_label !== undefined ? String(req.query.cell_label).trim() : null;

    const conditions = [];
    const params = [];

    if (q) {
      const like = `%${q}%`;
      conditions.push('(name LIKE ? OR category LIKE ? OR location LIKE ? OR tags LIKE ? OR notes LIKE ?)');
      params.push(like, like, like, like, like);
    }
    if (location) {
      conditions.push('location = ?');
      params.push(location);
    }
    if (category) {
      conditions.push('category = ?');
      params.push(category);
    }
    if (storageId && Number.isFinite(storageId)) {
      conditions.push('storage_id = ?');
      params.push(storageId);
      if (cellLabel !== null && cellLabel !== '') {
        conditions.push('cell_label = ?');
        params.push(cellLabel);
      }
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const items = db
      .prepare(`SELECT * FROM items ${where} ORDER BY updated_at DESC, id DESC`)
      .all(...params);

    res.json({
      items,
      facets: getFacets(db),
    });
  });

  app.post('/api/items', upload.single('photo'), (req, res) => {
    const body = req.body || {};
    const name = String(body.name || '').trim();
    if (!name) {
      if (req.file) safeUnlink(db, uploadsDir, `/uploads/${req.file.filename}`);
      return res.status(400).json({ error: 'Название позиции обязательно' });
    }

    const { storageId, cellLabel, location } = resolveStorageAndLocation(
      db,
      body.storage_id,
      body.cell_label,
      body.location
    );

    const photoPath = req.file ? `/uploads/${req.file.filename}` : String(body.photo_path || '').trim();
    const info = db
      .prepare(
        `INSERT INTO items (name, category, location, storage_id, cell_label, quantity, unit, tags, notes, photo_path)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        name,
        String(body.category || '').trim(),
        location,
        storageId,
        cellLabel,
        parseQuantity(body.quantity, 1),
        String(body.unit || 'шт').trim() || 'шт',
        String(body.tags || '').trim(),
        String(body.notes || '').trim(),
        photoPath
      );

    const item = db.prepare('SELECT * FROM items WHERE id = ?').get(info.lastInsertRowid);
    res.status(201).json({ item, facets: getFacets(db) });
  });

  app.post('/api/items/batch', upload.single('photo'), (req, res) => {
    const body = req.body || {};
    let rawItems = body.items;
    if (typeof rawItems === 'string') {
      try {
        rawItems = JSON.parse(rawItems);
      } catch {
        rawItems = [];
      }
    }
    if (!Array.isArray(rawItems) || !rawItems.length) {
      if (req.file) safeUnlink(db, uploadsDir, `/uploads/${req.file.filename}`);
      return res.status(400).json({ error: 'Передайте хотя бы одну позицию' });
    }

    const attachPhoto = body.attach_photo !== '0' && body.attach_photo !== false;
    const sharedPhotoPath =
      attachPhoto && req.file
        ? `/uploads/${req.file.filename}`
        : attachPhoto && body.photo_path
          ? String(body.photo_path).trim()
          : '';

    if (!attachPhoto && req.file) {
      safeUnlink(db, uploadsDir, `/uploads/${req.file.filename}`);
    }

    const insert = db.prepare(
      `INSERT INTO items (name, category, location, storage_id, cell_label, quantity, unit, tags, notes, photo_path)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const selectById = db.prepare('SELECT * FROM items WHERE id = ?');

    const created = [];
    const tx = db.transaction(() => {
      for (const entry of rawItems) {
        const name = String(entry?.name || '').trim();
        if (!name) continue;
        const { storageId, cellLabel, location } = resolveStorageAndLocation(
          db,
          entry.storage_id,
          entry.cell_label,
          entry.location
        );
        const info = insert.run(
          name,
          String(entry.category || '').trim(),
          location,
          storageId,
          cellLabel,
          parseQuantity(entry.quantity, 1),
          String(entry.unit || 'шт').trim() || 'шт',
          String(entry.tags || '').trim(),
          String(entry.notes || '').trim(),
          sharedPhotoPath
        );
        created.push(selectById.get(info.lastInsertRowid));
      }
    });
    tx();

    if (!created.length) {
      if (sharedPhotoPath) safeUnlink(db, uploadsDir, sharedPhotoPath);
      return res.status(400).json({ error: 'Нет корректных позиций для сохранения' });
    }

    res.status(201).json({ items: created, facets: getFacets(db) });
  });

  app.patch('/api/items/:id', upload.single('photo'), (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM items WHERE id = ?').get(id);
    if (!existing) {
      if (req.file) safeUnlink(db, uploadsDir, `/uploads/${req.file.filename}`);
      return res.status(404).json({ error: 'Позиция не найдена' });
    }

    const body = req.body || {};
    const name = body.name !== undefined ? String(body.name).trim() : existing.name;
    if (!name) {
      if (req.file) safeUnlink(db, uploadsDir, `/uploads/${req.file.filename}`);
      return res.status(400).json({ error: 'Название не может быть пустым' });
    }

    let photoPath = existing.photo_path;
    let oldPhotoToMaybeDelete = '';
    if (req.file) {
      oldPhotoToMaybeDelete = existing.photo_path;
      photoPath = `/uploads/${req.file.filename}`;
    } else if (body.remove_photo === '1' || body.remove_photo === true) {
      oldPhotoToMaybeDelete = existing.photo_path;
      photoPath = '';
    }

    const { storageId, cellLabel, location } =
      body.storage_id !== undefined || body.cell_label !== undefined || body.location !== undefined
        ? resolveStorageAndLocation(
            db,
            body.storage_id !== undefined ? body.storage_id : existing.storage_id,
            body.cell_label !== undefined ? body.cell_label : existing.cell_label,
            body.location !== undefined ? body.location : existing.location
          )
        : { storageId: existing.storage_id, cellLabel: existing.cell_label, location: existing.location };

    db.prepare(
      `UPDATE items
       SET name = ?, category = ?, location = ?, storage_id = ?, cell_label = ?,
           quantity = ?, unit = ?, tags = ?, notes = ?, photo_path = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      name,
      body.category !== undefined ? String(body.category).trim() : existing.category,
      location,
      storageId,
      cellLabel,
      body.quantity !== undefined ? parseQuantity(body.quantity, existing.quantity) : existing.quantity,
      body.unit !== undefined ? String(body.unit).trim() || 'шт' : existing.unit,
      body.tags !== undefined ? String(body.tags).trim() : existing.tags,
      body.notes !== undefined ? String(body.notes).trim() : existing.notes,
      photoPath,
      id
    );

    if (oldPhotoToMaybeDelete) {
      safeUnlink(db, uploadsDir, oldPhotoToMaybeDelete);
    }

    const item = db.prepare('SELECT * FROM items WHERE id = ?').get(id);
    res.json({ item, facets: getFacets(db) });
  });

  app.patch('/api/items/:id/quantity', (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM items WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Позиция не найдена' });

    let nextQty = existing.quantity;
    if (req.body?.delta !== undefined) {
      const delta = Number(req.body.delta);
      if (!Number.isFinite(delta)) return res.status(400).json({ error: 'Некорректная дельта' });
      nextQty = Math.max(0, Number((existing.quantity + delta).toFixed(3)));
    } else if (req.body?.quantity !== undefined) {
      nextQty = parseQuantity(req.body.quantity, existing.quantity);
    }

    db.prepare("UPDATE items SET quantity = ?, updated_at = datetime('now') WHERE id = ?").run(nextQty, id);
    const item = db.prepare('SELECT * FROM items WHERE id = ?').get(id);
    res.json({ item });
  });

  app.delete('/api/items/:id', (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM items WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Позиция не найдена' });

    db.prepare('DELETE FROM items WHERE id = ?').run(id);
    safeUnlink(db, uploadsDir, existing.photo_path);
    res.json({ ok: true, facets: getFacets(db) });
  });

  // ─── Настройки ИИ и распознавание ──────────────────────────────────────────
  app.get('/api/settings', (_req, res) => {
    res.json(getPublicAiSettings(db));
  });

  app.put('/api/settings', (req, res) => {
    saveAiSettings(db, req.body || {});
    res.json(getPublicAiSettings(db));
  });

  app.post('/api/ai/models', async (req, res) => {
    try {
      const current = getEffectiveAiConfig(db);
      const baseUrl = String(req.body?.baseUrl || current.baseUrl || '').replace(/\/+$/, '');
      const apiKey = String(req.body?.apiKey || current.apiKey || '').trim();
      const models = await aiImpl.fetchAvailableModels({ baseUrl, apiKey });
      res.json({ models });
    } catch (err) {
      res.status(400).json({ error: err.message || 'Не удалось получить список моделей' });
    }
  });

  app.post('/api/ai/recognize', memoryUpload.single('image'), async (req, res) => {
    try {
      let base64 = '';
      let mimeType = 'image/jpeg';

      if (req.file) {
        base64 = req.file.buffer.toString('base64');
        mimeType = req.file.mimetype || 'image/jpeg';
      } else if (req.body?.imageBase64) {
        const raw = String(req.body.imageBase64);
        const match = raw.match(/^data:([^;]+);base64,(.+)$/);
        if (match) {
          mimeType = match[1];
          base64 = match[2];
        } else {
          base64 = raw;
          mimeType = String(req.body.mimeType || 'image/jpeg');
        }
      } else {
        return res.status(400).json({ error: 'Передайте изображение для распознавания' });
      }

      const facets = getFacets(db);
      const config = getEffectiveAiConfig(db);
      const rawResult = await aiImpl.recognizeItemFromImage(config, {
        base64,
        mimeType,
        hint: String(req.body?.hint || '').trim(),
        existingCategories: facets.categories.map((c) => c.name),
        existingLocations: facets.locations.map((l) => l.name),
      });

      const items = Array.isArray(rawResult) ? rawResult : [rawResult];
      res.json({ items, suggestion: items[0] });
    } catch (err) {
      console.error('[AI recognize error]', err?.message || err);
      res.status(400).json({ error: err.message || 'Ошибка распознавания' });
    }
  });

  app.use((err, _req, res, _next) => {
    res.status(400).json({ error: err?.message || 'Ошибка запроса' });
  });

  return { app, db, uploadsDir };
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  const { app } = createApp();
  app.listen(port, () => {
    console.log(`MySklad listening on http://0.0.0.0:${port}`);
  });
}

module.exports = { createApp };
