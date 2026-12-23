import { findCards } from './cards.js';
import { hooks } from './hooks.js';
import { cardItem, collected } from './listing.js';
import { pageAppId } from './page.js';
import { settings } from './settings.js';

// A page that loads but shows no cards for this long is past the end.
const EMPTY_PAGE_GRACE_MS = 4000;
const PAGE_LOAD_TIMEOUT_MS = 30000;
export let collectedPages = 0;
let lastCollectedPage = 0;
export let collecting = false;
// Bumped to abandon a running collection; its in-flight page is discarded.
let collectRun = 0;
// Shown on the collect button for a moment after a run ends early.
export let collectNotice = '';
// The collect button's label while a collection runs.
export let collectProgress = '';

function stopCollecting() {
	collecting = false;
	collectRun++;
}

// Loads a page of the listing in a hidden same-origin frame, so Steam renders
// it (React pages build their cards client-side) and badge colours resolve.
// Resolves to the page's items, [] past the last page, null on failure.
export function loadPageItems(page, appid) {
	const url = new URL(location.href);
	url.searchParams.set('p', page);
	url.hash = '';
	return new Promise((resolve) => {
		const frame = document.createElement('iframe');
		frame.setAttribute('aria-hidden', 'true');
		frame.tabIndex = -1;
		frame.style.cssText = `
                position: fixed;
                left: -10000px;
                top: 0;
                width: 1280px;
                height: 900px;
                pointer-events: none;
            `;
		const timeout = setTimeout(() => finish(null), PAGE_LOAD_TIMEOUT_MS);
		function finish(items) {
			clearTimeout(timeout);
			frame.remove();
			resolve(items);
		}
		frame.addEventListener('load', () => {
			const start = Date.now();
			let lastCount = -1;
			// Wait until the card count holds still between two polls.
			const poll = () => {
				const doc = frame.contentDocument;
				if (!doc) return finish(null);
				const cards = findCards(doc);
				if (cards.length > 0 && cards.length === lastCount) {
					return finish(cards.map((card) => cardItem(card, appid)).filter((item) => item.id));
				}
				if (cards.length === 0 && Date.now() - start > EMPTY_PAGE_GRACE_MS) return finish([]);
				lastCount = cards.length;
				setTimeout(poll, 300);
			};
			poll();
		});
		frame.src = url.href;
		document.body.appendChild(frame);
	});
}

// The furthest page of the listing whose items are known.
export function lastLoadedPage() {
	return Math.max(Number(new URLSearchParams(location.search).get('p')) || 1, lastCollectedPage);
}

export function markPageLoaded(page) {
	lastCollectedPage = page;
}

export async function collectPages() {
	if (collecting) {
		stopCollecting();
		hooks.applyFilter();
		return;
	}
	collecting = true;
	const run = ++collectRun;
	const appid = pageAppId();
	let page = lastLoadedPage();
	let outcome = '';
	for (let done = 0; done < settings.collectCount; done++) {
		page++;
		collectProgress = `Stop (${done + 1}/${settings.collectCount})`;
		hooks.updateCollectButtons();
		const items = await loadPageItems(page, appid);
		if (run !== collectRun) return; // stopped, forgotten or another listing
		if (items === null) {
			outcome = `Page ${page} Failed to Load`;
			break;
		}
		let added = 0;
		for (const item of items) {
			if (collected.has(item.id)) continue;
			collected.set(item.id, item);
			added++;
		}
		// Past the last page there is nothing new to add.
		if (added === 0) {
			outcome = 'No More Pages';
			break;
		}
		collectedPages++;
		lastCollectedPage = page;
		hooks.applyFilter();
	}
	collecting = false;
	hooks.applyFilter();
	if (outcome) {
		collectNotice = outcome;
		hooks.updateCollectButtons();
		setTimeout(() => {
			collectNotice = '';
			hooks.updateCollectButtons();
		}, 2500);
	}
}

export function resetCollected() {
	collected.clear();
	collectedPages = 0;
	lastCollectedPage = 0;
	stopCollecting();
}

export function forgetCollected() {
	resetCollected();
	hooks.applyFilter();
}
