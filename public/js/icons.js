// ─── Иконки ─────────────────────────────────────────────────────────────────
// Рисуем сами: текстовые глифы вроде ▭ или ⊣⊢ на разных системах выглядят
// по-разному (а часть просто не имеет начертания). SVG наследует цвет текста
// и всегда одной толщины.

const PATHS = {
  // интерфейс
  home: '<path d="M3.5 10.5 12 3.5l8.5 7"/><path d="M5.5 9.8V20h13V9.8"/><path d="M10 20v-5h4v5"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
  history: '<path d="M3.5 12a8.5 8.5 0 1 0 2.7-6.2"/><path d="M3 4.5v5h5"/><path d="M12 7.5V12l3 2"/>',
  settings: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v2.8M12 18.7v2.8M2.5 12h2.8M18.7 12h2.8M5.2 5.2l2 2M16.8 16.8l2 2M18.8 5.2l-2 2M7.2 16.8l-2 2"/>',
  scan: '<path d="M4 9V5.8A1.8 1.8 0 0 1 5.8 4H9M15 4h3.2A1.8 1.8 0 0 1 20 5.8V9M20 15v3.2a1.8 1.8 0 0 1-1.8 1.8H15M9 20H5.8A1.8 1.8 0 0 1 4 18.2V15"/><path d="M4.5 12h15"/>',
  plus: '<path d="M12 5.5v13M5.5 12h13"/>',
  minus: '<path d="M5.5 12h13"/>',
  edit: '<path d="M4 20h4L18.5 9.5l-4-4L4 16z"/><path d="M14 6l4 4"/>',
  trash: '<path d="M4 7h16"/><path d="M9.5 7V4.8h5V7"/><path d="M6.5 7l.9 13h9.2l.9-13"/>',
  label: '<path d="M3.5 12.5V5.5a2 2 0 0 1 2-2h7l8 8-9 9z"/><circle cx="7.8" cy="7.8" r="1.3"/>',
  right: '<path d="M4.5 12h14M13 6.5l5.5 5.5L13 17.5"/>',
  down: '<path d="M12 4.5v14M6.5 13l5.5 5.5L17.5 13"/>',
  up: '<path d="M12 19.5v-14M6.5 11l5.5-5.5L17.5 11"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  more: '<circle cx="5.5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="18.5" cy="12" r="1.4"/>',
  chevron: '<path d="M9.5 5.5l6.5 6.5-6.5 6.5"/>',
  equals: '<path d="M5.5 9.5h13M5.5 14.5h13"/>',
  list: '<path d="M8.5 6.5h12M8.5 12h12M8.5 17.5h12"/><circle cx="4" cy="6.5" r="1.1"/><circle cx="4" cy="12" r="1.1"/><circle cx="4" cy="17.5" r="1.1"/>',
  download: '<path d="M12 4v11"/><path d="M7.5 10.5L12 15l4.5-4.5"/><path d="M4.5 19.5h15"/>',
  upload: '<path d="M12 19V8"/><path d="M7.5 12.5L12 8l4.5 4.5"/><path d="M4.5 4.5h15"/>',
  warning: '<path d="M12 3.8l8.5 16H3.5z"/><path d="M12 10v4.2"/><circle cx="12" cy="17.2" r="0.9" fill="currentColor" stroke="none"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  refresh: '<path d="M20 12a8 8 0 1 1-2.5-5.8"/><path d="M20.5 4v4.5H16"/>',
  sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/>',
  camera: '<path d="M3.5 8.5h3.2l1.6-2.4h7.4l1.6 2.4h3.2v10H3.5z"/><circle cx="12" cy="13" r="3.4"/>',

  // типы мест
  zone: '<path d="M3.5 10.5 12 3.5l8.5 7"/><path d="M5.5 9.8V20h13V9.8"/><path d="M10 20v-5h4v5"/>',
  rack: '<rect x="3.5" y="3.5" width="17" height="17" rx="2"/><path d="M3.5 9.2h17M3.5 14.8h17"/>',
  shelf: '<rect x="3.5" y="9.5" width="17" height="5" rx="1.2"/><path d="M6.5 14.5v5M17.5 14.5v5"/>',
  organizer: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M9 4v6M15 4v6M8.5 15v5M15.5 15v5"/>',
  cell: '<rect x="4" y="7" width="16" height="10" rx="1.5"/><path d="M10 12h4"/>',
  box: '<path d="M3.5 8L12 3.5 20.5 8v8L12 20.5 3.5 16z"/><path d="M3.5 8l8.5 4.5L20.5 8"/><path d="M12 12.5v8"/>',
  bag: '<path d="M6 8h12l-1 12H7z"/><path d="M9 8V6.2a3 3 0 0 1 6 0V8"/>',

  // категории
  resistor: '<path d="M2.5 12H6"/><rect x="6" y="8.5" width="12" height="7" rx="1"/><path d="M18 12h3.5"/>',
  capacitor: '<path d="M2.5 12h6.5M9 5.5v13M15 5.5v13M15 12h6.5"/>',
  inductor: '<path d="M2.5 15h1.5a2.5 2.5 0 0 1 5 0 2.5 2.5 0 0 1 5 0 2.5 2.5 0 0 1 5 0h2.5"/>',
  diode: '<path d="M2.5 12H7"/><path d="M7 6.5l9 5.5-9 5.5z"/><path d="M16 6.5v11"/><path d="M16 12h5.5"/>',
  chip: '<rect x="7" y="7" width="10" height="10" rx="1.5"/><path d="M10 3.5V7M14 3.5V7M10 17v3.5M14 17v3.5M3.5 10H7M3.5 14H7M17 10h3.5M17 14h3.5"/>',
  module: '<rect x="3" y="4.5" width="18" height="15" rx="2"/><rect x="6.5" y="8" width="6" height="5" rx="1"/><path d="M15.5 8h2.5M15.5 11h2.5M6.5 16h11"/>',
  led: '<path d="M9 18h6M10 21h4"/><path d="M8 12.5a4 4 0 1 1 8 0c0 1.7-1 2.6-1.5 3.5h-5C9 15.1 8 14.2 8 12.5z"/><path d="M12 3v2M4.8 7.3l1.5 1.4M19.2 7.3l-1.5 1.4"/>',
  connector: '<path d="M9 3.5v4.5M15 3.5v4.5"/><path d="M5.5 8h13v4a6.5 6.5 0 0 1-13 0z"/><path d="M12 18.5v2"/>',
  wire: '<path d="M2.5 15c2.5 0 2.5-6 5-6s2.5 6 5 6 2.5-6 5-6 2.5 6 4 6"/>',
  screw: '<path d="M9 3.5h6v2.8l-1 2h-4l-1-2z"/><path d="M10 8.3h4V17l-2 3.5-2-3.5z"/><path d="M10 11h4M10 13.7h4"/>',
  mech: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>',
  supplies: '<rect x="3.5" y="7" width="17" height="10" rx="2"/><path d="M8.5 7v10M15.5 7v10"/>',
  tool: '<path d="M3.5 20.5l5.5-5.5"/><path d="M9 15l-2-2 8-8 2 2z"/><path d="M15 5l2-2 4 4-2 2z"/>',
  printer: '<rect x="3.5" y="8" width="17" height="7" rx="1.5"/><path d="M7 8V3.5h10V8"/><path d="M7 15v5.5h10V15"/>',
  dot: '<circle cx="12" cy="12" r="4.5"/>',

  // Знак приложения — заливкой, чтобы читался в мелком размере на плашке
  logo: '<rect x="3" y="4" width="18" height="5.5" rx="1.6"/><rect x="3" y="11.5" width="8.5" height="8.5" rx="1.6"/><rect x="12.5" y="11.5" width="8.5" height="8.5" rx="1.6"/>'
};

