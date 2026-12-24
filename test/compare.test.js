import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import './userscript-stub.js';
import * as compare from '../src/compare.js';
import { itemDetails } from '../src/details.js';

const shown = () =>
	compare
		.comparedItems()
		.map((item) => item.id)
		.join('');

beforeEach(() => {
	for (const id of ['a', 'b', 'c', 'd']) compare.toggleCompare({ id, title: `Mod ${id}` });
	itemDetails.set('a', { title: 'Zebra', subscriptions: 20 });
	itemDetails.set('b', { title: 'apple', subscriptions: 100 });
	itemDetails.set('c', null);
	itemDetails.set('d', { title: 'Mango', subscriptions: 3 });
});

afterEach(() => {
	itemDetails.clear();
	const first = [...compare.compareSelection.keys()][0];
	if (first !== undefined) compare.moveCompared(first, 0);
	compare.compareSelection.clear();
});

test('a column sorts largest first, then reverses, then gives the own order back', () => {
	compare.changeCompareSort('subscribers');
	assert.equal(shown(), 'badc');
	compare.changeCompareSort('subscribers');
	assert.equal(shown(), 'dabc', 'the unavailable item stays last');
	compare.changeCompareSort('subscribers');
	assert.equal(shown(), 'abcd');
});

test('titles sort alphabetically first, using the page title when Steam gave none', () => {
	compare.changeCompareSort('title');
	assert.equal(shown(), 'bdca');
});

test('moving an item starts from the order shown and ends the sorting', () => {
	compare.changeCompareSort('subscribers');
	compare.moveCompared('c', 0);
	assert.equal(shown(), 'cbad');
	assert.equal(compare.compareSort, null);
	compare.moveCompared('c', -1);
	assert.equal(shown(), 'cbad', 'already first');
	compare.moveCompared('c', 9);
	assert.equal(shown(), 'badc');
});

test('details that arrive later take their place in the sorted order', () => {
	compare.changeCompareSort('subscribers');
	itemDetails.set('c', { title: 'Late', subscriptions: 50 });
	assert.equal(shown(), 'bcad');
});

test('clearing empties the comparison and forgets the sorting', () => {
	compare.changeCompareSort('subscribers');
	compare.clearCompare();
	assert.equal(shown(), '');
	assert.equal(compare.compareSort, null);
});

test('adding listed items appends the ones not in yet, keeping the order', () => {
	assert.equal(compare.addListedToCompare([{ id: 'a' }, { id: 'e', title: 'E' }, { id: '' }]), 1);
	assert.equal(shown(), 'abcde', 'the pick order stays');
	assert.equal(compare.addListedToCompare([{ id: 'b', title: 'B' }]), 0, 'nothing new');
});

test('outside a single item page there is no current item', () => {
	assert.equal(compare.detailsPageItem(), null);
});
