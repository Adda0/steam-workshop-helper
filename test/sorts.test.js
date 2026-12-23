import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { itemDetails } from '../src/details.js';
import { sortComparator } from '../src/sorts.js';

afterEach(() => itemDetails.clear());

const order = (sortOrder, ids) =>
	ids
		.map((id) => ({ id }))
		.sort(sortComparator(sortOrder))
		.map((item) => item.id);

test('items without details sort last in both directions', () => {
	itemDetails.set('old', { time_updated: 1 });
	itemDetails.set('new', { time_updated: 2 });
	itemDetails.set('gone', null);
	assert.deepEqual(order('updated', ['gone', 'old', 'loading', 'new']).slice(0, 2), ['new', 'old']);
	assert.deepEqual(order('updatedAsc', ['gone', 'new', 'loading', 'old']).slice(0, 2), ['old', 'new']);
});

test('ratio sorts put items with few subscribers last', () => {
	itemDetails.set('tiny', { subscriptions: 1, lifetime_subscriptions: 1 });
	itemDetails.set('half', { subscriptions: 500, lifetime_subscriptions: 1000 });
	itemDetails.set('most', { subscriptions: 900, lifetime_subscriptions: 1000 });
	assert.deepEqual(order('kept', ['tiny', 'half', 'most']), ['most', 'half', 'tiny']);
});
