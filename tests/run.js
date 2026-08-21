#!/usr/bin/env node
'use strict';
/**
 * Прогон проверок против запущенного приложения.
 *
 *   npm test                         # против http://127.0.0.1:3000
 *   BASE=http://127.0.0.1:3200 npm test
 *
 * ВНИМАНИЕ: тесты пишут в базу (создают места и позиции, проверяют
 * восстановление из копии). Гоняйте их против отдельного экземпляра с
 * демо-данными, а не поверх рабочего склада.
 */
const { BASE, j } = require('./helpers');

const suites = [require('./api'), require('./edge')];

(async () => {
  console.log(`Проверяем ${BASE}\n`);

  const health = await j('GET', '/api/stats').catch(() => null);
  if (!health || health.status !== 200) {
    console.error('Приложение не отвечает. Запустите его и повторите.');
    process.exit(2);
  }
  if (!health.data.locations) {
    console.error('В базе нет мест — сначала залейте демо-данные: npm run seed');
    process.exit(2);
  }

  const results = [];
  const check = (name, ok, extra = '') => {
    results.push({ name, ok: !!ok });
    console.log(`${ok ? 'OK  ' : 'ПАДЕНИЕ'} ${name}${extra ? ' — ' + extra : ''}`);
  };

  for (const suite of suites) {
    console.log(`\n── ${suite.title || 'Набор'} ──`);
    try {
      await suite.run(check);
    } catch (e) {
      check(`${suite.title}: набор оборвался`, false, e.message);
    }
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\nПройдено ${results.length - failed.length} из ${results.length}`);
  if (failed.length) {
    console.log('Провалено:');
    for (const f of failed) console.log('  · ' + f.name);
    process.exit(1);
  }
})();
