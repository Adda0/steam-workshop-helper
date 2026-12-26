import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { stored } from './userscript-stub.js';
import { itemDetails } from '../src/details.js';
import { addHideRule, hideRules, matchesHideRule, removeHideRule } from '../src/hide-rules.js';

afterEach(() => itemDetails.clear());

test('title rules work without details, description and author rules wait for them', () => {
	addHideRule({ type: 'keyword', value: 'cheat', label: '' });
	addHideRule({ type: 'description', value: 'abandoned', label: '' });
	addHideRule({ type: 'author', value: '765', label: '' });
	assert.equal(matchesHideRule({ id: '1', title: 'Cheat Menu' }), true);

	const item = { id: '2', title: 'Nice Mod' };
	assert.equal(matchesHideRule(item), false);
	itemDetails.set('2', { title: 'Nice Mod', description: 'ABANDONED, sorry', creator: '1' });
	assert.equal(matchesHideRule(item), true);
	itemDetails.set('2', { title: 'Nice Mod', description: '', creator: '765' });
	assert.equal(matchesHideRule(item), true);
	itemDetails.set('2', null);
	assert.equal(matchesHideRule(item), false, 'an unavailable item');
});

test('a rule is stored once', () => {
	const count = hideRules.length;
	addHideRule({ type: 'keyword', value: 'cheat', label: 'again' });
	assert.equal(hideRules.length, count);
	assert.deepEqual(stored.get('hideRules'), hideRules);
});

test('changing a rule keeps what another tab saved', () => {
	const [ours, theirs, new_] = ['ours', 'theirs', 'new'].map((value) => ({ type: 'keyword', value, label: '' }));
	stored.set('hideRules', [theirs]);
	addHideRule(ours);
	assert.deepEqual(stored.get('hideRules'), [theirs, ours]);
	stored.set('hideRules', [new_, theirs, ours]);
	removeHideRule(theirs);
	assert.deepEqual(stored.get('hideRules'), [new_, ours]);
});
