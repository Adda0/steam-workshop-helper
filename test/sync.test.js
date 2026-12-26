import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { stored } from './userscript-stub.js';
import { isSyncFailing, syncDelay, syncNow, syncState } from '../src/sync.js';

const SERVER = { folder: 'https://cloud.example/dav/', user: '', password: '' };

// One file, as a WebDAV server keeps it. `onRequest` may do something first.
let version = 0; // Never the same again, even for a new file.
let file;
let requests;
let markEtag;
let onRequest;
function answer({ method, headers, data }) {
	const etag = file && `"v${file.version}"`;
	if (method === 'GET') {
		if (!file) return { status: 404 };
		if (headers['If-None-Match'] === etag) return { status: 304 };
		return { status: 200, responseText: file.text, responseHeaders: `x: y\r\nETag: ${markEtag(etag)}\r\n` };
	}
	if (headers['If-None-Match'] === '*' && file) return { status: 412 };
	if (headers['If-Match'] && headers['If-Match'] !== etag) return { status: 412 };
	file = { version: ++version, text: data };
	return { status: 201, responseHeaders: `etag: "v${file.version}"` };
}
globalThis.GM_xmlhttpRequest = async (request) => {
	await null;
	requests.push(request.method);
	const early = onRequest(request);
	request.onload(early ?? answer(request));
};

// The storage of each browser; the one in use is in `stored`.
let browsers;
let current;
function use(name) {
	browsers.set(current, new Map(stored));
	current = name;
	stored.clear();
	for (const [key, value] of browsers.get(name) ?? [['backupServer', SERVER]]) stored.set(key, value);
}
async function sync(name) {
	use(name);
	requests = [];
	await syncNow();
	return syncState().error;
}
const syncAll = async (...names) => {
	for (const name of names) assert.equal(await sync(name), '', name);
};
const note = (text, ...tags) => ({ note: text, tags });
const change = (key, changes) => stored.set(key, { ...stored.get(key), ...changes });
const remotePart = (name) => Object.fromEntries(JSON.parse(file.text).parts[name]);

const { console } = globalThis;
const logError = console.error;
before(() => {
	globalThis.requestAnimationFrame = () => {};
	console.error = () => {};
});
after(() => (console.error = logError));
beforeEach(() => {
	file = null;
	requests = [];
	markEtag = (etag) => etag;
	onRequest = () => null;
	browsers = new Map();
	stored.clear();
	current = 'none';
	use('A');
});

test('additions, edits and deletions reach the other browser', async () => {
	stored.set('itemNotes', { 1: note('one'), 2: note('two') });
	await syncAll('A', 'B');
	assert.deepEqual(stored.get('itemNotes'), { 1: note('one'), 2: note('two') });

	stored.set('itemNotes', { 1: note('one, edited'), 3: note('three') });
	await syncAll('B', 'A');
	assert.deepEqual(stored.get('itemNotes'), { 1: note('one, edited'), 3: note('three') });
});

const PROFILE = { at: 5, packageIds: ['a.b'], workshopIds: ['1'], matchedIds: ['2'] };
const EVERYTHING = {
	hideSubscribedItems: true,
	sortOrder: 'title',
	gameVersions: { 294100: '1.6' },
	itemNotes: { 1: note('one', 'tag') },
	hideRules: [{ type: 'keyword', value: 'x', label: 'Title keyword: x' }],
	notInterested: [
		['9', 'Nine'],
		['1', 'One'],
	],
	seenItems: ['8', '3'],
	trackedCollections: { 5: { title: 'C', ids: ['1'], savedAt: 1 } },
	subscriptionSnapshots: { 'Snapshot 1': { at: 1, items: [{ id: '1', title: 'One', appid: '294100' }] } },
	subscriptionUpdateTimes: { 1: 100 },
	activeProfile: PROFILE,
	reviewQueue: { items: [{ id: '1', title: 'One', cleanup: true }], position: 0 },
};

test('everything a browser remembers is synced, and its removal too', async () => {
	for (const [key, value] of Object.entries(EVERYTHING)) stored.set(key, value);
	await syncAll('A', 'B');
	for (const [key, value] of Object.entries(EVERYTHING)) assert.deepEqual(stored.get(key), value, key);

	const cleared = {
		itemNotes: {},
		hideRules: [],
		notInterested: [],
		seenItems: [],
		trackedCollections: {},
		subscriptionSnapshots: {},
		activeProfile: null,
		reviewQueue: null,
	};
	for (const [key, value] of Object.entries(cleared)) stored.set(key, value);
	await syncAll('B', 'A');
	for (const [key, value] of Object.entries(cleared)) assert.deepEqual(stored.get(key), value, key);
});

