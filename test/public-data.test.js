import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { loadSteamWorkshopDatabase } from '../src/collection-readiness.js';
import { publicDataset } from '../src/public-data.js';

const URL = 'https://example.org/data.json';
const DAY = 24 * 60 * 60 * 1000;
const trim = (text) => JSON.stringify({ kept: JSON.parse(text).kept });
let files;
let downloads;
let answer;

// Every call stands for a new page.
const load = (options = trim) => publicDataset(URL, JSON.parse, options)();

beforeEach(() => {
	mock.timers.enable({ apis: ['Date'], now: 10 * DAY });
	mock.method(globalThis.console, 'error', () => {});
	files = new Map();
	downloads = 0;
	answer = { status: 200, responseText: '{"kept":1,"dropped":2}' };
	globalThis.GM_xmlhttpRequest = ({ onload, onerror }) => {
		downloads++;
		if (answer) onload(answer);
		else onerror();
	};
	globalThis.caches = {
		open: async () => ({
			match: async (url) => files.get(url)?.clone(),
			put: async (url, response) => files.set(url, response),
		}),
	};
});

afterEach(() => {
	mock.reset();
	mock.timers.reset();
	delete globalThis.GM_xmlhttpRequest;
	delete globalThis.caches;
});

test('a trimmed file is downloaded once a day across pages', async () => {
	assert.deepEqual(await load(), { kept: 1 });
	mock.timers.tick(DAY - 1);
	assert.deepEqual(await load(), { kept: 1 });
	assert.equal(downloads, 1);
	answer.responseText = '{"kept":5}';
	mock.timers.tick(1);
	assert.deepEqual(await load(), { kept: 5 });
	assert.equal(downloads, 2);
});

test('an outdated copy serves when the download fails or is no database', async () => {
	await load();
	mock.timers.tick(2 * DAY);
	for (const failure of [null, { status: 500, responseText: '' }, { status: 200, responseText: '<html>' }]) {
		answer = failure;
		assert.deepEqual(await load(), { kept: 1 });
	}
	assert.equal(downloads, 4, 'each page tries again');
});

test('a failure without a copy is reported, stores nothing and can be retried', async () => {
	answer = { status: 200, responseText: '<html>' };
	const loader = publicDataset(URL, JSON.parse, trim);
	await assert.rejects(loader());
	assert.equal(files.size, 0);
	answer = { status: 200, responseText: '{"kept":3}' };
	assert.deepEqual(await loader(), { kept: 3 });
});

test('without a usable cache every page downloads', async () => {
	globalThis.caches = {
		open: async () => {
			throw new Error('SecurityError');
		},
	};
	assert.deepEqual(await load(), { kept: 1 });
	assert.deepEqual(await load(), { kept: 1 });
	assert.equal(downloads, 2);
});

test('files that are not trimmed stay out of the cache', async () => {
	assert.deepEqual(await load(null), { kept: 1, dropped: 2 });
	assert.equal(files.size, 0);
});

test('the Steam Workshop Database keeps what the collection check and mod matching use', async () => {
	const mod = { packageId: 'a.b', steamName: 'A', name: 'a', dependencies: { 2: ['B', 'link'] } };
	const dlc = { appid: true, name: 'DLC' };
	const bulk = { url: 'https://example.org', tags: [{ tag: '1.6' }], authors: 'x', gameVersions: ['1.6'] };
	answer.responseText = JSON.stringify({ version: 1, database: { 1: { ...mod, ...bulk }, 3: dlc, 4: null } });
	assert.deepEqual(await loadSteamWorkshopDatabase(), { 1: mod, 3: dlc, 4: false });
});
