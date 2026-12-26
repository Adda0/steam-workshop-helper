import { findPagedCards, ITEM_LINK_SELECTOR, itemId } from './cards.js';
import { hooks } from './hooks.js';
import { needsDetails } from './item-view.js';
import { cardItem, collected, knownItems, listedItems } from './listing.js';
import { listingKey, pageAppId } from './page.js';
import { saveSetting, settings } from './settings.js';
import { loadMissingDetails } from './view-details.js';

// A page that loads but shows no cards for this long is past the end.
const EMPTY_PAGE_GRACE_MS = 4000;
const PAGE_LOAD_TIMEOUT_MS = 30000;
const EMPTY_SCROLL_LIMIT = 3;
export let collectedPages = 0;
let lastCollectedPage = 0;
let previousPage = '';
let active = null;
let progress = '';
let loadingPage = 0;
let outcome = '';
let emptyScrollPages = 0;
let scrollTarget = null;
let scrollObserver = null;

function stopCollecting() {
	active?.controller.abort();
	active = null;
}

function snapshotCard(card, appid) {
	const item = cardItem(card, appid);
	const image = card.querySelector(ITEM_LINK_SELECTOR + ' img');
	const thumbnail = image?.currentSrc || image?.src;
	if (thumbnail?.startsWith('https://')) item.thumbnail = thumbnail;
	return item;
}

// Loads a page of the listing in a hidden same-origin frame, so Steam renders
// it (React pages build their cards client-side) and badge colours resolve.
// Resolves to the page's items, [] past the last page, null on failure.
export function loadPageItems(page, appid, signal) {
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
		let pollTimer;
		const abort = () => finish(null);
		function finish(items) {
			clearTimeout(timeout);
			clearTimeout(pollTimer);
			signal?.removeEventListener('abort', abort);
			frame.remove();
			resolve(items);
		}
		signal?.addEventListener('abort', abort, { once: true });
		frame.addEventListener(
			'load',
			() => {
				const doc = frame.contentDocument;
				if (!doc || new URL(doc.URL).pathname !== url.pathname) return finish(null);
				const status = frame.contentWindow.performance.getEntriesByType('navigation')[0]?.responseStatus;
				if (status >= 400) return finish(null);
				const start = window.performance.now();
				let lastIds = '';
				// Wait for Steam to render a stable set of cards.
				const poll = () => {
					const cards = findPagedCards(doc);
					const ids = cards
						.map((card) => itemId(card.querySelector(ITEM_LINK_SELECTOR)))
						.filter(Boolean)
						.join(',');
					if (ids && ids === lastIds) {
						return finish(cards.map((card) => snapshotCard(card, appid)).filter(({ id }) => id));
					}
					if (!ids && window.performance.now() - start > EMPTY_PAGE_GRACE_MS) return finish([]);
					lastIds = ids;
					pollTimer = setTimeout(poll, 300);
				};
				poll();
			},
			{ once: true },
		);
		frame.src = url.href;
		document.body.appendChild(frame);
	});
}

function pageSignature(items) {
	return [...new Set(items.map(({ id }) => id))].sort().join(',');
}

export function firstLoadedPage() {
	return Number(new URLSearchParams(location.search).get('p')) || 1;
}

export function lastLoadedPage() {
	return lastCollectedPage || firstLoadedPage();
}

export function canCollectPages() {
	return outcome !== 'end';
}

export function canForgetCollected() {
	return Boolean(collectedPages || active || outcome === 'error');
}

export function collectButtonText() {
	if (active) return progress;
	if (outcome === 'end') return 'No More Pages';
	if (outcome === 'error') return `Retry Page ${lastLoadedPage() + 1}`;
	if (outcome === 'empty') return 'Keep Looking';
	const count = settings.collectCount;
	return `Add Next ${count} ${count === 1 ? 'Page' : 'Pages'}`;
}

