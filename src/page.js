// The app a page belongs to: browse pages carry ?appid=, app workshop pages
// /app/<appid>/, collections the app hub's store button (data-appid).
export function pageAppId() {
	const fromQuery = new URLSearchParams(location.search).get('appid');
	if (fromQuery && fromQuery !== '0') return fromQuery;
	const fromPath = /^\/app\/(\d+)\//.exec(location.pathname);
	if (fromPath) return fromPath[1];
	return document.querySelector('[data-appid]')?.dataset.appid ?? null;
}

// Collecting continues the listing the page shows; the same listing is the
// URL without its page number.
export function listingKey() {
	const url = new URL(location.href);
	url.searchParams.delete('p');
	url.hash = '';
	return url.href;
}

// Steam never marks subscribed items on these; only the saved list knows them.
export const IS_USER_LIST = /\/myworkshopfiles/.test(location.pathname);

export const IS_PAGED_LIST = /^\/workshop\/browse\/|\/myworkshopfiles/.test(location.pathname);

// /filedetails/ serves both collections and single items. A single item
// has nothing to filter: the panel shows just its subscribe button there.
// List pages keep showing "no items found" so broken selectors stay visible.
export const IS_DETAILS_PAGE = /\/filedetails\/?$/.test(location.pathname);
// Steam's own subscribe button on a single item page, far down the page.
// SubscribeItem() toggles its "toggled" class when the request succeeds.
export const ITEM_SUBSCRIBE_SELECTOR = '#SubscribeItemBtn';

// Steam's button only follows clicks on itself; this does to it what
// SubscribeItem() does, when the page is this item's own.
export function showPageSubscribed(id, subscribed) {
	if (!IS_DETAILS_PAGE || new URLSearchParams(location.search).get('id') !== id) return;
	document.querySelector(ITEM_SUBSCRIBE_SELECTOR)?.classList.toggle('toggled', subscribed);
	document.getElementById('SubscribeItemOptionAdd')?.classList.toggle('selected', !subscribed);
	document.getElementById('SubscribeItemOptionSubscribed')?.classList.toggle('selected', subscribed);
}
