import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { bulkSummary, changeInBulk, FAILURES_IN_ROW } from '../src/bulk-run.js';
import { ItemRefusedError, SteamBlockedError } from '../src/steam-requests.js';

mock.method(globalThis.console, 'error', () => {});

const items = (count) => Array.from({ length: count }, (_, index) => ({ id: String(index + 1) }));
const ids = (list) => list.map(({ id }) => id);
// `errors`: item ID -> what changing it throws.
async function run(count, errors, options = {}) {
	const tried = [];
	const result = await changeInBulk(
		items(count),
		async ({ id }) => {
			tried.push(id);
			if (errors[id]) throw errors[id];
		},
		{ onProgress: () => {}, onChanged: () => {}, ...options },
	);
	return { tried: tried.length, result };
}

test('a run goes on past failures and reports each item once', async () => {
	const changed = [];
	const progress = [];
	const { result } = await run(
		4,
		{ 2: new Error('HTTP 500') },
		{ onChanged: ({ id }) => changed.push(id), onProgress: (position) => progress.push(position) },
	);
	assert.deepEqual([ids(result.changed), ids(result.failed), result.left], [['1', '3', '4'], ['2'], []]);
	assert.deepEqual(changed, ['1', '3', '4']);
	assert.deepEqual(progress, [1, 2, 3, 4]);
	assert.equal(bulkSummary('Restored', result), 'Restored 3, 1 failed.');
});

test('a block stops the run at once and leaves the rest untried', async () => {
	const { tried, result } = await run(10, { 3: new SteamBlockedError('Steam limits your requests') });
	assert.equal(tried, 3);
	assert.deepEqual([ids(result.changed), ids(result.failed), result.left.length], [['1', '2'], ['3'], 7]);
	assert.equal(
		bulkSummary('Restored', result),
		'Restored 2, 1 failed. Stopped with 7 left: Steam limits your requests.',
	);
});

test('only failures in a row that are not about the items stop the run', async () => {
	const failing = (error) => Object.fromEntries(ids(items(20)).map((id) => [id, error]));
	const lost = await run(20, failing(new TypeError('Failed to fetch')));
	assert.equal(lost.tried, FAILURES_IN_ROW);
	const refused = await run(20, failing(new ItemRefusedError('Steam answered success 9')));
	assert.equal(refused.tried, 20, 'removed mods of a snapshot must not block those after them');

	const errors = failing(new Error('HTTP 500'));
	delete errors[5];
	delete errors[10];
	delete errors[15];
	assert.equal((await run(20, errors)).tried, 20, 'a success in between starts the count again');
});

test('an abandoned run stops, but keeps what Steam already changed', async () => {
	let abandoned = false;
	const shown = [];
	const { result } = await run(
		3,
		{},
		{
			onProgress: (position) => (abandoned = position === 2),
			onChanged: ({ id }) => shown.push(id),
			isAbandoned: () => abandoned,
		},
	);
	assert.deepEqual([ids(result.changed), ids(result.left)], [['1', '2'], ['3']]);
	assert.deepEqual(shown, ['1'], 'the page shows another listing now');
});
