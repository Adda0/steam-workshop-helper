import assert from 'node:assert/strict';
import { test } from 'node:test';
import './userscript-stub.js';
import {
	cardItem,
	collected,
	forgetSubscription,
	isKnownSubscribed,
	markItemSubscribed,
	setKnownItems,
} from '../src/listing.js';
import { removeSubscription, replaceSubscriptions } from '../src/subscription-store.js';

test('an item without a card is known as subscribed until it is unsubscribed', () => {
	collected.set('1', { id: '1', title: 'Mod', subscribed: false });
	for (const id of ['1', '2']) {
		assert.equal(isKnownSubscribed(id), false);
		markItemSubscribed({ id });
		assert.equal(isKnownSubscribed(id), true);
		markItemSubscribed({ id }, false);
		assert.equal(isKnownSubscribed(id), false);
	}
});

test('a saved subscription counts even when Steam does not mark the item', () => {
	replaceSubscriptions([{ id: '3', title: 'Mod', appid: '440' }]);
	assert.equal(isKnownSubscribed('3'), true);
	removeSubscription('3');
	assert.equal(isKnownSubscribed('3'), false);
});

test("unsubscribing outlives Steam's badge, which stays on the card", () => {
	const badge = { style: { display: '' } };
	const found = { 'svg.SVGIcon_Check': [{ parentElement: badge }] };
	const card = {
		ownerDocument: { defaultView: { getComputedStyle: () => ({ backgroundColor: 'rgb(51, 51, 51)' }) } },
		querySelectorAll: (selector) => found[selector] ?? [],
		querySelector: (selector) =>
			selector.startsWith('a[href') ? { getAttribute: () => '/sharedfiles/filedetails/?id=5' } : null,
	};
	setKnownItems([], new Map([['5', card]]));
	assert.equal(isKnownSubscribed('5'), true);
	forgetSubscription({ id: '5' });
	assert.equal(isKnownSubscribed('5'), false);
	assert.equal(cardItem(card, '440').subscribed, false);
	markItemSubscribed({ id: '5' });
	assert.equal(isKnownSubscribed('5'), true);
	markItemSubscribed({ id: '5' }, false);
});
