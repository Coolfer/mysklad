'use strict';
const express = require('express');
const QRCode = require('qrcode');
const { db } = require('../db');

const router = express.Router();

const esc = (s) =>
  String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const baseUrl = (req) => `${req.protocol}://${req.get('host')}`;
const locationUrl = (req, code) => `${baseUrl(req)}/#/l/${encodeURIComponent(code)}`;

/** QR-картинка по произвольному тексту. */
router.get('/qr', async (req, res) => {
  const text = String(req.query.text || '');
  if (!text) return res.status(400).json({ error: 'Нужен параметр text' });
  try {
    const png = await QRCode.toBuffer(text, {
      width: Math.min(1000, Math.max(80, Number(req.query.size) || 300)),
      margin: 1,
      errorCorrectionLevel: 'M'
    });
    res.type('png').set('Cache-Control', 'public, max-age=86400').send(png);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

/**
 * Лист этикеток для печати.
 *   ?ids=1,2,3                 — конкретные места
 *   ?location_id=5&scope=children|subtree|self
 *   ?w=50&h=20                 — размер этикетки в мм
 *   ?qr=1&name=1               — что печатать
 */
router.get('/sheet', async (req, res) => {
  const w = Math.max(15, Math.min(120, Number(req.query.w) || 50));
  const h = Math.max(8, Math.min(80, Number(req.query.h) || 20));
  const withQr = req.query.qr !== '0';
  const withName = req.query.name !== '0';
  const withPath = req.query.path === '1';

  let rows = [];
  if (req.query.ids) {
    const ids = String(req.query.ids).split(',').map(Number).filter(Boolean);
    if (ids.length) {
      rows = db
        .prepare(`SELECT * FROM locations WHERE id IN (${ids.map(() => '?').join(',')}) ORDER BY sort_order, code`)
        .all(...ids);
    }
  } else if (req.query.location_id) {
    const id = Number(req.query.location_id);
    const loc = db.prepare('SELECT * FROM locations WHERE id = ?').get(id);
    if (!loc) return res.status(404).send('Место не найдено');
    const scope = req.query.scope || 'children';
    if (scope === 'self') rows = [loc];
    else if (scope === 'subtree')
      rows = db.prepare('SELECT * FROM locations WHERE path LIKE ? ORDER BY depth, sort_order, code').all(loc.path + '%');
    else rows = db.prepare('SELECT * FROM locations WHERE parent_id = ? ORDER BY sort_order, code').all(id);
  }

  if (!rows.length) return res.status(400).send('Нечего печатать: не выбрано ни одного места');

  const parents = new Map();
  for (const r of rows) {
    if (r.parent_id && !parents.has(r.parent_id)) {
      parents.set(r.parent_id, db.prepare('SELECT code, name FROM locations WHERE id = ?').get(r.parent_id));
    }
  }

  const labels = [];
  for (const r of rows) {
    const qr = withQr ? await QRCode.toDataURL(locationUrl(req, r.code), { margin: 0, width: 200 }) : null;
    const parent = parents.get(r.parent_id);
    labels.push(`
      <div class="label">
        ${qr ? `<img class="qr" src="${qr}" alt="">` : ''}
        <div class="txt">
          <div class="code">${esc(r.code)}</div>
          ${withName && r.name ? `<div class="name">${esc(r.name)}</div>` : ''}
          ${withPath && parent ? `<div class="path">${esc(parent.name || parent.code)}</div>` : ''}
        </div>
      </div>`);
  }

  res.type('html').send(`<!doctype html>
<html lang="ru"><head><meta charset="utf-8">
<title>Этикетки — MySklad</title>
<style>
  @page { size: A4; margin: 8mm; }
  * { box-sizing: border-box; }
  body { font-family: -apple-system, "Segoe UI", Roboto, sans-serif; margin: 0; background: #f4f4f5; }
  .toolbar { padding: 12px 16px; background: #18181b; color: #fff; display: flex; gap: 12px; align-items: center; }
  .toolbar button { padding: 8px 16px; border: 0; border-radius: 6px; background: #f97316; color: #fff; font-weight: 600; cursor: pointer; }
  .sheet { display: flex; flex-wrap: wrap; gap: 2mm; padding: 6mm; background: #fff; }
  .label {
    width: ${w}mm; height: ${h}mm; border: 0.2mm dashed #bbb; border-radius: 1mm;
    display: flex; align-items: center; gap: 1.5mm; padding: 1.2mm; overflow: hidden;
  }
  .qr { height: ${Math.min(h - 3, 26)}mm; width: ${Math.min(h - 3, 26)}mm; }
  .txt { min-width: 0; }
  .code { font-weight: 800; font-size: ${Math.max(3, Math.min(6, h / 3.4))}mm; line-height: 1.05; letter-spacing: -0.02em; }
  .name { font-size: ${Math.max(2.2, Math.min(3.4, h / 6))}mm; color: #333; line-height: 1.15;
          display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .path { font-size: 2.2mm; color: #888; }
  @media print { .toolbar { display: none; } body { background: #fff; } .label { border-color: #ddd; } }
</style></head>
<body>
  <div class="toolbar">
    <button onclick="print()">Печать</button>
    <span>${rows.length} этикеток · ${w}×${h} мм</span>
  </div>
  <div class="sheet">${labels.join('')}</div>
</body></html>`);
});

module.exports = router;
