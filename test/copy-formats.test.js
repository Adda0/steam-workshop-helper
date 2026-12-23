import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { COPY_FORMATS } from '../src/copy-formats.js';
import { itemDetails } from '../src/details.js';

const items = [
	{ id: '1', appid: '440', title: 'One' },
	{ id: '2', title: '' },
];

afterEach(() => itemDetails.clear());

test('titles are added after a tab, only when asked for and known', () => {
	assert.equal(COPY_FORMATS.ids.text(items, false), '1\n2\n');
	assert.equal(COPY_FORMATS.ids.text(items, true), '1\tOne\n2\n');
});

test('steamcmd leaves out the items it reports as skipped', () => {
	const { skips, text } = COPY_FORMATS.steamcmd;
	assert.deepEqual(items.filter(skips), [items[1]]);
	assert.equal(text(items), 'workshop_download_item 440 1\n');
});

test('CSV quotes every field and doubles quotes inside titles', () => {
	const [header, row] = COPY_FORMATS.csv.text([{ id: '1', title: 'A "B", C' }]).split('\n');
	assert.equal(header.split(',')[0], 'id');
	assert.match(row, /^"1","","A ""B"", C",/);
});
