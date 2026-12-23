import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stored } from './userscript-stub.js';
import { isRejected, setNotInterested } from '../src/not-interested.js';

test('rejecting keeps what another tab stored meanwhile', () => {
	stored.set('notInterested', [['1', 'From another tab']]);
	setNotInterested({ id: '2', title: 'Here' }, true);
	assert.deepEqual(stored.get('notInterested'), [
		['1', 'From another tab'],
		['2', 'Here'],
	]);
	setNotInterested({ id: '1' }, false);
	assert.deepEqual(stored.get('notInterested'), [['2', 'Here']]);
});

test('a subscribed item is not hidden as rejected', () => {
	setNotInterested({ id: '3', title: '' }, true);
	assert.equal(isRejected({ id: '3', subscribed: false }), true);
	assert.equal(isRejected({ id: '3', subscribed: true }), false);
});