const NS = 'http://www.w3.org/2000/svg';

/** SVG-иконка по имени. Неизвестное имя даёт null. */
export function icon(name, { size = 18, stroke = 1.7, cls = '', filled = false } = {}) {
  const d = PATHS[name];
  if (!d) return null;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('fill', filled ? 'currentColor' : 'none');
  svg.setAttribute('stroke', filled ? 'none' : 'currentColor');
  svg.setAttribute('stroke-width', stroke);
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'icon ' + cls);
  svg.innerHTML = d;
  return svg;
}

export const ICON_NAMES = Object.keys(PATHS);

/** Иконки, предлагаемые для категорий. */
export const CATEGORY_ICONS = [
  'resistor', 'capacitor', 'inductor', 'diode', 'chip', 'module', 'led', 'connector',
  'wire', 'screw', 'mech', 'supplies', 'tool', 'printer', 'box', 'bag', 'label', 'dot'
];

/**
 * Значок категории: имя из набора рисуется SVG, а старое значение
 * (эмодзи или символ) показываем как есть — чтобы ничего не пропало.
 */
export function categoryIcon(value, opts = {}) {
  if (!value) return icon('dot', opts);
  const svg = icon(value, opts);
  if (svg) return svg;
  const span = document.createElement('span');
  span.className = 'icon-text';
  span.textContent = value;
  return span;
}

export const KIND_ICON_NAME = {
  zone: 'zone', rack: 'rack', shelf: 'shelf', organizer: 'organizer',
  cell: 'cell', box: 'box', bag: 'bag', other: 'box'
};

export const kindIcon = (kind, opts) => icon(KIND_ICON_NAME[kind] || 'box', opts);

export const MOVE_ICON_NAME = {
  in: 'down', out: 'up', move: 'right', count: 'equals', adjust: 'equals', create: 'plus'
};
