import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { stored } from './userscript-stub.js';
import { itemDetails } from '../src/details.js';
import * as versions from '../src/versions.js';

const tags = (...names) => names.map((tag) => ({ tag }));

afterEach(() => {
	itemDetails.clear();
	versions.forgetListingApp();
	stored.clear();
});

test('itemVersions picks version tags, newest first', () => {
	const details = { tags: tags('Mod', '1.4', 'Build 42', '1.10', '2024', 'v3') };
	assert.deepEqual(versions.itemVersions(details).toSorted(), ['1.10', '1.4', 'Build 42', 'v3']);
	assert.deepEqual(versions.itemVersions({ tags: tags('1.4', '1.10', '1.5') }), ['1.10', '1.5', '1.4']);
	assert.deepEqual(versions.itemVersions({}), []);
});

test('the chosen version is remembered per game', () => {
	versions.selectListingApp('440');
	versions.saveVersion('1.5');
	versions.forgetListingApp();
	versions.selectListingApp('730');
	assert.equal(versions.version, '');
	versions.forgetListingApp();
	versions.selectListingApp('440');
	assert.equal(versions.version, '1.5');
});

test("other games' items are exempt from the version and not offered", () => {
	itemDetails.set('1', { consumer_app_id: 440, tags: tags('1.4') });
	itemDetails.set('2', { consumer_app_id: 440, tags: tags('1.4', '1.5') });
	itemDetails.set('3', { consumer_app_id: 730, tags: tags('9.9') });
	versions.selectListingApp('440');
	versions.updateKnownVersions([{ id: '1' }, { id: '2' }, { id: '3' }]);
	assert.deepEqual(versions.knownVersions, ['1.5', '1.4']);
	versions.saveVersion('1.5');
	assert.deepEqual(
		['1', '2', '3', 'unknown'].map((id) => versions.matchesVersion({ id })),
		[false, true, true, false],
	);
});
