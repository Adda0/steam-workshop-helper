import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { setImmediate as waitImmediate } from 'node:timers/promises';
import './userscript-stub.js';
import { compareSelection } from '../src/compare.js';
import { createCompareDialog } from '../src/compare-dialog.js';
import { itemSummaries } from '../src/details.js';
import { createManagerExportDialog, managerExportText, openManagerExport } from '../src/manager-export.js';
import { setListedItems } from '../src/listing.js';
import { notInterested, setNotInterested } from '../src/not-interested.js';
import { createReviewSummary, leaveItem } from '../src/review.js';
import { saveReview } from '../src/review-queue.js';

const URL_PREFIX = 'https://steamcommunity.com/sharedfiles/filedetails/?id=';

class Element {
	constructor(tagName) {
		this.tagName = tagName.toUpperCase();
		this.children = [];
		this.ownText = '';
		this.attributes = new Map();
		this.listeners = new Map();
		this.dataset = {};
		this.disabled = false;
		this.open = false;
		this.value = tagName === 'select' ? 'rimstack' : '';
		this.title = '';
		this.classList = { add() {} };
	}

	append(...nodes) {
		this.children.push(...nodes);
	}

	replaceChildren(...nodes) {
		this.children = [...nodes];
		this.ownText = '';
	}

	setAttribute(name, value) {
		this.attributes.set(name, String(value));
	}

	getAttribute(name) {
		return this.attributes.get(name) ?? null;
	}

	addEventListener(type, listener) {
		if (!this.listeners.has(type)) this.listeners.set(type, []);
		this.listeners.get(type).push(listener);
	}

	dispatch(type) {
		for (const listener of this.listeners.get(type) ?? []) listener({ target: this });
	}

	click() {
		this.dispatch('click');
	}

	showModal() {
		this.open = true;
	}

	close() {
		this.open = false;
		this.dispatch('close');
	}

	getBoundingClientRect() {
		return { left: 0, right: 100, top: 0, bottom: 100 };
	}

