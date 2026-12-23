import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { stored } from './userscript-stub.js';
import { itemDetails } from '../src/details.js';
import * as store from '../src/subscription-store.js';

const ids = (items) => items.map((item) => item.id);
const [one, two, three] = ['1', '2', '3'].map((id) => ({ id, title: `Mod ${id}`, appid: '440' }));

afterEach(() => itemDetails.clear());

test('a snapshot reports what was added and what went missing since', () => {
	store.replaceSubscriptions([one, two]);
	store.saveSnapshot('before');
	store.removeSubscription('1');
	store.addSubscriptions([three]);
	const { added, missing } = store.compareWithSnapshot(store.snapshots.before);
	assert.deepEqual([ids(added), ids(missing)], [['3'], ['1']]);
	assert.deepEqual(ids(stored.get('mySubscriptions').items), ['2', '3']);
});

test('updates are reported against the versions seen before', () => {
	store.replaceSubscriptions([one, two, three]);
	itemDetails.set('1', { time_updated: 10 });
	itemDetails.set('2', { time_updated: 10 });
	itemDetails.set('3', null);
	assert.deepEqual(ids(store.vanishedSubscriptions()), ['3']);
	const available = store.availableSubscriptions();
	assert.equal(store.updatedSinceSeen(available), null, 'no baseline yet');
	store.markVersionsSeen(available);
	itemDetails.set('2', { time_updated: 20 });
	assert.deepEqual(ids(store.updatedSinceSeen(available)), ['2']);
	store.markVersionsSeen(available);
	assert.deepEqual(store.updatedSinceSeen(available), []);
});
