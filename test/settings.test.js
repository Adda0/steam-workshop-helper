import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { stored } from './userscript-stub.js';
import { readSettings, saveSetting, settings } from '../src/settings.js';

afterEach(() => stored.clear());

test('stored choices are read back, unknown ones fall back to the default', () => {
	stored.set('filterMode', 'dim');
	stored.set('sortOrder', 'removed-sort');
	// An inherited property is not an option.
	stored.set('copyFormat', 'constructor');
	const { filterMode, sortOrder, copyFormat } = readSettings();
	assert.deepEqual(
		{ filterMode, sortOrder, copyFormat },
		{ filterMode: 'dim', sortOrder: 'page', copyFormat: 'ids' },
	);
});

test('the panel stays collapsed for users who collapsed it before the rail existed', () => {
	stored.set('panelCollapsed', true);
	assert.equal(readSettings().panelMode, 'collapsed');
	stored.set('panelMode', 'rail');
	assert.equal(readSettings().panelMode, 'rail');
});

test('saveSetting applies at once and survives a reload', () => {
	saveSetting('filterEnabled', true);
	assert.equal(settings.filterEnabled, true);
	assert.equal(readSettings().filterEnabled, true);
	assert.equal(stored.get('hideSubscribedItems'), true, 'the key existing users have');
	saveSetting('filterEnabled', false);
});
