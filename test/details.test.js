import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import {
	DETAILS_BATCH,
	detailsRow,
	fetchDetails,
	fetchSummaries,
	goneIds,
	itemDetails,
	itemSummaries,
} from '../src/details.js';

const originalFetch = globalThis.fetch;

afterEach(() => {
	globalThis.fetch = originalFetch;
	itemDetails.clear();
	itemSummaries.clear();
	goneIds.clear();
});

test('fetchDetails batches requests, caches unavailable IDs and reports progress', async () => {
	const items = Array.from({ length: DETAILS_BATCH + 1 }, (_, index) => ({ id: String(index + 1) }));
	const calls = [];
	const progress = [];
	globalThis.fetch = async (url, options) => {
		const ids = Array.from({ length: Number(options.body.get('itemcount')) }, (_, index) =>
			options.body.get(`publishedfileids[${index}]`),
		);
		calls.push({ url, ids });
		return {
			ok: true,
			json: async () => ({
				response: {
					publishedfiledetails: ids.map((publishedfileid) => ({ result: 9, publishedfileid })),
				},
			}),
		};
	};

	await fetchDetails(items, (text) => progress.push(text));

	assert.deepEqual(
		calls.map((call) => call.ids.length),
		[DETAILS_BATCH, 1],
	);
	assert.equal(calls[0].url, 'https://api.steampowered.com/ISteamRemoteStorage/GetPublishedFileDetails/v1/');
	assert.equal(progress.at(-1), `Fetching Details ${items.length}/${items.length}`);
	assert.equal(itemDetails.get('1'), null);
	assert.equal(itemDetails.get(String(items.length)), null);

	await fetchDetails(items, () => {});
	assert.equal(calls.length, 2, 'cached unavailable IDs are not fetched again');
});

test('fetchDetails stores API metadata used by detailsRow', async () => {
	globalThis.fetch = async () => ({
		ok: true,
		json: async () => ({
			response: {
				publishedfiledetails: [
					{
						result: 1,
						publishedfileid: '42',
						consumer_app_id: 108600,
						title: 'Example',
						time_updated: 1_700_000_000,
						file_size: '2048',
						subscriptions: 12,
						favorited: 3,
						tags: [{ tag: 'Mod' }, { tag: 'Scenario' }],
					},
				],
			},
		}),
	});

	await fetchDetails([{ id: '42' }], () => {});
	assert.deepEqual(detailsRow({ id: '42' }), {
		id: '42',
		appid: 108600,
		title: 'Example',
		updated: new Date(1_700_000_000 * 1000).toISOString(),
		size_bytes: 2048,
		subscriptions: 12,
		favorites: 3,
		tags: 'Mod,Scenario',
		url: 'https://steamcommunity.com/sharedfiles/filedetails/?id=42',
	});
});

test('fetchSummaries keeps no descriptions, and leaves the full details to fetchDetails', async () => {
	const summary = { title: 'Example', consumer_app_id: 108600, time_updated: 5 };
	const details = { result: 1, publishedfileid: '42', description: 'long', tags: [], ...summary };
	globalThis.fetch = async () => ({
		ok: true,
		json: async () => ({ response: { publishedfiledetails: [details] } }),
	});
	await fetchSummaries([{ id: '42' }, { id: 'gone' }], () => {});
	assert.deepEqual(itemSummaries.get('42'), summary);
	assert.equal(itemSummaries.get('gone'), null);
	assert.equal(itemDetails.size, 0);
	await fetchDetails([{ id: '42' }], () => {});
	assert.equal(itemDetails.get('42').description, 'long');
});

test('fetchDetails surfaces HTTP failures', async () => {
	globalThis.fetch = async () => ({ ok: false, status: 503 });
	await assert.rejects(
		fetchDetails([{ id: '42' }], () => {}),
		/HTTP 503/,
	);
});

test('an answer without details fails and leaves its items to the next fetch', async () => {
	const item = { id: '42' };
	const details = { result: 1, publishedfileid: '42', title: 'Alive' };
	let answer = {};
	globalThis.fetch = async () => ({ ok: true, json: async () => answer });
	await assert.rejects(
		fetchSummaries([item], () => {}),
		/without details/,
	);
	answer = { response: {} };
	await assert.rejects(
		fetchSummaries([item], () => {}),
		/without details/,
	);
	assert.equal(itemSummaries.has('42'), false);
	answer = { response: { publishedfiledetails: [details] } };
	await fetchSummaries([item], () => {});
	assert.equal(itemSummaries.get('42').title, 'Alive');
});

test('only items Steam cannot find are gone, others are asked for again', async () => {
	const items = [{ id: 'gone' }, { id: 'refused' }, { id: 'omitted' }];
	const asked = [];
	globalThis.fetch = async (_url, { body }) => {
		asked.push([...body.values()].slice(1));
		return {
			ok: true,
			json: async () => ({
				response: {
					publishedfiledetails: [
						{ publishedfileid: 'gone', result: 9 },
						{ publishedfileid: 'refused', result: 15 },
					],
				},
			}),
		};
	};
	await fetchSummaries(items, () => {});
	assert.deepEqual([...goneIds], ['gone']);
	assert.equal(itemSummaries.get('refused'), null, 'counts as loaded, so a filter pass does not loop');
	await fetchSummaries(items, () => {});
	assert.deepEqual(asked, [
		['gone', 'refused', 'omitted'],
		['refused', 'omitted'],
	]);
	await fetchDetails(items, () => {});
	assert.equal(itemDetails.get('gone'), null, 'known to be gone, but new to this cache');
});
