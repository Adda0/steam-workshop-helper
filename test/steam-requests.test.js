import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { fetchCollectionIds, requestSubscribe, saysLoggedOut } from '../src/steam-requests.js';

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

test('a logged-out page is told apart from a logged-in one', () => {
	assert.equal(saysLoggedOut('g_sessionID = "abc";\n\tg_steamID = false;'), true);
	assert.equal(saysLoggedOut('g_steamID = "76561190000000000";'), false);
});
