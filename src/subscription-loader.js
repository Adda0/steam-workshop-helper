import { fetchSummaries, itemSummaries } from './details.js';

// Steam accepts only 30 here; anything else means 10 items per page.
const LIST_URL = 'https://steamcommunity.com/my/myworkshopfiles/?browsefilter=mysubscriptions&numperpage=30';

// Reads "Showing 31-60 of 1139 entries". The wording and the order depend on
// the language, but the total is the largest number and the last item shown the
// next one. Null when the page does not say.
export function hasMorePages(pagingText) {
	const numbers = (pagingText.match(/\d+(?:[.,\s]\d{3}(?!\d))*/g) ?? [])
		.map((number) => Number(number.replace(/\D/g, '')))
		.sort((a, b) => b - a);
	return numbers.length === 3 ? numbers[0] > numbers[1] : null;
}

// `readPage` answers { items, more }, `more` being what hasMorePages() told.
// Never returns a part of the list as if it were all of it.
export async function collectPages(readPage) {
	const items = new Map();
	let more = null;
	for (let page = 1; more !== false; page++) {
		const read = await readPage(page);
		const known = items.size;
		for (const item of read.items) items.set(item.id, item);
		if (items.size === known) {
			if (page === 1) throw new Error('Steam listed no subscribed items.');
			if (more)
				throw new Error(`Steam listed no items on page ${page}, but there should be more. Try again later.`);
			break;
		}
		more = read.more;
	}
	return [...items.values()];
}

// The rows differ from the cards of an author's own items: the ID is only in
// the row's id and the link, the app only in the Unsubscribe button's handler.
function subscriptionItem(row) {
	const id = row.id.replace('Subscription', '');
	const handler = row.querySelector('[onclick*="UnsubscribeItem"]')?.getAttribute('onclick') ?? '';
	return {
		id,
		title: row.querySelector('.workshopItemTitle')?.textContent.trim() || id,
		appid: /UnsubscribeItem\(\s*['"]?\d+['"]?\s*,\s*['"]?(\d+)/.exec(handler)?.[1] ?? '',
	};
}

async function readSubscriptionsPage(page) {
	const response = await fetch(`${LIST_URL}&p=${page}`, { credentials: 'same-origin' });
	if (!response.ok) throw new Error(`Steam answered HTTP ${response.status}`);
	if (response.url && new URL(response.url).pathname.startsWith('/login'))
		throw new Error('Log into Steam in this browser first.');
	const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
	return {
		items: [...doc.querySelectorAll('.workshopItemSubscription[id^="Subscription"]')].map(subscriptionItem),
		more: hasMorePages(doc.querySelector('.workshopBrowsePagingInfo')?.textContent ?? ''),
	};
}

// Steam does not always send the Unsubscribe buttons, and changing a
// subscription needs the app. The list is still useful without it.
async function addMissingApps(items, report) {
	const incomplete = items.filter((item) => !item.appid);
	try {
		await fetchSummaries(incomplete, report);
	} catch (error) {
		console.error('[HideSubscribed] loading the apps of subscriptions failed:', error);
	}
	for (const item of incomplete) item.appid = String(itemSummaries.get(item.id)?.consumer_app_id ?? '');
}

// Crawls the account's subscribed-items pages. Requires a Steam login;
// anonymous requests are redirected to the login page.
export async function loadMySubscriptions(report) {
	const items = await collectPages((page) => {
		report(`Loading subscribed items, page ${page}…`);
		return readSubscriptionsPage(page);
	});
	await addMissingApps(items, report);
	return items;
}
