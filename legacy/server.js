const express = require('express');
const QRCode = require('qrcode');
const path = require('path');
const cors = require('cors');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const DB_FILE = path.join(__dirname, 'data.json');

// ─── Hobby Presets ────────────────────────────────────────────────────────────
const HOBBY_PRESETS = [
  {
    id: 'electronics', name: 'Радиоэлектроника', icon: '📡',
    description: 'Резисторы, конденсаторы, транзисторы, модули и прочая электроника',
    categories: [
      { name: 'Резисторы', icon: '▱', color: '#f97316', fields: [
        { key: 'value', label: 'Номинал', type: 'text' },
        { key: 'power', label: 'Мощность', type: 'text' },
        { key: 'tolerance', label: 'Допуск', type: 'select', options: ['1%','5%','10%','20%'] },
        { key: 'package', label: 'Корпус', type: 'text' },
        { key: 'qty', label: 'Количество', type: 'number' }
      ]},
      { name: 'Конденсаторы', icon: '⚡', color: '#3b82f6', fields: [
        { key: 'capacitance', label: 'Ёмкость', type: 'text' },
        { key: 'voltage', label: 'Напряжение', type: 'text' },
        { key: 'type', label: 'Тип', type: 'select', options: ['Электролит','Керамика','Плёнка','Тантал','Супер-конд.'] },
        { key: 'package', label: 'Корпус', type: 'text' },
        { key: 'qty', label: 'Количество', type: 'number' }
      ]},
      { name: 'Транзисторы / ИС', icon: '💡', color: '#8b5cf6', fields: [
        { key: 'part', label: 'Артикул', type: 'text' },
        { key: 'type', label: 'Тип', type: 'text' },
        { key: 'manufacturer', label: 'Производитель', type: 'text' },
        { key: 'package', label: 'Корпус', type: 'text' },
        { key: 'qty', label: 'Количество', type: 'number' }
      ]},
      { name: 'Диоды', icon: '🔺', color: '#ef4444', fields: [
        { key: 'type', label: 'Тип', type: 'select', options: ['Выпрямительный','Стабилитрон','Шоттки','Светодиод','TVS'] },
        { key: 'voltage', label: 'Напряжение', type: 'text' },
        { key: 'current', label: 'Ток', type: 'text' },
        { key: 'package', label: 'Корпус', type: 'text' },
        { key: 'qty', label: 'Количество', type: 'number' }
      ]},
      { name: 'Разъёмы', icon: '🔌', color: '#14b8a6', fields: [
        { key: 'type', label: 'Тип', type: 'text' },
        { key: 'pins', label: 'Контактов', type: 'number' },
        { key: 'pitch', label: 'Шаг, мм', type: 'text' },
        { key: 'qty', label: 'Количество', type: 'number' }
      ]},
      { name: 'Модули / Платы', icon: '🧩', color: '#10b981', fields: [
        { key: 'model', label: 'Модель', type: 'text' },
        { key: 'description', label: 'Описание', type: 'textarea' },
        { key: 'qty', label: 'Количество', type: 'number' }
      ]},
      { name: 'Провода / Кабели', icon: '〰️', color: '#6366f1', fields: [
        { key: 'type', label: 'Тип', type: 'text' },
        { key: 'section', label: 'Сечение', type: 'text' },
        { key: 'color', label: 'Цвет', type: 'text' },
        { key: 'length', label: 'Длина', type: 'text' },
        { key: 'qty', label: 'Количество', type: 'number' }
      ]},
      { name: 'Индуктивности', icon: '🌀', color: '#f59e0b', fields: [
        { key: 'inductance', label: 'Индуктивность', type: 'text' },
        { key: 'current', label: 'Ток', type: 'text' },
        { key: 'package', label: 'Корпус', type: 'text' },
        { key: 'qty', label: 'Количество', type: 'number' }
      ]}
    ]
  },
  {
    id: '3dprint', name: '3D-печать', icon: '🖨️',
    description: 'Филаменты, запчасти принтера, абразивы и расходники',
    categories: [
      { name: 'Филаменты', icon: '🎨', color: '#ec4899', fields: [
        { key: 'material', label: 'Материал', type: 'select', options: ['PLA','PETG','ABS','TPU','ASA','Nylon','PC','Resin'] },
        { key: 'color', label: 'Цвет', type: 'text' },
        { key: 'diameter', label: 'Диаметр', type: 'select', options: ['1.75 мм','2.85 мм'] },
        { key: 'weight', label: 'Остаток', type: 'text' },
        { key: 'brand', label: 'Бренд', type: 'text' }
      ]},
      { name: 'Запчасти принтера', icon: '⚙️', color: '#64748b', fields: [
        { key: 'printer', label: 'Принтер', type: 'text' },
        { key: 'part', label: 'Деталь', type: 'text' },
        { key: 'qty', label: 'Количество', type: 'number' },
        { key: 'notes', label: 'Заметки', type: 'textarea' }
      ]},
      { name: 'Абразивы', icon: '🪵', color: '#92400e', fields: [
        { key: 'grit', label: 'Зернистость', type: 'number' },
        { key: 'type', label: 'Тип', type: 'text' },
        { key: 'qty', label: 'Количество', type: 'number' }
      ]},
      { name: 'Крепёж', icon: '🔩', color: '#78716c', fields: [
        { key: 'type', label: 'Тип', type: 'select', options: ['Болт','Гайка','Шайба','Винт','Саморез','Дюбель','Стойка'] },
        { key: 'size', label: 'Размер', type: 'text' },
        { key: 'material', label: 'Материал', type: 'select', options: ['Сталь','Нержавейка','Латунь','Алюминий','Пластик'] },
        { key: 'qty', label: 'Количество', type: 'number' }
      ]}
    ]
  },
  {
    id: 'diy', name: 'DIY / Мастерская', icon: '🔨',
    description: 'Крепёж, инструменты, материалы для мастерской',
    categories: [
      { name: 'Крепёж', icon: '🔩', color: '#78716c', fields: [
        { key: 'type', label: 'Тип', type: 'select', options: ['Болт','Гайка','Шайба','Винт','Саморез','Дюбель','Стойка'] },
        { key: 'size', label: 'Размер', type: 'text' },
        { key: 'material', label: 'Материал', type: 'select', options: ['Сталь','Нержавейка','Латунь','Алюминий','Пластик'] },
        { key: 'qty', label: 'Количество', type: 'number' }
      ]},
      { name: 'Инструменты', icon: '🔧', color: '#d97706', fields: [
        { key: 'purpose', label: 'Назначение', type: 'text' },
        { key: 'brand', label: 'Производитель', type: 'text' },
        { key: 'condition', label: 'Состояние', type: 'select', options: ['Новый','Рабочий','Требует обслуживания','На ремонте'] }
      ]},
      { name: 'Материалы', icon: '🪣', color: '#0ea5e9', fields: [
        { key: 'type', label: 'Тип', type: 'text' },
        { key: 'size', label: 'Размер/объём', type: 'text' },
        { key: 'qty', label: 'Количество', type: 'number' }
      ]},
      { name: 'Краски / Покрытия', icon: '🖌️', color: '#a855f7', fields: [
        { key: 'type', label: 'Тип', type: 'text' },
        { key: 'color', label: 'Цвет', type: 'text' },
        { key: 'volume', label: 'Объём', type: 'text' },
        { key: 'brand', label: 'Бренд', type: 'text' }
      ]}
    ]
  },
  {
    id: 'modeling', name: 'Моделизм', icon: '🚁',
    description: 'Клей, краски, детали моделей и инструменты',
    categories: [
      { name: 'Краски (моделизм)', icon: '🎨', color: '#a855f7', fields: [
        { key: 'color', label: 'Цвет', type: 'text' },
        { key: 'type', label: 'Тип', type: 'select', options: ['Акрил','Эмаль','Лак','Грунт','Масло'] },
        { key: 'volume', label: 'Объём', type: 'text' },
        { key: 'brand', label: 'Бренд', type: 'text' }
      ]},
      { name: 'Клей / Химия', icon: '🧪', color: '#10b981', fields: [
        { key: 'type', label: 'Тип', type: 'text' },
        { key: 'volume', label: 'Объём', type: 'text' },
        { key: 'brand', label: 'Бренд', type: 'text' }
      ]},
      { name: 'Детали моделей', icon: '🚗', color: '#64748b', fields: [
        { key: 'scale', label: 'Масштаб', type: 'text' },
        { key: 'brand', label: 'Производитель', type: 'text' },
        { key: 'qty', label: 'Количество', type: 'number' },
        { key: 'notes', label: 'Описание', type: 'textarea' }
      ]}
    ]
  },
  {
    id: 'fishing', name: 'Рыбалка', icon: '🎣',
    description: 'Приманки, оснастка, леска и аксессуары',
    categories: [
      { name: 'Приманки', icon: '🐟', color: '#0ea5e9', fields: [
        { key: 'type', label: 'Тип', type: 'text' },
        { key: 'size', label: 'Размер/вес', type: 'text' },
        { key: 'color', label: 'Цвет', type: 'text' },
        { key: 'qty', label: 'Количество', type: 'number' }
      ]},
      { name: 'Крючки / Оснастка', icon: '🪝', color: '#f97316', fields: [
        { key: 'type', label: 'Тип', type: 'text' },
        { key: 'size', label: 'Номер/размер', type: 'text' },
        { key: 'qty', label: 'Количество', type: 'number' }
      ]},
      { name: 'Леска / Шнур', icon: '🧵', color: '#84cc16', fields: [
        { key: 'type', label: 'Тип', type: 'select', options: ['Монофил','Плетёнка','Флюорокарбон'] },
        { key: 'diameter', label: 'Диаметр', type: 'text' },
        { key: 'test', label: 'Тест (кг)', type: 'text' },
        { key: 'length', label: 'Длина (м)', type: 'text' }
      ]}
    ]
  },
  {
    id: 'photo', name: 'Фото / Видео', icon: '📷',
    description: 'Аксессуары, фильтры, кабели и запасные части',
    categories: [
      { name: 'Аксессуары (фото)', icon: '📷', color: '#1d4ed8', fields: [
        { key: 'type', label: 'Тип', type: 'text' },
        { key: 'compatibility', label: 'Совместимость', type: 'text' },
        { key: 'condition', label: 'Состояние', type: 'select', options: ['Новый','Отличное','Хорошее','Рабочее'] },
        { key: 'qty', label: 'Количество', type: 'number' }
      ]},
      { name: 'Фильтры', icon: '🌈', color: '#7c3aed', fields: [
        { key: 'type', label: 'Тип', type: 'text' },
        { key: 'diameter', label: 'Диаметр (мм)', type: 'text' },
        { key: 'brand', label: 'Бренд', type: 'text' }
      ]},
      { name: 'Кабели / Адаптеры', icon: '🔌', color: '#0f766e', fields: [
        { key: 'type', label: 'Тип', type: 'text' },
        { key: 'length', label: 'Длина', type: 'text' },
        { key: 'qty', label: 'Количество', type: 'number' }
      ]}
    ]
  },
  {
    id: 'general', name: 'Общее', icon: '📦',
    description: 'Универсальные категории для любых предметов',
    categories: [
      { name: 'Прочее', icon: '📦', color: '#6b7280', fields: [
        { key: 'description', label: 'Описание', type: 'textarea' },
        { key: 'qty', label: 'Количество', type: 'number' },
        { key: 'condition', label: 'Состояние', type: 'text' }
      ]}
    ]
  }
];

