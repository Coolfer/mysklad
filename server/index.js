'use strict';
const path = require('path');
const express = require('express');
const { db, DATA_DIR } = require('./db');
const { ensureDefaultCategories, migrateCategoryIcons } = require('./defaults');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';

app.disable('x-powered-by');
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true }));

// Проверка живости — до авторизации, чтобы работал HEALTHCHECK в Docker.
app.get('/api/health', (req, res) => res.json({ ok: true }));

// Необязательная защита паролем — включается переменной окружения MYSKLAD_PASSWORD.
if (process.env.MYSKLAD_PASSWORD) {
  const expected = 'Basic ' + Buffer.from('sklad:' + process.env.MYSKLAD_PASSWORD).toString('base64');
  app.use((req, res, next) => {
    if (req.headers.authorization === expected) return next();
    res.set('WWW-Authenticate', 'Basic realm="MySklad"').status(401).send('Нужна авторизация');
  });
}

app.use('/api/locations', require('./routes/locations').router);
app.use('/api/items', require('./routes/items').router);
app.use('/api/stock', require('./routes/stock'));
app.use('/api/categories', require('./routes/categories'));
app.use('/api/labels', require('./routes/labels'));
app.use('/api', require('./routes/misc'));

app.use('/uploads', express.static(path.join(DATA_DIR, 'uploads'), { maxAge: '7d' }));
app.use(express.static(path.join(__dirname, '..', 'public'), { extensions: ['html'] }));

// SPA: любой не-API маршрут отдаёт оболочку
app.get(/^\/(?!api|uploads).*/, (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

app.use((req, res) => res.status(404).json({ error: 'Не найдено: ' + req.originalUrl }));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error('[ошибка]', err);
  res.status(500).json({ error: err.message || 'Внутренняя ошибка' });
});

ensureDefaultCategories();
migrateCategoryIcons();

app.listen(PORT, HOST, () => {
  const count = db.prepare('SELECT COUNT(*) n FROM items').get().n;
  console.log(`MySklad слушает http://${HOST}:${PORT}`);
  console.log(`База: ${DATA_DIR} · позиций: ${count}`);
});
