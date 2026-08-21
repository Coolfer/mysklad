'use strict';
// Общая обвязка для наборов проверок. Тесты гоняются против живого приложения,
// поэтому им нужен адрес и данные из `npm run seed`.
const BASE = process.env.BASE || 'http://127.0.0.1:3000';

/** Запрос к API: возвращает статус и разобранное тело. */
async function j(method, url, body) {
  const res = await fetch(BASE + url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text.slice(0, 200);
  }
  return { status: res.status, data };
}

module.exports = { BASE, j };