test('a new browser takes over the settings and data instead of clearing them', async () => {
	stored.set('sortOrder', 'title');
	stored.set('panelMode', 'rail');
	stored.set('itemNotes', { 1: note('one') });
	await syncAll('A');
	use('B');
	stored.set('itemNotes', { 2: note('two') });
	await syncAll('B');
	assert.equal(stored.get('sortOrder'), 'title');
	assert.equal(stored.get('panelMode'), undefined, 'each browser has its own');
	await syncAll('A');
	assert.deepEqual(stored.get('itemNotes'), { 1: note('one'), 2: note('two') });
	assert.doesNotMatch(file.text, /panelMode|autoBackup|cloud\.example/);
});

test('changes to the same entry in both browsers lose nothing', async () => {
	stored.set('itemNotes', { 1: note('old', 'x'), 2: note('old'), 3: note('old') });
	stored.set('subscriptionUpdateTimes', { 1: 100 });
	await syncAll('A', 'B');
	use('A');
	stored.set('itemNotes', { 1: note('from A', 'x', 'a'), 3: note('kept') });
	stored.set('subscriptionSnapshots', { 'Snapshot 1': { at: 1, items: [] } });
	stored.set('subscriptionUpdateTimes', { 1: 300 });
	stored.set('reviewQueue', { items: ['1', '2'].map((id) => ({ id, title: id })), position: 1 });
	use('B');
	stored.set('itemNotes', { 1: note('from B', 'b'), 2: note('kept') });
	stored.set('subscriptionSnapshots', { 'Snapshot 1': { at: 2, items: [] } });
	stored.set('subscriptionUpdateTimes', { 1: 200 });
	stored.set('reviewQueue', { items: ['3', '4'].map((id) => ({ id, title: id })), position: 1 });
	await syncAll('A', 'B', 'A');
	for (const name of ['A', 'B']) {
		use(name);
		assert.deepEqual(stored.get('itemNotes'), {
			1: note('from A\n\nfrom B', 'x', 'a', 'b'),
			2: note('kept'),
			3: note('kept'),
		});
		assert.deepEqual(stored.get('subscriptionSnapshots'), {
			'Snapshot 1': { at: 1, items: [] },
			'Snapshot 1 (2)': { at: 2, items: [] },
		});
		assert.deepEqual(stored.get('subscriptionUpdateTimes'), { 1: 300 });
		const { items, position } = stored.get('reviewQueue');
		assert.deepEqual([items.map(({ id }) => id), position], [['1', '2', '4'], 1]);
	}
});

test('a page left right after the upload merges the same again', async () => {
	stored.set('itemNotes', { 1: note('from A') });
	stored.set('subscriptionSnapshots', { 'Snapshot 1': { at: 1, items: [] } });
	await syncAll('A');
	use('B');
	stored.set('itemNotes', { 1: note('from B') });
	stored.set('subscriptionSnapshots', { 'Snapshot 1': { at: 2, items: [] } });
	const before = new Map(stored);
	await syncAll('B');
	const uploaded = file.text;
	for (const key of [...stored.keys()]) stored.delete(key);
	for (const [key, value] of before) stored.set(key, value);
	await syncAll('B');
	assert.equal(file.text, uploaded);
	assert.deepEqual(stored.get('itemNotes'), { 1: note('from A\n\nfrom B') });
});

test('a file that vanished or was replaced deletes nothing', async () => {
	stored.set('itemNotes', { 1: note('one') });
	await syncAll('A', 'B');
	file = null;
	await syncAll('B');
	assert.deepEqual(remotePart('notes'), { 1: note('one') });

	file = null;
	use('C');
	stored.set('itemNotes', { 2: note('two') });
	await syncAll('C', 'A');
	assert.deepEqual(stored.get('itemNotes'), { 1: note('one'), 2: note('two') });
});

test('a file that cannot be read is neither used nor replaced', async () => {
	stored.set('itemNotes', { 1: note('one') });
	await syncAll('A');
	const good = file.text;
	const cases = [
		['<html>Log in</html>', /damaged/],
		['{}', /damaged/],
		[good.replace('"notes":[', '"notes":[7,'), /damaged/],
		[good.replace('"version":1', '"version":2'), /newer version/],
	];
	for (const [text, message] of cases) {
		file = { version: ++version, text };
		assert.match(await sync('A'), message);
		assert.equal(file.text, text);
		assert.deepEqual(stored.get('itemNotes'), { 1: note('one') });
	}
	onRequest = () => ({ status: 401 });
	assert.match(await sync('A'), /refused the user name or password/);
});

