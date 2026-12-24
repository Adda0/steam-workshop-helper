import { itemDetails } from './details.js';
import { hooks } from './hooks.js';
import { FULL_NUMBER } from './number-formats.js';
import { IS_DETAILS_PAGE, ITEM_SUBSCRIBE_SELECTOR, pageAppId } from './page.js';
import { knownItems } from './listing.js';
export function clearCompare() {
	compareSelection.clear();
	compareSort = null;
	hooks.applyFilter();
}

// Adds every listed item not in the comparison yet, after the existing ones.
export function addListedToCompare(items) {
	let added = 0;
	for (const item of items)
		if (item.id && !compareSelection.has(item.id)) {
			compareSelection.set(item.id, item);
			added++;
		}
	if (added > 0) hooks.applyFilter();
	return added;
}

// The current item of a single-item page, so the panel can offer adding it.
export function detailsPageItem() {
	if (!IS_DETAILS_PAGE) return null;
	const id = new URLSearchParams(location.search).get('id');
	if (!id) return null;
	const known = knownItems.find((item) => item.id === id);
	return (
		known ?? {
			id,
			appid: pageAppId(),
			title: document.querySelector('.workshopItemTitle')?.textContent.trim() || id,
			subscribed: Boolean(document.querySelector(ITEM_SUBSCRIBE_SELECTOR)?.classList.contains('toggled')),
		}
	);
}

// Items picked on cards, in the user's order, session only: a comparison is a
// question about what is on the screen now, not a saved list.
export const compareSelection = new Map();
// { column, descending }, or null for the user's order.
export let compareSort = null;

// `value` is what a column sorts by, null when unknown; `format` shows it.
export const COMPARE_COLUMNS = {
	title: { label: 'Item', value: (d, item) => d?.title || item.title || item.id, ascendingFirst: true },
	updated: {
		label: 'Updated',
		value: (d) => d?.time_updated ?? null,
		format: (seconds) => new Date(seconds * 1000).toLocaleDateString(),
	},
	size: {
		label: 'Size',
		value: (d) => (d ? Number(d.file_size) : null),
		format: (bytes) => `${(bytes / 1e6).toFixed(1)} MB`,
	},
	subscribers: { label: 'Subscribers', value: (d) => d?.subscriptions ?? null, format: FULL_NUMBER.format },
	kept: {
		label: 'Share kept',
		value: (d) => (d?.lifetime_subscriptions > 0 ? d.subscriptions / d.lifetime_subscriptions : null),
		format: (share) => `${Math.floor(share * 100)}%`,
	},
	favourites: { label: 'Favourites', value: (d) => d?.favorited ?? null, format: FULL_NUMBER.format },
	perDay: {
		label: 'Subscribers/day',
		value: (d) =>
			d?.time_created ? d.subscriptions / Math.max(1, (Date.now() / 1000 - d.time_created) / 86400) : null,
		format: (count) => Math.round(count).toString(),
	},
};

export function compareValue(column, item) {
	return COMPARE_COLUMNS[column].value(itemDetails.get(item.id), item);
}

export function toggleCompare(item) {
	if (!compareSelection.delete(item.id)) compareSelection.set(item.id, item);
	hooks.applyFilter();
}

// The items in the order shown. Unknown values stay last in both directions.
export function comparedItems() {
	const items = [...compareSelection.values()];
	if (!compareSort) return items;
	const { column, descending } = compareSort;
	const values = new Map(items.map((item) => [item, compareValue(column, item)]));
	return items.sort((a, b) => {
		const av = values.get(a);
		const bv = values.get(b);
		if (av === null || bv === null) return (av === null) - (bv === null);
		const order = typeof av === 'string' ? av.localeCompare(bv) : av - bv;
		return descending ? -order : order;
	});
}

// The first click sorts, the second reverses, the third restores the user's
// order.
export function changeCompareSort(column) {
	const descending = !COMPARE_COLUMNS[column].ascendingFirst;
	if (compareSort?.column !== column) compareSort = { column, descending };
	else if (compareSort.descending === descending) compareSort = { column, descending: !descending };
	else compareSort = null;
}

// Moves an item within the order shown, which becomes the user's order.
export function moveCompared(id, index) {
	const items = comparedItems().filter((item) => item.id !== id);
	items.splice(Math.max(0, index), 0, compareSelection.get(id));
	compareSort = null;
	compareSelection.clear();
	for (const item of items) compareSelection.set(item.id, item);
}
