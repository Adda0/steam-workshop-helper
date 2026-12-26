import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import {
	fetchCollectionIds,
	ItemRefusedError,
	requestSubscribe,
	requestUnsubscribe,
	saysLoggedOut,
	SteamBlockedError,
	steamSessionId,
} from '../src/steam-requests.js';

const originalFetch = globalThis.fetch;

afterEach(() => {
	globalThis.fetch = originalFetch;
});

const answer = (data) => ({ ok: true, json: async () => data });

test('fetchCollectionIds expands nested collections and drops duplicates', async () => {
	const collections = {
		top: [
			{ publishedfileid: '1', filetype: 0 },
			{ publishedfileid: 'nested', filetype: 2 },
		],
		nested: [
			{ publishedfileid: '1', filetype: 0 },
			{ publishedfileid: '2', filetype: 0 },
		],
	};
	globalThis.fetch = async (_url, { body }) =>
		answer({ response: { collectiondetails: [{ children: collections[body.get('publishedfileids[0]')] }] } });
	assert.deepEqual(await fetchCollectionIds('top'), ['1', '2']);
});

test('fetchCollectionIds stops at collections that contain each other', async () => {
	globalThis.fetch = async () =>
		answer({ response: { collectiondetails: [{ children: [{ publishedfileid: 'loop', filetype: 2 }] }] } });
	assert.deepEqual(await fetchCollectionIds('loop'), ['loop']);
});

test('strict collection fetch uses Steam’s nested item list', async () => {
	globalThis.fetch = async (_url, { body }) => {
		const id = body.get('publishedfileids[0]');
		const children = id === '1' ? [{ publishedfileid: '2', filetype: 2 }] : [{ publishedfileid: '3', filetype: 0 }];
		return answer({ response: { collectiondetails: [{ result: 1, children }] } });
	};
	assert.deepEqual(await fetchCollectionIds('1', { strict: true }), ['3']);
});

test('strict collection fetch rejects failed results, missing children and unexpanded collections', async () => {
	const response = (collection) => async () => answer({ response: { collectiondetails: [collection] } });

	globalThis.fetch = response({ result: 9, children: [] });
	await assert.rejects(fetchCollectionIds('1', { strict: true }), /did not return this collection/);

	globalThis.fetch = response({ result: 1 });
	await assert.rejects(fetchCollectionIds('1', { strict: true }), /did not return this collection/);

	globalThis.fetch = response({ result: 1, children: [{ publishedfileid: '2' }] });
	await assert.rejects(fetchCollectionIds('1', { strict: true }), /incomplete collection item/);

	globalThis.fetch = response({ result: 1, children: [{ publishedfileid: '1', filetype: 2 }] });
	await assert.rejects(fetchCollectionIds('1', { strict: true }), /nesting limit reached/);
});

test('requestSubscribe sends the session and rejects unless Steam reports success', async () => {
	let sent;
	let success = 1;
	globalThis.fetch = async (_url, { body }) => {
		sent = Object.fromEntries(body);
		return answer({ success });
	};
	await requestSubscribe({ id: '1', appid: '440' }, 'session', true);
	assert.deepEqual(sent, { id: '1', appid: '440', include_dependencies: 'true', sessionid: 'session' });
	success = 2;
	await assert.rejects(requestSubscribe({ id: '1', appid: '440' }, 'session'), /success 2/);
	await assert.rejects(requestSubscribe({ id: '1' }, 'session'), /no app ID/);
	await assert.rejects(requestSubscribe({ id: '1', appid: '440' }, null), /session not found/);
});

test('a refused item is told apart from Steam blocking every request', async () => {
	const fails = (response, error) => {
		globalThis.fetch = async () => response;
		return Promise.all([
			assert.rejects(requestSubscribe({ id: '1', appid: '440' }, 'session'), error),
			assert.rejects(requestUnsubscribe({ id: '1', appid: '440' }, 'session'), error),
		]);
	};
	const blocked = (error) => error instanceof SteamBlockedError;
	const refused = (error) => error instanceof ItemRefusedError;
	for (const status of [401, 429]) await fails({ ok: false, status }, blocked);
	for (const success of [21, 84]) await fails(answer({ success }), blocked);
	for (const success of [2, 9, 15]) await fails(answer({ success }), refused);
	await fails({ ok: false, status: 500 }, (error) => !blocked(error) && !refused(error));
});

test('workshop browse pages supply the current session through the cookie alone', (t) => {
	globalThis.document = { cookie: 'other_sessionid=decoy; sessionid=abc123xyz; timezoneName=UTC', scripts: [] };
	t.after(() => delete globalThis.document);

	assert.equal(steamSessionId(), 'abc123xyz');
	globalThis.document.cookie = 'sessionid=new456xyz';
	assert.equal(steamSessionId(), 'new456xyz');
});

test('legacy Steam pages can supply the session in an inline script', (t) => {
	globalThis.document = { cookie: 'other_sessionid=decoy', scripts: [{ textContent: 'g_sessionID = "abc123";' }] };
	t.after(() => delete globalThis.document);

	assert.equal(steamSessionId(), 'abc123');
	globalThis.document.scripts = [];
	assert.equal(steamSessionId(), null);
});

test('a logged-out page is told apart from a logged-in one', () => {
	assert.equal(saysLoggedOut('g_sessionID = "abc";\n\tg_steamID = false;'), true);
	assert.equal(saysLoggedOut('g_steamID = "76561190000000000";'), false);
});
