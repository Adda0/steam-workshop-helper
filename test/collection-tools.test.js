import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import './userscript-stub.js';
import { collectionHealth, missingSizeText } from '../src/collection-tools.js';
import { goneIds, itemDetails } from '../src/details.js';
import { trackCollection, trackedTitles, untrackCollection } from '../src/tracked-collections.js';

const now = Date.now() / 1000;

afterEach(() => {
	itemDetails.clear();
	goneIds.clear();
});

test('collectionHealth files each item under its worst problem', () => {
	itemDetails.set('fine', { title: 'Fine', time_updated: now });
	itemDetails.set('stale', { title: 'Stale', time_updated: now - 400 * 86400 });
	itemDetails.set('banned', { title: 'Banned', time_updated: 0, banned: 1, ban_reason: 'theft' });
	itemDetails.set('gone', null);
	goneIds.add('gone');
	itemDetails.set('refused', null);
	const items = ['fine', 'stale', 'banned', 'gone', 'refused'].map((id) => ({ id, title: `page title of ${id}` }));
	const { removed, banned, stale, unanswered } = collectionHealth(items);
	assert.deepEqual(removed, [{ id: 'gone', title: 'page title of gone', note: '' }]);
	assert.deepEqual(banned, [{ id: 'banned', title: 'Banned', note: 'theft' }]);
	assert.deepEqual(
		stale.map((entry) => entry.title),
		['Stale'],
	);
	assert.deepEqual(
		unanswered.map((entry) => entry.id),
		['refused'],
	);
});

test('the missing size says how many items it could not count', () => {
	itemDetails.set('1', { file_size: '1500000000' });
	assert.match(missingSizeText([{ id: '1' }]), /about 1\.50 GB, .*compressed\.$/);
	assert.match(missingSizeText([{ id: '1' }, { id: 'gone' }]), /about 1\.50 GB.* 1 of them are unavailable/);
});

test('an item knows every tracked collection it is in', () => {
	trackCollection('a', 'First', ['1', '2']);
	trackCollection('b', 'Second', ['2']);
	assert.deepEqual(trackedTitles('2'), ['First', 'Second']);
	trackCollection('a', 'First', ['1']);
	assert.deepEqual(trackedTitles('2'), ['Second']);
	untrackCollection('b');
	assert.deepEqual(trackedTitles('2'), []);
});