export function collectStatusText() {
	if (active) return `Loading page ${loadingPage}…`;
	if (outcome === 'error') return `Page ${lastLoadedPage() + 1} failed to load.`;
	if (outcome === 'empty') return `Scroll loading paused: no matches on the last ${EMPTY_SCROLL_LIMIT} pages.`;
	if (outcome === 'paused') return 'Scroll loading paused.';
	return '';
}

export function setScrollTarget(target) {
	if (scrollTarget === target) return;
	scrollTarget = target;
	refreshScrollLoading();
}

export function refreshScrollLoading() {
	scrollObserver?.disconnect();
	if (!scrollTarget?.isConnected || !settings.loadOnScroll || document.hidden || active || outcome) return;
	scrollObserver ??= new IntersectionObserver(
		(entries) => {
			if (entries.some(({ target, isIntersecting }) => target === scrollTarget && isIntersecting))
				loadPages(1, true);
		},
		{ rootMargin: '0px 0px 160px' },
	);
	scrollObserver.observe(scrollTarget);
}

export function changeLoadOnScroll(checked) {
	saveSetting('loadOnScroll', checked);
	if (!checked && active?.automatic) stopCollecting();
	if (outcome === 'empty' || outcome === 'paused') outcome = '';
	emptyScrollPages = 0;
	updatePaging();
}

function updatePaging() {
	hooks.updateCollectButtons();
	refreshScrollLoading();
}

export function collectPages() {
	if (active) {
		stopCollecting();
		outcome = settings.loadOnScroll ? 'paused' : '';
		updatePaging();
		return;
	}
	if (!canCollectPages()) return;
	emptyScrollPages = 0;
	const single = outcome === 'error' || outcome === 'empty';
	outcome = '';
	return loadPages(single ? 1 : settings.collectCount, single && settings.loadOnScroll);
}

async function loadPages(count, automatic = false) {
	if (active || (automatic && (!settings.loadOnScroll || outcome || document.hidden))) return;
	const controller = new AbortController();
	active = { controller, automatic };
	const key = listingKey();
	const cancelled = () => controller.signal.aborted || key !== listingKey();
	const appid = pageAppId();
	outcome = '';
	try {
		previousPage ||= pageSignature(knownItems);
		for (let done = 0; done < count; done++) {
			loadingPage = lastLoadedPage() + 1;
			progress = automatic ? 'Stop Loading' : `Stop (${done + 1}/${count})`;
			updatePaging();
			const items = await loadPageItems(loadingPage, appid, controller.signal);
			if (cancelled()) return;
			if (items === null) {
				outcome = 'error';
				break;
			}
			const signature = pageSignature(items);
			if (!signature || signature === previousPage) {
				outcome = 'end';
				break;
			}
			previousPage = signature;
			const fresh = automatic ? new Set(items.map(({ id }) => id)) : null;
			if (fresh) for (const { id } of knownItems) fresh.delete(id);
			for (const item of items) {
				if (collected.has(item.id)) continue;
				item.sourcePage = loadingPage;
				collected.set(item.id, item);
			}
			collectedPages++;
			lastCollectedPage = loadingPage;
			const y = window.scrollY;
			hooks.applyFilter();
			if (window.scrollY !== y) window.scrollTo({ top: y, behavior: 'instant' });
			if (fresh) {
				let pending;
				while (fresh.size && needsDetails() && (pending = loadMissingDetails())) {
					await pending;
					if (cancelled()) return;
				}
				emptyScrollPages = listedItems.some(({ id }) => fresh.has(id)) ? 0 : emptyScrollPages + 1;
				if (emptyScrollPages >= EMPTY_SCROLL_LIMIT) outcome = 'empty';
			}
		}
	} finally {
		if (active?.controller === controller) {
			active = null;
			updatePaging();
		}
	}
}

export function resetCollected() {
	collected.clear();
	collectedPages = 0;
	lastCollectedPage = 0;
	previousPage = '';
	emptyScrollPages = 0;
	outcome = '';
	stopCollecting();
}

export function forgetCollected() {
	resetCollected();
	if (settings.loadOnScroll) outcome = 'paused';
	hooks.applyFilter();
	refreshScrollLoading();
}
