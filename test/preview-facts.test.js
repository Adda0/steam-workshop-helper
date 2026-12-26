import assert from 'node:assert/strict';
import { test } from 'node:test';
import './userscript-stub.js';
import { itemNotes } from '../src/item-notes.js';
import { previewFacts, previewHints, subscribeButton } from '../src/preview-facts.js';

const details = {
	creator: '7656',
	consumer_app_id: 294100,
	time_updated: Date.now() / 1000 - 3 * 86400,
	time_created: Date.now() / 1000 - 800 * 86400,
	subscriptions: 750,
	lifetime_subscriptions: 1000,
	favorited: 12,
	views: 3456,
	file_size: '2500000',
	tags: [],
	description: 'A mod. [b]It is[/b] incompatible with [url=https://a.example]Other Mod[/url]. Enjoy.',
};
const values = (facts) => Object.fromEntries(facts.map(({ label, value }) => [label, value]));

test('the numbers are complete without the item page, which adds its own', () => {
	const fromApi = values(previewFacts(details, null));
	assert.deepEqual(fromApi, {
		Updated: '3 days ago',
		Posted: '2 years ago',
		Subscribers: '750',
		Kept: '75%',
		Favourites: '12',
		Views: '3,456',
		Size: '2.5 MB',
	});
	const page = { authors: ['Ann', 'Bob'], stars: 4, ratings: '99 ratings', comments: '8', changes: '3' };
	assert.deepEqual(values(previewFacts(details, page)), {
		...fromApi,
		'99 ratings': '★★★★☆',
		Comments: '8',
		'Change Notes': '3',
		Authors: 'Ann, Bob',
	});
});

test('unrated items and pages without counts claim nothing', () => {
	const page = { authors: [], stars: 0, ratings: 'Not enough ratings', comments: '', changes: '' };
	assert.deepEqual(previewFacts(details, page), previewFacts(details, null));
	assert.equal(values(previewFacts({ ...details, lifetime_subscriptions: 0 }, null)).Kept, undefined);
});

test('hints bring up the own note and the conflict named in the description', () => {
	itemNotes.set('1', { note: 'try later', tags: ['ui'] });
	assert.deepEqual(previewHints('1', details), [
		'Your note: try later #ui',
		'Possible conflict: “It is incompatible with Other Mod.”',
	]);
	itemNotes.delete('1');
	assert.deepEqual(previewHints('1', undefined), []);
});

test('the subscribe button offers what can be done next, also after a failure', () => {
	const text = (...args) => subscribeButton(...args, 0).text;
	assert.equal(text(false, undefined), 'Subscribe');
	assert.equal(text(false, 'failed'), 'Subscribe Failed, Retry');
	assert.equal(text(true, undefined), 'Unsubscribe');
	assert.equal(text(true, 'removeFailed'), 'Unsubscribe Failed, Retry');
	// Subscribing to the required items of an already subscribed item.
	assert.equal(text(true, 'busy'), 'Unsubscribe');
	const title = (subscribed, cleanup) => subscribeButton(subscribed, undefined, 0, cleanup).title;
	assert.match(title(true, false), /stay on it/);
	assert.match(title(true, true), /move on/);
	assert.match(title(false, true), /stay on it/);
});
