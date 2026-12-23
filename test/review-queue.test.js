import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { stored } from './userscript-stub.js';
import { setListedItems } from '../src/listing.js';
import { findItemIds } from '../src/paste-list.js';
import { queueAfter, review, saveReview, syncReview, unqueuedItems } from '../src/review-queue.js';

globalThis.requestAnimationFrame = () => {};

const queue = (...ids) => ids.map((id) => ({ id, title: '' }));
const ids = (items) => items.map((item) => item.id).join('');

afterEach(() => saveReview(null));

test('moving on advances, postponing sends the item to the end', () => {
	saveReview({ items: queue('a', 'b', 'c'), position: 0 });
	const next = queueAfter(0, false);
	assert.deepEqual([ids(next.items), next.position], ['abc', 1]);
	const later = queueAfter(0, true);
	assert.deepEqual([ids(later.items), later.position], ['bca', 0]);
	assert.equal(ids(review.items), 'abc', 'the running review is untouched until saved');
});

test('items the review already went past are not offered again', () => {
	setListedItems(queue('a', 'b', 'c'));
	saveReview({ items: queue('a', 'b'), position: 1 });
	assert.equal(ids(unqueuedItems()), 'c');
});

test('a review another tab finished is dropped', () => {
	saveReview({ items: queue('a'), position: 0 });
	stored.set('reviewQueue', null);
	syncReview();
	assert.equal(review, null);
});

test('pasted text yields each item once, whatever surrounds the IDs', () => {
	const text = '818773962, https://steamcommunity.com/sharedfiles/filedetails/?id=2009463077\n818773962 (v1.5)';
	assert.deepEqual(findItemIds(text), ['818773962', '2009463077']);
	assert.deepEqual(findItemIds('none'), []);
});
