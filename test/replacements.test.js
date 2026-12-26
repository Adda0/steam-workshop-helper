import assert from 'node:assert/strict';
import { test } from 'node:test';
import { indexReplacements } from '../src/replacements.js';

const rule = (oldWorkshopId, newWorkshopId, newVersions) => ({
	oldWorkshopId,
	newWorkshopId,
	newName: `Updated ${newWorkshopId}`,
	newVersions,
});

test('matches the exact original Workshop ID and keeps all alternatives and their versions', () => {
	const index = indexReplacements({
		rules: [
			rule('123', '9007199254740993', ['1.6']),
			rule('123', '456', ['1.7']),
			rule('123', '9007199254740993', ['1.6', '1.7']),
		],
	});
	assert.deepEqual(index.get('123'), [
		{ id: '9007199254740993', title: 'Updated 9007199254740993', versions: new Set(['1.6', '1.7']) },
		{ id: '456', title: 'Updated 456', versions: new Set(['1.7']) },
	]);
	assert.equal(index.has('456'), false);
});

test('ignores unusable links and does not invent version support', () => {
	const index = indexReplacements({
		rules: [
			null,
			rule('', '4', []),
			rule('123', '123', []),
			rule('123', '4&extra=1', []),
			rule('123', '4', ['release']),
		],
	});
	assert.deepEqual([...index], [['123', [{ id: '4', title: 'Updated 4', versions: new Set() }]]]);
	assert.throws(() => indexReplacements({}), /Invalid replacement database/);
});