// ─── JSON File Database ────────────────────────────────────────────────────────
function defaultDB() {
  return { modules: [], cells: [], categories: [], items: [],
    _nextModuleId: 1, _nextCellId: 1, _nextCategoryId: 1, _nextItemId: 1 };
}

function loadDB() {
  if (!fs.existsSync(DB_FILE)) {
    const d = defaultDB();
    fs.writeFileSync(DB_FILE, JSON.stringify(d, null, 2));
    return d;
  }
  try {
    const d = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    // migrate old data
    if (!d.categories) d.categories = [];
    if (!d.items) d.items = [];
    if (!d._nextCategoryId) d._nextCategoryId = 1;
    if (!d._nextItemId) d._nextItemId = 1;
    return d;
  } catch {
    return defaultDB();
  }
}

function saveDB(db) {
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}

function now() {
  return new Date().toISOString().replace('T', ' ').slice(0, 19);
}

// ─── Middleware ────────────────────────────────────────────────────────────────
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ─── Helpers ──────────────────────────────────────────────────────────────────
function syncCells(db, moduleId, rowsConfig) {
  rowsConfig.forEach((colCount, rowIdx) => {
    for (let colIdx = 0; colIdx < colCount; colIdx++) {
      const exists = db.cells.find(c =>
        c.module_id === moduleId && c.row_index === rowIdx && c.col_index === colIdx);
      if (!exists) {
        db.cells.push({ id: db._nextCellId++, module_id: moduleId,
          row_index: rowIdx, col_index: colIdx, label: '', notes: '', updated_at: now() });
      }
    }
  });
  db.cells = db.cells.filter(cell => {
    if (cell.module_id !== moduleId) return true;
    const rowCount = rowsConfig[cell.row_index];
    return rowCount !== undefined && cell.col_index < rowCount;
  });
}

