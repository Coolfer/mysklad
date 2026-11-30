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

function safeUnlink(uploadsDir, photoPath) {
  if (!photoPath) return;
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

  // ─── Позиции склада ────────────────────────────────────────────────────────
  app.get('/api/items', (req, res) => {
    const q = String(req.query.q || '').trim();
    const location = String(req.query.location || '').trim();
    const category = String(req.query.category || '').trim();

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
      if (req.file) safeUnlink(uploadsDir, req.file.filename);
      return res.status(400).json({ error: 'Название позиции обязательно' });
    }

    const photoPath = req.file ? `/uploads/${req.file.filename}` : String(body.photo_path || '').trim();
    const info = db
      .prepare(
        `INSERT INTO items (name, category, location, quantity, unit, tags, notes, photo_path)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        name,
        String(body.category || '').trim(),
        String(body.location || '').trim(),
        parseQuantity(body.quantity, 1),
        String(body.unit || 'шт').trim() || 'шт',
        String(body.tags || '').trim(),
        String(body.notes || '').trim(),
        photoPath
      );

    const item = db.prepare('SELECT * FROM items WHERE id = ?').get(info.lastInsertRowid);
    res.status(201).json({ item, facets: getFacets(db) });
  });

  app.patch('/api/items/:id', upload.single('photo'), (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM items WHERE id = ?').get(id);
    if (!existing) {
      if (req.file) safeUnlink(uploadsDir, req.file.filename);
      return res.status(404).json({ error: 'Позиция не найдена' });
    }

    const body = req.body || {};
    const name = body.name !== undefined ? String(body.name).trim() : existing.name;
    if (!name) {
      if (req.file) safeUnlink(uploadsDir, req.file.filename);
      return res.status(400).json({ error: 'Название не может быть пустым' });
    }

    let photoPath = existing.photo_path;
    if (req.file) {
      safeUnlink(uploadsDir, existing.photo_path);
      photoPath = `/uploads/${req.file.filename}`;
    } else if (body.remove_photo === '1' || body.remove_photo === true) {
      safeUnlink(uploadsDir, existing.photo_path);
      photoPath = '';
    }

    db.prepare(
      `UPDATE items
       SET name = ?, category = ?, location = ?, quantity = ?, unit = ?, tags = ?, notes = ?, photo_path = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      name,
      body.category !== undefined ? String(body.category).trim() : existing.category,
      body.location !== undefined ? String(body.location).trim() : existing.location,
      body.quantity !== undefined ? parseQuantity(body.quantity, existing.quantity) : existing.quantity,
      body.unit !== undefined ? String(body.unit).trim() || 'шт' : existing.unit,
      body.tags !== undefined ? String(body.tags).trim() : existing.tags,
      body.notes !== undefined ? String(body.notes).trim() : existing.notes,
      photoPath,
      id
    );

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
    safeUnlink(uploadsDir, existing.photo_path);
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
      const suggestion = await aiImpl.recognizeItemFromImage(config, {
        base64,
        mimeType,
        hint: String(req.body?.hint || '').trim(),
        existingCategories: facets.categories.map((c) => c.name),
        existingLocations: facets.locations.map((l) => l.name),
      });

      res.json({ suggestion });
    } catch (err) {
      res.status(400).json({ error: err.message || 'Ошибка распознавания' });
    }
  });

  // Fallback для SPA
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
