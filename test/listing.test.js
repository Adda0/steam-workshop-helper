import assert from 'node:assert/strict';
import { test } from 'node:test';
import './userscript-stub.js';
import { collected, isKnownSubscribed, markItemSubscribed } from '../src/listing.js';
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