function cellName(cell) {
  return String.fromCharCode(65 + cell.row_index) + (cell.col_index + 1);
}

// ─── Presets API ──────────────────────────────────────────────────────────────
app.get('/api/presets', (req, res) => {
  res.json(HOBBY_PRESETS.map(p => ({ id: p.id, name: p.name, icon: p.icon, description: p.description,
    categoryCount: p.categories.length, categories: p.categories })));
});

app.get('/api/presets/:id', (req, res) => {
  const preset = HOBBY_PRESETS.find(p => p.id === req.params.id);
  if (!preset) return res.status(404).json({ error: 'Preset not found' });
  res.json(preset);
});

app.post('/api/setup', (req, res) => {
  const { hobbyIds } = req.body;
  if (!Array.isArray(hobbyIds)) return res.status(400).json({ error: 'hobbyIds must be array' });

  const db = loadDB();
  let created = 0;
  for (const hobbyId of hobbyIds) {
    const preset = HOBBY_PRESETS.find(p => p.id === hobbyId);
    if (!preset) continue;
    for (const catTemplate of preset.categories) {
      const exists = db.categories.find(c => c.name === catTemplate.name);
      if (!exists) {
        db.categories.push({ id: db._nextCategoryId++, ...catTemplate, created_at: now() });
        created++;
      }
    }
  }
  saveDB(db);
  res.json({ created, total: db.categories.length });
});

