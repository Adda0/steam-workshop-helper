import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { openPage, runScenario, startBrowser } from './browser.mjs';
import { BROWSE, card, click, key, scenarios, set, text } from './scenarios.mjs';
import { itemUrl, json, NOW, pagedBrowse } from './steam-fixture.mjs';

let browser;
before(async () => (browser = await startBrowser()));
after(() => browser.close());

async function open(t, url, options) {
	const page = await openPage(browser, url, options);
	t.after(page.close);
	return page;
}
const textOf = (page, id) => page.evaluate(`document.getElementById('hide-subscribed-${id}').textContent`);
const visibleCards = (page) =>
	page.evaluate(
		`[...document.querySelectorAll('#grid > *')].filter((c) => c.style.display !== 'none').map((c) => /id=(\\d+)/.exec(c.innerHTML)[1])`,
	);
const rowTexts = (page, box) =>
	page.evaluate(`[...document.querySelectorAll('${box} .swh-list-row')].map((row) => row.textContent)`);
const inlineCards = (page) =>
	page.evaluate(
		`[...document.querySelectorAll('.swh-collected-card')].filter((card) => card.style.display !== 'none').map((card) => card.dataset.itemId)`,
	);
const pagingButton = (text) =>
	`document.getElementById('hide-subscribed-page-more').textContent === ${JSON.stringify(text)}`;
const scrollToPaging = (page) =>
	page.step(['scroll to the list end', `document.querySelector('.swh-page-footer').scrollIntoView()`]);

async function waitFor(page, condition) {
	assert.equal(
		await page.evaluate(`(async () => {
			for (let n = 0; n < 80; n++) {
				if (${condition}) return true;
				await new Promise((resolve) => setTimeout(resolve, 25));
			}
			return false;
		})()`),
		true,
		condition,
	);
}

describe('every step of a scenario runs without unhandled errors', { concurrency: true }, () => {
	for (const scenario of scenarios) {
		test(scenario[0], async () => {
			const { problems } = await runScenario(browser, scenario);
			assert.deepEqual(problems, []);
		});
	}
});

