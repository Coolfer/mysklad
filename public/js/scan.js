// ─── Сканирование QR с этикеток ─────────────────────────────────────────────
import { el, mount, openModal, toast } from './util.js';
import { api } from './api.js';
import { store } from './store.js';

const hasDetector = () => 'BarcodeDetector' in window;

/**
 * openScanner({ pickLocation, onLocation, onItem })
 * По умолчанию переходит на найденное место/позицию.
 * pickLocation — не переходить, а вернуть место через onLocation.
 */
export function openScanner({ pickLocation = false, onLocation, onItem } = {}) {
  const video = el('video', { id: 'scanner-video', playsinline: true, muted: true, autoplay: true });
  const status = el('p', { class: 'hint' }, 'Наведите камеру на этикетку');
  const manual = el('input', {
    class: 'input',
    placeholder: 'или введите код места: A-M1-C3',
    autocomplete: 'off',
    autocapitalize: 'characters'
  });

  let stream = null;
  let stopped = false;

  const stop = () => {
    stopped = true;
    if (stream) stream.getTracks().forEach((t) => t.stop());
    stream = null;
  };

  const finish = async (raw) => {
    const code = String(raw || '').trim();
    if (!code) return;
    try {
      const found = await api.resolve(code);
      stop();
      close();
      if (found.type === 'location') {
        if (pickLocation && onLocation) return onLocation(found);
        const { go } = await import('./app.js');
        go('/l/' + found.id);
      } else {
        if (onItem) return onItem(found);
        const { go } = await import('./app.js');
        go('/i/' + found.id);
      }
    } catch (e) {
      mount(status, el('span', { style: { color: 'var(--red)' } }, e.message));
    }
  };

  manual.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') finish(manual.value);
  });

  const { close } = openModal({
    title: 'Сканировать',
    body: el('div', {},
      hasDetector() ? video : el('div', { class: 'card small muted' },
        'Браузер не умеет распознавать QR (нужен Chrome на Android или свежий Edge). ' +
        'Код с этикетки можно ввести вручную — или открыть ссылку из камеры телефона.'),
      el('div', { style: { marginTop: '12px' } }, manual),
      status),
    actions: (done) => [
      el('button', { class: 'btn btn-ghost', onclick: () => { stop(); done(); } }, 'Закрыть'),
      el('button', { class: 'btn btn-primary', onclick: () => finish(manual.value) }, 'Найти')
    ],
    onClose: stop
  });

  if (!hasDetector()) {
    setTimeout(() => manual.focus(), 60);
    return;
  }

  (async () => {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      video.srcObject = stream;
      await video.play();
      const detector = new window.BarcodeDetector({ formats: ['qr_code', 'code_128', 'ean_13'] });

      const tick = async () => {
        if (stopped) return;
        try {
          const codes = await detector.detect(video);
          if (codes && codes.length) {
            if (navigator.vibrate) navigator.vibrate(60);
            return finish(codes[0].rawValue);
          }
        } catch { /* кадр не распознан — пробуем следующий */ }
        setTimeout(tick, 220);
      };
      tick();
    } catch (e) {
      mount(status, el('span', { style: { color: 'var(--red)' } }, 'Камера недоступна: ' + e.message));
      manual.focus();
    }
  })();
}

/** Быстрый выбор места по коду без камеры (для десктопа). */
export function promptLocationCode(onLocation) {
  const input = el('input', { class: 'input input-lg', placeholder: 'A-M1-C3', autocomplete: 'off' });
  const { close } = openModal({
    title: 'Код места',
    body: el('div', { class: 'field' }, input),
    actions: (done) => [
      el('button', { class: 'btn btn-ghost', onclick: done }, 'Отмена'),
      el('button', { class: 'btn btn-primary', onclick: () => submit() }, 'Найти')
    ]
  });
  async function submit() {
    const loc = store.locByCode(input.value.trim());
    if (!loc) return toast('Место не найдено', 'err');
    close();
    onLocation(loc);
  }
  input.addEventListener('keydown', (e) => e.key === 'Enter' && submit());
}