// ─── Modules API ──────────────────────────────────────────────────────────────
app.get('/api/modules', (req, res) => {
  const db = loadDB();
  res.json(db.modules.slice().sort((a, b) => a.id - b.id));
});

app.get('/api/modules/:id', (req, res) => {
  const db = loadDB();
  const m = db.modules.find(m => m.id === parseInt(req.params.id));
  if (!m) return res.status(404).json({ error: 'Module not found' });
  res.json(m);
});

app.post('/api/modules', (req, res) => {
  const { name, rows_config } = req.body;
  if (!name) return res.status(400).json({ error: 'Name is required' });
  const db = loadDB();
  const config = rows_config || [4, 4, 4, 4, 4, 2, 2];
  const m = { id: db._nextModuleId++, name, rows_config: config, created_at: now() };
  db.modules.push(m);
  syncCells(db, m.id, config);
  saveDB(db);
  res.status(201).json(m);
});

app.put('/api/modules/:id', (req, res) => {
  const db = loadDB();
  const idx = db.modules.findIndex(m => m.id === parseInt(req.params.id));
  if (idx === -1) return res.status(404).json({ error: 'Module not found' });
  const { name, rows_config } = req.body;
  if (name) db.modules[idx].name = name;
  if (rows_config) { db.modules[idx].rows_config = rows_config; syncCells(db, db.modules[idx].id, rows_config); }
  saveDB(db);
  res.json(db.modules[idx]);
});

app.delete('/api/modules/:id', (req, res) => {
  const db = loadDB();
  const moduleId = parseInt(req.params.id);
  const cellIds = db.cells.filter(c => c.module_id === moduleId).map(c => c.id);
  db.modules = db.modules.filter(m => m.id !== moduleId);
  db.cells = db.cells.filter(c => c.module_id !== moduleId);
  db.items = db.items.map(it => cellIds.includes(it.cell_id) ? { ...it, cell_id: null } : it);
  saveDB(db);
  res.json({ success: true });
});

// ─── Cells API ────────────────────────────────────────────────────────────────
app.get('/api/modules/:id/cells', (req, res) => {
  const db = loadDB();
  const moduleId = parseInt(req.params.id);
  const cells = db.cells.filter(c => c.module_id === moduleId)
    .sort((a, b) => a.row_index - b.row_index || a.col_index - b.col_index);
  res.json(cells);
});

app.get('/api/cells/:id', (req, res) => {
  const db = loadDB();
  const cell = db.cells.find(c => c.id === parseInt(req.params.id));
  if (!cell) return res.status(404).json({ error: 'Cell not found' });
  const module = db.modules.find(m => m.id === cell.module_id);
  res.json({ ...cell, module_name: module?.name || '?', rows_config: module?.rows_config || [] });
});

