import assert from 'node:assert/strict';

const documentElement = { lang: 'en' };
let persistedLocale = 'it';
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: () => persistedLocale,
    setItem: (_key: string, value: string) => { persistedLocale = value; },
  },
});
Object.defineProperty(globalThis, 'document', {
  configurable: true,
  value: { documentElement },
});

const { ensureLocaleDict, getLocale, setLocale, t } = await import('./locale');
assert.equal(getLocale(), 'it');
assert.equal(persistedLocale, 'it', 'initialization must preserve the saved language');
assert.equal(documentElement.lang, 'it', 'the persisted locale must set the initial document language');
await ensureLocaleDict('vi');
setLocale('vi');
assert.equal(t('连接成功 · 鉴权通过'), 'Kết nối thành công · xác thực thành công');
assert.equal(t('已读取 {n} 个模型', { n: 464 }), 'Đã đọc 464 model');
assert.equal(t('{n}ms', { n: 1189 }), '1189 ms');
setLocale('zh');
assert.equal(persistedLocale, 'zh');
assert.equal(documentElement.lang, 'zh-CN');

console.log('locale.verify: persisted and changed locales update the document language');
