import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyzeCollectionReadiness, dlcLink } from '../src/collection-readiness.js';

const workshop = (id) => `https://steamcommunity.com/sharedfiles/filedetails/?id=${id}`;
const store = (id) => `https://store.steampowered.com/app/${id}`;

test('direct requirements distinguish DLC from Workshop IDs and exclude collection members', () => {
	const database = {
		10: {
			steamName: 'First',
			dependencies: {
				294100: ['Base game', store('294100')],
				1149640: ['Royalty', 'javascript:alert(1)'],
				1392840: ['Ideology', store('1392840') + '/RimWorld_Ideology/'],
				20: ['Nested member', workshop('20')],
				30: ['Extra library', workshop('30')],
			},
		},
		20: { steamName: 'Nested member', dependencies: { 30: ['Extra library', workshop('30')] } },
		30: { dependencies: { 40: ['Transitive requirement', workshop('40')] } },
		1149640: { appid: true },
	};
	const { dlc, outside } = analyzeCollectionReadiness(['10', '20', '10'], { database });
	assert.deepEqual(
		dlc.map(({ title }) => title),
		['Royalty', 'Ideology'],
	);
	assert.deepEqual(outside, [
		{
			id: '30',
			title: 'Extra library',
			requiredBy: [
				{ id: '10', title: 'First' },
				{ id: '20', title: 'Nested member' },
			],
		},
	]);
	assert.equal(dlcLink(dlc[0].id), store('1149640'));
});

test('one-sided and reciprocal community rules check case-insensitive package IDs without duplicating pairs', () => {
	const database = {
		10: { packageId: 'MOD.Alpha' },
		20: { packageid: 'mod.beta' },
		30: { packageId: 'Mod.Gamma' },
	};
	const rules = {
		'MOD.Alpha': { incompatibleWith: { 'Mod.Beta': { comment: 'Overlapping features' } } },
		'mod.beta': { incompatibleWith: { 'mod.alpha': { comment: 'Overlapping features' } } },
		'mod.gamma': {
			incompatibleWith: { 'MOD.ALPHA': { comment: 'Alternate implementation' } },
			loadBefore: { 'mod.beta': { comment: 'Not a conflict' } },
		},
	};
	const { conflicts } = analyzeCollectionReadiness(['20', '30', '10'], { database, rules });
	assert.deepEqual(
		conflicts.map(({ mods, notes }) => [mods.map(([mod]) => mod.id), [...notes]]),
		[
			[['10', '20'], ['Overlapping features']],
			[['10', '30'], ['Alternate implementation']],
		],
	);
	assert.deepEqual(analyzeCollectionReadiness(['20', '30'], { database, rules }).conflicts, []);
});

test('all collection editions sharing a package ID appear in one conflict', () => {
	const database = {
		10: { packageId: 'mod.alpha' },
		11: { packageId: 'mod.alpha' },
		12: { packageId: 'mod.alpha' },
		20: { packageId: 'mod.beta' },
	};
	const rules = { 'mod.beta': { incompatibleWith: { 'mod.alpha': {} } } };
	const { conflicts } = analyzeCollectionReadiness(['10', '20', '11'], { database, rules });
	assert.deepEqual(
		conflicts.map(({ mods }) => mods.map((editions) => editions.map(({ id }) => id))),
		[[['10', '11'], ['20']]],
	);
});

test('missing entries, dependency fields, package IDs and unusable dependency links leave explicit gaps', () => {
	const database = {
		10: { packageId: 'mod.alpha' },
		20: { dependencies: {} },
		30: {
			packageId: 'mod.gamma',
			dependencies: {
				40: ['Untrusted external URL', 'https://store.steampowered.com.example.org/app/40'],
				50: ['Wrong app ID', store('40')],
				60: ['Untrusted script URL', 'javascript:alert(1)'],
				'70&redirect=other': ['Invalid Workshop ID', workshop('70')],
			},
		},
	};
	const result = analyzeCollectionReadiness(['10', '20', '30', '80'], { database });
	assert.deepEqual(result, {
		dlc: [],
		outside: [],
		conflicts: [],
		coverage: { items: 4, noEntry: 1, noDependencies: 1, noPackage: 1, unknownDependencies: 4 },
	});
	assert.equal(dlcLink('40?redirect=https://example.org'), '');
});
