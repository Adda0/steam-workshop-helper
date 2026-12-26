import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stored } from './userscript-stub.js';
import { importNotes, itemNotes, setNote } from '../src/item-notes.js';
import { clearSeen, markSeen, seenIds } from '../src/seen.js';
import { lastBulk, saveUndoRest } from '../src/bulk-subscribe.js';
import { trackCollection, untrackCollection } from '../src/tracked-collections.js';

// Another tab changes the storage behind the modules' backs.
const note = (text) => ({ note: text, tags: [] });

test('saving, deleting and importing notes keeps those of another tab', () => {
	stored.set('itemNotes', { 1: note('theirs') });
	setNote('2', note('ours'));
	assert.deepEqual(stored.get('itemNotes'), { 1: note('theirs'), 2: note('ours') });

	stored.set('itemNotes', { ...stored.get('itemNotes'), 3: note('later') });
	setNote('2', null);
	assert.deepEqual(stored.get('itemNotes'), { 1: note('theirs'), 3: note('later') });

	stored.set('itemNotes', { 4: note('latest') });
	importNotes({ 5: { note: 'imported', tags: ['a', 7] }, 6: { note: 1 }, 7: null });
	assert.deepEqual(stored.get('itemNotes'), { 4: note('latest'), 5: { note: 'imported', tags: ['a'] } });
	assert.deepEqual([...itemNotes.keys()], ['4', '5']);
});

test('tracking a collection keeps those another tab tracks', () => {
	stored.set('trackedCollections', { a: { title: 'A', ids: ['1'], savedAt: 1 } });
	trackCollection('b', 'B', ['2']);
	assert.deepEqual(Object.keys(stored.get('trackedCollections')), ['a', 'b']);
	stored.set('trackedCollections', { ...stored.get('trackedCollections'), c: { title: 'C', ids: [], savedAt: 1 } });
	untrackCollection('a');
	assert.deepEqual(Object.keys(stored.get('trackedCollections')), ['b', 'c']);
});

test('seen items add to the stored list, and do not undo clearing it', (t) => {
	t.mock.timers.enable({ apis: ['setTimeout'] });
	globalThis.requestAnimationFrame = () => {};
	t.after(() => delete globalThis.requestAnimationFrame);
	markSeen('1');
	stored.set('seenItems', ['theirs']);
	t.mock.timers.tick(2000);
	assert.deepEqual(stored.get('seenItems'), ['theirs', '1']);

	stored.set('seenItems', []);
	markSeen('2');
	t.mock.timers.tick(2000);
	assert.deepEqual(stored.get('seenItems'), ['2'], 'cleared by another tab');

	markSeen('3');
	clearSeen();
	t.mock.timers.tick(2000);
	assert.deepEqual([stored.get('seenItems'), seenIds.size], [[], 0]);
});

test('finishing an undo leaves the newer bulk run of another tab', () => {
	const items = [{ id: '1' }, { id: '2' }];
	stored.set('lastBulkSubscribe', { at: 1, items });
	saveUndoRest({ at: 1, items }, [items[1]]);
	assert.deepEqual(stored.get('lastBulkSubscribe'), { at: 1, items: [items[1]] });

	const newer = { at: 2, items: [{ id: '3' }] };
	stored.set('lastBulkSubscribe', newer);
	saveUndoRest({ at: 1, items }, []);
	assert.deepEqual(stored.get('lastBulkSubscribe'), newer);
	assert.deepEqual(lastBulk, newer);
});