describe('inline pagination', () => {
	test('manual pagination appends unique cards, keeps filters live, and can clear additions', async (t) => {
		const requests = [];
		const page = await open(t, BROWSE, {
			seed: { hideSubscribedItems: true, collectPageCount: 2 },
			answer: (_, url) => {
				if (url.pathname !== '/workshop/browse/') return null;
				const n = Number(url.searchParams.get('p'));
				requests.push(n);
				if (n === 1) return pagedBrowse([[1000002, true], [1000001]], { tall: true, sidebar: true });
				if (n === 2) return pagedBrowse([[1000001], [1000011], [1000012, true]]);
				return pagedBrowse([[1000013]]);
			},
		});
		await scrollToPaging(page);
		assert.equal(await page.evaluate(`document.getElementById('hide-subscribed-load-on-scroll').checked`), false);
		assert.deepEqual(requests, [1]);
		const y = await page.evaluate('window.scrollY');
		await page.step(click('collect'));
		await waitFor(page, pagingButton('Add Next 2 Pages'));
		assert.deepEqual(requests, [1, 2, 3]);
		assert.deepEqual(await inlineCards(page), ['1000011', '1000013']);
		assert.equal(await page.evaluate('window.scrollY'), y);
		assert.equal(await textOf(page, 'page-status'), 'Pages 1–3 loaded · 3 matching items');
		assert.equal(await textOf(page, 'open-all'), 'Open Listed Items (3)');
		const assertStacked = async () => {
			const layout = await page.evaluate(`(() => {
				const grid = document.getElementById('grid');
				const native = [...grid.querySelectorAll('.c1')].map(card => card.getBoundingClientRect());
				const more = document.querySelector('.swh-collected-pages').getBoundingClientRect();
				const pager = document.getElementById('fixture-pager').getBoundingClientRect();
				const bounds = grid.getBoundingClientRect();
				return {
					belowCards: more.height > 0 && more.top >= Math.max(...native.map(card => card.bottom)),
					sameWidth: more.width > 0 && more.left === bounds.left && more.right === bounds.right,
					beforePager: more.bottom <= pager.top,
				};
			})()`);
			assert.deepEqual(layout, { belowCards: true, sameWidth: true, beforePager: true });
		};
		await assertStacked();
		assert.equal(
			await page.evaluate(`document.querySelector('[data-item-id="1000013"] img').getAttribute('src')`),
			'https://steamcommunity.com/fixture-thumbnail.svg',
		);
		await page.step(click('toggle'));
		assert.deepEqual(await inlineCards(page), ['1000011', '1000012', '1000013']);
		await page.step(set('sort', 'title'));
		assert.equal(await page.evaluate(`document.querySelector('#grid .c1 a').href`), itemUrl(1000001));
		await assertStacked();
		assert.deepEqual(requests, [1, 2, 3]);
		await page.step([
			'preview an appended Workshop item',
			`document.querySelector('[data-item-id="1000013"] [data-action="preview"]').click()`,
		]);
		assert.equal(await page.evaluate(`document.getElementById('hide-subscribed-preview').open`), true);
		await page.step(key('Escape'));
		await page.step(click('collect-forget'));
		assert.deepEqual(await inlineCards(page), []);
		assert.equal(await textOf(page, 'open-all'), 'Open Listed Items (2)');
	});

	test('scroll pagination keeps higher-ranked items below earlier pages after details arrive', async (t) => {
		const page = await open(t, BROWSE, {
			seed: { sortOrder: 'size', collectPageCount: 1 },
			answer: (_, url) => {
				if (url.pathname !== '/workshop/browse/') return null;
				const n = Number(url.searchParams.get('p'));
				if (n === 1) return pagedBrowse([[1000001], [1000002]], { tall: true, sidebar: true });
				return pagedBrowse(n === 2 ? [[1000009], [1000010]] : [[1000020], [1000021]]);
			},
		});
		const earlierBottom = `(document.querySelector('[data-item-id="1000009"]').getBoundingClientRect().bottom + scrollY)`;
		await page.step(click('collect'));
		await waitFor(page, `document.querySelector('.swh-collected-card')?.dataset.itemId === '1000010'`);
		assert.deepEqual(await inlineCards(page), ['1000010', '1000009']);
		const endOfEarlierPage = await page.evaluate(earlierBottom);

		await page.step(set('load-on-scroll', true));
		await scrollToPaging(page);
		await waitFor(
			page,
			`document.querySelectorAll('.swh-collected-card').length === 4 &&
				!document.getElementById('hide-subscribed-page-more').textContent.startsWith('Stop')`,
		);
		assert.deepEqual(await inlineCards(page), ['1000010', '1000009', '1000021', '1000020']);
		assert.equal(await page.evaluate(earlierBottom), endOfEarlierPage);
		assert.ok(
			(await page.evaluate(
				`document.querySelector('[data-item-id="1000021"]').getBoundingClientRect().top + scrollY`,
			)) >= endOfEarlierPage,
		);

		await page.step(set('sort', 'page'));
		assert.deepEqual(await inlineCards(page), ['1000009', '1000010', '1000020', '1000021']);
	});

	test('scroll pagination waits for the footer, pauses on no matches and retries the failed page', async (t) => {
		const requests = [];
		const page = await open(t, BROWSE, {
			seed: { hideSubscribedItems: true, loadOnScroll: true },
			answer: (_, url) => {
				if (url.pathname !== '/workshop/browse/') return null;
				const n = Number(url.searchParams.get('p'));
				requests.push(n);
				if (n === 1) return pagedBrowse([[1000001], [1000002]], { tall: true });
				if (n <= 4) return pagedBrowse([[1000010 + n, true]]);
				if (n === 5 && requests.indexOf(5) === requests.length - 1)
					return { status: 503, type: 'text/html', body: 'Service unavailable' };
				return pagedBrowse([[1000015]]);
			},
		});
		assert.deepEqual(requests, [1]);
		await scrollToPaging(page);
		await waitFor(page, pagingButton('Keep Looking'));
		assert.deepEqual(requests, [1, 2, 3, 4]);
		assert.deepEqual(await inlineCards(page), []);
		assert.match(await textOf(page, 'page-status'), /no matches on the last 3 pages/);
		await page.step(click('page-more'));
		await waitFor(page, pagingButton('Retry Page 5'));
		assert.match(await textOf(page, 'page-status'), /Pages 1–4 loaded.*Page 5 failed to load/);
		assert.deepEqual(requests, [1, 2, 3, 4, 5]);
		await page.step(click('page-more'));
		await waitFor(page, `document.querySelector('[data-item-id="1000015"]') !== null`);
		await scrollToPaging(page);
		await waitFor(page, pagingButton('No More Pages'));
		assert.deepEqual(await inlineCards(page), ['1000015']);
		assert.deepEqual(requests, [1, 2, 3, 4, 5, 5, 6]);
		await page.step(click('collect-forget'));
		assert.deepEqual(await inlineCards(page), []);
		assert.deepEqual(requests, [1, 2, 3, 4, 5, 5, 6]);
	});

	test('scroll pagination waits for the update-date filter before deciding that a page has no matches', async (t) => {
		const page = await open(t, BROWSE, {
			seed: { ageFilter: 'days30', loadOnScroll: true },
			answer: (_, url) => {
				if (url.pathname !== '/workshop/browse/') return null;
				const n = Number(url.searchParams.get('p'));
				if (n === 1) return pagedBrowse([[1000001], [1000002]], { tall: true });
				return pagedBrowse([[n < 4 ? 1000010 + n : 1000101]]);
			},
		});
		await scrollToPaging(page);
		await waitFor(page, `document.querySelector('[data-item-id="1000101"]')?.style.display === ''`);
		await scrollToPaging(page);
		await waitFor(page, pagingButton('No More Pages'));
		assert.deepEqual(await inlineCards(page), ['1000101']);
		assert.equal(await textOf(page, 'page-status'), 'Pages 1–4 loaded · 2 matching items');
	});

	test('pagination on a user’s Workshop list filters a single appended item by saved subscriptions', async (t) => {
		const page = await open(t, 'https://steamcommunity.com/id/fixture/myworkshopfiles/?p=1', {
			seed: {
				hideSubscribedItems: true,
				collectPageCount: 1,
				mySubscriptions: { fetchedAt: NOW, items: [{ id: '1000011', appid: '440', title: 'Saved mod' }] },
			},
			answer: (_, url) => {
				if (!url.pathname.includes('myworkshopfiles') || url.searchParams.get('p') !== '2') return null;
				return {
					type: 'text/html',
					body: `<div id="grid"><div class="workshopItem" data-appid="440"><a href="${itemUrl(1000011)}">Saved mod</a></div></div>`,
				};
			},
		});
		await page.step(click('collect'));
		await waitFor(page, pagingButton('Add Next 1 Page'));
		assert.deepEqual(await inlineCards(page), []);
		await page.step(click('toggle'));
		assert.deepEqual(await inlineCards(page), ['1000011']);
	});

	test('Steam navigation cancels pending pagination and starts a fresh list', async (t) => {
		const page = await open(t, BROWSE, { seed: { collectPageCount: 1 } });
		await page.step(click('collect'));
		await waitFor(page, pagingButton('Add Next 1 Page'));
		assert.equal((await inlineCards(page)).length, 6);
		await page.step([
			'navigate through Steam while loading a page',
			`document.getElementById('hide-subscribed-collect').click();
			history.pushState(null, '', '?appid=294100&p=2');
			document.getElementById('grid').append(document.createElement('span'));`,
		]);
		await waitFor(page, `document.querySelector('iframe[aria-hidden="true"]') === null`);
		assert.deepEqual(await inlineCards(page), []);
		assert.equal(await textOf(page, 'page-status'), 'Page 2 loaded · 6 matching items');
	});
});