	querySelector(selector) {
		return findAll(this, selector)[0] ?? null;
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
}

function findAll(root, selector) {
	const found = [];
	function visit(node) {
		if (typeof node === 'string') return;
		if (selector.startsWith('#') ? node.id === selector.slice(1) : node.tagName === selector.toUpperCase()) {
			found.push(node);
		}
		for (const child of node.children) visit(child);
	}
	visit(root);
	return found;
}

let managerDialog;
let copies;
let clipboardError;
let requests;

function summaryResponse(items) {
	return {
		ok: true,
		json: async () => ({
			response: {
				publishedfiledetails: items.map(({ id, appid }) => ({
					result: 1,
					publishedfileid: id,
					title: `Summary ${id}`,
					consumer_app_id: appid,
					time_updated: 1,
				})),
			},
		}),
	};
}

async function clickAsync(element) {
	await Promise.all(element.listeners.get('click').map((listener) => listener({ target: element })));
}

beforeEach(() => {
	globalThis.document = {
		createElement: (tag) => new Element(tag),
		createElementNS: (_namespace, tag) => new Element(tag),
	};
	globalThis.Option = class extends Element {
		constructor(text, value) {
			super('option');
			this.textContent = text;
			this.value = value;
		}
	};
	globalThis.requestAnimationFrame = () => {};
	copies = [];
	clipboardError = null;
	Object.defineProperty(globalThis, 'navigator', {
		configurable: true,
		value: {
			clipboard: {
				writeText: async (text) => {
					if (clipboardError) throw clipboardError;
					copies.push(text);
				},
			},
		},
	});
	requests = [];
	globalThis.fetch = async (_url, { body }) => {
		const ids = [];
		body.forEach((id, key) => {
			if (key.startsWith('publishedfileids')) ids.push(id);
		});
		requests.push(ids);
		return summaryResponse(ids.map((id) => ({ id, appid: id === '20' ? '413150' : '294100' })));
	};
	itemSummaries.clear();
	compareSelection.clear();
	notInterested.clear();
	saveReview(null);
	managerDialog = createManagerExportDialog();
});

afterEach(() => {
	itemSummaries.clear();
	compareSelection.clear();
	notInterested.clear();
	saveReview(null);
	setListedItems([]);
	managerDialog.close();
});

test('manager formats preserve arbitrary-precision decimal IDs and have no trailing newline', () => {
	const items = [{ id: '9007199254740993' }, { id: '18446744073709551615' }];
	assert.equal(managerExportText(items), `${URL_PREFIX}9007199254740993\n${URL_PREFIX}18446744073709551615`);
	assert.equal(managerExportText(items, 'rimsort'), '9007199254740993\n18446744073709551615');
});

test('dialog uses native title and backdrop conventions and stacks over compare', () => {
	assert.equal(managerDialog.getAttribute('aria-labelledby'), 'hide-subscribed-manager-export-title');
	assert.equal(managerDialog.title, '');
	assert.equal(managerDialog.listeners.has('click'), true);
	const compare = createCompareDialog();
	compare.showModal();
	managerDialog.showModal();
	assert.equal(compare.open, true);
	assert.equal(managerDialog.open, true);
	managerDialog.close();
	assert.equal(compare.open, true);
	assert.equal(managerDialog.open, false);
});

test('copy dedupes in order, skips invalid/other games, and resolves review IDs without mutating inputs', async () => {
	const items = [
		{ id: '9007199254740993', title: 'Large ID' },
		{ id: '20', title: 'Other game' },
		{ id: '9007199254740993', title: 'Duplicate' },
		{ id: '', title: 'Missing' },
	];
	const original = structuredClone(items);
	await openManagerExport(items);
	assert.deepEqual(requests, [['9007199254740993', '20']]);
	assert.deepEqual(items, original);
	assert.equal(
		managerDialog.querySelector('#hide-subscribed-manager-export-count').textContent,
		'1 unique RimWorld Workshop item selected.',
	);
	const skips = managerDialog.querySelector('#hide-subscribed-manager-export-skips').textContent;
	assert.match(skips, /Other game \(20\) — app 413150, not RimWorld/);
	assert.match(skips, /\(missing ID\) — invalid Workshop ID/);
	await clickAsync(managerDialog.querySelector('#hide-subscribed-manager-export-copy'));
	assert.deepEqual(copies, [`${URL_PREFIX}9007199254740993`]);
	assert.match(
		managerDialog.querySelector('#hide-subscribed-manager-export-directions').textContent,
		/Downloads → Add mods/,
	);
});

test('requirements are unchecked, optional direct additions, and never replace duplicates', async () => {
	const items = [{ id: '1', title: 'Base', appid: '294100' }];
	const requirements = [
		{ id: '1', title: 'Already selected', appid: '294100' },
		{ id: '9007199254740993', title: 'Requirement', appid: 294100 },
		{ id: '20', title: 'Wrong game', appid: '413150' },
	];
	await openManagerExport(items, { requirements, dlcCount: 2, conflictCount: 3 });
	const checkbox = managerDialog.querySelector('#hide-subscribed-manager-export-requirements');
	assert.equal(checkbox.checked, false);
	assert.match(
		managerDialog.querySelector('#hide-subscribed-manager-export-notes').textContent,
		/2 DLC requirement\(s\)/,
	);
	assert.match(
		managerDialog.querySelector('#hide-subscribed-manager-export-notes').textContent,
		/3 known conflict\(s\)/,
	);
	await clickAsync(managerDialog.querySelector('#hide-subscribed-manager-export-copy'));
	assert.deepEqual(copies, [`${URL_PREFIX}1`]);
	checkbox.checked = true;
	checkbox.dispatch('change');
	assert.equal(
		managerDialog.querySelector('#hide-subscribed-manager-export-count').textContent,
		'2 unique RimWorld Workshop items selected.',
	);
	assert.match(managerDialog.querySelector('#hide-subscribed-manager-export-skips').textContent, /Wrong game \(20\)/);
	const manager = managerDialog.querySelector('#hide-subscribed-manager-export-manager');
	manager.value = 'rimsort';
	manager.dispatch('change');
	await clickAsync(managerDialog.querySelector('#hide-subscribed-manager-export-copy'));
	assert.equal(copies[1], '1\n9007199254740993');
	assert.match(
		managerDialog.querySelector('#hide-subscribed-manager-export-directions').textContent,
		/Mod Downloader → Add Mods by Workshop ID/,
	);
});

test('unavailable summaries are visible skips instead of assumed RimWorld items', async () => {
	globalThis.fetch = async () => ({
		ok: true,
		json: async () => ({ response: { publishedfiledetails: [{ result: 9, publishedfileid: '77' }] } }),
	});
	await openManagerExport([{ id: '77', title: 'Vanished review item' }]);
	assert.match(
		managerDialog.querySelector('#hide-subscribed-manager-export-skips').textContent,
		/game could not be confirmed/,
	);
	assert.equal(managerDialog.querySelector('#hide-subscribed-manager-export-copy').disabled, true);
});

test('summary request failure offers retry and does not copy an assumed selection', async () => {
	globalThis.fetch = async () => ({ ok: false, status: 503 });
	await openManagerExport([{ id: '77', title: 'Unknown' }]);
	assert.match(
		managerDialog.querySelector('#hide-subscribed-manager-export-status').textContent,
		/could not confirm/,
	);
	assert.equal(managerDialog.querySelector('#hide-subscribed-manager-export-copy'), null);
	assert.equal(managerDialog.querySelector('#hide-subscribed-manager-export-retry').textContent, 'Retry');
	assert.deepEqual(copies, []);
});

test('clipboard failure remains visible with exact directions and keeps the selection', async () => {
	clipboardError = new Error('denied');
	await openManagerExport([{ id: '1', appid: '294100' }]);
	await clickAsync(managerDialog.querySelector('#hide-subscribed-manager-export-copy'));
	const status = managerDialog.querySelector('#hide-subscribed-manager-export-status').textContent;
	assert.match(status, /Copy failed\. Allow clipboard access and try again\./);
	assert.match(status, /RimStack: Downloads → Add mods/);
	assert.equal(
		managerDialog.querySelector('#hide-subscribed-manager-export-count').textContent,
		'1 unique RimWorld Workshop item selected.',
	);
	assert.deepEqual(copies, []);
});

test('no-argument panel export uses listed items', async () => {
	setListedItems([
		{ id: '1', title: 'Listed', appid: '294100' },
		{ id: '20', title: 'Other', appid: '413150' },
	]);
	await openManagerExport();
	await clickAsync(managerDialog.querySelector('#hide-subscribed-manager-export-copy'));
	assert.deepEqual(copies, [`${URL_PREFIX}1`]);
	assert.match(managerDialog.querySelector('#hide-subscribed-manager-export-skips').textContent, /Other \(20\)/);
});

test('compare action exports its displayed item source', async () => {
	const compare = createCompareDialog();
	compareSelection.set('1', { id: '1', title: 'First', appid: '294100' });
	compareSelection.set('9007199254740993', { id: '9007199254740993', title: 'Second', appid: '294100' });
	const button = compare.querySelector('#hide-subscribed-compare-manager-export');
	assert.equal(button.textContent, 'Export to Mod Manager');
	button.click();
	await waitImmediate();
	assert.equal(managerDialog.open, true);
	assert.equal(compare.open, false);
	await clickAsync(managerDialog.querySelector('#hide-subscribed-manager-export-copy'));
	assert.deepEqual(copies, [`${URL_PREFIX}1\n${URL_PREFIX}9007199254740993`]);
});

test('review summary action exports kept items and leaves the summary underneath', async () => {
	const summary = createReviewSummary();
	saveReview({
		items: [
			{ id: '1', title: 'Keep' },
			{ id: '2', title: 'Reject' },
		],
		position: 1,
	});
	setNotInterested({ id: '2', title: 'Reject' }, true);
	leaveItem(1);
	const button = summary.querySelector('#hide-subscribed-review-summary-manager-export');
	assert.equal(button.textContent, 'Export Kept to Mod Manager');
	button.click();
	await waitImmediate();
	assert.equal(summary.open, true);
	assert.equal(managerDialog.open, true);
	await clickAsync(managerDialog.querySelector('#hide-subscribed-manager-export-copy'));
	assert.deepEqual(copies, [`${URL_PREFIX}1`]);
});
