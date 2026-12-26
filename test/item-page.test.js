import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import './userscript-stub.js';
import { parseItemPage, parseScreenshots } from '../src/item-page.js';

const originalDOMParser = globalThis.DOMParser;

afterEach(() => {
	if (originalDOMParser === undefined) delete globalThis.DOMParser;
	else globalThis.DOMParser = originalDOMParser;
});

test('parseScreenshots strips Steam sizing queries and deduplicates URLs', () => {
	const html = `
		var rgFullScreenshotURLs = [
			{'previewid':'1','url':'https://images.example/a.jpg?imw=5000&ima=fit'},
			{'previewid':'2','url':'https://images.example/a.jpg?imw=640'},
			{'previewid':'3','url':'https://images.example/b.jpg?imw=5000'}
		];
	`;
	assert.deepEqual(parseScreenshots(html), ['https://images.example/a.jpg', 'https://images.example/b.jpg']);
	assert.deepEqual(parseScreenshots('<html></html>'), []);
});

test('parseItemPage tells whether you are subscribed, or that the page does not say', () => {
	const subscribedOn = (button) => {
		globalThis.DOMParser = class {
			parseFromString() {
				return { querySelectorAll: () => [], querySelector: () => button };
			}
		};
		return parseItemPage('').subscribed;
	};
	assert.equal(subscribedOn({ classList: { contains: (name) => name === 'toggled' } }), true);
	assert.equal(subscribedOn({ classList: { contains: () => false } }), false);
	assert.equal(subscribedOn(null), null);
});

test('parseItemPage reads required item IDs, titles and subscription state', () => {
	const links = [
		{
			href: 'https://steamcommunity.com/workshop/filedetails/?id=123',
			textContent: '  Required\n   Mod ',
			subscribed: '1',
		},
		{
			href: 'https://steamcommunity.com/sharedfiles/filedetails/?id=456',
			textContent: 'Other Mod',
			subscribed: '0',
		},
		{ href: 'https://example.com/not-an-item', textContent: 'Ignored', subscribed: '0' },
		{ href: 'https://steamcommunity.com/workshop/filedetails/?id=789', textContent: ' ', subscribed: '0' },
	];
	globalThis.DOMParser = class {
		parseFromString() {
			return {
				querySelector: () => null,
				querySelectorAll: () =>
					links.map((link) => ({
						textContent: link.textContent,
						dataset: { subscribed: link.subscribed },
						getAttribute: () => link.href,
					})),
			};
		}
	};

	const html = "var rgFullScreenshotURLs = [ {'url':'https://images.example/shot.jpg?imw=5000'} ];";
	assert.deepEqual(parseItemPage(html), {
		subscribed: null,
		required: [
			{ id: '123', title: 'Required Mod', subscribed: true },
			{ id: '456', title: 'Other Mod', subscribed: false },
		],
		shots: ['https://images.example/shot.jpg'],
	});
});
