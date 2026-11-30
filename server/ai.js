const AI_PRESETS = {
  opencode_go: {
    label: 'OpenCode Go',
    baseUrl: 'https://opencode.ai/zen/go/v1',
    defaultModel: 'gemini-3.8-flash',
  },
  polza: {
    label: 'Polza.ai',
    baseUrl: 'https://polza.ai/api/v1',
    defaultModel: 'openai/gpt-4o-mini',
  },
  custom: {
    label: 'Другой (OpenAI-compatible)',
    baseUrl: '',
    defaultModel: '',
  },
};

function readSettingsMap(db) {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const map = {};
  for (const row of rows) map[row.key] = row.value;
  return map;
}

/**
 * Возвращает эффективную конфигурацию ИИ из БД с фоллбэком на env.
 */
function getEffectiveAiConfig(db) {
  const s = readSettingsMap(db);
  const provider = s.ai_provider || process.env.AI_PROVIDER || 'opencode_go';
  const preset = AI_PRESETS[provider] || AI_PRESETS.opencode_go;

  const baseUrl = (s.ai_base_url || process.env.AI_BASE_URL || preset.baseUrl || '').replace(/\/+$/, '');
  const apiKey = s.ai_api_key || process.env.AI_API_KEY || '';
  const model = s.ai_model || process.env.AI_MODEL || preset.defaultModel || '';

  return { provider, baseUrl, apiKey, model };
}

/**
 * Безопасное представление настроек для клиента (без открытого API-ключа).
 */
function getPublicAiSettings(db) {
  const cfg = getEffectiveAiConfig(db);
  const key = cfg.apiKey;
  return {
    provider: cfg.provider,
    baseUrl: cfg.baseUrl,
    model: cfg.model,
    hasApiKey: Boolean(key),
    apiKeyMasked: key ? `••••${key.slice(-4)}` : '',
    presets: AI_PRESETS,
  };
}

function saveAiSettings(db, payload) {
  const upsert = db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  );
  const del = db.prepare('DELETE FROM settings WHERE key = ?');

  const tx = db.transaction(() => {
    if (payload.provider !== undefined) upsert.run('ai_provider', String(payload.provider).trim());
    if (payload.baseUrl !== undefined) upsert.run('ai_base_url', String(payload.baseUrl).trim().replace(/\/+$/, ''));
    if (payload.model !== undefined) upsert.run('ai_model', String(payload.model).trim());
    if (payload.clearApiKey) {
      del.run('ai_api_key');
    } else if (typeof payload.apiKey === 'string' && payload.apiKey.trim()) {
      upsert.run('ai_api_key', payload.apiKey.trim());
    }
  });
  tx();
}

/**
 * Запрашивает список доступных моделей у OpenAI-compatible провайдера.
 */
