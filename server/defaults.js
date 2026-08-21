'use strict';
const { db, now } = require('./db');

// Стартовый набор категорий для домашней мастерской.
// Создаётся один раз, при первом запуске пустой базы — дальше правится в интерфейсе.
const t = (key, label) => ({ key, label, type: 'text' });
const n = (key, label) => ({ key, label, type: 'number' });
const sel = (key, label, options) => ({ key, label, type: 'select', options });

const DEFAULT_CATEGORIES = [
  {
    name: 'Резисторы', icon: 'resistor', color: '#f97316', sku_prefix: 'R',
    fields: [t('value', 'Номинал'), sel('power', 'Мощность', ['0.062W', '0.125W', '0.25W', '0.5W', '1W', '2W', '5W']),
      sel('tolerance', 'Допуск', ['0.1%', '1%', '5%', '10%']), sel('package', 'Корпус', ['0402', '0603', '0805', '1206', 'DIP', 'аксиальный'])]
  },
  {
    name: 'Конденсаторы', icon: 'capacitor', color: '#3b82f6', sku_prefix: 'C',
    fields: [t('value', 'Ёмкость'), t('voltage', 'Напряжение'),
      sel('type', 'Тип', ['керамика', 'электролит', 'плёнка', 'тантал']),
      sel('package', 'Корпус', ['0402', '0603', '0805', '1206', 'радиальный', 'аксиальный'])]
  },
  {
    name: 'Индуктивности', icon: 'inductor', color: '#8b5cf6', sku_prefix: 'L',
    fields: [t('value', 'Индуктивность'), t('current', 'Ток'), t('package', 'Корпус')]
  },
  {
    name: 'Диоды и транзисторы', icon: 'diode', color: '#22c55e', sku_prefix: 'D',
    fields: [t('part', 'Маркировка'), sel('type', 'Тип', ['диод', 'стабилитрон', 'Шоттки', 'NPN', 'PNP', 'N-MOSFET', 'P-MOSFET', 'IGBT']),
      t('voltage', 'Напряжение'), t('current', 'Ток'), t('package', 'Корпус')]
  },
  {
    name: 'Микросхемы', icon: 'chip', color: '#06b6d4', sku_prefix: 'IC',
    fields: [t('part', 'Маркировка'), t('function', 'Назначение'), t('package', 'Корпус')]
  },
  {
    name: 'Модули и платы', icon: 'module', color: '#14b8a6', sku_prefix: 'MOD',
    fields: [t('model', 'Модель'), t('interface', 'Интерфейс'), t('voltage', 'Питание')]
  },
  {
    name: 'Светодиоды и индикация', icon: 'led', color: '#eab308', sku_prefix: 'LED',
    fields: [t('color', 'Цвет'), t('size', 'Размер'), t('voltage', 'Напряжение')]
  },
  {
    name: 'Разъёмы и клеммы', icon: 'connector', color: '#ec4899', sku_prefix: 'CON',
    fields: [t('type', 'Тип'), n('pins', 'Контактов'), t('pitch', 'Шаг'), sel('gender', 'Пол', ['папа', 'мама', 'плата'])]
  },
  {
    name: 'Провода и кабели', icon: 'wire', color: '#a3a3a3', sku_prefix: 'W',
    fields: [t('gauge', 'Сечение / AWG'), t('color', 'Цвет'), t('length', 'Длина')]
  },
  {
    name: 'Крепёж', icon: 'screw', color: '#64748b', sku_prefix: 'HW',
    fields: [sel('type', 'Тип', ['винт', 'гайка', 'шайба', 'саморез', 'болт', 'шпилька', 'штифт']),
      t('thread', 'Резьба'), t('length', 'Длина'), sel('head', 'Головка', ['цилиндр', 'потай', 'полукруг', 'шестигранник']),
      sel('material', 'Материал', ['сталь', 'нержавейка', 'латунь', 'пластик'])]
  },
  {
    name: 'Механика', icon: 'mech', color: '#84cc16', sku_prefix: 'MEC',
    fields: [t('type', 'Тип'), t('size', 'Размер'), t('material', 'Материал')]
  },
  {
    name: 'Расходники', icon: 'supplies', color: '#f43f5e', sku_prefix: 'SUP',
    fields: [t('type', 'Тип'), t('size', 'Размер')]
  },
  {
    name: 'Инструмент', icon: 'tool', color: '#0ea5e9', sku_prefix: 'TL',
    fields: [t('type', 'Тип'), t('size', 'Размер'), t('brand', 'Бренд')]
  },
  {
    name: '3D-печать и материалы', icon: 'printer', color: '#f59e0b', sku_prefix: 'MAT',
    fields: [sel('material', 'Материал', ['PLA', 'PETG', 'ABS', 'TPU', 'смола', 'фанера', 'акрил']),
      t('color', 'Цвет'), t('size', 'Размер / диаметр')]
  },
  { name: 'Прочее', icon: 'dot', color: '#94a3b8', sku_prefix: 'X', fields: [] }
];

function ensureDefaultCategories() {
  const count = db.prepare('SELECT COUNT(*) n FROM categories').get().n;
  if (count > 0) return false;

  const insert = db.prepare(`
    INSERT INTO categories (name, icon, color, sku_prefix, fields, sort_order, created_at)
    VALUES (@name, @icon, @color, @sku_prefix, @fields, @sort_order, @ts)`);
  const ts = now();
  db.transaction(() => {
    DEFAULT_CATEGORIES.forEach((c, i) =>
      insert.run({ ...c, fields: JSON.stringify(c.fields), sort_order: i, ts })
    );
  })();
  console.log(`Создан стартовый набор категорий: ${DEFAULT_CATEGORIES.length}`);
  return true;
}

// Раньше значки хранились символами (▭, ⊣⊢, ⚙) — они по-разному выглядели
// на разных системах. Переводим старые значения на имена иконок.
const LEGACY_ICONS = {
  '▭': 'resistor', '⊣⊢': 'capacitor', '◠◠': 'inductor', '▷|': 'diode', '⬛': 'chip',
  '▤': 'module', '☀': 'led', '⊂⊃': 'connector', '〜': 'wire', '⚙': 'screw',
  '◎': 'mech', '◈': 'supplies', '🔧': 'tool', '▦': 'printer', '▪': 'dot', '📦': 'box'
};

function migrateCategoryIcons() {
  const update = db.prepare('UPDATE categories SET icon = ? WHERE id = ?');
  let n = 0;
  for (const c of db.prepare('SELECT id, icon FROM categories').all()) {
    const mapped = LEGACY_ICONS[c.icon];
    if (mapped) {
      update.run(mapped, c.id);
      n++;
    }
  }
  if (n) console.log(`Значки категорий переведены на новый набор: ${n}`);
  return n;
}

module.exports = { DEFAULT_CATEGORIES, ensureDefaultCategories, migrateCategoryIcons };