app.put('/api/cells/:id', (req, res) => {
  const db = loadDB();
  const idx = db.cells.findIndex(c => c.id === parseInt(req.params.id));
  if (idx === -1) return res.status(404).json({ error: 'Cell not found' });
  const { label, notes } = req.body;
  if (label !== undefined) db.cells[idx].label = label;
  if (notes !== undefined) db.cells[idx].notes = notes;
  db.cells[idx].updated_at = now();
  saveDB(db);
  res.json(db.cells[idx]);
});

// ─── Cell Items ───────────────────────────────────────────────────────────────
app.get('/api/cells/:id/items', (req, res) => {
  const db = loadDB();
  const cellId = parseInt(req.params.id);
  const items = db.items.filter(it => it.cell_id === cellId);
  const result = items.map(it => {
    const cat = db.categories.find(c => c.id === it.category_id);
    return { ...it, category: cat || null };
  });
  res.json(result);
});

// ─── Categories API ───────────────────────────────────────────────────────────
app.get('/api/categories', (req, res) => {
  const db = loadDB();
  const result = db.categories.map(cat => ({
    ...cat, itemCount: db.items.filter(it => it.category_id === cat.id).length
  }));
  res.json(result.sort((a, b) => a.id - b.id));
});

app.post('/api/categories', (req, res) => {
  const { name, icon, color, fields } = req.body;
  if (!name) return res.status(400).json({ error: 'Name required' });
  const db = loadDB();
  const cat = { id: db._nextCategoryId++, name, icon: icon || '📦', color: color || '#6b7280',
    fields: fields || [], created_at: now() };
  db.categories.push(cat);
  saveDB(db);
  res.status(201).json(cat);
});

app.put('/api/categories/:id', (req, res) => {
  const db = loadDB();
  const idx = db.categories.findIndex(c => c.id === parseInt(req.params.id));
  if (idx === -1) return res.status(404).json({ error: 'Category not found' });
  const { name, icon, color, fields } = req.body;
  if (name !== undefined) db.categories[idx].name = name;
  if (icon !== undefined) db.categories[idx].icon = icon;
  if (color !== undefined) db.categories[idx].color = color;
  if (fields !== undefined) db.categories[idx].fields = fields;
  saveDB(db);
  res.json(db.categories[idx]);
});

app.delete('/api/categories/:id', (req, res) => {
  const db = loadDB();
  const catId = parseInt(req.params.id);
  db.categories = db.categories.filter(c => c.id !== catId);
  db.items = db.items.map(it => it.category_id === catId ? { ...it, category_id: null } : it);
  saveDB(db);
  res.json({ success: true });
});

// ─── Items API ────────────────────────────────────────────────────────────────
app.get('/api/items', (req, res) => {
  const db = loadDB();
  let items = db.items;
  const { q, cat, cell, unplaced } = req.query;

  if (q) {
    const lq = q.toLowerCase();
    items = items.filter(it => {
      if (it.name.toLowerCase().includes(lq)) return true;
      if (it.notes && it.notes.toLowerCase().includes(lq)) return true;
      if (it.fields) {
        return Object.values(it.fields).some(v => v && String(v).toLowerCase().includes(lq));
      }
      return false;
    });
  }
  if (cat) items = items.filter(it => it.category_id === parseInt(cat));
  if (cell) items = items.filter(it => it.cell_id === parseInt(cell));
  if (unplaced === 'true') items = items.filter(it => !it.cell_id);

  const result = items.map(it => {
    const cat = db.categories.find(c => c.id === it.category_id);
    const cell = it.cell_id ? db.cells.find(c => c.id === it.cell_id) : null;
    const module = cell ? db.modules.find(m => m.id === cell.module_id) : null;
    return { ...it, category: cat || null,
      location: cell ? { cell_id: cell.id, cell_name: cellName(cell),
        module_id: module?.id, module_name: module?.name || '?' } : null };
  });
  res.json(result);
});

