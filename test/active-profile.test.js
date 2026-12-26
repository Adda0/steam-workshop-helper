import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { stored } from './userscript-stub.js';

class Element {
	constructor(tagName) {
		this.tagName = tagName.toUpperCase();
		this.children = [];
		this.ownText = '';
		this.attributes = new Map();
		this.listeners = new Map();
		this.style = {};
		this.classList = { add: (name) => (this.className = `${this.className || ''} ${name}`.trim()) };
		this.value = '';
		this.files = [];
		this.disabled = false;
	}
	append(...nodes) {
		this.children.push(...nodes);
	}
	set textContent(value) {
		this.ownText = String(value);
		this.children = [];
	}
	get textContent() {
		return (
			this.ownText + this.children.map((node) => (typeof node === 'string' ? node : node.textContent)).join('')
		);
	}
	setAttribute(name, value) {
		this.attributes.set(name, String(value));
	}
	addEventListener(name, listener) {
		this.listeners.set(name, listener);
	}
	getBoundingClientRect() {
		return { left: 0, right: 100, top: 0, bottom: 100 };
	}
	showModal() {
		this.open = true;
	}
	close() {
		this.open = false;
	}
	focus() {
		this.focused = true;
	}
	click() {
		return this.listeners.get('click')?.({ target: this, currentTarget: this });
	}
	change() {
		return this.listeners.get('change')?.({ target: this, currentTarget: this });
	}
	querySelector(selector) {
		if (!selector.startsWith('#')) return null;
		const id = selector.slice(1);
		const visit = (node) => {
			if (node.id === id) return node;
			for (const child of node.children) {
				if (typeof child === 'string') continue;
				const found = visit(child);
				if (found) return found;
			}
			return null;
		};
		return visit(this);
	}
}

globalThis.document = {
	createElement: (name) => new Element(name),
	createElementNS: (_namespace, name) => new Element(name),
};

const { hooks } = await import('../src/hooks.js');
const state = await import('../src/active-profile.js');
const { createActiveProfileDialog, openActiveProfile } = await import('../src/active-profile-dialog.js');

const report = `Created with RimStack 1.0
Game version: 1.6
Harmony [brrainz.harmony][https://steamcommunity.com/sharedfiles/filedetails/?id=2009463077]
Local Mod [author.local][No url specified]`;
const find = (id) => dialog.querySelector(`#${id}`);
let dialog;
let requests;
let matchesInLastPass;
let database;

beforeEach(() => {
	stored.clear();
	state.setActiveProfile(null);
	state.matchActivePackages(null);
	requests = 0;
	matchesInLastPass = 0;
	database = { 2009463077: { packageId: 'brrainz.harmony' }, 1234567890: { packageId: 'author.local' } };
	hooks.applyFilter = () => (matchesInLastPass = state.activePackageMatches.size);
	hooks.updateReviewButtons = () => {};
	globalThis.GM_xmlhttpRequest = ({ onload }) => {
		++requests;
		onload({ status: 200, responseText: JSON.stringify({ database }) });
	};
	dialog = createActiveProfileDialog();
	openActiveProfile();
});

afterEach(() => {
	state.setActiveProfile(null);
	state.matchActivePackages(null);
	delete globalThis.GM_xmlhttpRequest;
	hooks.applyFilter = () => {};
	hooks.updateReviewButtons = () => {};
});

test('a database failure does not undo a valid import or explicit Workshop references', async () => {
	globalThis.GM_xmlhttpRequest = ({ onerror }) => onerror();
	const failing = await import('../src/active-profile-dialog.js?failure-test');
	failing.createActiveProfileDialog();
	failing.openActiveProfile();
	find('hide-subscribed-active-profile-text').value = report;
	await find('hide-subscribed-active-profile-import').click();
	assert.deepEqual([...state.activeWorkshopIds], ['2009463077']);
	assert.equal(stored.get('activeProfile').packageIds.length, 2);
	assert.match(
		find('hide-subscribed-active-profile-status').textContent,
		/list was imported, but package-ID lookup failed/,
	);
});
test('imports a manager report, resolves packages on demand, and reports both kinds of matches', async () => {
	find('hide-subscribed-active-profile-text').value = report;
	await find('hide-subscribed-active-profile-import').click();
	assert.equal(requests, 1);
	assert.deepEqual(stored.get('activeProfile').packageIds, ['brrainz.harmony', 'author.local']);
	assert.deepEqual(stored.get('activeProfile').workshopIds, ['2009463077']);
	assert.deepEqual([...state.activeWorkshopIds], ['2009463077']);
	assert.deepEqual([...state.activePackageMatches].sort(), ['1234567890', '2009463077']);
	assert.match(
		find('hide-subscribed-active-profile-status').textContent,
		/2 package IDs; 1 explicit Workshop references/,
	);
	assert.match(find('hide-subscribed-active-profile-status').textContent, /2 unique package-ID matches/);
	assert.equal(matchesInLastPass, 2, 'the page shows the matches');
});

test('later pages show the package matches without loading the database', async () => {
	find('hide-subscribed-active-profile-text').value = '<li>author.local</li>';
	await find('hide-subscribed-active-profile-import').click();
	requests = 0;
	const nextPage = await import('../src/active-profile.js?next-page');
	assert.deepEqual([...nextPage.activePackageMatches], ['1234567890']);
	assert.equal(requests, 0);
});

test('empty input leaves a previously imported list and storage untouched', async () => {
	state.setActiveProfile({ at: 1, packageIds: ['author.local'], workshopIds: ['1234567890'] });
	const before = structuredClone(stored.get('activeProfile'));
	await find('hide-subscribed-active-profile-import').click();
	assert.equal(requests, 0);
	assert.deepEqual(stored.get('activeProfile'), before);
	assert.match(find('hide-subscribed-active-profile-status').textContent, /previous list was kept/);
});

test('a local file supplies the same import path without reading any remote profile', async () => {
	find('hide-subscribed-active-profile-file').files = [{ text: async () => report }];
	await find('hide-subscribed-active-profile-file').change();
	assert.equal(find('hide-subscribed-active-profile-text').value, report);
	await find('hide-subscribed-active-profile-import').click();
	assert.ok(requests <= 1); // a previous test may have cached the database
	assert.equal(state.activeProfile.packageIds.length, 2);
});

test('clear removes the stored profile, both match sets, and local input', async () => {
	find('hide-subscribed-active-profile-text').value = report;
	await find('hide-subscribed-active-profile-import').click();
	find('hide-subscribed-active-profile-text').value = 'replacement input';
	find('hide-subscribed-active-profile-clear').click();
	assert.equal(state.activeProfile, null);
	assert.equal(stored.get('activeProfile'), null);
	assert.equal(state.activeWorkshopIds.size, 0);
	assert.equal(state.activePackageMatches.size, 0);
	assert.equal(find('hide-subscribed-active-profile-text').value, '');
	assert.match(find('hide-subscribed-active-profile-status').textContent, /No active mod list imported/);
});