test('a browser that was faster is not overwritten', async () => {
	stored.set('itemNotes', { 1: note('one') });
	await syncAll('A', 'B');
	change('itemNotes', { 2: note('two') });
	onRequest = ({ method }) => {
		if (method !== 'PUT') return;
		onRequest = () => null;
		const other = JSON.parse(file.text);
		other.parts.notes = [['3', note('three')]];
		file = { version: ++version, text: JSON.stringify(other) };
	};
	await syncAll('B');
	assert.deepEqual(requests, ['GET', 'PUT', 'GET', 'PUT']);
	assert.deepEqual(stored.get('itemNotes'), { 2: note('two'), 3: note('three') });
	assert.deepEqual(remotePart('notes'), stored.get('itemNotes'));
});

test('what changes here during the upload is kept for the next sync', async () => {
	stored.set('itemNotes', { 1: note('one') });
	await syncAll('A', 'B', 'A');
	change('itemNotes', { 1: note('edited by A') });
	await syncAll('A');
	use('B');
	change('itemNotes', { 2: note('two') });
	onRequest = ({ method }) => void (method === 'PUT' && change('itemNotes', { 1: note('typed meanwhile') }));
	await syncAll('B');
	assert.equal(stored.get('itemNotes')[1].note, 'typed meanwhile');
	onRequest = () => null;
	await syncAll('B', 'A');
	assert.equal(stored.get('itemNotes')[1].note, 'typed meanwhile');
});

test('entries only a newer version of the script knows are passed on', async () => {
	await syncAll('A');
	const newer = JSON.parse(file.text);
	newer.parts.settings = [...newer.parts.settings.filter(([name]) => name !== 'sortOrder'), ['sortOrder', 'magic']];
	newer.parts.future = [['a', 1]];
	file = { version: ++version, text: JSON.stringify(newer) };
	change('itemNotes', { 1: note('one') });
	await syncAll('A');
	assert.equal(remotePart('settings').sortOrder, 'magic');
	assert.deepEqual(remotePart('future'), { a: 1 });
	assert.deepEqual(remotePart('notes'), { 1: note('one') });
	assert.notEqual(stored.get('sortOrder'), 'magic');
});

test('without changes a sync is one request, also behind a compressing proxy', async () => {
	for (const mark of [(etag) => etag, (etag) => etag.replace(/"$/, '-gzip"'), (etag) => `W/${etag}`]) {
		markEtag = mark;
		change('itemNotes', { 1: note(String(mark)) });
		await syncAll('A', 'B', 'B');
		assert.deepEqual(requests, ['GET']);
		change('itemNotes', { 1: note(`${mark} edited`) });
		await syncAll('B');
		assert.deepEqual(requests, ['GET', 'PUT']);
	}
});

test('browsers used in turn behave like a single one', async () => {
	let seed = 1;
	const random = (count) => (seed = (seed * 48271) % 2147483647) % count;
	const model = new Map();
	for (let turn = 0; turn < 150; turn++) {
		await syncAll('ABC'[random(3)]);
		assert.deepEqual(stored.get('itemNotes') ?? {}, Object.fromEntries(model), `turn ${turn}`);
		for (let i = random(4); i > 0; i--) {
			const id = String(1 + random(8));
			if (random(3) === 0) model.delete(id);
			else model.set(id, note(`text ${random(5)}`));
		}
		stored.set('itemNotes', Object.fromEntries(model));
		await syncAll(current);
	}
});

test('a sync is due a minute after the last, later after a failure, and reported after a day', () => {
	const now = Date.UTC(2026, 0, 15);
	const minutes = (count) => now - count * 60 * 1000;
	assert.equal(syncDelay({}, now), 0);
	assert.equal(syncDelay({ syncedAt: now }, now), 60 * 1000);
	assert.equal(syncDelay({ syncedAt: minutes(2) }, now), 0);
	assert.equal(syncDelay({ syncedAt: minutes(9), triedAt: minutes(4), error: 'x' }, now), 6 * 60 * 1000);
	assert.equal(isSyncFailing({ syncedAt: minutes(60), error: 'x' }, now), false);
	assert.equal(isSyncFailing({ syncedAt: minutes(1440), error: 'x' }, now), true);
	assert.equal(isSyncFailing({ syncedAt: minutes(9999), error: '' }, now), false);
});
