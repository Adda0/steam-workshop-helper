import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { stored } from './userscript-stub.js';
import { goneIds, itemSummaries } from '../src/details.js';
import * as store from '../src/subscription-store.js';

const ids = (items) => items.map((item) => item.id);
const [one, two, three] = ['1', '2', '3'].map((id) => ({ id, title: `Mod ${id}`, appid: '440' }));

afterEach(() => {
	itemSummaries.clear();
	goneIds.clear();
});

test('a snapshot reports what was added and what went missing since', () => {
	store.replaceSubscriptions([one, two]);
	store.saveSnapshot('before');
	store.removeSubscription('1');
	store.addSubscriptions([three]);
	const { added, missing } = store.compareWithSnapshot(store.readSnapshots().before);
	assert.deepEqual([ids(added), ids(missing)], [['3'], ['1']]);
	assert.deepEqual(ids(stored.get('mySubscriptions').items), ['2', '3']);
});

test('updates are reported against the versions seen before', () => {
	const four = { id: '4', title: 'Mod 4', appid: '440' };
	store.replaceSubscriptions([one, two, three, four]);
	itemSummaries.set('1', { time_updated: 10 });
	itemSummaries.set('2', { time_updated: 10 });
	itemSummaries.set('3', null);
	goneIds.add('3');
	itemSummaries.set('4', null);
	assert.deepEqual(store.vanishedSubscriptions(), { gone: [three], unanswered: [four] });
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

test('noticed subscriptions are saved without a loaded list, which stays incomplete', () => {
	stored.delete('mySubscriptions');
	store.noticeSubscriptions([{ id: '10', title: '', appid: 440, subscribed: true }]);
	assert.deepEqual(stored.get('mySubscriptions'), {
		fetchedAt: null,
		items: [{ id: '10', title: '10', appid: '440' }],
	});
});

test('a mark left on the page does not bring an unsubscribed item back', () => {
	const item = { id: '11', title: 'Mod', appid: '440' };
	store.noticeSubscriptions([item]);
	store.removeSubscription('11');
	store.noticeSubscriptions([item]);
	assert.equal(store.isSavedSubscription('11'), false);
	store.addSubscriptions([item]);
	assert.equal(store.isSavedSubscription('11'), true, 'subscribing again does');
});

test('changes keep what another tab saved, and add nothing twice', () => {
	store.replaceSubscriptions([one]);
	stored.set('mySubscriptions', { fetchedAt: 1, items: [one, two] });
	store.addSubscriptions([two, three]);
	assert.deepEqual(ids(stored.get('mySubscriptions').items), ['1', '2', '3']);
	stored.set('mySubscriptions', { fetchedAt: 1, items: [one, two] });
	store.removeSubscription('1');
	assert.deepEqual(ids(stored.get('mySubscriptions').items), ['2']);
});

test('snapshots and seen versions keep what another tab saved', () => {
	store.replaceSubscriptions([one, two]);
	const theirs = { at: 1, items: [three] };
	stored.set('subscriptionSnapshots', { theirs, old: theirs });
	store.saveSnapshot('ours');
	store.deleteSnapshot('old');
	assert.deepEqual(Object.keys(store.readSnapshots()), ['theirs', 'ours']);

	stored.set('subscriptionUpdateTimes', { 1: 5, 9: 5 });
	itemSummaries.set('1', { time_updated: 5 });
	itemSummaries.set('2', { time_updated: 7 });
	assert.deepEqual(store.checkForUpdates([one, two]), [], 'against the baseline of the other tab');
	assert.deepEqual(stored.get('subscriptionUpdateTimes'), { 1: 5, 2: 7, 9: 5 });
});

test('loading drops what is gone, but keeps what was subscribed to meanwhile', () => {
	store.replaceSubscriptions([one, two]);
	const before = store.savedIds;
	store.addSubscriptions([three]);
	store.replaceSubscriptions([two], before);
	assert.deepEqual(ids(stored.get('mySubscriptions').items), ['2', '3']);
});

test('an unnamed snapshot never replaces another one', () => {
	stored.delete('subscriptionSnapshots');
	store.replaceSubscriptions([one]);
	store.saveSnapshot(store.freeSnapshotName());
	store.saveSnapshot(store.freeSnapshotName());
	store.deleteSnapshot('Snapshot 1');
	store.saveSnapshot(store.freeSnapshotName());
	assert.deepEqual(Object.keys(store.readSnapshots()), ['Snapshot 2', 'Snapshot 3']);
});

test('a cleanup goes through one game, least recently updated first', () => {
	const summary = (time_updated, consumer_app_id = 294100) => ({ title: 'T', consumer_app_id, time_updated });
	itemSummaries.set('21', summary(30)).set('22', summary(10)).set('23', summary(5, 440)).set('24', null);
	store.replaceSubscriptions(['21', '22', '23', '24'].map((id) => ({ id, title: `Mod ${id}`, appid: '' })));
	assert.deepEqual(store.cleanupItems('294100'), [
		{ id: '22', title: 'Mod 22', cleanup: true },
		{ id: '21', title: 'Mod 21', cleanup: true },
	]);
	assert.deepEqual(ids(store.cleanupItems(null)), ['23', '22', '21'], 'every game on a page of none');
});
