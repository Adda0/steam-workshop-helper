import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { useFakeDocument } from './dom-stub.js';
import { itemLink, matchingTitles } from '../src/item-list.js';

let restoreDocument;
beforeEach(() => (restoreDocument = useFakeDocument()));
afterEach(() => restoreDocument());

test('links in dialogs carry the class that keeps them out of the listing', () => {
	const link = itemLink('42', 'Example');
	assert.equal(link.className, 'bb_link');
	assert.equal(link.href, 'https://steamcommunity.com/sharedfiles/filedetails/?id=42');
	assert.equal(link.textContent, 'Example');
});

test('matchingTitles ignores case and surrounding spaces, and keeps everything without a query', () => {
	const items = [{ title: 'Harmony' }, { title: 'HugsLib' }];
	assert.deepEqual(matchingTitles(items, ' HARM '), [items[0]]);
	assert.deepEqual(matchingTitles(items, '  '), items);
	assert.deepEqual(matchingTitles(items, 'nothing'), []);
});
