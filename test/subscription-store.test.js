import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { stored } from './userscript-stub.js';
import { itemSummaries } from '../src/details.js';
import * as store from '../src/subscription-store.js';

const ids = (items) => items.map((item) => item.id);
const [one, two, three] = ['1', '2', '3'].map((id) => ({ id, title: `Mod ${id}`, appid: '440' }));

afterEach(() => itemSummaries.clear());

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
	itemSummaries.set('1', { time_updated: 10 });
	itemSummaries.set('2', { time_updated: 10 });
	itemSummaries.set('3', null);
	assert.deepEqual(ids(store.vanishedSubscriptions()), ['3']);
	const available = store.availableSubscriptions();
	assert.equal(store.checkForUpdates(available), null, 'no baseline yet');
	itemSummaries.set('2', { time_updated: 20 });
	assert.deepEqual(ids(store.checkForUpdates(available)), ['2']);
	store.markVersionsSeen(available);
	assert.deepEqual(store.checkForUpdates(available), []);
});

test('a mod subscribed to after the baseline is followed from the next check on', () => {
	const late = { id: 'late', title: 'Late', appid: '440' };
	itemSummaries.set('1', { time_updated: 10 });
	store.markVersionsSeen([one]);
	itemSummaries.set('late', { time_updated: 50 });
	assert.deepEqual(store.checkForUpdates([one, late]), [], 'its current version is not an update');
	assert.equal(stored.get('subscriptionUpdateTimes').late, 50);
	itemSummaries.set('late', { time_updated: 60 });
	assert.deepEqual(ids(store.checkForUpdates([one, late])), ['late']);
	assert.deepEqual(ids(store.checkForUpdates([one, late])), ['late'], 'reported until marked as seen');
});
