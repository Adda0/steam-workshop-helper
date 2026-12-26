import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { stored } from './userscript-stub.js';
import { createBackup, restoreBackup } from '../src/backup.js';
import { matchesHideRule } from '../src/hide-rules.js';
import { syncReview } from '../src/review-queue.js';
import { trackedTitles } from '../src/tracked-collections.js';

globalThis.requestAnimationFrame = () => {};

const item = (id) => ({ id, title: `Mod ${id}`, appid: '294100' });
const everything = {
	hideSubscribedItems: true,
	filterMode: 'dim',
	collectPageCount: 12,
	panelPosition: { side: 'right', x: 5, edge: 'top', y: 7 },
	gameVersions: { 294100: '1.6' },
	itemNotes: { 1: { note: 'mine', tags: ['a'] } },
	hideRules: [{ type: 'keyword', value: 'cheat', label: 'Title keyword: cheat' }],
	notInterested: [['2', 'Dull']],
	seenItems: ['3', '4'],
	trackedCollections: { 5: { title: 'Pack', ids: ['1', '2'], savedAt: 9 } },
	subscriptionSnapshots: { before: { at: 8, items: [item('1')] } },
	subscriptionUpdateTimes: { 1: 7 },
	activeProfile: { at: 6, packageIds: ['a.b'], workshopIds: ['1'], matchedIds: ['2'] },
	reviewQueue: { items: [{ id: '1', title: 'Mod 1' }], position: 0 },
};

function store(values) {
	stored.clear();
	for (const [key, value] of Object.entries(values)) stored.set(key, structuredClone(value));
	syncReview();
}
// As it comes back from a file.
const fileOf = (backup) => JSON.parse(JSON.stringify(backup));

beforeEach(() => store({}));

test('a backup restores everything into empty storage', () => {
	store({ ...everything, mySubscriptions: { fetchedAt: 1, items: [item('1')] } });
	const file = fileOf(createBackup());
	store({});
	restoreBackup(file);
	for (const [key, value] of Object.entries(everything)) assert.deepEqual(stored.get(key), value, key);
	assert.equal(stored.has('mySubscriptions'), false, 'the subscribed list comes from Steam');
});

test('an empty backup restores nothing but the settings', () => {
	const restored = restoreBackup(fileOf(createBackup()));
	assert.deepEqual(
		restored.map(([label]) => label),
		['settings'],
	);
});

test('restoring adds to what is stored, and takes the backup where both have an entry', () => {
	store(everything);
	const file = fileOf(createBackup());
	const running = { items: [{ id: '9', title: 'Mod 9' }], position: 0 };
	store({
		itemNotes: { 1: { note: 'newer', tags: [] }, 9: { note: 'other', tags: [] } },
		hideRules: [...everything.hideRules, { type: 'author', value: '7', label: '' }],
		notInterested: [['8', 'Other']],
		seenItems: ['4', '9'],
		subscriptionSnapshots: { later: { at: 9, items: [] } },
		subscriptionUpdateTimes: { 9: 9 },
		trackedCollections: { 6: { title: 'Mine', ids: ['1'], savedAt: 9 } },
		gameVersions: { 440: 'Build 1' },
		reviewQueue: running,
	});
	restoreBackup(file);
	assert.deepEqual(stored.get('itemNotes'), { 1: { note: 'mine', tags: ['a'] }, 9: { note: 'other', tags: [] } });
	assert.equal(stored.get('hideRules').length, 2, 'no rule twice');
	assert.deepEqual(
		stored
			.get('notInterested')
			.map(([id]) => id)
			.sort(),
		['2', '8'],
	);
	assert.deepEqual(stored.get('seenItems').sort(), ['3', '4', '9']);
	assert.deepEqual(Object.keys(stored.get('subscriptionSnapshots')).sort(), ['before', 'later']);
	assert.deepEqual(stored.get('subscriptionUpdateTimes'), { 1: 7, 9: 9 });
	assert.deepEqual(stored.get('gameVersions'), { 294100: '1.6', 440: 'Build 1' });
	assert.deepEqual(trackedTitles('1').sort(), ['Mine', 'Pack'], 'without a reload');
	assert.deepEqual(stored.get('reviewQueue'), running, 'a review going on is not replaced');
});

test('other files are refused', () => {
	for (const file of [null, [], 'text', {}, { version: 1, notes: {} }, { ...createBackup(), version: 2 }]) {
		assert.equal(restoreBackup(file), null);
	}
	assert.equal(stored.size, 0);
});

test('invalid entries cannot get into storage, where they would break later pages', () => {
	const { format, version } = createBackup();
	const restored = restoreBackup({
		format,
		version,
		settings: { filterMode: 'explode', collectCount: 1e9, panelPosition: { side: 'up' }, copyTitles: 'yes' },
		gameVersions: { 294100: 5 },
		notes: { 1: null, 2: { note: 3 } },
		hideRules: [null, { type: 'keyword', value: '', label: 'all' }, { type: 'x', value: 'y', label: 'z' }],
		notInterested: [null, ['x', 'y'], ['1', 2]],
		seen: [1, null, 'x'],
		trackedCollections: { 1: { title: 'No IDs' }, 2: { title: 'x', ids: ['x'], savedAt: 1 } },
		snapshots: { a: { at: 1 }, b: { at: 1, items: [null] } },
		updateTimes: { 1: 'soon', x: 5 },
		activeProfile: { at: 1, packageIds: 'a.b', workshopIds: [] },
		review: { items: [{ id: '1', title: 'Mod' }], position: 5 },
	});
	assert.deepEqual(restored, []);
	assert.deepEqual(
		[stored.get('hideRules'), stored.get('activeProfile'), stored.get('reviewQueue')],
		[undefined, undefined, undefined],
	);
	assert.equal(matchesHideRule({ id: '1', title: 'Anything' }), false);
	const wrongKinds = { hideRules: {}, seen: 'all', notes: [], notInterested: null, snapshots: 4 };
	assert.deepEqual(restoreBackup({ format, version, ...wrongKinds }), []);
});