app.get('/api/items/:id', (req, res) => {
  const db = loadDB();
  const it = db.items.find(i => i.id === parseInt(req.params.id));
  if (!it) return res.status(404).json({ error: 'Item not found' });
  const cat = db.categories.find(c => c.id === it.category_id);
  const cell = it.cell_id ? db.cells.find(c => c.id === it.cell_id) : null;
  const module = cell ? db.modules.find(m => m.id === cell.module_id) : null;
  res.json({ ...it, category: cat || null,
    location: cell ? { cell_id: cell.id, cell_name: cellName(cell),
      module_id: module?.id, module_name: module?.name || '?' } : null });
});

app.post('/api/items', (req, res) => {
  const { name, category_id, cell_id, fields, notes } = req.body;
  if (!name) return res.status(400).json({ error: 'Name required' });
  const db = loadDB();
  const it = { id: db._nextItemId++, name, category_id: category_id || null,
    cell_id: cell_id || null, fields: fields || {}, notes: notes || '',
    created_at: now(), updated_at: now() };
  db.items.push(it);
  saveDB(db);
  res.status(201).json(it);
});

app.put('/api/items/:id', (req, res) => {
  const db = loadDB();
  const idx = db.items.findIndex(i => i.id === parseInt(req.params.id));
  if (idx === -1) return res.status(404).json({ error: 'Item not found' });
  const { name, category_id, cell_id, fields, notes } = req.body;
  if (name !== undefined) db.items[idx].name = name;
  if (category_id !== undefined) db.items[idx].category_id = category_id;
  if ('cell_id' in req.body) db.items[idx].cell_id = cell_id;
  if (fields !== undefined) db.items[idx].fields = fields;
  if (notes !== undefined) db.items[idx].notes = notes;
  db.items[idx].updated_at = now();
  saveDB(db);
  res.json(db.items[idx]);
});

app.delete('/api/items/:id', (req, res) => {
  const db = loadDB();
  db.items = db.items.filter(i => i.id !== parseInt(req.params.id));
  saveDB(db);
  res.json({ success: true });
});

app.post('/api/items/bulk-delete', (req, res) => {
  const { ids } = req.body;
  if (!Array.isArray(ids)) return res.status(400).json({ error: 'IDs array required' });
  const db = loadDB();
  db.items = db.items.filter(i => !ids.includes(i.id));
  saveDB(db);
  res.json({ success: true });
});

app.post('/api/items/bulk-update', (req, res) => {
  const { ids, updates } = req.body;
  if (!Array.isArray(ids) || !updates) return res.status(400).json({ error: 'IDs array and updates object required' });
  const db = loadDB();
  db.items = db.items.map(it => {
    if (ids.includes(it.id)) {
      const updated = { ...it };
      if ('cell_id' in updates) updated.cell_id = updates.cell_id;
      if ('category_id' in updates) updated.category_id = updates.category_id;
      updated.updated_at = now();
      return updated;
    }
    return it;
  });
  saveDB(db);
  res.json({ success: true });
});

// ─── Search API ───────────────────────────────────────────────────────────────
app.get('/api/search', (req, res) => {
  const { q } = req.query;
  if (!q || q.length < 2) return res.json([]);
  const db = loadDB();
  const lq = q.toLowerCase();
  const results = db.items.filter(it => {
    if (it.name.toLowerCase().includes(lq)) return true;
    if (it.notes && it.notes.toLowerCase().includes(lq)) return true;
    if (it.fields) return Object.values(it.fields).some(v => v && String(v).toLowerCase().includes(lq));
    return false;
  }).map(it => {
    const cat = db.categories.find(c => c.id === it.category_id);
    const cell = it.cell_id ? db.cells.find(c => c.id === it.cell_id) : null;
    const module = cell ? db.modules.find(m => m.id === cell.module_id) : null;
    return { ...it, category: cat || null,
      location: cell ? { cell_id: cell.id, cell_name: cellName(cell),
        module_id: module?.id, module_name: module?.name || '?' } : null };
  });
  res.json(results.slice(0, 50));
});

