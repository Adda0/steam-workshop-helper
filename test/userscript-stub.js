// The userscript manager's storage, and the page address the modules read
// while loading. Import this before any module of src/ that uses them.
export const stored = new Map();

globalThis.GM_getValue = (key, fallback) => (stored.has(key) ? structuredClone(stored.get(key)) : fallback);
globalThis.GM_setValue = (key, value) => stored.set(key, structuredClone(value));
globalThis.location = new URL('https://steamcommunity.com/workshop/browse/?appid=294100');
