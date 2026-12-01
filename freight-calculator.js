/* User-entered delivery rate. Exact decimal arithmetic; no market-price fallback. */
(function (global) {
  'use strict';
  const SCALE = 1000000n;
  const MAX_SCALED = 10000000000000n * SCALE;
  const MAX_KOPECKS = 10000000000000n * 100n;
  const CURRENCIES = ['RUB', 'USD', 'CNY', 'EUR'];
  const KEYS = ['mode', 'weight_kg', 'rate_per_kg', 'currency', 'rub_per_unit'];
  const labels = {weight_kg: 'расчётный вес', rate_per_kg: 'ставку за кг', rub_per_unit: 'курс к рублю'};
  const symbols = {RUB: '₽', USD: '$', CNY: 'CNY', EUR: '€'};
  const numberFormat = new Intl.NumberFormat('ru-RU', {maximumFractionDigits: 6});
  const moneyFormat = new Intl.NumberFormat('ru-RU', {maximumFractionDigits: 2});

  function decimal(raw) {
    if (typeof raw !== 'string' || raw.length > 40) return null;
    let value = raw.trim().replace(/[ \u00a0\u202f]/g, '').replace(',', '.');
    if (value === '') return {text: '', scaled: null};
    if (value.startsWith('.')) value = '0' + value;
    if (!/^\d+(?:\.\d{0,6})?$/.test(value)) return null;
    const [whole, fraction = ''] = value.split('.');
    const scaled = BigInt(whole) * SCALE + BigInt(fraction.padEnd(6, '0'));
    if (scaled > MAX_SCALED) return null;
    const integer = BigInt(whole).toString();
    const tail = fraction.replace(/0+$/, '');
    return {text: integer + (tail ? '.' + tail : ''), scaled};
  }

  function evaluate(meta) {
    if (!meta || typeof meta !== 'object' || Array.isArray(meta) ||
        Object.keys(meta).length !== KEYS.length || KEYS.some(key => !Object.hasOwn(meta, key)) ||
        meta.mode !== 'per_kg' || !CURRENCIES.includes(meta.currency)) {
      return {state: 'invalid', message: 'Проверьте параметры расчёта доставки.'};
    }
    const values = {};
    const missing = [];
    for (const key of ['weight_kg', 'rate_per_kg', 'rub_per_unit']) {
      const parsed = decimal(meta[key]);
      if (!parsed || (parsed.scaled !== null && (key === 'rate_per_kg' ? parsed.scaled < 0n : parsed.scaled <= 0n))) {
        return {state: 'invalid', field: key, message: 'Укажите ' + labels[key] + ' числом до 6 знаков после запятой' + (key === 'rate_per_kg' ? ', не меньше нуля.' : ', больше нуля.')};
      }
      values[key] = parsed;
      if (parsed.scaled === null) missing.push(key);
    }
    if (meta.currency === 'RUB' && values.rub_per_unit.text !== '1') {
      return {state: 'invalid', field: 'rub_per_unit', message: 'Для рублёвой ставки коэффициент пересчёта равен 1.'};
    }
    const normalized = {mode: 'per_kg', weight_kg: values.weight_kg.text, rate_per_kg: values.rate_per_kg.text, currency: meta.currency, rub_per_unit: values.rub_per_unit.text};
    if (missing.length) return {state: 'incomplete', field: missing[0], metadata: normalized, message: 'Заполните ' + missing.map(key => labels[key]).join(', ') + '. Сумма доставки пока неизвестна.'};
    const denominator = SCALE * SCALE * SCALE / 100n;
    const product = values.weight_kg.scaled * values.rate_per_kg.scaled * values.rub_per_unit.scaled;
    const kopecks = (product + denominator / 2n) / denominator;
    if (kopecks > MAX_KOPECKS) return {state: 'invalid', message: 'Сумма доставки превышает допустимый предел. Проверьте вес, ставку и курс.'};
    const total = (kopecks / 100n).toString() + '.' + (kopecks % 100n).toString().padStart(2, '0');
    return {state: 'ready', metadata: normalized, total};
  }

  function formula(meta) {
    const value = evaluate(meta);
    if (value.state !== 'ready') return '';
    const m = value.metadata;
    let text = numberFormat.format(Number(m.weight_kg)) + ' кг × ' + numberFormat.format(Number(m.rate_per_kg)) + ' ' + symbols[m.currency] + '/кг';
    if (m.currency !== 'RUB') text += ' × ' + numberFormat.format(Number(m.rub_per_unit)) + ' ₽/' + m.currency;
    return text + ' = ' + moneyFormat.format(Number(value.total)) + ' ₽';
  }

  function appendParams(params, meta) {
    const value = evaluate(meta);
    if (value.state !== 'ready') return;
    params.set('freight_mode', 'per_kg');
    for (const key of ['weight_kg', 'rate_per_kg', 'currency', 'rub_per_unit']) params.set('freight_' + key, value.metadata[key]);
  }

  function fromParams(params) {
    if (!params.has('freight_mode')) return null;
    const m = {mode: params.get('freight_mode')};
    for (const key of ['weight_kg', 'rate_per_kg', 'currency', 'rub_per_unit']) m[key] = params.get('freight_' + key) || '';
    return m;
  }

  function mount({root, freight, onChange = () => {}}) {
    if (!root || !freight) throw new Error('Freight inputs are missing');
    root.classList.add('freight-widget');
    const prefix = root.id;
    const make = (tag, text, cls) => {const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e;};
    const mode = make('select'); mode.id = prefix + '-mode';
    for (const [value, text] of [['total', 'Готовая сумма в рублях'], ['per_kg', 'По ставке за килограмм']]) {
      const o = make('option', text); o.value = value; mode.append(o);
    }
    const modeLabel = make('label', 'Как указать стоимость доставки'); modeLabel.htmlFor = mode.id;
    const fields = make('div', null, 'freight-fields'); fields.hidden = true;
    const controls = {};
    const makeField = (key, title, type = 'input') => {
      const wrap = make('div', null, 'freight-field');
      const label = make('label', title), input = make(type);
      input.id = prefix + '-' + key; label.htmlFor = input.id;
      if (type === 'input') {input.type = 'text'; input.inputMode = 'decimal'; input.maxLength = 40; input.autocomplete = 'off';}
      wrap.append(label, input); fields.append(wrap); controls[key] = input; return wrap;
    };
    makeField('weight_kg', 'Расчётный вес, кг');
    makeField('rate_per_kg', 'Ставка до границы, за 1 кг');
    makeField('currency', 'Валюта ставки', 'select');
    for (const [code, title] of [['RUB', 'Рубли — ₽'], ['USD', 'Доллары — USD'], ['CNY', 'Юани — CNY'], ['EUR', 'Евро — EUR']]) {
      const o = make('option', title); o.value = code; controls.currency.append(o);
    }
    const fxWrap = makeField('rub_per_unit', 'Курс: рублей за 1 единицу валюты');
    controls.rub_per_unit.value = '1'; fxWrap.hidden = true;
    const help = make('p', 'Введите тариф перевозчика на доставку до границы. Расчётный вес может отличаться от фактического, если перевозчик учитывает объём груза.', 'freight-help');
    const status = make('p', '', 'freight-status'); status.id = prefix + '-status'; status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
    fields.append(help);
    root.replaceChildren(modeLabel, mode, fields, status);
    const raw = () => ({mode: 'per_kg', weight_kg: controls.weight_kg.value, rate_per_kg: controls.rate_per_kg.value, currency: controls.currency.value, rub_per_unit: controls.currency.value === 'RUB' ? '1' : controls.rub_per_unit.value});
    function sync(emit = false) {
      const perKg = mode.value === 'per_kg'; fields.hidden = !perKg; freight.readOnly = perKg;
      fxWrap.hidden = controls.currency.value === 'RUB';
      status.classList.remove('freight-invalid');
      if (!perKg) {status.textContent = ''; if (emit) onChange(); return {state: 'manual'};}
      const result = evaluate(raw());
      freight.value = result.state === 'ready' ? result.total : '';
      status.textContent = result.state === 'ready' ? formula(result.metadata) : result.message;
      status.classList.toggle('freight-invalid', result.state === 'invalid');
      if (emit) onChange(); return result;
    }
    for (const key of ['weight_kg', 'rate_per_kg', 'rub_per_unit']) controls[key].addEventListener('input', () => sync(true));
    controls.currency.addEventListener('change', () => {controls.rub_per_unit.value = controls.currency.value === 'RUB' ? '1' : ''; sync(true);});
    mode.addEventListener('change', () => sync(true));
    sync();
    return {
      sync,
      metadata() {
        if (mode.value !== 'per_kg') return null;
        const result = sync();
        if (result.state === 'invalid') throw new Error(result.message);
        return result.metadata;
      },
      validate() {
        const result = sync();
        if (result.state === 'manual' || result.state === 'ready') return true;
        (controls[result.field] || mode).focus(); return false;
      },
      restore(meta) {
        mode.value = meta?.mode === 'per_kg' ? 'per_kg' : 'total';
        for (const key of ['weight_kg', 'rate_per_kg', 'rub_per_unit']) controls[key].value = typeof meta?.[key] === 'string' ? meta[key] : key === 'rub_per_unit' ? '1' : '';
        controls.currency.value = CURRENCIES.includes(meta?.currency) ? meta.currency : 'RUB';
        return sync();
      }
    };
  }

  const api = Object.freeze({decimal, evaluate, formula, appendParams, fromParams, mount});
  global.DalDobroFreight = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(globalThis);