// ─── QR Code API ──────────────────────────────────────────────────────────────
app.get('/api/cells/:id/qr', async (req, res) => {
  const db = loadDB();
  const cell = db.cells.find(c => c.id === parseInt(req.params.id));
  if (!cell) return res.status(404).json({ error: 'Cell not found' });
  const host = req.headers.host;
  const protocol = req.headers['x-forwarded-proto'] || 'http';
  const url = `${protocol}://${host}/cell.html?id=${cell.id}`;
  try {
    const qrBuffer = await QRCode.toBuffer(url, { errorCorrectionLevel: 'M', type: 'png', width: 200, margin: 2,
      color: { dark: '#1a1a2e', light: '#ffffff' } });
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Content-Disposition', `attachment; filename="QR_cell_${cell.id}.png"`);
    res.send(qrBuffer);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/cells/:id/qr-data', async (req, res) => {
  const db = loadDB();
  const cell = db.cells.find(c => c.id === parseInt(req.params.id));
  if (!cell) return res.status(404).json({ error: 'Cell not found' });
  const host = req.headers.host;
  const protocol = req.headers['x-forwarded-proto'] || 'http';
  const url = `${protocol}://${host}/cell.html?id=${cell.id}`;
  try {
    const dataUrl = await QRCode.toDataURL(url, { errorCorrectionLevel: 'M', width: 180, margin: 2,
      color: { dark: '#1a1a2e', light: '#ffffff' } });
    res.json({ dataUrl, url });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ─── QR Print Sheet ─────────────────────────────────────────────────────────
app.get('/api/modules/:id/qr-sheet', async (req, res) => {
  const db = loadDB();
  const module = db.modules.find(m => m.id === parseInt(req.params.id));
  if (!module) return res.status(404).json({ error: 'Module not found' });

  const size = req.query.size || 'a4'; // 'a4' | '30x20' | '43x25'
  const cells = db.cells.filter(c => c.module_id === module.id)
    .sort((a, b) => a.row_index - b.row_index || a.col_index - b.col_index);
  const host = req.headers.host;
  const protocol = req.headers['x-forwarded-proto'] || 'http';
  const esc = s => s.replace(/&/g,'&amp;').replace(/</g,'&lt;');
  const qrPx = size === '30x20' ? 90 : size === '43x25' ? 120 : 160;

  const cellsWithQR = await Promise.all(cells.map(async cell => {
    const url = `${protocol}://${host}/cell.html?id=${cell.id}`;
    const dataUrl = await QRCode.toDataURL(url, {
      errorCorrectionLevel: 'M', width: qrPx, margin: 1,
      color: { dark: '#000000', light: '#ffffff' }
    });
    const items = db.items.filter(it => it.cell_id === cell.id);
    return { ...cell, qrDataUrl: dataUrl, items };
  }));

  // ── Thermal sticker layout (30x20 or 43x25) ──────────────────────────────────
  if (size === '30x20' || size === '43x25') {
    const W    = size === '30x20' ? 30 : 43;
    const H    = size === '30x20' ? 20 : 25;
    const qrMm = size === '30x20' ? 14 : 20;
    const fCell= size === '30x20' ? 6  : 8;
    const fMod = size === '30x20' ? 3.5: 5;
    const fItm = size === '30x20' ? 3  : 4;

    const stickers = cellsWithQR.map(cell => {
      const cn = cellName(cell);
      const preview = cell.items.slice(0, 4).map(it => esc(it.name)).join(', ');
      const more = cell.items.length > 4 ? ` +${cell.items.length - 4}` : '';
      return `<div class="sticker">
  <img class="sq" src="${cell.qrDataUrl}" alt="${cn}" />
  <div class="si">
    <div class="sc">${cn}</div>
    <div class="sm">${esc(module.name)}</div>
    ${preview ? `<div class="sx">${preview}${more}</div>` : '<div class="sx empty">— пусто —</div>'}
  </div>
</div>`;
    }).join('\n');

    const html = `<!DOCTYPE html><html lang="ru"><head><meta charset="UTF-8">
<title>Стикеры ${W}×${H}мм — ${esc(module.name)}</title>
<style>
*{box-sizing:border-box;margin:0;padding:0;}
@page{size:${W}mm ${H}mm;margin:0;}
html,body{width:${W}mm;background:#fff;font-family:Arial,Helvetica,sans-serif;}
.sticker{
  width:${W}mm;height:${H}mm;
  display:flex;align-items:center;
  padding:1mm 1.5mm;gap:1.5mm;
  overflow:hidden;
  page-break-after:always;break-after:page;
}
.sq{width:${qrMm}mm;height:${qrMm}mm;flex-shrink:0;image-rendering:pixelated;}
.si{flex:1;min-width:0;display:flex;flex-direction:column;gap:0.4mm;overflow:hidden;}
.sc{font-size:${fCell}pt;font-weight:900;color:#000;letter-spacing:.3px;line-height:1;}
.sm{font-size:${fMod}pt;color:#444;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.sx{font-size:${fItm}pt;color:#222;overflow:hidden;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;line-height:1.35;}
.sx.empty{color:#aaa;}
@media print{.no-print{display:none!important;}}
</style></head>
<body>
<div class="no-print" style="position:fixed;top:0;left:0;right:0;z-index:99;background:#1a1a2e;color:#f1f1f8;padding:10px 16px;display:flex;align-items:center;gap:12px;font-family:Arial;font-size:13px;border-bottom:2px solid #f97316;">
  <span>🖨️ <strong>Стикеры ${W}×${H}мм</strong> — ${esc(module.name)} — ${cellsWithQR.length} шт.</span>
  <button onclick="window.print()" style="padding:6px 20px;background:#f97316;color:white;border:none;border-radius:5px;cursor:pointer;font-size:13px;font-weight:bold;">Печать</button>
  <button onclick="window.close()" style="padding:6px 12px;background:rgba(255,255,255,.1);color:#ccc;border:1px solid rgba(255,255,255,.2);border-radius:5px;cursor:pointer;font-size:13px;">✕</button>
  <span style="margin-left:auto;font-size:11px;color:#9898b4;">Бумага: ${W}×${H}мм, поля = 0, масштаб = 100%</span>
</div>
<div style="height:42px;" class="no-print"></div>
${stickers}
</body></html>`;
    return res.send(html);
  }

  // ── A4 grid layout (original) ─────────────────────────────────────────────────
  const cellsHtml = cellsWithQR.map(cell => {
    const cn = cellName(cell);
    const itemsText = cell.items.map(it => it.name).slice(0, 3).join(', ');
    return `<div class="qr-label"><img src="${cell.qrDataUrl}" alt="QR ${cn}" />
      <div class="qr-info"><div class="qr-module">${esc(module.name)}</div>
      <div class="qr-cell">${cn}</div>
      ${itemsText ? `<div class="qr-content">${esc(itemsText)}</div>` : ''}</div></div>`;
  }).join('');

  const html = `<!DOCTYPE html><html lang="ru"><head><meta charset="UTF-8">
<title>QR-этикетки — ${esc(module.name)}</title>
<style>*{box-sizing:border-box;margin:0;padding:0;}body{font-family:Arial,sans-serif;background:#fff;padding:10mm;}
h1{text-align:center;margin-bottom:8mm;font-size:14pt;color:#333;}
.grid{display:flex;flex-wrap:wrap;gap:4mm;}.qr-label{width:45mm;border:.5mm solid #ccc;border-radius:2mm;padding:2mm;display:flex;flex-direction:column;align-items:center;page-break-inside:avoid;}
.qr-label img{width:35mm;height:35mm;}.qr-info{text-align:center;margin-top:1mm;}
.qr-module{font-size:6pt;color:#666;}.qr-cell{font-size:10pt;font-weight:bold;color:#222;}
.qr-content{font-size:6pt;color:#444;max-width:40mm;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
@media print{body{padding:5mm;}.no-print{display:none;}}</style></head>
<body><div class="no-print" style="text-align:center;margin-bottom:10px;">
<button onclick="window.print()" style="padding:8px 24px;font-size:14px;cursor:pointer;background:#f97316;color:white;border:none;border-radius:6px;">🖨️ Печать</button>
<button onclick="window.close()" style="padding:8px 16px;font-size:14px;cursor:pointer;margin-left:8px;border:1px solid #ccc;border-radius:6px;">✕ Закрыть</button></div>
<h1>QR-этикетки — ${esc(module.name)}</h1><div class="grid">${cellsHtml}</div></body></html>`;
  res.send(html);
});


// ─── Stats API ────────────────────────────────────────────────────────────────
app.get('/api/stats', (req, res) => {
  const db = loadDB();
  res.json({
    modules: db.modules.length, cells: db.cells.length,
    categories: db.categories.length, items: db.items.length,
    placedItems: db.items.filter(it => it.cell_id).length,
    setupDone: db.categories.length > 0
  });
});

// ─── Start ────────────────────────────────────────────────────────────────────
app.listen(PORT, HOST, () => {
  console.log(`\n🗄️  MySklad v2 запущен!`);
  console.log(`   Локально:   http://localhost:${PORT}`);
  console.log(`   По сети:    http://<ваш-IP>:${PORT}`);
  console.log(`   Данные:     ${DB_FILE}\n`);
});
