import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import './userscript-stub.js';
import { itemDetails } from '../src/details.js';
import { itemView, needsDetails } from '../src/item-view.js';
import { setNotInterested } from '../src/not-interested.js';
import { readSettings, settings } from '../src/settings.js';
import { forgetListingApp, saveVersion, selectListingApp } from '../src/versions.js';

const defaults = readSettings();
const subscribed = { id: '1', subscribed: true };
const unsubscribed = { id: '2', subscribed: false };
const daysAgo = (days) => Date.now() / 1000 - days * 86400;

afterEach(() => {
	Object.assign(settings, defaults);
	itemDetails.clear();
	forgetListingApp();
});

test('each filter mode treats subscribed items its own way', () => {
	assert.equal(itemView(subscribed), 'show', 'the filter is off');
	settings.filterEnabled = true;
	for (const [mode, views] of Object.entries({
		hide: ['hide', 'show'],
		dim: ['dim', 'show'],
		only: ['show', 'hide'],
	})) {
		settings.filterMode = mode;
		assert.deepEqual([subscribed, unsubscribed].map(itemView), views, mode);
	}
});

test('the age filter hides old items and those of unknown age', () => {
	assert.equal(needsDetails(), false);
	settings.ageFilter = 'days30';
	assert.equal(needsDetails(), true);
	itemDetails.set('1', { time_updated: daysAgo(10) });
	itemDetails.set('2', { time_updated: daysAgo(40) });
	assert.deepEqual([subscribed, unsubscribed, { id: '3' }].map(itemView), ['show', 'hide', 'hide']);
});

test('hiding for one reason wins over dimming for another', () => {
	selectListingApp('440');
	saveVersion('1.7');
	itemDetails.set('1', { consumer_app_id: 440, tags: [{ tag: '1.6' }] });
	Object.assign(settings, { filterEnabled: true, filterMode: 'dim', versionMode: 'hide' });
	assert.equal(itemView(subscribed), 'hide');
	settings.versionMode = 'badge';
	assert.equal(itemView(subscribed), 'dim');
});

test('rejected items are hidden whatever the filter does', () => {
	setNotInterested({ id: '2', title: '' }, true);
	assert.equal(itemView(unsubscribed), 'hide');
	setNotInterested({ id: '2' }, false);
	assert.equal(itemView(unsubscribed), 'show');
});