describe('what the page shows', { concurrency: true }, () => {
	test('the filter hides subscribed items, not accepted ones, and shows them again', async (t) => {
		const page = await open(t, BROWSE);
		const all = ['1000001', '1000002', '1000003', '1000004', '1000005', '1000006'];
		assert.deepEqual(await visibleCards(page), all);
		assert.match(await textOf(page, 'status'), /1\/6 subscribed/);
		await page.step(click('toggle'));
		assert.deepEqual(
			await visibleCards(page),
			all.filter((id) => id !== '1000002'),
		);
		await page.step(click('toggle'));
		assert.deepEqual(await visibleCards(page), all);
	});

	test('a pasted list asks before it replaces an unfinished review', async (t) => {
		const unfinished = {
			items: [
				{ id: '1000001', title: 'A' },
				{ id: '1000002', title: 'B' },
			],
			position: 1,
		};
		const page = await open(t, BROWSE, { seed: { reviewQueue: unfinished } });
		const queued = () => page.evaluate('window.__gm.reviewQueue.items.map(({ id }) => id)');
		await page.step(click('paste'));
		await page.evaluate(`document.querySelector('dialog[open] textarea').value = '1000002 1000004'`);
		await page.step(click('paste-start'));
		assert.deepEqual(await queued(), ['1000001', '1000002'], 'nothing replaced yet');
		assert.match(await textOf(page, 'review-choice'), /1 of 2 items are left.*Add 1 New/);
		await page.step(click('review-choice-add'));
		assert.deepEqual(await queued(), ['1000001', '1000002', '1000004']);
	});

	test('a pasted review skips subscribed items unless told not to', async (t) => {
		const items = [{ id: '1000004', title: 'Four', appid: '294100' }];
		const page = await open(t, BROWSE, { seed: { mySubscriptions: { fetchedAt: NOW, items } } });
		const paste = async (list) => {
			await page.step(click('paste'));
			await page.evaluate(`document.querySelector('dialog[open] textarea').value = '${list}'`);
			await page.step(click('paste-start'));
		};
		const queued = () => page.evaluate('window.__gm.reviewQueue?.items.map(({ id }) => id)');
		await paste('1000004');
		assert.match(await textOf(page, 'paste-list'), /You are already subscribed to it\./);
		assert.equal(await queued(), undefined);
		await paste('1000001 1000002 1000004 1000005');
		assert.deepEqual(await queued(), ['1000001', '1000005'], 'without the saved and the marked one');

		await page.step(click('preview-close'));
		await page.step([
			'keep subscribed',
			`document.querySelectorAll('#hide-subscribed-paste-list input[type=checkbox]')[1].click()`,
		]);
		await paste('1000001 1000004');
		await page.step(click('review-choice-replace'));
		assert.deepEqual(await queued(), ['1000001', '1000004']);
	});

	test('replacing a mod keeps the old one until Steam confirms the new one', async (t) => {
		const items = [{ id: '1000001', title: 'Old Mod', appid: '' }];
		const requests = [];
		let refused = 'subscribe';
		const page = await open(t, BROWSE, {
			seed: { mySubscriptions: { fetchedAt: NOW, items } },
			answer: (request, url) => {
				const action = /^\/sharedfiles\/(subscribe|unsubscribe)$/.exec(url.pathname)?.[1];
				if (!action) return null;
				requests.push(`${action} ${new URLSearchParams(request.postData).get('id')}`);
				return json({ success: action === refused ? 2 : 1 });
			},
		});
		const saved = () => page.evaluate('window.__gm.mySubscriptions.items.map(({ id }) => id)');
		const dialog = () => textOf(page, 'subscriptions-list');
		await page.step(click('subscriptions'));
		await page.step(click('subs-find-replacements'));
		await page.step(text('subscriptions-list', 'Replace'));
		assert.deepEqual(requests, ['subscribe 1000005'], 'the old one is not touched');
		assert.match(await dialog(), /Subscribing to “Newer Mod” failed, so “Old Mod” stays/);

		refused = 'unsubscribe';
		await page.step(text('subscriptions-list', 'Failed, Retry'));
		assert.match(await dialog(), /Subscribed to “Newer Mod”, but unsubscribing from “Old Mod” failed/);
		assert.deepEqual((await saved()).slice(0, 1), ['1000001']);

		refused = '';
		requests.length = 0;
		await page.step(text('subscriptions-list', 'Failed, Retry'));
		assert.deepEqual(requests, ['unsubscribe 1000001'], 'only what is left to do');
		assert.match(await dialog(), /Old Mod — replaced by Newer Mod ✓/);
		const after = await saved();
		assert.deepEqual([after.includes('1000001'), after.includes('1000005')], [false, true]);
	});

	test('a cleanup goes from the oldest on, and unsubscribing moves on', async (t) => {
		const items = ['1000001', '1000002', '1000003'].map((id) => ({ id, title: `Mod ${id}`, appid: '294100' }));
		const page = await open(t, BROWSE, {
			// Endless mode must not add the page's items to it.
			seed: { mySubscriptions: { fetchedAt: NOW, items }, reviewEndless: true },
		});
		const position = () => textOf(page, 'preview-position');
		const shown = (name) => page.evaluate(`!document.getElementById('hide-subscribed-preview-${name}').hidden`);
		const saved = () => page.evaluate('window.__gm.mySubscriptions.items.map(({ id }) => id)');
		await page.step(click('subscriptions'));
		await page.step(click('subs-cleanup'));
		assert.match(await textOf(page, 'preview'), /API Mod 1000003/);
		assert.deepEqual([await shown('keep'), await shown('reject')], [true, false]);
		await page.step(key('x'));
		assert.equal(await position(), '1/3', 'a hidden button has no key');

		await page.step(key('s'));
		assert.equal(await position(), '2/3');
		assert.deepEqual(await saved(), ['1000001', '1000002']);
		await page.step(key('ArrowLeft'));
		assert.deepEqual([await shown('keep'), await shown('reject')], [false, true]);
		await page.step(key('s'));
		assert.equal(await position(), '1/3', 'subscribing again stays');
		assert.deepEqual(await saved(), ['1000001', '1000002', '1000003']);

		await page.step(key('k'));
		await page.step(key('k'));
		await page.step(key('s'));
		assert.match(await textOf(page, 'review-summary'), /Reviewed 3 items: 2 kept, 1 unsubscribed\./);
		assert.doesNotMatch(await textOf(page, 'review-summary'), /Keep Going/);
		assert.deepEqual(await saved(), ['1000002', '1000003']);
	});

	test('a middle click opens an item, a right click does not', async (t) => {
		const page = await open(t, BROWSE);
		const auxclick = (id, button) =>
			page.step([
				`button ${button}`,
				`document.querySelector('#grid a[href$="${id}"]').dispatchEvent(new MouseEvent('auxclick', { button: ${button}, bubbles: true }))`,
			]);
		await auxclick('1000001', 2);
		await auxclick('1000004', 1);
		assert.deepEqual(await page.evaluate('window.__gm.seenItems'), ['1000004']);
	});

	test('leaving the page at once keeps the items seen on it', async (t) => {
		const page = await open(t, BROWSE, { seed: { seenMode: 'fade' } });
		const seen = () => page.evaluate('window.__gm.seenItems ?? []');
		await page.step(['open an item', `document.querySelector('#grid a[href$="1000004"]').click()`]);
		assert.equal(await page.evaluate('location.search'), '?id=1000004');
		assert.ok((await seen()).includes('1000004'), 'the opened item');

		await page.evaluate(`location.href = ${JSON.stringify(BROWSE)}`);
		await new Promise((resolve) => setTimeout(resolve, 1500));
		await page.step(['leave', `location.href = ${JSON.stringify(itemUrl(1000001))}`]);
		assert.ok((await seen()).includes('1000001'), 'an item that was on screen');
	});

	test('not interested in a preview hides the item from the list', async (t) => {
		const page = await open(t, BROWSE);
		await page.step(card(0, 'preview'));
		assert.match(await textOf(page, 'preview'), /API Mod 1000001/);
		assert.match(await textOf(page, 'preview'), /Needed Mod/, 'a required item that is not subscribed');
		await page.step(key('x'));
		await page.step(click('preview-close'));
		assert.equal((await visibleCards(page)).includes('1000001'), false);
	});

	test('vanished mods are listed only when Steam says they are gone', async (t) => {
		const items = ['1000001', '1000006'].map((id) => ({ id, title: `Saved ${id}`, appid: '294100' }));
		let broken = true;
		const page = await open(t, BROWSE, {
			seed: { mySubscriptions: { fetchedAt: NOW, items } },
			answer: (_request, url) =>
				broken && url.pathname.includes('GetPublishedFileDetails') ? json({ response: {} }) : null,
		});
		await page.step(click('subscriptions'));
		await page.step(click('subs-find-vanished'));
		assert.match(await textOf(page, 'subscriptions-list'), /Checking for vanished mods failed; try again\./);
		broken = false;
		await page.step(click('subs-find-vanished'));
		assert.match(await textOf(page, 'subscriptions-list'), /1 subscribed items are gone from the Workshop\./);
		const removed = (await rowTexts(page, '#hide-subscribed-subscriptions-list')).filter((row) =>
			row.includes('removed or hidden'),
		);
		assert.equal(removed.length, 1);
		assert.match(removed[0], /Saved 1000006/);
	});

	test('bulk subscribing stops at a rate limit, and goes on with the rest when run again', async (t) => {
		let limitedFrom = 2;
		const requested = [];
		const page = await open(t, BROWSE, {
			answer: (request, url) => {
				if (url.pathname !== '/sharedfiles/subscribe') return null;
				requested.push(new URLSearchParams(request.postData).get('id'));
				return requested.length > limitedFrom
					? { status: 429, type: 'text/html', body: '' }
					: json({ success: 1 });
			},
		});
		await page.step(click('subscribe-all'));
		assert.deepEqual(requested, ['1000001', '1000003', '1000004'], 'nothing after the refused one');
		assert.match(await textOf(page, 'subscribe-all'), /Subscribed 2, 1 Failed, Stopped with 2 Left: Steam limits/);
		assert.match(await textOf(page, 'status'), /3\/6 subscribed/);

		limitedFrom = Infinity;
		requested.length = 0;
		await page.step(click('subscribe-all'));
		assert.deepEqual(requested, ['1000004', '1000005', '1000006']);
		assert.match(await textOf(page, 'status'), /6\/6 subscribed/);
	});

	test('an undo stopped by a logout keeps the rest for another try', async (t) => {
		const items = ['1000001', '1000002', '1000003'].map((id) => ({ id, title: `Mod ${id}`, appid: '294100' }));
		let requests = 0;
		const page = await open(t, BROWSE, {
			seed: { mySubscriptions: { fetchedAt: NOW, items }, lastBulkSubscribe: { at: NOW, items } },
			answer: (_request, url) =>
				url.pathname === '/sharedfiles/unsubscribe' ? json({ success: ++requests === 1 ? 1 : 21 }) : null,
		});
		await page.step(click('subscriptions'));
		await page.step(click('subs-undo-bulk'));
		assert.equal(requests, 2);
		const status = await textOf(page, 'subscriptions-list');
		assert.match(status, /Undone 1, 1 failed\. Stopped with 1 left: log into Steam again, then retry\. Undo again/);
		assert.deepEqual(await page.evaluate('window.__gm.lastBulkSubscribe.items.map(({ id }) => id)'), [
			'1000002',
			'1000003',
		]);
	});

	test('an imported mod list badges its items, and later pages load no database again', async (t) => {
		const page = await open(t, BROWSE);
		const importList = async (packageId) => {
			await page.step(click('active-profile'));
			const field = `document.getElementById('hide-subscribed-active-profile-text')`;
			await page.evaluate(`${field}.value = '<li>${packageId}</li>'; window.__log.length = 0`);
			await page.step(click('active-profile-import'));
			const { log } = await page.snapshot();
			return log.filter(([kind, url]) => kind === 'gmxhr' && url.endsWith('steamDB.json')).length;
		};
		const cardText = (index) => page.evaluate(`document.querySelectorAll('#grid > *')[${index}].textContent`);
		assert.equal(await importList('mod.one'), 1);
		assert.match(await cardText(0), /Package in active list/);

		await page.step(['reload', 'location.reload()']);
		assert.match(await cardText(0), /Package in active list/, 'the badge stays');
		assert.equal(await importList('mod.two'), 0, 'the database comes from the cache');
		assert.match(await cardText(1), /Package in active list/);
		assert.doesNotMatch(await cardText(0), /Package in active list/);
	});

	test('a backup file moves notes, rules and settings to an empty browser', async (t) => {
		const seed = {
			itemNotes: { 1000001: { note: 'keep me', tags: ['good'] } },
			hideRules: [{ type: 'keyword', value: '1000004', label: 'Title keyword: 1000004' }],
			filterMode: 'dim',
		};
		const source = await open(t, BROWSE, { seed });
		await source.step(click('backup'));
		await source.step(click('backup-save'));
		const file = await source.evaluate('window.__downloaded');

		const target = await open(t, BROWSE, { file });
		await target.step(click('backup'));
		await target.step(click('backup-restore'));
		assert.match(await textOf(target, 'backup-status'), /Restored settings: \d+, notes: 1, hide rules: 1\./);
		assert.equal((await visibleCards(target)).includes('1000004'), false, 'the rule works without a reload');
		await target.step(click('backup-reload'));
		assert.equal(
			await target.evaluate(`document.getElementById('hide-subscribed-filter-mode').value`),
			'dim',
			'the settings after a reload',
		);
		assert.match(await target.evaluate(`document.getElementById('grid').textContent`), /keep me/);
	});

	test('an automatic file is saved at once, then only when the period has passed', async (t) => {
		const page = await open(t, BROWSE);
		const downloads = async () => (await page.snapshot()).log.filter(([kind]) => kind === 'download').length;
		await page.step(click('backup'));
		await page.step(set('autoBackupFile', 'week'));
		assert.equal(await downloads(), 1);
		assert.match(await textOf(page, 'auto-backup'), /Last saved/);
		assert.equal(JSON.parse(await page.evaluate('window.__downloaded')).format, 'steam-workshop-helper-backup');
		await page.step(['reload', 'location.reload()']);
		assert.equal(await downloads(), 0);

		await page.evaluate(`GM_setValue('autoBackupState', { file: { savedAt: ${NOW - 8 * 86400000} } })`);
		await page.step(['reload a week later', 'location.reload()']);
		assert.equal(await downloads(), 1);
	});

	test('backups are uploaded on schedule, and a failing server is reported', async (t) => {
		const uploads = [];
		let status = 201;
		const page = await open(t, BROWSE, {
			seed: { itemNotes: { 1000001: { note: 'keep me', tags: [] } } },
			answer: (request, url) => {
				if (url.host !== 'cloud.example') return null;
				uploads.push({ path: url.pathname, body: JSON.parse(request.postData) });
				return { status, type: 'text/plain', body: '' };
			},
		});
		const serverStatus = () => textOf(page, 'backup-server-status');
		await page.step(click('backup'));
		await page.step(set('autoBackupServer', 'day'));
		assert.match(await serverStatus(), /Nothing is uploaded yet/);
		await page.step(set('backup-address', 'https://cloud.example/dav/backup'));
		await page.step(set('backup-user', 'me'));
		await page.step(set('backup-password', 'secret'));
		await page.step(click('backup-upload'));
		assert.match(await serverStatus(), /^Last uploaded/);
		assert.equal(uploads.length, 1);
		assert.match(
			uploads[0].path,
			/^\/dav\/backup\/steam-workshop-helper-[\dT-]+-chrome-on-linux-[0-9a-f]{8}\.json$/,
		);
		assert.equal(uploads[0].body.notes['1000001'].note, 'keep me');
		assert.equal(await page.evaluate(`document.getElementById('hide-subscribed-backup-password').value`), '');

		await page.step(['reload', 'location.reload()']);
		assert.equal(uploads.length, 1, 'not due yet');
		status = 401;
		await page.evaluate(`GM_setValue('autoBackupState', { server: { savedAt: ${NOW - 3 * 86400000} } })`);
		await page.step(['reload days later', 'location.reload()']);
		assert.equal(uploads.length, 2);
		assert.match(await textOf(page, 'backup'), /Uploads Fail/);
		await page.step(click('backup'));
		assert.match(await serverStatus(), /failed: the server refused the user name or password\. Last uploaded/);
	});

	test('a new browser restores a backup from the server without uploading first', async (t) => {
		const name = (day) => `steam-workshop-helper-2026-01-${day}T08-30-00-laptop-0a1b2c3d.json`;
		const files = [name('02'), name('11'), 'steam-workshop-helper-2026-01-12.json', 'holiday.json'];
		const entry = (file, size) =>
			`<d:response><d:href>/dav/${file}</d:href><d:propstat><d:prop><d:getcontentlength>${size}</d:getcontentlength></d:prop></d:propstat></d:response>`;
		const backup = {
			format: 'steam-workshop-helper-backup',
			version: 1,
			notes: { 1000001: { note: 'from the server', tags: [] } },
		};
		const requests = [];
		let answers = 207;
		const page = await open(t, BROWSE, {
			answer: (request, url) => {
				if (url.host !== 'cloud.example') return null;
				requests.push(`${request.method} ${url.pathname}`);
				if (request.method !== 'PROPFIND') return json(url.pathname.includes('01-11') ? backup : 'damaged');
				const body = `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:">${entry('', '')}${files.map((file) => entry(file, 12345)).join('')}</d:multistatus>`;
				return { status: answers, type: 'application/xml', body };
			},
		});
		await page.step(click('backup'));
		await page.step(set('backup-address', 'https://cloud.example/dav/'));
		answers = 404;
		await page.step(click('backup-from-server'));
		assert.match(await textOf(page, 'backup-server-status'), /the folder does not exist on the server/);
		answers = 207;
		await page.step(click('backup-from-server'));
		const rows = await rowTexts(page, '#hide-subscribed-backup-uploads');
		assert.equal(rows.length, 2, 'only uploads of the script');
		assert.match(rows[0], /11.* — laptop, 13 kB/, 'newest first');

		await page.step(text('backup-uploads', 'Restore', 1));
		assert.match(await textOf(page, 'backup-status'), /not a Steam Workshop Helper backup; nothing was changed/);
		await page.step(text('backup-uploads', 'Restore', 0));
		assert.match(await textOf(page, 'backup-status'), /Restored notes: 1\./);
		assert.match(await page.evaluate(`document.getElementById('grid').textContent`), /from the server/);
		assert.deepEqual(requests, [
			'PROPFIND /dav/',
			'PROPFIND /dav/',
			`GET /dav/${name('02')}`,
			`GET /dav/${name('11')}`,
		]);
	});

	test('browsers share a folder: each deletes only its own old uploads', async (t) => {
		const name = (day, browser) => `steam-workshop-helper-2025-12-0${day}T08-30-00${browser}.json`;
		const days = [1, 2, 3, 4, 5, 6];
		const own = days.map((day) => name(day, '-old-name-0a1b2c3d'));
		const others = [
			...days.map((day) => name(day, '-laptop-ffffffff')),
			...days.map((day) => name(day, '')),
			'steam-workshop-helper-2020-01-01.json',
			'a.json',
		];
		const files = new Set([...own, ...others]);
		let refuse = true;
		const page = await open(t, BROWSE, {
			seed: { backupBrowser: { id: '0a1b2c3d', name: 'Old Name' } },
			answer: (request, url) => {
				if (url.host !== 'cloud.example') return null;
				const file = url.pathname.split('/').at(-1);
				if (request.method === 'PUT') files.add(file);
				if (request.method === 'DELETE' && !refuse) files.delete(file);
				const hrefs = [...files].map((x) => `<response><href>/dav/${x}</href></response>`).join('');
				return {
					status: { PUT: 201, DELETE: refuse ? 403 : 204, PROPFIND: 207 }[request.method],
					type: 'application/xml',
					body: request.method === 'PROPFIND' ? `<multistatus xmlns="DAV:">${hrefs}</multistatus>` : '',
				};
			},
		});
		const ownFiles = () => [...files].filter((file) => file.endsWith('-0a1b2c3d.json')).sort();
		await page.step(click('backup'));
		await page.step(set('backup-address', 'https://cloud.example/dav/'));
		await page.step(set('backup-browser', 'Desktop'));
		await page.step(click('backup-upload'));
		assert.equal(ownFiles().length, 7, 'everything is kept by default');
		assert.match(ownFiles().at(-1), /-desktop-0a1b2c3d\.json$/);

		await page.step(set('autoBackupKeep', 'last5'));
		await page.step(click('backup-upload'));
		assert.match(
			await textOf(page, 'backup-server-status'),
			/^Last uploaded.*Deleting old uploads failed: the server refused/,
		);
		assert.ok(files.has(own[0]));
		refuse = false;
		const before = ownFiles();
		await page.step(click('backup-upload'));
		const uploads = [...new Set([...before, ...ownFiles()])].sort();
		assert.deepEqual(ownFiles(), uploads.slice(-5), 'the newest five, whatever the browser was called');
		assert.deepEqual(
			others.filter((file) => !files.has(file)),
			[],
			'nothing of others',
		);
		assert.doesNotMatch(await textOf(page, 'backup-server-status'), /failed/);

		await page.step(click('backup-from-server'));
		const rows = await rowTexts(page, '#hide-subscribed-backup-uploads');
		assert.equal(rows.length, 17);
		assert.match(rows[0], / — desktop \(this browser\)/);
		assert.equal(rows.filter((row) => / — laptop/.test(row)).length, 6);
		assert.equal(rows.filter((row) => / — unknown browser/.test(row)).length, 6);
	});

	test('two browsers sync their notes, deletions included, through one file', async (t) => {
		let file = null;
		const answer = (request, url) => {
			if (url.host !== 'cloud.example') return null;
			assert.equal(url.pathname, '/dav/steam-workshop-helper-sync.json');
			const sent = Object.fromEntries(Object.entries(request.headers).map(([k, v]) => [k.toLowerCase(), v]));
			const reply = (status, body = '') => ({ status, type: 'application/json', body, etag: file?.etag });
			if (request.method === 'GET') {
				if (!file) return reply(404);
				return sent['if-none-match'] === file.etag ? reply(304) : reply(200, file.text);
			}
			if (file ? sent['if-match'] !== file.etag : sent['if-none-match'] !== '*') return reply(412);
			file = { text: request.postData, etag: `"${Number(file?.etag.slice(1, -1) ?? 0) + 1}"` };
			return reply(204);
		};
		const itemNotes = { 1000001: { note: 'from the laptop', tags: [] } };
		const laptop = await open(t, BROWSE, { seed: { itemNotes, sortOrder: 'title' }, answer });
		const desktop = await open(t, BROWSE, { answer });
		const grid = (page) => page.evaluate(`document.getElementById('grid').textContent`);
		for (const page of [laptop, desktop]) {
			await page.step(click('backup'));
			await page.step(click('sync'));
			assert.equal(file === null, page === laptop, 'needs a server first');
			await page.step(set('backup-address', 'https://cloud.example/dav/'));
			await page.step(click('sync'));
			assert.match(await textOf(page, 'sync-status'), /^Last synced/);
		}
		assert.match(await grid(desktop), /from the laptop/);
		assert.equal(await desktop.evaluate('window.__gm.sortOrder'), 'title');

		// No click on Sync Now: a change is sent by itself.
		const before = file.etag;
		await desktop.step(['delete the note', `GM_setValue('itemNotes', {})`]);
		await desktop.step(['wait', 'new Promise((resolve) => setTimeout(resolve, 3300))']);
		assert.notEqual(file.etag, before);
		// An older sync is repeated when a page opens.
		await laptop.evaluate(`GM_setValue('syncState', { syncedAt: ${NOW - 120000} })`);
		await laptop.step(['reload', 'location.reload()']);
		assert.doesNotMatch(await grid(laptop), /from the laptop/);
		assert.deepEqual(await laptop.evaluate('window.__gm.itemNotes'), {});
	});

	test('another file restores nothing', async (t) => {
		const page = await open(t, BROWSE, { file: '{"version":1,"notes":{}}' });
		await page.step(click('backup'));
		await page.step(click('backup-restore'));
		assert.match(await textOf(page, 'backup-status'), /not a Steam Workshop Helper backup; nothing was changed/);
		assert.equal(await page.evaluate('window.__gm.itemNotes'), undefined);
	});

	test('the icon panel opens the same dialogs', async (t) => {
		const page = await open(t, BROWSE, { seed: { panelMode: 'rail' } });
		await page.step(click('rail-backup'));
		assert.equal(await page.evaluate(`document.getElementById('hide-subscribed-backup-dialog').open`), true);
	});

	test('an item page rejects the item and undoes it', async (t) => {
		const page = await open(t, itemUrl(1000001));
		const stored = () => page.evaluate('window.__gm.notInterested');
		await page.step(click('item-reject'));
		assert.deepEqual(
			(await stored()).map(([id]) => id),
			['1000001'],
		);
		await page.step(text('container', 'Undo Not Interested'));
		assert.deepEqual(await stored(), []);
	});
});
