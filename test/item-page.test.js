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

test('parseItemPage tells whether you are subscribed', () => {
	const subscribedOn = (button) => {
		globalThis.DOMParser = class {
			parseFromString() {
				return {
					querySelectorAll: () => [],
					querySelector: (selector) => (selector === '#SubscribeItemBtn' ? button : null),
				};
			}
		};
		return parseItemPage('').subscribed;
	};
	assert.equal(subscribedOn({ classList: { contains: (name) => name === 'toggled' } }), true);
	assert.equal(subscribedOn({ classList: { contains: () => false } }), false);
	assert.equal(subscribedOn(null), false);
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
				querySelectorAll: (selector) =>
					selector.startsWith('#RequiredItems')
						? links.map((link) => ({
								textContent: link.textContent,
								dataset: { subscribed: link.subscribed },
								getAttribute: () => link.href,
							}))
						: [],
			};
		}
	};

	const html = "var rgFullScreenshotURLs = [ {'url':'https://images.example/shot.jpg?imw=5000'} ];";
	assert.deepEqual(parseItemPage(html), {
		subscribed: false,
		required: [
			{ id: '123', title: 'Required Mod', subscribed: true },
			{ id: '456', title: 'Other Mod', subscribed: false },
		],
		shots: ['https://images.example/shot.jpg'],
		facts: { authors: [], stars: 0, ratings: '', comments: '', changes: '' },
	});
});

test('parseItemPage reads authors, rating and counts without their labels', () => {
	const elements = {
		'.fileRatingDetails img': { getAttribute: () => 'https://cdn.example/sharedfiles/4-star_large.png?v=2' },
		'.numRatings': { textContent: '28,946 ratings' },
		'.sectionTab.comments .tabCount': { textContent: '838' },
		'.detailsStatNumChangeNotes': { textContent: '\n\t1,033 Change Notes\t( view )' },
	};
	globalThis.DOMParser = class {
		parseFromString() {
			return {
				querySelector: (selector) => elements[selector] ?? null,
				// The name is followed by the author's online state.
				querySelectorAll: (selector) =>
					selector.startsWith('.creatorsBlock')
						? [{ firstChild: { textContent: '\n\tBrrainz' }, textContent: 'Brrainz Offline' }]
						: [],
			};
		}
	};
	assert.deepEqual(parseItemPage('').facts, {
		authors: ['Brrainz'],
		stars: 4,
		ratings: '28,946 ratings',
		comments: '838',
		changes: '1,033',
	});
});
