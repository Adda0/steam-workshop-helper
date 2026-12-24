import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { collectPages, hasMorePages, loadMySubscriptions } from '../src/subscription-loader.js';

const originalFetch = globalThis.fetch;

afterEach(() => {
	globalThis.fetch = originalFetch;
});

const pages =
	(...list) =>
	async (page) =>
		list[page - 1] ?? { items: [], more: null };
const items = (...ids) => ids.map((id) => ({ id }));

test('hasMorePages reads the paging text in any language', () => {
	assert.equal(hasMorePages('Showing 31-60 of 1139 entries'), true);
	assert.equal(hasMorePages('Showing 1,111-1,139 of 1,139 entries'), false);
	assert.equal(hasMorePages('Zobrazuje se 31–60 z 1 139 položek'), true);
	assert.equal(hasMorePages('1139件中 31-60 を表示'), true);
	assert.equal(hasMorePages('3件中 1-3 を表示'), false);
	assert.equal(hasMorePages('Showing 1-1 of 1 entries'), false);
	assert.equal(hasMorePages(''), null);
});

test('collectPages stops after the last page and drops items that moved to the next one', async () => {
	const read = [];
	const readPage = pages({ items: items('1', '2'), more: true }, { items: items('2', '3'), more: false });
	const result = await collectPages((page) => {
		read.push(page);
		return readPage(page);
	});
	assert.deepEqual(result, items('1', '2', '3'));
	assert.deepEqual(read, [1, 2]);
});

test('collectPages reads until an empty page when Steam does not tell the total', async () => {
	const result = await collectPages(pages({ items: items('1'), more: null }, { items: items('2'), more: null }));
	assert.deepEqual(result, items('1', '2'));
});

test('collectPages rejects empty and incomplete lists', async () => {
	await assert.rejects(collectPages(pages()), /no subscribed items/);
	await assert.rejects(collectPages(pages({ items: items('1'), more: true })), /no items on page 2/);
});

test('loadMySubscriptions asks for a login when Steam redirects to it', async () => {
	globalThis.fetch = async () => ({ ok: true, url: 'https://steamcommunity.com/login/home/' });
	await assert.rejects(
		loadMySubscriptions(() => {}),
		/Log into Steam/,
	);
});