async function fetchAvailableModels({ baseUrl, apiKey }) {
  if (!baseUrl) throw new Error('Не указан Base URL провайдера');
  if (!apiKey) throw new Error('Не указан API-ключ');

  const res = await fetch(`${baseUrl}/models`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(12000),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Ошибка провайдера (${res.status}): ${text.slice(0, 200) || res.statusText}`);
  }

  const data = await res.json();
  const list = Array.isArray(data?.data) ? data.data : Array.isArray(data) ? data : [];
  return list
    .map((m) => (typeof m === 'string' ? m : m?.id))
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b));
}

function extractJsonObject(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) return null;
  try {
    return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
  } catch {
    return null;
  }
}

function normalizeRecognizedItem(raw) {
  const tags = Array.isArray(raw.tags)
    ? raw.tags.map((t) => String(t).trim()).filter(Boolean).join(', ')
    : String(raw.tags || '').trim();
  const qtyNum = Number(raw.quantity);
  return {
    name: String(raw.name || '').trim(),
    category: String(raw.category || '').trim(),
    quantity: Number.isFinite(qtyNum) && qtyNum > 0 ? qtyNum : 1,
    unit: String(raw.unit || 'шт').trim() || 'шт',
    tags,
    notes: String(raw.notes || '').trim(),
  };
}

/**
 * Распознаёт одну или несколько деталей/предметов по изображению.
 * Возвращает массив структурированных карточек.
 */
async function recognizeItemFromImage(
  config,
  { base64, mimeType, hint = '', existingCategories = [], existingLocations = [] }
) {
  if (!config.baseUrl) throw new Error('Не указан Base URL ИИ-провайдера (проверьте Настройки)');
  if (!config.apiKey) throw new Error('Не указан API-ключ ИИ (добавьте его в Настройках)');
  if (!config.model) throw new Error('Не выбрана модель ИИ (укажите модель в Настройках)');

  const catsHint = existingCategories.length
    ? `Существующие категории на складе: ${existingCategories.join(', ')}. Если подходит — используй одну из них.`
    : 'Примеры категорий: Крепёж, Электроника, Инструмент, Кабели, Расходники, Механика.';

  const locsHint = existingLocations.length
    ? `Существующие места хранения: ${existingLocations.slice(0, 20).join(', ')}.`
    : '';

  const prompt = [
    'Ты помогаешь вести учёт домашней мастерской и склада.',
    'Посмотри на фото и определи ВСЕ различимые отдельные позиции (детали, компоненты, инструменты, крепёж, кабели и т.п.).',
    'Если на фото один предмет или несколько одинаковых предметов — верни 1 позицию с их количеством.',
    'Если на фото несколько разных предметов (например, в органайзере, на столе или в лотке) — верни отдельную позицию для каждого вида.',
    catsHint,
    locsHint,
    hint ? `Подсказка от пользователя: ${hint}` : '',
    'Ответь СТРОГО одним JSON-объектом без пояснений и без markdown-разметки:',
    '{',
    '  "items": [',
    '    {',
    '      "name": "точное краткое название на русском",',
    '      "category": "короткая категория",',
    '      "quantity": 1,',
    '      "unit": "шт",',
    '      "tags": "тег1, тег2, тег3",',
    '      "notes": "маркировка, номинал, размер, разъём или важные детали с фото"',
    '    }',
    '  ]',
    '}',
  ]
    .filter(Boolean)
    .join('\n');

  const body = {
    model: config.model,
    temperature: 0.2,
    reasoning_effort: 'low',
    max_tokens: 4096,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text', text: prompt },
          {
            type: 'image_url',
            image_url: { url: `data:${mimeType || 'image/jpeg'};base64,${base64}` },
          },
        ],
      },
    ],
  };

  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${config.apiKey}`,
  };
  if (config.baseUrl.includes('opencode.ai')) {
    headers['x-opencode-session'] = 'mysklad-session';
  }

  const res = await fetch(`${config.baseUrl}/chat/completions`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(90000),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`ИИ-сервис вернул ${res.status}: ${text.slice(0, 250) || res.statusText}`);
  }

  const data = await res.json();
  const choice = data?.choices?.[0];
  const content = choice?.message?.content;
  const parsed = extractJsonObject(typeof content === 'string' ? content : JSON.stringify(content));
  if (!parsed) {
    console.error('[AI invalid JSON]', {
      model: config.model,
      finish_reason: choice?.finish_reason,
      usage: data?.usage,
      contentPreview: String(content || '').slice(0, 300),
    });
    throw new Error('Модель не вернула корректный JSON. Попробуйте другую vision-модель.');
  }

  const rawList = Array.isArray(parsed.items)
    ? parsed.items
    : Array.isArray(parsed)
      ? parsed
      : [parsed];

  const items = rawList.map(normalizeRecognizedItem).filter((item) => item.name);
  if (!items.length) {
    throw new Error('ИИ не смог распознать ни одной позиции на фото.');
  }

  return items;
}

module.exports = {
  AI_PRESETS,
  getEffectiveAiConfig,
  getPublicAiSettings,
  saveAiSettings,
  fetchAvailableModels,
  recognizeItemFromImage,
};
